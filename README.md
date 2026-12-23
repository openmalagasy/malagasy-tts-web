# Feo Malagasy

[Open the browser demo](https://openmalagasy.github.io/malagasy-tts-web/).
Enter Malagasy text, choose **Neural**, **MBROLA** or **Hybrid**, select a voice
and speed, then press **Vakio**. Play the result or download a WAV.
Synthesis runs locally in a WebAssembly worker. No text is uploaded.

The neural engine uses the 109,605-parameter model and WORLD.
The experimental MBROLA engine uses neural timing and pitch with
Malagasy pronunciation rules and PL1 (female) or CZ2 (male) diphones.
These approximate some Malagasy sounds. The voices download on demand.

**Hybrid (andrana)** is an experimental neural-parametric voice. It uses
the neural model's durations and pitch with Malagasy stress rules. A
periodic glottal source drives four moving formants, with separate filtered
noise for consonants and stop releases. No diphone download is needed.
The formant values are hand-tuned approximations. Compare the three engines
with the same phrase, for example `Tonga soa eto Madagasikara.`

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

With Emscripten 3.1.74 activated, run `bash build-engine.sh .` (downloads
the pinned WORLD sources) and `bash build-mbrola.sh`. The latter builds
the unmodified [MBROLA](https://github.com/numediart/MBROLA/tree/274dead162f2826dc38c208fba92efeddb724c33)
sources included in `mbrola-source.tar.gz` as a standalone program.

## Credits and terms

- Neural weights adapted from [Meta MMS-TTS Malagasy](https://huggingface.co/facebook/mms-tts-mlg)
  (Pratap et al.), [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).
- [WORLD license](WORLD-LICENSE.txt) and [MBROLA AGPLv3](MBROLA-LICENSE.txt).
- [PL1](PL1-LICENSE.txt) and [CZ2](CZ2-LICENSE.txt) are separate voice
  databases for MBROLA only. Retain the notices when sharing free copies.
  Sale or inclusion in a sold product requires prior permission from the owners.
