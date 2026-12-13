import { parseCounter, splitToken, letterBeforeNumber, soundsAlike } from "./counter.js";
// Awaaz Listener: decides whether a heard announcement is calling the user's
// token. Works on text, so it is the same logic for live microphone
// transcripts and for the simulated announcement button.

import { findNumbers, normalise } from "./intent.js";

// Returns { match, confidence, counter } for one transcript.
export function matchAnnouncement(transcript, token, speechConfidence = null) {
  const text = normalise(transcript);
  if (!token || !text) return { match: false, confidence: 0, counter: null };
 
  const { letter: wantLetter, num: want } = splitToken(token);


  let counter = parseCounter(transcript);
  const counterMatch = text.match(/\b(counter|window|desk|cabin|kaunter|kauntar|kaauntar)\s+(?:number\s+)?([a-z0-9 ]+)/);
  if (!counter && counterMatch) {
    const n = findNumbers(counterMatch[2]);
    if (n.length) counter = String(n[0]);
  }

 
  const tokenPart = counterMatch ? text.slice(0, counterMatch.index) : text;
  const nums = findNumbers(tokenPart);

  if (!nums.includes(want)) return { match: false, confidence: 0, counter, other: nums.length > 0 };

  const tokenRaw = counterMatch ? String(transcript).slice(0, Math.max(0, String(transcript).search(/counter|window|desk|cabin|काउंटर|खिड़की/i))) || String(transcript) : String(transcript);
  const heardLetter = letterBeforeNumber(tokenRaw);
  if (wantLetter && heardLetter && !soundsAlike(wantLetter, heardLetter)) return { match: false, confidence: 0, counter, other: true };

  let confidence = 0.6;
  if (/\b(token|tokan|number|nambar|no)\b/.test(tokenPart)) confidence += 0.25;
  if (wantLetter && heardLetter) confidence += heardLetter === wantLetter ? 0.25 : 0.1;
  if (counter) confidence += 0.1;
  if (typeof speechConfidence === "number" && speechConfidence > 0) {
    confidence = Math.min(confidence, 0.5 + speechConfidence / 2);
  }
  return { match: confidence >= 0.7, confidence, counter };
}
