import assert from "node:assert/strict";
import {plan} from "./phones.mjs";
import {hybrid} from "./hybrid.mjs";

const line = "ny olona vao tsara, iray tanàna trano andro fika teny malagasy";
const timing = Array.from({length: 4 * line.length + 2}, (_, i) => i % 2 ? 145 : 37);
const rows = plan(line, timing, false, true);
for (const p of ["n'", "ə", "ɑ", "æ", "tS", "dZ", "j", "_"])
  assert.ok(rows.some(row => row.p === p), p);
const audio = hybrid(rows, "male", 1);
assert.ok(audio.every(x => Number.isFinite(x) && Math.abs(x) < 1));
const rms = Math.sqrt(audio.reduce((sum, x) => sum + x*x, 0) / audio.length);
assert.ok(rms > .06 && rms < .10);
assert.deepEqual(audio, hybrid(rows, "male", 1));
assert.notDeepEqual(audio, hybrid(rows, "female", 1));
assert.ok(hybrid(rows, "male", .8).length > audio.length);
assert.ok(hybrid(rows, "male", 1.2).length < audio.length);
assert.notDeepEqual(audio, hybrid(rows.map(r => ({...r, f: 210, end: 220})), "male", 1));
