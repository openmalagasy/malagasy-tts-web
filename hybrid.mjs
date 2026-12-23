// Parallel formant synthesizer. Targets: F1–F3 (Hz), voice amplitude,
// turbulence amplitude, noise center and bandwidth (Hz).
const targets = {
  a: [780, 1250, 2620, 1],
  "ɑ": [740, 1050, 2490, 1],
  "æ": [690, 1730, 2650, .94],
  "ə": [475, 1460, 2530, .57],
  e: [460, 2060, 2730, .86],
  i: [290, 2300, 3050, .81],
  I: [390, 1950, 2700, .68],
  o: [470, 890, 2450, .90],
  u: [325, 790, 2230, .79],
  w: [270, 680, 2190, .52],
  j: [255, 2420, 3140, .55],
  m: [255, 1040, 2190, .54],
  n: [265, 1720, 2580, .55],
  "n'": [280, 2150, 2840, .55],
  N: [275, 1640, 2130, .51],
  l: [365, 1190, 2740, .67],
  r: [410, 1450, 2120, .73],
  f: [340, 1150, 2470, 0, .34, 4000, 3400],
  v: [330, 1120, 2460, .46, .22, 3800, 2900],
  s: [340, 1780, 2640, 0, .53, 5650, 2000],
  z: [340, 1730, 2600, .43, .39, 5250, 2000],
  p: [260, 850, 2370, 0, .51, 1600, 2000],
  b: [260, 850, 2370, .29, .33, 1550, 1900],
  t: [270, 1770, 2690, 0, .68, 4650, 2900],
  d: [270, 1740, 2670, .30, .44, 4150, 2500],
  k: [270, 1850, 2150, 0, .71, 2200, 1150],
  g: [270, 1810, 2150, .30, .46, 2060, 1250],
  ts: [310, 1780, 2650, 0, .56, 5450, 2100],
  tS: [350, 1380, 1880, 0, .52, 2830, 1500],
  dZ: [350, 1360, 1840, .42, .34, 2670, 1400],
  _: [450, 1450, 2600, 0],
};

const tau = 2 * Math.PI;
const mix = (x, y, t) => x + (y - x) * t;
const ramp = x => Math.min(1, Math.max(0, x));

// Two-pole bandpass with a zero at DC and Nyquist.
class Resonator {
  x1 = 0; x2 = 0; y1 = 0; y2 = 0;
  tune(hz, width, rate) {
    const r = Math.exp(-Math.PI * width / rate);
    this.a = 2 * r * Math.cos(tau * hz / rate);
    this.b = r * r;
    this.gain = (1 - this.b) / 2;
  }
  sample(x) {
    const y = this.gain * (x - this.x2) + this.a * this.y1 - this.b * this.y2;
    this.x2 = this.x1; this.x1 = x;
    this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

export function hybrid(rows, voice, speed, rate = 16000) {
  const scale = voice === "female" ? 1.12 : 1;
  // Give short glides and releases time to emerge from the formant transition.
  const lengths = rows.map(r => {
    const ms = r.p === "_" ? r.ms : r.ms + Math.min(12, r.ms * .25);
    return Math.round(ms * rate / (1000 * speed));
  });
  const audio = new Float32Array(lengths.reduce((a,b) => a+b, Math.round(.12 * rate)));
  const filters = Array.from({length: 4}, () => new Resonator());
  const noise = new Resonator();
  const widths = [80, 105, 150, 240];
  const gains = [1, .61, .38, .16];
  let seed = 391, phase = 0, carry = 0, glottis = 0, pitch = rows[0].f;
  let pos = Math.round(.03 * rate), peak = .001;
  const centers = [...targets._.slice(0, 3), 3650];
  const glide = 1 - Math.exp(-1 / (.009 * rate));
  const pitchGlide = 1 - Math.exp(-1 / (.018 * rate));
  for (const [index, row] of rows.entries()) {
    const {p, f, end} = row;
    const target = targets[p];
    if (!target) throw Error(`Unknown hybrid phone: ${p}`);
    const [, , , voiced, hiss = 0, center = 3500, width = 2000] = target;
    const nasal = ["n", "m", "N", "n'"].includes(p);
    const stop = /^[pbtdkg]$/.test(p);
    const affricate = ["ts", "tS", "dZ"].includes(p);
    const count = lengths[index];
    const releaseTime = Math.max(count / rate - .023, .51 * count / rate);
    const previousVoice = targets[rows[index - 1]?.p]?.[3] || 0;
    const nextVoice = targets[rows[index + 1]?.p]?.[3] || 0;
    noise.tune(center, width, rate);
    for (let i = 0; i < count; i++, pos++) {
      const t = i / count;
      const seconds = i / rate, remaining = (count - i) / rate;
      const edge = ramp(Math.min(seconds, remaining) / .004);
      pitch += pitchGlide * (mix(f, end, t) - pitch);
      const hz = pitch * (1 + .004 * Math.sin(tau * 5.2 * pos / rate));
      // Fractional impulse timing keeps high harmonics stable as F0 changes.
      phase += hz / rate;
      let pulse = carry;
      carry = 0;
      if (phase >= 1) {
        phase -= 1;
        const strength = Math.sqrt(rate / hz);
        pulse += strength * phase * rate / hz;
        carry = strength - pulse;
      }
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const white = seed / 2147483648 - 1;
      glottis = .67 * glottis + .33 * (pulse + .085 * white);
      let level = voiced * edge;
      if (voiced && previousVoice && seconds < .004)
        level = mix((voiced + previousVoice) / 2, voiced, edge);
      if (voiced && nextVoice && remaining < .004)
        level = mix((voiced + nextVoice) / 2, voiced, edge);
      if (p === "r") {
        const contacts = row.ms > 50 ? 3 : 1;
        level *= .12 + .88 * Math.abs(Math.cos(Math.PI * contacts * t));
      }
      let turbulence = hiss;
      if (stop) {
        const release = seconds - releaseTime;
        turbulence *= release < 0 ? 0 : Math.exp(-release / .010);
      }
      if (affricate) turbulence *= ramp((t - .33) * 18);
      let sample = 0;
      for (let j = 0; j < filters.length; j++) {
        const frequency = j === 3 ? target[2] + 1000 : target[j];
        centers[j] += glide * (frequency - centers[j]);
        if (!(i % 8)) filters[j].tune(centers[j] * scale, widths[j], rate);
        const gain = nasal && j > 0 ? .25 : 1;
        sample += filters[j].sample(glottis * level * gain) * gains[j];
      }
      sample += noise.sample(white * turbulence * edge) * .63;
      if (index === rows.length - 1) sample *= ramp(remaining / .008);
      audio[pos] = sample;
      peak = Math.max(peak, Math.abs(sample));
    }
  }
  const rms = Math.sqrt(audio.reduce((sum, x) => sum + x*x, 0) / audio.length);
  const volume = Math.min(.09 / Math.max(rms, .001), .92 / peak);
  for (let i = 0; i < audio.length; i++) audio[i] *= volume;
  return audio;
}
