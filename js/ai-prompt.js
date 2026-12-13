// Shared by the browser and the server: how we ask Gemini to understand a
// reply, and how we check its answer before trusting it. The model may only
// pick from a fixed list of actions and may only answer from the route data.

export const AI_ACTIONS = [
  "next", "yes", "no", "notyet", "repeat", "back", "overshoot", "slower", "faster",
  "pause", "resume", "lost", "help", "call", "ask", "return", "question",
  "token", "heard", "start", "destination", "lang_hi", "lang_en", "problem", "battery", "counter", "gonow", "unclear", "offtopic",
];

const MEANINGS = `next: they have reached the current checkpoint (any wording: "I'm here", "mil gaya", "found the bell")
yes / no: a plain yes or no to the last question
notyet: they have NOT reached it yet, or are still looking ("not yet", "abhi nahi", "almost")
repeat: say the step again | back: go to the previous step | overshoot: they walked past it
slower / faster: speaking speed | pause / resume: stop or continue the trip
lost: they don't know where they are | help: they want help | call: call their contact | ask: give a line to ask a passer-by
return: the way back | start: a new trip | destination: they named a place to go (set routeId)
question: they asked something about this step (set answer) | token: they said their token number (set token_number)
heard: their token number was just called | lang_hi / lang_en: speak Hindi / English
gonow: they were told to go to their counter right away, without waiting (fill "counter" if they name it)
counter: they named the counter, window or desk they must go to (set "counter", e.g. "B4" or "12"; a spoken "bee four" or "बी 4" is "B4")
problem: something is blocking them or not working (locked door, closed counter, obstacle, wet floor, lift not working) | battery: their phone battery is low
unclear: you are not sure | offtopic: not about the trip`;

export function buildUnderstandPrompt({ transcript, lang, phase, current, previous, routes }) {
  const where = phase === "choose" && Array.isArray(routes)
    ? `Places they can choose: ${JSON.stringify(routes.map((r) => ({ routeId: r.id, names: [r.building, r.destination, ...(r.keywords || []), r.hi?.building, r.hi?.spoken_name].filter(Boolean) })))}`
    : `Current checkpoint: ${JSON.stringify(current || {})}\nPrevious checkpoint: ${JSON.stringify(previous || {})}`;
  return `You understand spoken replies for AwaazSaathi, a voice guide that walks a blind person in India through a building one checkpoint at a time.
They may speak English, Hindi (Devanagari or roman) or a mix. Speech recognition may have small errors.
The guide is in the "${phase}" stage and speaking ${lang === "hi" ? "Hindi" : "English"}.
${where}
The person said: ${JSON.stringify(transcript)}

Choose ONE action:
${MEANINGS}

Rules:
- In the "confirmRoute" stage the guide has just asked them to say "yes, start" to begin, so "start", "begin", "shuru karo", "chalo" mean "yes". Only "new trip", "another place" or naming a different place mean "start" or "destination".
- Safety first. If they might not have reached the checkpoint, never choose "next".
- Negation wins: "not yet", "nahi pahuncha", "can't find it" are never "next".
- "I'm at X but ..." where something is wrong, blocked or different from the description is "problem" or "unclear", never "next".
- For "question", answer in ${lang === "hi" ? "simple Hindi (Devanagari)" : "simple English"}, in one or two short sentences, ONLY from the checkpoint data above. If the data doesn't say, leave "answer" empty. Never invent directions, distances or landmarks.
- If what they describe matches the current checkpoint's "overshoot_warning" (they hear what it warns about, or reached the wrong place it mentions), choose "overshoot". If they're somewhere wrong that the data doesn't cover, choose "lost".
- If you are unsure, choose "unclear" with low confidence.
- "ack": one short, warm sentence (at most 12 words) in ${lang === "hi" ? "simple Hindi (Devanagari)" : "simple English"} that shows you understood what they said, e.g. ${lang === "hi" ? '"ठीक है, आपको लग रहा है कि प्लेटफ़ॉर्म गलत है।"' : '"Okay, you think this might be the wrong platform."'} No directions, no distances, no numbers, no left or right: the guide adds the safe instructions after it. Leave it empty for a plain "yes" or "next".

- Whenever they mention a counter (with any action, including "destination" and "heard"), also fill "counter".

Reply with JSON only: {"action": string, "confidence": number from 0 to 1, "ack": string, "answer": string, "token_number": string, "routeId": string, "counter": string}`;
}

export function buildCheckpointPrompt({ narration, lang }) {
  const language = lang === "hi" ? "simple Hindi (Devanagari)" : "simple English";
  return `A sighted volunteer walked a route in an Indian building and narrated it. Blank lines mark where they started a new checkpoint.
Tidy it into checkpoints for a blind person, written in ${language}, the same language the volunteer used. Never translate it into another language.
Rules:
- Exactly one checkpoint per paragraph, in the same order.
- Use the volunteer's own facts and words. Do NOT add anything they didn't say: no extra hazards, warnings, alarms, people, advice, distances or directions.
- "hazard", "backup_cue" and "overshoot_warning" stay empty unless the narration actually mentions them.
- Use only cues a blind person can feel, hear, smell or count. If a cue needs sight (a colour, a sign, "you'll see"), keep it and say so in "flags".

Narration:
${narration}

Reply with JSON only: {"checkpoints": [{"instruction": "", "arrival_cue": "", "backup_cue": "", "overshoot_warning": "", "ask_phrase": "", "hazard": "", "flags": [""]}]}`;
}

// After the AI tidies a narration, keep only what the volunteer actually said.
// A field whose words mostly don't appear in the narration is dropped, and a
// draft in the wrong language or with the wrong number of checkpoints is
// thrown away (the offline converter is used instead).
const STOP = new Set("the a an and or to of in on at is are you your it its this that with for from by as be will there then when if into until".split(" "));
const contentWords = (t) => String(t || "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
export function keepToNarration(checkpoints, narration, lang) {
  if (!Array.isArray(checkpoints)) return null;
  const paras = String(narration).split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  if (checkpoints.length !== paras.length) return null;
  const devanagari = /[\u0900-\u097F]/;
  const said = new Set(contentWords(narration));
  const grounded = (text) => {
    const w = contentWords(text);
    if (!w.length) return true;
    return w.filter((x) => said.has(x)).length / w.length >= 0.5;
  };
  const out = [];
  for (const cp of checkpoints) {
    const c = { ...cp };
    const all = ["instruction", "arrival_cue", "backup_cue", "overshoot_warning", "ask_phrase", "hazard"].map((k) => c[k] || "").join(" ");
    if (lang === "en" && devanagari.test(all)) return null;
    if (lang === "hi" && all.trim() && !devanagari.test(all)) return null;
    for (const k of ["hazard", "backup_cue", "overshoot_warning", "arrival_cue"]) if (c[k] && !grounded(c[k])) c[k] = "";
    out.push(c);
  }
  return out;
}

// The acknowledgement is spoken before the guide's own instructions, so it
// must never carry a direction of its own: no numbers, no left/right, no
// "go/walk/turn", in English or Hindi. Anything like that is dropped.
const DIRECTION_WORDS = /\d|\b(left|right|straight|ahead|behind|turn|walk|go|steps?|metres?|meters?|feet|floor|upstairs|downstairs|lift|stairs)\b|बाएँ|बाईं|दाएँ|दाईं|सीधे|मुड़|चलिए|जाइए|कदम|सीढ़ी|मीटर|लिफ़्ट|ऊपर|नीचे/i;
export function safeAck(text) {
  return text.length <= 120 && !DIRECTION_WORDS.test(text);
}

// Never trust the model blindly: unknown actions become "unclear".
export function validateUnderstanding(r, { routes } = {}) {
  if (!r || typeof r !== "object" || !AI_ACTIONS.includes(r.action)) return null;
  const confidence = Math.max(0, Math.min(1, Number(r.confidence) || 0));
  const out = { action: r.action, confidence };
  if (typeof r.answer === "string" && r.answer.trim()) out.answer = r.answer.trim().slice(0, 400);
  const ack = typeof r.ack === "string" ? r.ack.trim() : "";
  if (ack && safeAck(ack)) out.ack = /[.!?।]$/.test(ack) ? ack : `${ack}.`;
  // Keep a series letter: "A105".
  const tok = String(r.token_number ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (/^[A-Z]?\d{1,4}$/.test(tok)) out.token_number = tok;
  if (r.action === "token" && !out.token_number) return { action: "unclear", confidence: 0.3 };
  const counter = String(r.counter ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (/^[A-Z]?\d{1,3}$/.test(counter)) out.counter = counter;
  if (r.action === "counter" && !out.counter) return { action: "unclear", confidence: 0.3 };
  if (r.action === "destination") {
    if (!routes || !routes.some((x) => x.id === r.routeId)) return { action: "unclear", confidence: 0.3 };
    out.routeId = r.routeId;
  }
  return out;
}

export const DEFAULT_MODEL = "gemini-3.5-flash-lite";
export const FALLBACK_MODEL = "gemini-2.5-flash";

// Plain-English reasons for Gemini errors, shown in Settings and server logs.
export const AI_ERRORS = {
  gemini_400: "Gemini rejected the request (check the model name).",
  gemini_401: "The Gemini key is not valid.",
  gemini_403: "The Gemini key doesn't have access (check the key or project in Google AI Studio).",
  gemini_429: "Too many requests on this key (free-tier limit). Wait a minute, or turn on billing in Google AI Studio.",
  gemini_500: "Gemini had an internal error.",
  gemini_503: "Gemini is overloaded right now.",
  timeout: "Gemini took too long to answer.",
  network: "Couldn't reach Gemini (no internet, or blocked).",
  bad_json: "Gemini's answer wasn't in the expected format.",
  invalid_reply: "Gemini answered with something the app can't use, so the offline engine handled it.",
  cooling_down: "Gemini failed twice in a row, so the server is pausing AI for 30 seconds.",
  slow_down: "Too many AI requests from this device in a minute.",
  key_not_set: "AI key not set: using the offline reply engine.",
  groq_400: "Groq rejected the request (check the model name).",
  groq_401: "The Groq key is not valid.",
  groq_403: "The Groq key doesn't have access.",
  groq_429: "Too many requests on the Groq key (free-tier limit).",
  groq_500: "Groq had an internal error.",
  groq_503: "Groq is overloaded right now.",
  groq_timeout: "Groq took too long to answer.",
  groq_network: "Couldn't reach Groq (no internet, or blocked).",
};

export const GROQ_DEFAULT_MODEL = "openai/gpt-oss-20b";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function once(model, key, prompt, timeoutMs, maxTokens) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      signal: ctrl.signal,
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0, maxOutputTokens: maxTokens },
      }),
    });
    if (!res.ok) {
      // Key or request problems won't fix themselves; busy or retired models might.
      return { error: `gemini_${res.status}`, retry: ![400, 401, 403].includes(res.status) };
    }
    const data = await res.json();
    const text = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("")
      .replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
    try { return { json: JSON.parse(text) }; } catch { return { error: "bad_json", retry: true }; }
  } catch (e) {
    return { error: e.name === "AbortError" ? "timeout" : "network", retry: e.name === "AbortError" };
  } finally {
    clearTimeout(timer);
  }
}

// One call to Gemini's generateContent API, built for a live voice app:
// a short timeout, one retry on the backup model if Gemini is busy, and a
// total time budget so the person is never left waiting. Works in Node 18+
// and in browsers.
export async function callGemini({ key, model, prompt, timeoutMs = 3500, budgetMs = 6000, maxTokens = 300 }) {
  const started = Date.now();
  const plan = [...new Set([model || DEFAULT_MODEL, FALLBACK_MODEL])];
  let last = { error: "no_model" };
  for (let i = 0; i < plan.length; i++) {
    const left = budgetMs - (Date.now() - started);
    if (left < 1000) break;
    const r = await once(plan[i], key, prompt, Math.min(timeoutMs, left), maxTokens);
    if (r.json) return { json: r.json, model: plan[i] };
    last = r;
    if (!r.retry) break;
    if (r.error === "gemini_429" || r.error === "gemini_503") await sleep(300);
  }
  return { error: last.error };
}

// Groq: a second, independent provider with an OpenAI-style API. It answers
// fast, so it's a good backup when Gemini is rate-limited or busy.
export async function callGroq({ key, model, prompt, timeoutMs = 3500, budgetMs = 6000, maxTokens = 300 }) {
  const m = model || GROQ_DEFAULT_MODEL;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.min(timeoutMs, budgetMs));
  try {
    const body = {
      model: m,
      messages: [{ role: "user", content: prompt }],
      response_format: { type: "json_object" },
      temperature: 0,
      max_completion_tokens: maxTokens + (/gpt-oss/.test(m) ? 400 : 0),
    };
  
    if (/gpt-oss/.test(m)) body.reasoning_effort = "low";
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      signal: ctrl.signal,
      body: JSON.stringify(body),
    });
    if (!res.ok) return { error: `groq_${res.status}` };
    const data = await res.json();
    const text = String(data?.choices?.[0]?.message?.content || "").replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
    try { return { json: JSON.parse(text), model: m }; } catch { return { error: "bad_json" }; }
  } catch (e) {
    return { error: e.name === "AbortError" ? "groq_timeout" : "groq_network" };
  } finally {
    clearTimeout(timer);
  }
}

// Every provider that has a key, in order, within one overall time budget:
// Gemini (with its own backup model), then Groq. If all fail, the caller
// falls back to the offline engine. Returns { json, model, provider } or
// { error, errors }.
export async function callAI({ gemini, groq, prompt, timeoutMs = 3500, budgetMs = 6000, maxTokens = 300 }) {
  const started = Date.now();
  const errors = [];
  const left = () => budgetMs - (Date.now() - started);
  if (gemini?.key) {
    // Leave Groq at least 2.5 s if it's there to take over.
    const share = groq?.key ? Math.max(1000, left() - 2500) : left();
    const r = await callGemini({ key: gemini.key, model: gemini.model, prompt, timeoutMs, budgetMs: share, maxTokens });
    if (r.json) return { json: r.json, model: r.model, provider: "Gemini" };
    errors.push(r.error);
  }
  if (groq?.key && left() >= 800) {
    const r = await callGroq({ key: groq.key, model: groq.model, prompt, timeoutMs, budgetMs: left(), maxTokens });
    if (r.json) return { json: r.json, model: r.model, provider: "Groq" };
    errors.push(r.error);
  }
  return { error: errors[errors.length - 1] || "key_not_set", errors };
}
