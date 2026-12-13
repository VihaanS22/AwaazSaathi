import { toRoman } from "./translit.js";
import { translate, localise } from "./i18n.js";


const LETTER_WORDS = {
  a: "A", ae: "A", ay: "A", b: "B", bi: "B", bee: "B", be: "B", c: "C", si: "C", see: "C", sea: "C", sii: "C",
  d: "D", di: "D", dee: "D", de: "D", e: "E", ee: "E", f: "F", ef: "F", eff: "F", g: "G", jee: "G",
  h: "H", ech: "H", aitch: "H", i: "I", aai: "I", j: "J", jay: "J", k: "K", kay: "K",
  l: "L", el: "L", m: "M", em: "M", n: "N", en: "N", o: "O", p: "P", pi: "P", pee: "P", q: "Q", kyu: "Q",
  r: "R", ar: "R", aar: "R", s: "S", es: "S", ess: "S", t: "T", ti: "T", tee: "T", u: "U", yu: "U",
  v: "V", vi: "V", vee: "V", w: "W", x: "X", eks: "X", y: "Y", vai: "Y", z: "Z", zed: "Z", jed: "Z",
};
const LETTER_RE = `(${Object.keys(LETTER_WORDS).sort((x, y) => y.length - x.length).join("|")})`;
const COUNTER_WORD = "(?:counter|kaunter|kauntar|kaauntar|kauntr|window|khidki|desk|cabin|booth)";
const TOKEN_WORD = "(?:token|tokan|ticket|number|nambar|no)";

// Hindi "ए" means the letter A at an Indian counter ("ए काउंटर"), but in
// English "e" is E. Romanising loses that, so look at the original text.
function letterOf(word, raw) {
  if (!word) return "";
  if ((word === "e" || word === "ee") && /ए/.test(raw)) return "A";
  return LETTER_WORDS[word] || "";
}
function prep(raw) {
  return toRoman(String(raw || "")).toLowerCase()
    .replace(/[-–.,:;!?।]/g, " ")
    .replace(/\b([a-z])(\d{1,4})\b/g, "$1 $2") // "p55" -> "p 55", "b2" -> "b 2"
    .replace(/\s+/g, " ").trim();
}

// Reads a token and a counter from one sentence, in either order:
// "P55 counter B", "token P 55, counter B 2", "counter B4", "काउंटर बी 4",
// "B4 counter", "window 12". Returns { token, counter } (either may be null).
// A counter can be a letter and number ("B2"), a number ("12") or just a
// letter ("B"), which the guide then resolves from the recorded rows.
export function parseTokenAndCounter(raw) {
  const text = prep(raw);
  const out = { token: null, counter: null };
  const cw = text.match(new RegExp(`\\b${COUNTER_WORD}\\b`));
  if (cw) {
    const after = text.slice(cw.index + cw[0].length).trim();
    const before = text.slice(0, cw.index).trim();
    // What follows the word "counter": "B 2", "number 12", "B"
    const m = after.match(new RegExp(`^(?:number |no |nambar |nanbar )?(?:${LETTER_RE}(?: |$))?(\\d{1,3})?\\b`));
    const L = letterOf(m?.[1], raw), N = m?.[2];
    if (L || N) out.counter = `${L}${N ? Number(N) : ""}`;
    // Nothing after it: "B4 counter" / "counter" said last.
    if (!out.counter) {
      const b = before.match(new RegExp(`(?:^| )${LETTER_RE} (\\d{1,3})$`)) || before.match(new RegExp(`(?:^| )()(\\d{1,3})$`));
      if (b) { out.counter = `${letterOf(b[1], raw)}${Number(b[2])}`; return out; }
    }
    // A token said before the counter: "P 55 counter B", "token 105 counter 3"
    const t = before.match(new RegExp(`(?:^| )(?:${TOKEN_WORD} )?(?:${TOKEN_WORD} )?(?:${LETTER_RE} )?(\\d{1,4})$`));
    if (t && out.counter) out.token = `${letterOf(t[1], raw)}${Number(t[2])}`;
  }
  return out;
}

export function parseCounter(raw) {
  return parseTokenAndCounter(raw).counter;
}

// Find the row a counter belongs to: { row, n, k } where k is how many
// counters you pass before it.
export function findCounter(layout, name) {
  if (!layout?.rows || !name) return null;
  const m = String(name).toUpperCase().match(/^([A-Z]?)(\d{1,3})$/);
  if (!m) return null;
  const [, prefix, num] = m;
  const n = Number(num);
  const row = layout.rows.find((r) => (r.prefix || "") === prefix && n >= r.first && n <= r.last);
  return row ? { row, n, k: n - row.first } : null;
}

const ORD_EN = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth"];
const ORD_HI = ["पहले", "दूसरे", "तीसरे", "चौथे", "पाँचवें", "छठे", "सातवें", "आठवें", "नौवें", "दसवें", "ग्यारहवें", "बारहवें"];
const ordinal = (lang, k) => (lang === "hi" ? ORD_HI[k - 1] || `${k}वें` : ORD_EN[k - 1] || `${k}th`);
const opposite = { left: "right", right: "left" };

function words(lang, row, k) {
  const t = (key, vars) => translate(lang, key, vars);
  const div = k === 1 ? localise(row, "divider", lang) : localise(row, "dividers", lang) || localise(row, "divider", lang);
  return { t, div };
}

// The step from the waiting area to counter `name`, in both languages.
export function counterLeg(layout, name) {
  const f = findCounter(layout, name);
  if (!f) return null;
  const { row, k } = f;
  const build = (lang) => {
    const { t, div } = words(lang, row, k);
    const vars = { counter: name, k, partitions: div, ord: ordinal(lang, k) };
    return {
      instruction: `${localise(row, "lead", lang)} ${localise(row, "along", lang)} ${k === 0 ? t("cFirst", vars) : k === 1 ? t("cCount1", vars) : t("cCount", vars)}`,
      arrival_cue: k === 0 ? t("cArrFirst", vars) : t("cArr", vars),
      backup_cue: localise(row, "backup", lang),
      overshoot_warning: k === 0 ? t("cOverFirst", vars) : t("cOver", vars),
      ask_phrase: t("cAsk", vars),
      hazard: localise(row, "hazard", lang),
    };
  };
  return { ...build("en"), hi: build("hi"), counter_leg: name };
}

// The step from counter `name` back to the waiting area.
export function backLeg(layout, name) {
  const f = findCounter(layout, name);
  if (!f) return null;
  const { row, k } = f;
  const build = (lang) => {
    const { t, div } = words(lang, row, k);
    const side = t(`side_${opposite[row.side] || "left"}`);
    const vars = { counter: name, k, partitions: div, side };
    return {
      instruction: `${k === 0 ? t("cBackFirst", vars) : t("cBack", vars)} ${localise(row, "back", lang)}`,
      arrival_cue: localise(row, "hub_cue", lang) || localise(layout, "hub_cue", lang),
      backup_cue: "",
      overshoot_warning: "",
      ask_phrase: t("cAskHub"),
      hazard: "",
    };
  };
  return { ...build("en"), hi: build("hi") };
}

// Tokens with a letter: "Token A105", "token P-105", "टोकन बी 12". Offices
// often run separate series (A for new passports, B for renewals), so the
// letter matters: A105 and B105 are different people.
const TOKEN_LETTERS_OLD = {
  a: "A", ae: "A", ay: "A", e: "A", b: "B", bi: "B", bee: "B", c: "C", si: "C", see: "C",
  d: "D", di: "D", dee: "D", f: "F", ef: "F", g: "G", jee: "G", ji: "G", h: "H", ech: "H",
  k: "K", ke: "K", kay: "K", l: "L", el: "L", m: "M", em: "M", n: "N", en: "N",
  p: "P", pi: "P", pee: "P", r: "R", ar: "R", s: "S", es: "S", t: "T", ti: "T", tee: "T",
};
export function parseToken(raw, plainNumber = null) {
  const text = toRoman(String(raw || "")).toLowerCase().replace(/[-–.,]/g, " ").replace(/\s+/g, " ");
  // "token a 105", "number pee 12", "tokan bi 12"
  // The number itself comes from the caller's number reader when given
  // ("ए एक सौ पाँच" is A + 105, not A + 1); here we only find the letter.
  const num = (d) => String(plainNumber != null ? plainNumber : Number(d));
  let m = text.match(/\b(?:token|tokan|ticket|number|nambar|no)\s*(?:number|nambar|no)?\s*(?:is|hai|ka|:)?\s*([a-z]{1,3})\s*(\d{1,4})\b/);
  if (m && letterOf(m[1], raw)) return `${letterOf(m[1], raw)}${num(m[2])}`;
  // "a105", "p105" written together
  m = text.match(/\b([a-z])(\d{1,4})\b/);
  if (m && letterOf(m[1], raw) && /\b(token|tokan|ticket|number|nambar)\b/.test(text)) return `${letterOf(m[1], raw)}${num(m[2])}`;
  return plainNumber != null ? String(plainNumber) : null;
}
// Split "A105" into { letter: "A", num: 105 }.
export function splitToken(token) {
  const m = String(token || "").toUpperCase().match(/^([A-Z]?)(\d+)$/);
  return m ? { letter: m[1], num: Number(m[2]) } : { letter: "", num: NaN };
}

// What a spoken counter means in this place's layout:
// { counter: "B2" } | { row: "B", example: "B 2" } | { unknown: true }
export function resolveCounter(layout, name) {
  const c = String(name || "").toUpperCase().replace(/\s+/g, "");
  if (!c) return { unknown: true };
  if (!layout?.rows) return { counter: c };
  if (findCounter(layout, c)) return { counter: c };
  if (/^[A-Z]$/.test(c)) {
    const rows = layout.rows.filter((r) => (r.prefix || "") === c);
    if (rows.length === 1 && rows[0].first === rows[0].last) return { counter: `${c}${rows[0].first}` };
    if (rows.length) return { row: c, example: `${c} ${Math.min(rows[0].first + 1, rows[0].last)}` };
  }
  return { unknown: true };
}

// The series letter said right before a number in an announcement:
// "P305", "pee three zero five", "पी तीन सौ पाँच" -> "P".
const NUM_START = "(?:\\d|zero|oh|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|ek|do|teen|chaar|char|paanch|panch|chhah|chhe|saat|aath|nau|das|sau)";
export function letterBeforeNumber(raw) {
  const m = prep(raw).match(new RegExp(`(?:^| )${LETTER_RE} (?=${NUM_START})`));
  return m ? letterOf(m[1], raw) : "";
}
// Letters a speech recogniser often mixes up ("P305" heard as "B305").
const CONFUSABLE = ["BCDEGPTVZ", "MN", "AJK", "FSX", "IY", "QU"];
export function soundsAlike(a, b) {
  return a === b || CONFUSABLE.some((g) => g.includes(a) && g.includes(b));
}
