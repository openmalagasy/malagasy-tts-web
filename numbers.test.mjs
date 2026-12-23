import assert from "node:assert/strict";
import {expandMalagasy as read} from "./numbers.mjs";

for (const [input, expected] of [
  ["0", "aotra"], ["1", "iray"], ["11", "iraika ambin'ny folo"],
  ["21", "iraika amby roapolo"], ["101", "iraika amby zato"],
  ["1978", "valo amby fitopolo sy sivinjato sy arivo"],
  ["2026", "enina amby roapolo sy roa arivo"],
  ["1,000", "iray faingo aotra aotra aotra"], ["1,234", "iray faingo roa telo efatra"],
  ["1.000", "arivo"], ["10 000", "alina"], ["100000", "hetsy"],
  ["1.000.000", "tapitrisa"], ["1 000 000 000", "miliara"],
  ["1000000000000", "arivo miliara"], ["10000000000000", "alina miliara"],
  ["100000000000000", "hetsy miliara"], ["1000000000000000", "tapitrisa miliara"],
  ["9.999.999.999.999", "sivy amby sivifolo sy sivinjato sy sivy arivo sy sivy alina sy sivy hetsy sy sivy amby sivifolo sy sivinjato tapitrisa sy sivy amby sivifolo sy sivinjato miliara sy sivy arivo miliara"],
  ["1,12345", "iray faingo iray roa telo efatra dimy"],
  ["0,123", "aotra faingo iray roa telo"], ["12,05%", "roa ambin'ny folo faingo aotra dimy isan-jato"],
  ["1 234,50", "efatra amby telopolo sy roanjato sy arivo faingo dimy aotra"],
  ["1.000,05", "arivo faingo aotra dimy"],
  ["1.234,567", "efatra amby telopolo sy roanjato sy arivo faingo dimy enina fito"],
  ["1000.", "arivo ."],
  ["@#~$£€ euro", "arobazy diezy tilda dôlara livra eorô eorô"],
  ["eoropa eurovision", "eoropa eurovision"],
]) assert.equal(read(input), expected, input);

for (const sep of [" ", "."]) {
  assert.equal(read(["9","999","999","999","999"].join(sep)), read("9999999999999"));
}

for (let i = 0; i < 1000; i++) {
  const words = read(String(i));
  assert.ok(words && !/undefined|\d/.test(words));
}
