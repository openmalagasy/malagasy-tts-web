import * as ort from "./ort.wasm.min.mjs";

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL("./", import.meta.url).href;
let session;

// Meta's VitsTokenizer uses the padding ID (0) between characters.
export const vocab = new Map(Array.from("a|niyortmehskfzdl'vpbj-gàỳôòì ", (c, i) => [c, i]));
vocab.delete("|");
vocab.set("<blank>", 0);

export async function speak(ids, speed) {
  session ??= ort.InferenceSession.create(new URL("./mms-mlg.onnx", import.meta.url).href,
    {executionProviders: ["wasm"]}).catch(error => {
      session = undefined;
      throw error;
    });
  const model = await session;
  const dims = [1, ids.length];
  const {waveform} = await model.run({
    input_ids: new ort.Tensor("int64", BigInt64Array.from(ids, BigInt), dims),
    attention_mask: new ort.Tensor("int64", new BigInt64Array(ids.length).fill(1n), dims),
    length_scale: new ort.Tensor("float32", Float32Array.of(1 / speed), []),
  }, ["waveform"]);
  if (!waveform.data.length || !waveform.data.every(Number.isFinite)) throw Error("Invalid MMS audio");
  return waveform.data;
}
