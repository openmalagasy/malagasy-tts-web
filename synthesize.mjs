import createEngine from "./engine.mjs";
import {plan,synthesize} from "./phones.mjs?v=hybrid";
import {hybrid} from "./hybrid.mjs";
import {expandMalagasy} from "./numbers.mjs?v=decimal-comma";

const assets = new URL("./", import.meta.url);
const decimal = /\p{Decimal_Number}/u;
const engines = new Map();

async function fetchAsset(name) {
  const response = await fetch(new URL(name, assets));
  if (!response.ok) throw new Error(`Could not load ${name}: ${response.status}`);
  return response;
}

async function loadEngine(dual) {
  const prefix = dual ? "dual/" : "";
  const create = dual ? (await import("./dual/engine.mjs")).default : createEngine;
  const [engine, metadata, weights] = await Promise.all([
    create({ locateFile: (name) => new URL(prefix + name, assets).href }),
    fetchAsset(prefix + "model.json").then((response) => response.json()),
    fetchAsset(prefix + "weights.bin").then((response) => response.arrayBuffer()),
  ]);
  if (metadata.parameters !== (dual ? 1000000 : 109605) ||
      weights.byteLength !== (metadata.parameters + 102) * 4)
    throw new Error("Invalid model file");
  const pointer = engine._malloc(weights.byteLength);
  if (!pointer) throw new Error("Out of WebAssembly memory");
  engine.HEAPU8.set(new Uint8Array(weights), pointer);
  return {
    engine, metadata, pointer, weightCount: weights.byteLength / 4,
    vocab: new Map(metadata.symbols.map((symbol, index) => [symbol, index])),
  };
}

function decimalValue(char) {
  let code = char.codePointAt(0);
  let value = 0;
  while (decimal.test(String.fromCodePoint(--code))) value++;
  return value % 10;
}

function normalize(text, model) {
  const cleaned = expandMalagasy(text.toLowerCase().normalize("NFKC")
    .replace(/[’ʼ]/gu, "'").replace(/\p{Decimal_Number}/gu, decimalValue));
  return Array.from(cleaned, (char) => {
    if (model.vocab.has(char)) return char;
    return char.normalize("NFKD").replace(/\p{Mark}/gu, "");
  }).join("").trim().replace(/\s+/gu, " ");
}

function* phrases(text) {
  for (const sentence of text.match(/[^.!?]+[.!?]*/gu) ?? []) {
    let line = "";
    for (let word of sentence.trim().split(/\s+/u)) {
      if (line && line.length + word.length + 1 > 160) {
        yield [line, false];
        line = "";
      }
      while (word.length > 160) {
        yield [word.slice(0, 160), false];
        word = word.slice(160);
      }
      line = line ? `${line} ${word}` : word;
    }
    if (line) yield [line, true];
  }
}

function encode(phrase, vocab) {
  const text = Array.from(phrase, (char) => vocab.has(char) ? char : " ")
    .join("").trim().replace(/\s+/gu, " ");
  if (!/\p{Letter}/u.test(text)) return null;
  const blank = vocab.get("<blank>");
  const tokens = [blank];
  for (const char of text) tokens.push(vocab.get(char), blank);
  return Int32Array.from(tokens);
}

function toWav(chunks, rate) {
  const samples = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const wav = new ArrayBuffer(44 + samples * 2);
  const view = new DataView(wav);
  const tag = (offset, text) => Array.from(text, (char, index) =>
    view.setUint8(offset + index, char.charCodeAt(0)));
  tag(0, "RIFF");
  view.setUint32(4, wav.byteLength - 8, true);
  tag(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, samples * 2, true);
  let offset = 44;
  for (const chunk of chunks) {
    for (const sample of chunk) {
      view.setInt16(offset, Math.round(Math.max(-1, Math.min(1, sample)) * 32767), true);
      offset += 2;
    }
  }
  return { wav, seconds: samples / rate };
}

async function render({ text, voice, speed, backend }) {
  if (typeof text !== "string" || text.length > 1200 || !Number.isFinite(speed)
      || speed < 0.6 || speed > 1.8) throw new Error("Lahatsoratra na hafainganam-piteny tsy mety.");
  if (backend === "mms") {
    const chunks = [];
    try {
      const mms = await import("./mms.mjs");
      let pause = 0;
      const parts = [...phrases(normalize(text, mms))];
      for (const [index, [phrase, end]] of parts.entries()) {
        const ids = encode(phrase, mms.vocab);
        if (!ids) continue;
        self.postMessage({ progress: `MMS · Andian-teny ${index + 1}/${parts.length} · Mety haharitra minitra vitsivitsy.` });
        if (pause) chunks.push(new Float32Array(pause));
        chunks.push(await mms.speak(ids, speed));
        pause = end ? 4000 : 1280;
      }
    } catch (error) {
      console.error(error);
      throw Error("Tsy afaka namokatra feo tamin’ny MMS. Andramo indray.");
    }
    if (!chunks.length) throw Error("Ampidiro ny lahatsoratra amin’ny teny malagasy.");
    return {...toWav(chunks, 16000), backend};
  }
  const dual = backend === "dual";
  if (!engines.has(dual)) engines.set(dual, loadEngine(dual).catch((error) => {
    engines.delete(dual);
    console.error(error);
    throw new Error("Tsy afaka nampiditra ny milina famokarana feo.");
  }));
  const model = await engines.get(dual);
  const { engine, metadata, pointer, weightCount, vocab } = model;
  const voiceId = metadata.voices.indexOf(voice);
  if (voiceId < 0) throw new Error("Tsy fantatra ilay feo.");
  const chunks = [];
  const phones = [];
  let gap = 0;
  const usePhones = backend === "mbrola" || backend === "hybrid";
  const spelling = usePhones ? text.replace(/n̈/giu,"ŋ") : text;
  for (const [phrase, sentenceEnd] of phrases(normalize(spelling, model))) {
    const line=phrase.replace(/[^abdefghijklmnoprstvyzàìòôỳŋ',;: -]/gu,"-");
    const ids = encode(usePhones?line.replace(/[,;:]/g,"-").replaceAll("ŋ","n"):phrase, vocab);
    if (!ids) continue;
    const input = engine._malloc(ids.byteLength);
    if (!input) throw new Error("Tsy ampy ny fitadidiana.");
    try {
      engine.HEAP32.set(ids, input / 4);
      if(usePhones){
        const offset=engine._mg_plan(pointer,weightCount,input,ids.length,voiceId)/4;
        if(!offset)throw Error("Invalid timing");
        const rows=plan(line,engine.HEAPF32.slice(offset,offset+2*ids.length),voice==="female",backend==="hybrid");
        if(rows.length){
          if(phones.length)phones.push({p:"_",ms:gap*1000,f:150,end:150});
          phones.push(...rows);
          gap=sentenceEnd?.18:.055;
        }
        continue;
      }
      const samples = engine._mg_render(pointer, weightCount, input, ids.length, voiceId, speed);
      if (!samples) throw new Error("Tsy afaka namokatra feo.");
      if (chunks.length) chunks.push(new Float32Array(Math.floor(metadata.sampleRate * gap / speed)));
      const offset = engine._mg_audio() / 4;
      chunks.push(engine.HEAPF32.slice(offset, offset + samples));
      gap = sentenceEnd ? 0.18 : 0.05;
    } finally {
      engine._free(input);
    }
  }
  if(phones.length){
    if (backend === "hybrid") {
      const samples = hybrid(phones, voice, speed, metadata.sampleRate);
      return {...toWav([samples], metadata.sampleRate), backend, voice};
    }
    const wav=await synthesize(phones,voice,speed);
    return {wav,seconds:(wav.byteLength-44)/new DataView(wav).getUint32(28,true),backend,voice};
  }
  if (!chunks.length) throw new Error("Ampidiro ny lahatsoratra amin’ny teny malagasy.");
  return { ...toWav(chunks, metadata.sampleRate), backend, voice, epoch: metadata.epoch, parameters: metadata.parameters };
}

self.onmessage = async ({ data }) => {
  try {
    const result = await render(data);
    self.postMessage(result, [result.wav]);
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
