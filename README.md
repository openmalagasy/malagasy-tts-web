# Feo Malagasy

[Open the browser demo](https://openmalagasy.github.io/malagasy-tts-web/).
Enter Malagasy text, choose **Neural**, **Neural 1M**, **MBROLA**, **Hybrid** or **Meta MMS**, select a voice where available
and speed, then press **Vakio**. Play the result or download a WAV.
Synthesis runs locally in a WebAssembly worker. No text is uploaded.

The neural engine uses the 109,605-parameter model and WORLD.

**Neural 1M (andrana)** is an experimental two-voice WORLD student with
1,000,000 trainable parameters. Its first use loads a separate WebAssembly
engine and 4,000,408 bytes of FP32 weights and normalization values. Training
used synthetic Meta MMS Malagasy prosody and spectral targets plus three
vowel resonance measurements from speech synthesized with MBROLA PL1 and
CZ2. The student runs without loading either teacher or any diphone files.
For noncommercial use only. The original Neural engine remains the default.

On 16 evaluation sentences at 90% speed, CUDA OmniASR CTC 300M v2 measured
14.17% character error for Neural 1M (191/1,348 letters across both voices),
13.72% for the matched MMS-only 1M control and 18.55% for the earlier
600k trajectory model. The same sentences were used for checkpoint selection.
The vowel measurements reduced the normalized vowel loss from 0.250 to
0.113. Listening tests are needed to judge pronunciation and naturalness.

The experimental MBROLA engine uses neural timing and pitch with
Malagasy pronunciation rules and PL1 (female) or CZ2 (male) diphones.
These approximate some Malagasy sounds. The voices download on demand.

**Hybrid (andrana)** is an experimental neural-parametric voice. It uses
the neural model's durations and pitch with Malagasy stress rules. A
periodic glottal source drives four moving formants, with separate filtered
noise for consonants and stop releases. No diphone download is needed.
The formant values are hand-tuned approximations. Compare the engines
with the same phrase, for example `Tonga soa eto Madagasikara.`

**Meta MMS** is a single-voice, 16 kHz reference. It downloads about 69 MB
on first use (model and ONNX Runtime Web). Try a short sentence first;
CPU synthesis can take minutes. The speed control adjusts predicted phoneme
durations. Use the same text and speed for comparison. Noncommercial use only.

All engines read Malagasy cardinals through `tapitrisa miliara`, plus `%`,
`@`, `#`, `~`, `$`, `£`, `€` and `euro`. For example, `1,12345` becomes
*iray faingo iray roa telo efatra dimy*. A comma always marks decimals,
even in `1,234`. Write thousands as `1234`, `1 234` or `1.234`.
Leading zeros are read individually.
Run `node numbers.test.mjs` to check the readings.

## Run locally

Clone the repository and run `python3 -m http.server 8000 --bind 127.0.0.1`
in its root. Open http://127.0.0.1:8000/ in a modern browser with WebAssembly
SIMD and module worker support. All runtime assets are included.

## Rebuild

For MMS, install `onnx==1.17.0` and NumPy, download the
[pinned ONNX export by elloza](https://huggingface.co/elloza/mms-tts-mlg-onnx/resolve/d7a0998aec609849544bbd5813db358948f5b0f0/onnx/model.onnx)
and run `python3 build-mms.py model.onnx`. This stores large weights in
FP16 and exposes duration scaling. The three `ort*` runtime files come
from the `dist` directory of `onnxruntime-web@1.22.0`.

With Emscripten 3.1.74 activated, run `bash build-engine.sh .` (downloads
the pinned WORLD sources), `bash build-engine.sh dual --dual` for the
1M runtime and `bash build-mbrola.sh`. The latter builds
the unmodified [MBROLA](https://github.com/numediart/MBROLA/tree/274dead162f2826dc38c208fba92efeddb724c33)
sources included in `mbrola-source.tar.gz` as a standalone program.

## Credits and terms

- Meta MMS-TTS Malagasy (Pratap et al.), [original](https://huggingface.co/facebook/mms-tts-mlg),
  [ONNX conversion](https://huggingface.co/elloza/mms-tts-mlg-onnx), modified as described above,
  [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).
- [ONNX Runtime license](ORT-LICENSE.txt) and [third-party notices](ORT-NOTICES.txt).

- Neural weights adapted from [Meta MMS-TTS Malagasy](https://huggingface.co/facebook/mms-tts-mlg)
  (Pratap et al.), [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).
- [WORLD license](WORLD-LICENSE.txt) and [MBROLA AGPLv3](MBROLA-LICENSE.txt).
- [PL1](PL1-LICENSE.txt) and [CZ2](CZ2-LICENSE.txt) are separate voice
  databases for MBROLA only. Retain the notices when sharing free copies.
  Sale or inclusion in a sold product requires prior permission from the owners.
