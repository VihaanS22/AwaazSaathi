import { toRoman } from "./translit.js";
import { parseTokenAndCounter, parseToken } from "./counter.js";

// Reply engine, layer 1: an offline keyword matcher for what people actually say.


export const ACTIONS = [
  "lang_hi", "lang_en", "next", "yes", "no", "notyet", "repeat", "back", "overshoot", "slower", "faster",
  "pause", "resume", "lost", "help", "call", "ask", "return", "question",
  "token", "heard", "destination", "start", "problem", "battery", "gonow", "unclear", "offtopic",
];

const UNITS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const TEENS = { ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const NUMBER_WORDS = { ...UNITS, ...TEENS, ...TENS };

function runToNumber(run) {
  const words = run.filter((w) => w !== "and");
  // "two four" -> 24 (digits read one by one, as announcements often do)
  if (words.length > 1 && words.every((w) => w in UNITS)) {
    return parseInt(words.map((w) => UNITS[w]).join(""), 10);
  }
  let total = 0;
  for (const w of words) {
    if (w === "hundred") total = (total || 1) * 100;
    else total += NUMBER_WORDS[w] ?? 0;
  }
  return total;
}

// Finds every number in a sentence, written as digits or words.
export function findNumbers(text) {
  text = String(text).replace(/\b([a-z])(\d{1,4})\b/gi, "$1 $2"); // "a105" -> "a 105"
  const t = String(text || "")
    .toLowerCase()
    .replace(/(\d),(\d)/g, "$1$2")
    .replace(/[-]/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const out = [];
  let i = 0;
  while (i < t.length) {
    const w = t[i];
    if (/^\d+$/.test(w)) {
      // "1 sau 5" / "2 hundred 20" (Hindi "एक सौ पाँच" arrives as "1 sau 5")
      let n = parseInt(w, 10);
      if ((t[i + 1] === "sau" || t[i + 1] === "hundred") && n < 10) {
        n *= 100; i += 2;
        if (/^\d+$/.test(t[i] || "") && parseInt(t[i], 10) < 100) { n += parseInt(t[i], 10); i++; }
        out.push(n); continue;
      }
      out.push(n); i++; continue;
    }
    if (w in NUMBER_WORDS) {
      const run = [];
      while (
        i < t.length &&
        (t[i] in NUMBER_WORDS || t[i] === "hundred" ||
          (t[i] === "and" && run.length && t[i + 1] in NUMBER_WORDS))
      ) { run.push(t[i]); i++; }
      out.push(runToNumber(run));
      continue;
    }
    i++;
  }
  return out;
}

export function normalise(text) {
  return toRoman(String(text || ""))
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z0-9'?\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Order matters: earlier rules win. Each rule is [action, regex].
const RULES = [
  ["lang_hi", /\b(hindi mein|hindi me|in hindi|speak hindi|switch to hindi|hindi please|hindi bolo|hindi)\b/],
  ["lang_en", /\b(english mein|english me|in english|speak english|switch to english|english please|english bolo|english)\b/],
  // Someone hurt or unwell: straight to the help question.
  ["help", /\b(i fell|fell down|i have fallen|hurt|injured|bleeding|in pain|dizzy|chakkar|gir gaya|gir gayi|gir gya|chot lag\w*|dard ho)\b/],
  ["battery", /\b(battery|charge khatam|charging khatam|low charge|phone (is )?(about to )?(die|dying|dead|switch\w* off|turn\w* off))\b/],
  // Something blocking the way or not working. Never treated as "reached".
  ["problem", /\b(locked|is closed|are closed|seems closed|it'?s closed|closed now|shut|blocked|in the way|in my way|obstacle|something on the (floor|ground|way|path)|(bag|box|chair|trolley|bucket|cable|wire|bike|scooter) (on|in|lying)|lying (on|in) the|crowd\w*|too many people|wet|slippery|not working|out of order|broken|kharab|band hai|bandh|rasta band|construction|digging|can'?t open|cannot open|won'?t open|doesn'?t open|not opening|khul nahi|stuck)\b/],
  ["lost", /\b(lost|wrong (door|place|way|turn|room|counter)|not the right (door|place|way|room|counter)|isn'?t the right|(don'?t|do not) think (this|it|that)('?s| is) (the )?(right|correct)|galat \w+|wrong \w+ (floor|platform|side|building|gate|door|room|counter|corridor|lift)|on the wrong|at the wrong|in the wrong|kho gaya|kho gayi|kho gai|kho gya|confused|where am i|don'?t know where|dont know where|samajh nahi|samajh nahin|no idea where|bhatak|pata nahi|kuch samajh|raasta nahi mil|rasta nahi mil|raasta nahin mil|rasta nahin mil|raasta bhool|rasta bhool|bhool gaya|bhool gayi|bhool gaye)\b/],
  ["overshoot", /\b(too far|went past|gone past|walked past|passed it|missed it|aage nikal|aage chala gaya|aage chali gayi|overshot|gone ahead)\b/],
  ["slower", /\b(slow|slower|slowly|dheere|dhire|dheeray|aaram se)\b/],
  ["repeat", /\b(repeat|again|phir se|phirse|fir se|dobara|dubara|kya bola|kya kaha|what did you say|say that|pardon|one more time|didn'?t hear|did not hear|didn'?t catch|sunai nahi)\b/],
  ["call", /\b(call|phone|ring)\b/],
  ["help", /\b(help|madad|emergency|sahayata|bachao)\b/],
  ["ask", /^(ask|what should i ask|kya puchu|kya poochu)\b/],
  ["notyet", /\b(not yet|not there|not reached|haven'?t|have not|didn'?t (reach|find|get)|did not (reach|find|get)|can'?t find|cannot find|not found|abhi nahi|abhi nahin|nahi pahunch\w*|nahin pahunch\w*|nahi pahuch\w*|nahi mila|nahin mila|still looking|still walking|almost there|nearly there|i'?m close|i am close|close to it|getting close|kareeb|paas hi|paas hoon|paas hun|paas hu|i'?m near|i am near|not at)\b/],
  ["faster", /\b(faster|speed up|jaldi|quicker)\b/],
  ["pause", /\b(pause|ruko|ruk jao|ruk jaiye|hold on|one minute|ek minute|wait a (minute|second|moment|sec)|stop)\b/],
  ["resume", /\b(resume|continue|chalo|carry on|let'?s go|go on|keep going)\b/],
  ["start", /\b(new trip|start over|main menu|home screen|different place|somewhere else|another place|dusri jagah|doosri jagah|kahin aur|nayi yatra|naya raasta)\b/],
  ["return", /\b(return|way back|wapas|wapsi|vapsi|vaapasee|vaapsi|waapsi|vapasi|way out|back out|take me out|exit|go home|bahar)\b/],
  ["back", /\b(go back|previous|peeche|pichhe|piche|last step|step back|back)\b/],
  ["heard", /\b(my number|that'?s me|thats me|they called|called my|mera number|number aa gaya|my turn|it'?s me|they said my|bulaya|meri baari)\b/],
];

const QUESTION_START = /^(is|are|where|which|how|what|when|why|kya|kahan|kidhar|kitna|kitne|kaun|can you tell|do i|should i|will i|does|is there|any)\b/;
const YES_WORDS = /^(yes|yeah|yep|yup|haan|han|haa|ha|ji|ji haan|haan ji|haanji|correct|that'?s right|sure|theek hai|thik hai|sahi|sahi hai|yes please|absolutely)\b/;
const NO_WORDS = /^(no|nope|nah|nahi|nahin|na|wrong|galat|not right|that'?s wrong)\b/;
const NEXT_WORDS = /\b(reached|reach|i'?m here|im here|i am here|here|done|ho gaya|ho gayi|ho gya|ho gai|pahunch\w*|pahuch\w*|pohoch\w*|aa gaya|aa gayi|aa gya|got it|got the|found|holding|i'?m on|im on|i am on|i'?m at|im at|i am at|i'?m in|im in|sitting|seated|sat down|baith gaya|baith gayi|next|aage|mil gaya|mil gayi|touching|i can feel|i feel|feel the|i can hear|at the top|inside|arrived|ready|okay|ok|alright|all right|go ahead)\b/;
const SOFT_NEXT = /^(okay|ok|alright|all right|hmm|haan|ha)$/;
// How a short "yes" often comes back from the recogniser when the start of the
// word is clipped or the accent is Indian: "Yash", "s", "yah", "yas", "jess".
const MISHEARD_YES = /^(yash|yesh|yas|yass|yah|ya|yaa|yea|yeh|ye|s|es|ess|jess|yess|yes+s|haan haan|ha ha|han han)$/;

const TOKEN_WORDS = /\b(token|number|no|slip|ticket)\b/;

// ctx: { phase, expectNumber, routes }
// "Take me to my counter now": the desk sent them straight there, no waiting.
const GO_NOW = /\b(take me to (my|the) counter( now)?|go to (my|the) counter now|(go|going) (straight|directly) to (the |my )?counter|no need to wait|don'?t (need|have) to wait|told me to go (straight|directly|now)|seedha counter|sidha counter|abhi counter|counter (pe|par) le chalo|counter (pe|par) chalo|intezaar nahi karna)\b|सीधे काउंटर|काउंटर पर ले चलो|इंतज़ार नहीं करना/;

// Replies that must win even when a counter is named ("counter A4 is closed").
const KEEP_WITH_COUNTER = new Set(["problem", "lost", "help", "call", "battery", "question", "heard", "notyet", "pause", "lang_hi", "lang_en"]);

export function parseIntent(raw, ctx = {}) {
  const r = parseIntentCore(raw, ctx);
  const tc = parseTokenAndCounter(raw);
  const counter = tc.counter;
  if (GO_NOW.test(normalise(raw)) || GO_NOW.test(String(raw))) return { action: "gonow", confidence: 0.9, counter: counter || undefined, text: r.text };
  if (!counter) return r;
  // Picking a place and naming the counter in one go: keep both.
  if (ctx.phase === "choose" || ctx.phase === "confirmRoute") return { ...r, counter };
  if (KEEP_WITH_COUNTER.has(r.action)) return { ...r, counter, ...(tc.token ? { token_number: tc.token } : {}) };
  // "P55 counter B": the counter, plus the token if they said it too.
  return { action: "counter", confidence: 0.9, counter, ...(tc.token ? { token_number: tc.token } : {}), text: r.text };
}

const BEGIN = /^(?:(?:ok|okay|haan|han|yes|ji|theek hai)\s+)?(start|begin|shuru|shuroo|chalo|chaliye|chalein|let'?s go|go ahead)(?:\s+(?:karo|kijiye|keejie|kariye|kijie|please|it|now))?$/;

function parseIntentCore(raw, ctx = {}) {
  const text = normalise(raw);
  const result = (action, confidence, extra = {}) => ({ action, confidence, text: raw, ...extra });
  if (!text) return result("unclear", 0);
  // Right after "Say 'yes, start' to begin", a plain "start" / "shuru karo" means yes.
  if (ctx.phase === "confirmRoute" && BEGIN.test(text.trim().replace(/[.!]$/, ""))) return result("yes", 0.9);

  const words = text.replace(/\?/g, "").split(" ").filter(Boolean);
  const hasQuestionMark = text.includes("?");

  // Picking a destination at the start of a trip
  if ((ctx.phase === "choose" || ctx.phase === "arrived") && Array.isArray(ctx.routes)) {
    let best = null;
    for (const r of ctx.routes) {
      for (const k of r.keywords || []) {
        if (new RegExp(`\\b${k}\\b`).test(text)) {
          if (!best || k.length > best.k.length) best = { r, k };
        }
      }
    }
    if (best) return result("destination", 0.9, { routeId: best.r.id });
  }

  for (const [action, re] of RULES) {
    if (re.test(text)) {
      // "can you call it a step?" style edge cases are rare; questions about
      // the route itself still go to the question handler below.
      if (action === "call" && QUESTION_START.test(text)) break;
      return result(action, 0.9);
    }
  }

  // Token numbers: "got token 24", "my number is twenty four", or a bare
  // number when we are expecting one.
  const nums = findNumbers(text);
  if (nums.length && (TOKEN_WORDS.test(text) || ctx.expectNumber)) {
    // Keep a series letter if one was said ("token A105").
    return result("token", 0.9, { token_number: parseToken(raw, nums[nums.length - 1]) });
  }

  if (hasQuestionMark || QUESTION_START.test(text) || /\b(kahan|kidhar|kaun sa|kaunsa|left or right|which side)\b/.test(text) || /\b(hai|hain) kya$/.test(text)) {
    return result("question", 0.85);
  }

  // "I'm at the bench but there's no armrest": the "but" means something
  // isn't as described, so we never advance on it without checking.
  const hedged = /\b(but|lekin|magar|though|except|shayad|maybe|perhaps|probably|i think|i guess|lagta hai|lagta|not sure|pakka nahi|pata nahi kya)\b/.test(text);

  if (YES_WORDS.test(text) && words.length <= 4) {
    // "haan pahunch gaya" is a yes AND a clear "I've reached".
    const rest = text.replace(YES_WORDS, "").trim();
    if (rest && NEXT_WORDS.test(rest)) return result("next", hedged ? 0.6 : 0.9, hedged ? { hedged } : {});
    return result("yes", hedged ? 0.6 : 0.9, hedged ? { hedged } : {});
  }
  if (NO_WORDS.test(text) && words.length <= 4) return result("no", 0.9);
  const bare = text.replace(/\?/g, "").trim();
  // A lone "s" could be noise, so it gets a confirmation question instead.
  if (MISHEARD_YES.test(bare)) return result("yes", /^(s|es|ess)$/.test(bare) ? 0.65 : 0.75);

  if (NEXT_WORDS.test(text)) {
    // A lone "okay" might just be an acknowledgement, so it's less certain.
    return result("next", hedged ? 0.6 : SOFT_NEXT.test(text) ? 0.75 : 0.9, hedged ? { hedged } : {});
  }

  if (words.length <= 3) return result("unclear", 0.3);
  return result("offtopic", 0.3);
}

// Try every alternative the speech recogniser offers and keep the first one
// we understand. This helps with accents: "reached" heard as "reach it" etc.
export function parseAlternatives(alternatives, ctx = {}) {
  let first = null;
  for (const alt of alternatives) {
    const r = parseIntent(alt.transcript ?? alt, ctx);
    r.speechConfidence = typeof alt.confidence === "number" ? alt.confidence : null;
    if (!first) first = r;
    if (r.action !== "unclear" && r.action !== "offtopic") return r;
  }
  return first || parseIntent("", ctx);
}

const STOP = new Set(("a an the is are am i me my it its this that there here to of on in at for with and or " +
  "do does did can could will would should you your be been was were what where which how when " +
  "kya hai hain mera meri tell please side way").split(" "));

function contentWords(s) {
  return normalise(s).replace(/\?/g, "").split(" ")
    .filter((w) => w && !STOP.has(w))
    .map((w) => w.replace(/(ing|es|s)$/, ""));
}

// Answers a question ONLY from the current step's route data. Returns null
// when the route doesn't say, so the app never makes something up.
export function answerFromStep(question, step, info = {}) {
  const q = normalise(question);
  if (/\b(how many|kitne|kitna|how far|how long|steps left|baaki)\b/.test(q) && /\b(step|steps|left|more|far|long|baaki)\b/.test(q) && info.total) {
    const left = info.total - info.stepNumber;
    if (info.t) return left <= 0 ? info.t("lastStep") : info.t("stepsLeft", { n: info.stepNumber, total: info.total, left });
    return left <= 0
      ? "This is the last step."
      : `You're on step ${info.stepNumber} of ${info.total}. ${left} more after this one.`;
  }
  if (!step) return null;
  const sentences = [];
  const push = (s, prefix = "") => {
    if (!s) return;
    String(s).split(/(?<=[.!।])\s+/).forEach((x) => x.trim() && sentences.push(prefix + x.trim()));
  };
  push(step.instruction);
  push(step.hazard);
  push(step.arrival_cue, info.knowWhen ?? "You'll know you're there when ");
  push(step.backup_cue, info.anotherSign ?? "Another sign: ");
  const qWords = contentWords(q);
  const directional = new Set(["left", "right", "ahead", "straight", "up", "down"]);
  let best = null;
  for (const s of sentences) {
    const sw = new Set(contentWords(s));
    const shared = qWords.filter((w) => sw.has(w));
    const nouns = shared.filter((w) => !directional.has(w));
    if (!nouns.length) continue;
    const score = nouns.length * 2 + (shared.length - nouns.length);
    if (!best || score > best.score) best = { s, score };
  }
  return best ? `${info.prefix ?? "From the route: "}${best.s.replace(/[.।]?$/, (m) => m || ".")}` : null;
}
