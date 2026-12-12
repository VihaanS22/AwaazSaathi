// Layer 2: AI understanding with Gemini, used only when the offline reply
// engine isn't sure, or to answer a question in natural words.
//
// Where the AI runs, in order:
//   1. "server"  - our own server holds GEMINI_API_KEY (Docker / node server.mjs)
//   2. "browser" - a key the person pasted in Settings (for static hosting like GitHub Pages)
//   3. "off"     - no key anywhere: "AI key not set", the offline engine does everything
//
// The repository contains no key.

import { buildUnderstandPrompt, buildCheckpointPrompt, validateUnderstanding, callAI, AI_ERRORS } from "./ai-prompt.js";

// The keys saved in this browser, as providers for callAI.
const providers = (settings) => ({
  gemini: settings.geminiKey ? { key: settings.geminiKey, model: settings.geminiModel } : null,
  groq: settings.groqKey ? { key: settings.groqKey, model: settings.groqModel } : null,
});

export const AI = { mode: "off", model: null, message: "AI key not set: using the offline reply engine.", fails: 0, coolUntil: 0, lastError: "" };

// After two failures in a row, skip AI for 30 seconds so replies aren't
// delayed while Gemini is busy. The offline engine carries on meanwhile.
function noteFail(code) {
  // A reply we couldn't use isn't an outage; only count real failures.
  if (code !== "invalid_reply") AI.fails += 1;
  AI.lastError = AI_ERRORS[code] || code || "Gemini didn't answer.";
  if (AI.fails >= 2) AI.coolUntil = Date.now() + 30_000;
}
function noteOk() { AI.fails = 0; AI.lastError = ""; }
export function aiCooling() { return Date.now() < AI.coolUntil; }

export async function detectAI(settings) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch("api/health", { signal: ctrl.signal, cache: "no-store" });
    clearTimeout(timer);
    if (res.ok) {
      const h = await res.json();
      if (h.ai) {
        Object.assign(AI, { mode: "server", model: h.model, message: `AI on: ${h.model} on the server.` });
        return AI;
      }
    }
  } catch { /* static hosting: no server */ }
  if (settings.geminiKey || settings.groqKey) {
    const names = [settings.geminiKey && `Gemini ${settings.geminiModel}`, settings.groqKey && `Groq ${settings.groqModel}`].filter(Boolean).join(", then ");
    Object.assign(AI, { mode: "browser", model: names, message: `AI on: ${names}, with keys saved in this browser.` });
  } else {
    Object.assign(AI, { mode: "off", model: null, message: "AI key not set: using the offline reply engine, which handles the full demo." });
  }
  return AI;
}

export function aiOn() { return AI.mode !== "off"; }
export function aiReady() { return aiOn() && !aiCooling(); }

// Small, safe copies of the steps: only what the model needs.
function slim(step, lang) {
  if (!step) return null;
  const f = (k) => (lang !== "en" && step[lang]?.[k]) || step[k] || "";
  return { instruction: f("instruction"), arrival_cue: f("arrival_cue"), backup_cue: f("backup_cue"), hazard: f("hazard"), english_instruction: step.instruction };
}

export async function aiUnderstand(settings, { transcript, lang, phase, current, previous, routes }) {
  if (!aiReady()) return null;
  const payload = {
    transcript, lang, phase,
    current: slim(current, lang),
    previous: slim(previous, lang),
    routes: phase === "choose" ? routes.map((r) => ({ id: r.id, building: r.building, destination: r.destination, keywords: r.keywords, hi: r.hi })) : undefined,
  };
  if (AI.mode === "server") {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    try {
      const res = await fetch("api/understand", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: ctrl.signal });
      const r = await res.json().catch(() => ({}));
      if (!res.ok || !r.action) { noteFail(r.error); return null; }
      noteOk();
      return { ...r, text: transcript, source: r.model || AI.model };
    } catch { noteFail("timeout"); return null; } finally { clearTimeout(timer); }
  }
  const r = await callAI({ ...providers(settings), prompt: buildUnderstandPrompt(payload) });
  if (r.error) { noteFail(r.error); return null; }
  noteOk();
  const v = validateUnderstanding(r.json, { routes: payload.routes });
  return v ? { ...v, text: transcript, source: `${r.provider} ${r.model}` } : null;
}

export async function aiCheckpoints(settings, narration, lang = "en") {
  if (!aiOn()) return null;
  if (AI.mode === "server") {
    try {
      const res = await fetch("api/checkpoints", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ narration, lang }) });
      if (!res.ok) return null;
      return (await res.json()).checkpoints || null;
    } catch { return null; }
  }
  const r = await callAI({ ...providers(settings), prompt: buildCheckpointPrompt({ narration, lang }), timeoutMs: 20000, budgetMs: 40000, maxTokens: 4000 });
  return Array.isArray(r.json?.checkpoints) ? r.json.checkpoints : null;
}
