#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <vector>

#include "world/synthesis.h"

namespace {
#ifdef MG_DUAL
constexpr int kWidth = 210, kParameters = 1000000;
#else
constexpr int kWidth = 82, kParameters = 109605;
#endif
constexpr int kSymbols = 31;
constexpr int kVoices = 2;
constexpr int kCepstra = 44;
constexpr int kFeatures = 52;
constexpr int kBins = 257;
constexpr int kRate = 16000;
constexpr int kHop = 128;
constexpr int kWeightCount = kParameters + 2 * (kFeatures - 1);
constexpr int kBands[] = {300, 1000, 2000, 3500, 5500, 7600};
std::vector<float> audio;
std::vector<float> prosody;

const float* take(const float*& weights, int count) {
    const float* values = weights;
    weights += count;
    return values;
}

void add_product(float* output, const float* inputs, const float* weights,
                 int in_size, int out_size) {
    for (int i = 0; i < in_size; ++i) {
        const float input = inputs[i];
        for (int j = 0; j < out_size; ++j)
            output[j] += input * weights[i * out_size + j];
    }
}

void residual_conv(std::vector<float>& signal, int dilation, const float*& weights) {
    const auto* kernel = take(weights, 3 * kWidth * kWidth);
    const auto* bias = take(weights, kWidth);
    const auto* gain = take(weights, kWidth);
    const auto* offset = take(weights, kWidth);
    const int steps = signal.size() / kWidth;
    std::vector<float> output(signal.size());
    for (int t = 0; t < steps; ++t) {
        auto* row = output.data() + t * kWidth;
        std::copy_n(bias, kWidth, row);
        for (int tap = 0; tap < 3; ++tap) {
            const int index = t + (tap - 1) * dilation;
            if (index >= 0 && index < steps)
                add_product(row, signal.data() + index * kWidth,
                            kernel + tap * kWidth * kWidth, kWidth, kWidth);
        }
        double mean = 0;
        for (int j = 0; j < kWidth; ++j) mean += row[j];
        mean /= kWidth;
        double variance = 0;
        for (int j = 0; j < kWidth; ++j) {
            const double centered = row[j] - mean;
            variance += centered * centered;
        }
        const double scale = 1 / std::sqrt(variance / kWidth + 1e-5);
        for (int j = 0; j < kWidth; ++j) {
            const float x = (row[j] - mean) * scale * gain[j] + offset[j];
            row[j] = signal[t * kWidth + j] + x / (1.0f + std::exp(-x));
        }
    }
    signal.swap(output);
}

#ifdef MG_DUAL
template<int hidden, int outputs>
struct Delta {
    const float *input, *bias, *output;
    Delta(const float*& weights, bool use_bias) {
        input = take(weights, kWidth * hidden);
        bias = use_bias ? take(weights, hidden) : nullptr;
        output = take(weights, hidden * outputs);
    }
    void add(float* target, const float* source) const {
        float row[hidden] = {};
        if (bias) std::copy_n(bias, hidden, row);
        add_product(row, source, input, kWidth, hidden);
        for (auto& x : row) x /= 1.0f + std::exp(-x);
        add_product(target, row, output, hidden, outputs);
    }
};
#endif

std::vector<float> predict(const float* weights, const int32_t* ids, int count,
                           int voice, float speed) {
    const auto* tokens = take(weights, kSymbols * kWidth);
    const auto* speaker = take(weights, kVoices * kWidth) + voice * kWidth;
    std::vector<float> encoded(count * kWidth);
    for (int t = 0; t < count; ++t)
        for (int j = 0; j < kWidth; ++j)
            encoded[t * kWidth + j] = tokens[ids[t] * kWidth + j] + speaker[j];
    for (int dilation : {1, 2}) residual_conv(encoded, dilation, weights);
#ifdef MG_DUAL
    residual_conv(encoded, 4, weights);
#endif

    const auto* duration = take(weights, kWidth);
    const float duration_bias = *take(weights, 1);
    const auto* position = take(weights, 4 * kWidth);
    const auto* position_bias = take(weights, kWidth);
#ifdef MG_DUAL
    const Delta<69,1> duration_delta(weights, false);
#endif
    std::vector<int> lengths(count);
    int total = 0;
    for (int t = 0; t < count; ++t) {
        float log_duration = duration_bias;
        add_product(&log_duration, encoded.data() + t * kWidth, duration, kWidth, 1);
#ifdef MG_DUAL
        duration_delta.add(&log_duration, encoded.data() + t * kWidth);
#endif
        const float length = (std::exp(std::clamp(log_duration, 0.0f, 4.2f)) - 1) / speed;
        lengths[t] = std::clamp(static_cast<int>(std::nearbyint(length)), 1, 64);
        total += lengths[t];
    }
    std::vector<float> decoded(total * kWidth);
    auto* row = decoded.data();
    for (int t = 0; t < count; ++t) {
        const int length = lengths[t];
        for (int f = 0; f < length; ++f, row += kWidth) {
            const float phase = (f + 0.5f) / length;
            const float timing[] = {phase, phase * (1 - phase),
                                    std::log(static_cast<float>(length)) / 4, std::sin(phase)};
            std::copy_n(position_bias, kWidth, row);
            add_product(row, timing, position, 4, kWidth);
            for (int j = 0; j < kWidth; ++j) row[j] += encoded[t * kWidth + j];
        }
    }
    for (int dilation : {1, 3, 9}) residual_conv(decoded, dilation, weights);
#ifdef MG_DUAL
    residual_conv(decoded, 5, weights);
#endif

    const auto* acoustic = take(weights, kWidth * kFeatures);
    const auto* bias = take(weights, kFeatures);
#ifdef MG_DUAL
    const Delta<136,kFeatures> acoustic_delta(weights, true);
#endif
    const auto* mean = take(weights, kFeatures - 1);
    const auto* scale = take(weights, kFeatures - 1);
    std::vector<float> output(total * kFeatures);
    for (int t = 0; t < total; ++t) {
        auto* features = output.data() + t * kFeatures;
        std::copy_n(bias, kFeatures, features);
        add_product(features, decoded.data() + t * kWidth, acoustic, kWidth, kFeatures);
#ifdef MG_DUAL
        acoustic_delta.add(features, decoded.data() + t * kWidth);
#endif
        for (int j = 0; j < kFeatures - 1; ++j)
            features[j] = features[j] * scale[j] + mean[j];
    }
    prosody.resize(2 * count);
    int start = 0;
    for (int i = 0; i < count; ++i) {
        prosody[2*i] = lengths[i] * 8;
        prosody[2*i+1] = std::exp(std::clamp(output[(start + lengths[i]/2)*kFeatures+50],4.25f,6.18f));
        start += lengths[i];
    }
    return output;
}

struct VocoderTable {
    std::array<std::array<double, kCepstra>, kBins> cosine;
    std::array<int, kBins> band;
    std::array<double, kBins> mix;

    VocoderTable() {
        for (int bin = 0; bin < kBins; ++bin) {
            cosine[bin][0] = 1 / std::sqrt(static_cast<double>(kBins));
            const double angle = std::acos(-1.0) * (bin + 0.5) / kBins;
            for (int j = 1; j < kCepstra; ++j)
                cosine[bin][j] = std::sqrt(2.0 / kBins) * std::cos(angle * j);
            const double freq = bin * 8000.0 / (kBins - 1);
            const auto upper = std::upper_bound(kBands, kBands + 6, freq);
            band[bin] = std::clamp(static_cast<int>(upper - kBands) - 1, 0, 4);
            const int left = band[bin];
            mix[bin] = std::clamp((freq - kBands[left]) / (kBands[left + 1] - kBands[left]),
                                  0.0, 1.0);
        }
    }
};

#ifdef MG_DUAL
// Match the 1M listening comparison's WORLD sharpness=2 filter.
template<int radius>
struct Gaussian {
    double kernel[2 * radius + 1];
    Gaussian(double sigma) {
        double sum = 0;
        for (int j = -radius; j <= radius; ++j)
            sum += kernel[j + radius] = std::exp(-0.5 * j * j / (sigma * sigma));
        for (auto& x : kernel) x /= sum;
    }
    double at(const double* x, int length, int i) const {
        double sum = 0;
        for (int j = -radius; j <= radius; ++j) {
            int k = i + j;
            while (k < 0 || k >= length) k = k < 0 ? -1-k : 2*length-1-k;
            sum += kernel[j + radius] * x[k];
        }
        return sum;
    }
};

template<int N>
double interpolate(double hz, const int (&freq)[N], const int (&db)[N]) {
    for (int i = 1; i < N; ++i)
        if (hz <= freq[i])
            return db[i-1] + (hz-freq[i-1])*(db[i]-db[i-1])/(freq[i]-freq[i-1]);
    return db[N-1];
}

void sharpen(double* spectrum, double voice) {
    static const Gaussian<32> smooth(8);
    constexpr double db = 0.23025850929940458;
    double logp[kBins], before = 0, after = 0;
    for (int i = 0; i < kBins; ++i) {
        before += spectrum[i];
        logp[i] = std::log(spectrum[i]);
    }
    for (int i = 0; i < kBins; ++i) {
        const double hz = i * 31.25;
        const double eq = interpolate(hz, {0,200,500,1100,2000,3200,4500,5500,7000,8000},
                                      {0,-2,-2,0,3,6,5,2,0,0});
        const double extra = interpolate(hz, {0,350,900,1800,3000,4200,5500,8000},
                                         {0,-1,0,3,6,5,0,0});
        const double band = interpolate(hz, {0,300,500,4500,6000}, {0,0,1,1,0});
        const double contrast = std::clamp(.35*(logp[i]-smooth.at(logp,kBins,i))/db,-3.,3.);
        spectrum[i] *= std::exp(db*(eq+extra+voice*band*contrast));
        after += spectrum[i];
    }
    const double gain = std::log(before/after);
    const double factor = std::exp(gain+(1-voice)*std::clamp(-gain,0.,2*db));
    for (int i = 0; i < kBins; ++i) spectrum[i] *= factor;
}
#endif

int render(const std::vector<float>& features) {
    static const VocoderTable table;
    const int frames = features.size() / kFeatures;
    std::vector<double> pitch(frames), envelope(frames * kBins), noise(frames * kBins);
    std::vector<const double*> envelope_rows(frames), noise_rows(frames);
    for (int t = 0; t < frames; ++t) {
        const float* row = features.data() + t * kFeatures;
        const int voiced_count = (row[51] >= 0)
            + (features[std::max(t - 1, 0) * kFeatures + 51] >= 0)
            + (features[std::min(t + 1, frames - 1) * kFeatures + 51] >= 0);
        const bool voiced = voiced_count >= 2;
        pitch[t] = voiced ? std::exp(std::clamp(row[50], 4.25f, 6.18f)) : 0;
        envelope_rows[t] = envelope.data() + t * kBins;
        noise_rows[t] = noise.data() + t * kBins;
        for (int bin = 0; bin < kBins; ++bin) {
            double log_power = 0;
            for (int j = 0; j < kCepstra; ++j)
                log_power += row[j] * table.cosine[bin][j];
            const int index = t * kBins + bin;
            envelope[index] = std::exp(std::clamp(log_power, -28.0, 12.0));
            const int left = kCepstra + table.band[bin];
            const double db = row[left] + table.mix[bin] * (row[left + 1] - row[left]);
            noise[index] = voiced ? std::clamp(std::pow(10.0, db / 20), 0.001, 0.999)
                                  : 0.999;
        }
    }
#ifdef MG_DUAL
    static const Gaussian<6> voice_smooth(1.5);
    std::vector<double> voiced(frames);
    for (int t = 0; t < frames; ++t) voiced[t] = pitch[t] > 0;
    for (int t = 0; t < frames; ++t)
        sharpen(envelope.data()+t*kBins,voice_smooth.at(voiced.data(),frames,t));
#endif
    std::vector<double> waveform(frames * kHop);
    Synthesis(pitch.data(), frames, envelope_rows.data(), noise_rows.data(),
              (kBins - 1) * 2, 8.0, kRate, waveform.size(), waveform.data());
    double peak = 0.1;
    for (double sample : waveform) peak = std::max(peak, std::abs(sample));
    audio.resize(waveform.size());
    for (std::size_t i = 0; i < waveform.size(); ++i)
        audio[i] = waveform[i] * (0.95 / peak);
    return audio.size();
}
}  // namespace

extern "C" int mg_render(const float* weights, int weight_count, const int32_t* ids,
                         int count, int voice, float speed) {
    if (!weights || weight_count != kWeightCount || !ids || count < 3 || count > 321
        || voice < 0 || voice >= kVoices || !std::isfinite(speed)
        || speed < 0.6f || speed > 1.8f
        || std::any_of(ids, ids + count, [](int id) { return id < 1 || id >= kSymbols; }))
        return 0;
    return render(predict(weights, ids, count, voice, speed));
}

extern "C" const float* mg_audio() { return audio.data(); }

extern "C" const float* mg_plan(const float* weights, int weight_count, const int32_t* ids,
                                 int count, int voice) {
    if (!weights || weight_count != kWeightCount || !ids || count < 3 || count > 321
        || voice < 0 || voice >= kVoices
        || std::any_of(ids, ids+count, [](int id) {return id < 1 || id >= kSymbols;}))
        return nullptr;
    predict(weights,ids,count,voice,1.0f);
    return prosody.data();
}
