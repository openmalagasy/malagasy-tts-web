// Malagasy cardinals run from the smallest nonzero place to the largest.
const digits = "aotra iray roa telo efatra dimy enina fito valo sivy".split(" ");
const tens = ["", "folo", "roapolo", "telopolo", "efapolo", "dimampolo",
  "enimpolo", "fitopolo", "valopolo", "sivifolo"];
const hundreds = ["", "zato", "roanjato", "telonjato", "efajato", "dimanjato",
  "eninjato", "fitonjato", "valonjato", "sivinjato"];
const places = [
  [3, ""], [1, "arivo"], [1, "alina"], [1, "hetsy"], [3, "tapitrisa"],
  [3, "miliara"], [1, "arivo miliara"], [1, "alina miliara"],
  [1, "hetsy miliara"], [3, "tapitrisa miliara"],
];
const symbols = {
  "%": "isan-jato", "@": "arobazy", "#": "diezy", "~": "tilda",
  "$": "dôlara", "£": "livra", "€": "eorô", euro: "eorô",
};

function small(n, compound) {
  const u = n % 10, t = Math.floor(n / 10) % 10, h = Math.floor(n / 100);
  let words = u === 1 && (compound || n > 1) ? "iraika" : u ? digits[u] : "";
  if (t) {
    if (u) words += t === 1 ? " ambin'ny " : " amby ";
    words += tens[t];
  }
  if (h) {
    if (words) words += h === 1 ? " amby " : " sy ";
    words += hundreds[h];
  }
  return words;
}

const spell = s => Array.from(s, c => digits[Number(c)]).join(" ");

function cardinal(s) {
  // Slice strings to keep every digit exact above Number.MAX_SAFE_INTEGER.
  if (s === "0" || s.startsWith("0") || s.length > 18) return spell(s);
  const parts = [];
  for (const [width, scale] of places) {
    if (!s) break;
    const n = Number(s.slice(-width));
    s = s.slice(0, -width);
    if (!n) continue;
    if (!scale) parts.push(small(n, !!s));
    else parts.push(n === 1 ? scale : `${small(n, false)} ${scale}`);
  }
  return parts.join(" sy ");
}

function number(token) {
  // A comma before a complete thousands group is ambiguous. A leading
  // zero or an explicit decimal point can force the fractional reading.
  const grouped = /^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?$/.test(token);
  const value = grouped ? token.replaceAll(",", "") : token.replaceAll(" ", "");
  const [whole, fraction] = value.split(/[,.]/);
  return cardinal(whole) + (fraction ? " faingo " + spell(fraction) : "");
}

const tokens = /[1-9]\d{0,2}(?:,\d{3})+(?!\d)(?:\.\d+)?|[1-9]\d{0,2}(?: \d{3})+(?!\d)(?:[,.]\d+)?|\d+(?:[,.]\d+)?|[%@#~$£€]|(?<!\p{L})euro(?!\p{L})/gu;

export function expandMalagasy(text) {
  return text.replace(tokens, token => ` ${symbols[token] ?? number(token)} `)
    .trim().replace(/\s+/gu, " ");
}
