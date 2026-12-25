const form = document.querySelector("form");
const button = form.querySelector("button");
const status = document.querySelector("#status");
const result = document.querySelector("#result");
const player = result.querySelector("audio");
const download = document.querySelector("#download");
let worker;
let audioUrl;
const backend = document.querySelector("#backend");
function updateEngine() {
  const mms = backend.value === "mms";
  document.querySelector("#voice").parentElement.hidden = mms;
  document.querySelector("#mms-info").hidden = !mms;
  document.querySelector("#dual-info").hidden = backend.value !== "dual";
}
backend.addEventListener("change", updateEngine);
updateEngine();

function failed(message) {
  status.textContent = message;
  button.disabled = false;
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  button.disabled = true;
  status.textContent = "Eo am-pamokarana ny feo…";
  player.pause();

  if (!worker) {
    try {
      worker = new Worker(new URL("./synthesize.mjs?v=dual1", import.meta.url), { type: "module" });
    } catch {
      failed("Tsy afaka mampiasa WebAssembly ity mpitety tranonkala ity.");
      return;
    }
    worker.onerror = () => {
      worker.terminate();
      worker = undefined;
      failed("Tsy afaka nampiditra ny milina famokarana feo.");
    };
    worker.onmessage = ({ data }) => {
      if (data.progress) {
        status.textContent = data.progress;
        return;
      }
      if (data.error) {
        failed(data.error);
        return;
      }
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      audioUrl = URL.createObjectURL(new Blob([data.wav], { type: "audio/wav" }));
      player.src = audioUrl;
      download.href = audioUrl;
      download.download = data.backend === "dual" ? `malagasy-1m-${data.voice}.wav` :
        data.backend === "mms" ? "mms-tts-mlg.wav" : "feo-malagasy.wav";
      result.hidden = false;
      document.querySelector("#model").textContent = data.backend==="mms" ?
        "Meta MMS · mms-tts-mlg · 16 kHz · WebAssembly" : data.backend==="hybrid" ?
        "Hybrid · Neural prosody + formant synthesis" : data.backend==="mbrola" ?
        `MBROLA · ${data.voice==="female"?"PL1":"CZ2"} · WebAssembly` :
        `${data.parameters.toLocaleString("en")} parameters · epoch ${data.epoch} · WebAssembly`;
      status.textContent = `Vita: ${data.seconds.toFixed(1)} s.`;
      button.disabled = false;
      player.play().catch(() => {});
    };
  }
  worker.postMessage({
    backend: document.querySelector("#backend").value,
    text: document.querySelector("#text").value,
    voice: document.querySelector("#voice").value,
    speed: Number(document.querySelector("#speed").value),
  });
});
