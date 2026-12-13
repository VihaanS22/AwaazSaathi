// Layer 2: AI understanding with Gemini, used only when the offline reply
// engine can't handle a transcript. 


import { AI_SERVER } from "./config.js";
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

// "" = the server this page came from; otherwise the remote AI server.
let BASE = "";
const REMOTE = (() => {
  try {
    if (!AI_SERVER) return "";
    const u = new URL(AI_SERVER);
    return u.origin === location.origin ? "" : u.origin + "/";
  } catch { return ""; }
})();

async function health(base, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(base + "api/health", { signal: ctrl.signal, cache: "no-store" });
    return res.ok ? await res.json() : null;
  } catch { return null; } finally { clearTimeout(timer); }
}

function useServer(base, h) {
  BASE = base;
  const where = base ? "on the AwaazSaathi server" : "on the server";
  Object.assign(AI, { mode: "server", model: h.model, message: `AI on: ${h.model} ${where}.` });
}

// A free Render server sleeps after 15 idle minutes and takes about a minute
// to wake. Opening the app wakes it; until it answers, the offline engine
// handles everything, and AI switches on by itself once the server is up.
let waking = false;
function wakeServer(onChange) {
  if (waking) return;
  waking = true;
  const started = Date.now();
  const tryAgain = async () => {
    const h = await health(REMOTE, 8000);
    if (h?.ai) { waking = false; useServer(REMOTE, h); AI.fails = 0; AI.coolUntil = 0; onChange?.(AI); return; }
    if (Date.now() - started < 150_000) setTimeout(tryAgain, 8000);
    else { waking = false; if (AI.mode === "waking") { Object.assign(AI, { mode: "off", message: "The AI server didn't answer, so the offline reply engine is doing everything." }); onChange?.(AI); } }
  };
  setTimeout(tryAgain, 5000);
}

// While someone has the app open, a light ping every 4 minutes keeps the
// server from falling asleep mid-visit.
let keepAlive = null;
function startKeepAlive() {
  if (keepAlive || !REMOTE) return;
  keepAlive = setInterval(() => { if (document.visibilityState === "visible" && BASE) health(BASE, 8000); }, 240_000);
}

export async function detectAI(settings, onChange) {
  let h = await health("", 2500);
  if (h?.ai) { useServer("", h); return AI; }
  if (REMOTE) {
    startKeepAlive();
    h = await health(REMOTE, 4000);
    if (h?.ai) { useServer(REMOTE, h); return AI; }
  }
  if (settings.geminiKey || settings.groqKey) {
    const names = [settings.geminiKey && `Gemini ${settings.geminiModel}`, settings.groqKey && `Groq ${settings.groqModel}`].filter(Boolean).join(", then ");
    Object.assign(AI, { mode: "browser", model: names, message: `AI on: ${names}, with keys saved in this browser.` });
  } else if (REMOTE) {
    // Not answering yet: probably asleep. The offline engine works meanwhile.
    Object.assign(AI, { mode: "waking", model: null, message: "The AI server is waking up (up to a minute). The offline reply engine works meanwhile." });
  } else {
    Object.assign(AI, { mode: "off", model: null, message: "AI key not set: using the offline reply engine, which handles the full demo." });
  }
  if (REMOTE && AI.mode !== "server") wakeServer(onChange);
  return AI;
}

export function aiOn() { return AI.mode === "server" || AI.mode === "browser"; }
export function aiReady() { return aiOn() && !aiCooling(); }

// Small, safe copies of the steps: only what the model needs.
function slim(step, lang) {
  if (!step) return null;
  const f = (k) => (lang !== "en" && step[lang]?.[k]) || step[k] || "";
  return { instruction: f("instruction"), arrival_cue: f("arrival_cue"), backup_cue: f("backup_cue"), overshoot_warning: f("overshoot_warning"), hazard: f("hazard"), english_instruction: step.instruction };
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
      const res = await fetch(BASE + "api/understand", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: ctrl.signal });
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
      const res = await fetch(BASE + "api/checkpoints", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ narration, lang }) });
      if (!res.ok) return null;
      return (await res.json()).checkpoints || null;
    } catch { return null; }
  }
  const r = await callAI({ ...providers(settings), prompt: buildCheckpointPrompt({ narration, lang }), timeoutMs: 20000, budgetMs: 40000, maxTokens: 4000 });
  return Array.isArray(r.json?.checkpoints) ? r.json.checkpoints : null;
}
