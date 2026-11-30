// OPTIONAL layer 2: Gemini fallback for replies the keyword matcher can't
// place, and for drafting checkpoints from narration. The app works fully
// without it. A key is only used if the person adds one in Settings; it is
// stored in this browser and never committed to the repository.
//
// For a public launch this call should move behind a small server so the key
// is never in the browser.

import { ACTIONS } from "./intent.js";

const ALLOWED = new Set(ACTIONS.filter((a) => !["destination", "start"].includes(a)));

async function callGemini(settings, prompt) {
  const model = settings.geminiModel || "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(settings.geminiKey)}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7000);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: ctrl.signal,
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0 },
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function llmEnabled(settings) {
  return !!settings.geminiKey;
}

export async function llmIntent(settings, transcript, current, previous) {
  if (!llmEnabled(settings)) return null;
  const prompt = `You help a blind person in India follow walking directions, one checkpoint at a time.
They may speak Indian English mixed with Hindi words.
Current step: ${JSON.stringify(current || {})}
Previous step: ${JSON.stringify(previous || {})}
The person said: ${JSON.stringify(transcript)}

Pick ONE action from: ${[...ALLOWED].join(", ")}.
"next" means they reached the current step's arrival cue. "notyet" means they have not reached it yet.
If it's a question, answer ONLY from the step data above; if the answer isn't there, leave answer empty.
Never invent directions. If unsure, use "unclear".
Reply as JSON: {"action": string, "confidence": number 0-1, "answer": string, "token_number": string}`;
  const r = await callGemini(settings, prompt);
  if (!r || !ALLOWED.has(r.action)) return null;
  const confidence = Math.max(0, Math.min(1, Number(r.confidence) || 0));
  return {
    action: r.action,
    confidence,
    answer: typeof r.answer === "string" && r.answer.trim() ? `From the route: ${r.answer.trim()}` : "",
    token_number: r.token_number ? String(r.token_number).replace(/\D/g, "") : undefined,
    text: transcript,
    source: "gemini",
  };
}

export async function llmCheckpoints(settings, narration) {
  if (!llmEnabled(settings)) return null;
  const prompt = `A sighted volunteer walked a route in an Indian building and narrated it. Blank lines mark checkpoints.
Turn it into checkpoints for a blind person. Use only cues they can feel, hear, smell or count.
Keep the volunteer's facts; do not invent new landmarks. Leave a field empty if the narration doesn't say.
Narration:
${narration}

Reply as JSON: {"checkpoints": [{"instruction": "", "arrival_cue": "", "backup_cue": "", "overshoot_warning": "", "ask_phrase": "", "hazard": ""}]}`;
  const r = await callGemini(settings, prompt);
  return Array.isArray(r?.checkpoints) ? r.checkpoints : null;
}
