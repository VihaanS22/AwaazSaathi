// Awaaz Listener: decides whether a heard announcement is calling the user's
// token. Works on text, so it is the same logic for live microphone
// transcripts and for the simulated announcement button.

import { findNumbers, normalise } from "./intent.js";

// Returns { match, confidence, counter } for one transcript.
export function matchAnnouncement(transcript, token, speechConfidence = null) {
  const text = normalise(transcript);
  if (!token || !text) return { match: false, confidence: 0, counter: null };
  const want = parseInt(token, 10);

  let counter = null;
  const counterMatch = text.match(/\b(counter|window|desk|cabin)\s+(?:number\s+)?([a-z0-9 ]+)/);
  if (counterMatch) {
    const n = findNumbers(counterMatch[2]);
    if (n.length) counter = String(n[0]);
  }

  // Remove the counter part so "token 3 to counter 24" isn't misread.
  const tokenPart = counterMatch ? text.slice(0, counterMatch.index) : text;
  const nums = findNumbers(tokenPart);
  if (!nums.includes(want)) return { match: false, confidence: 0, counter };

  let confidence = 0.6;
  if (/\b(token|number|no)\b/.test(tokenPart)) confidence += 0.25;
  if (counter) confidence += 0.1;
  if (typeof speechConfidence === "number" && speechConfidence > 0) {
    confidence = Math.min(confidence, 0.5 + speechConfidence / 2);
  }
  return { match: confidence >= 0.7, confidence, counter };
}
