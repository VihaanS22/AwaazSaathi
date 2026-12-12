// Turns a volunteer's walking narration into draft checkpoints and flags cues
// a blind person can't use. Rule-based, so it works offline with no API key.
// (If a Gemini key is added in Settings, llm.js can draft checkpoints instead.)

const VISUAL = /\b(see|seen|look|looking|watch|sign|signs|signboard|board|display|screen|poster|notice|banner|painted|colou?r|red|blue|green|yellow|orange|white|black|purple|pink|bright|dark|light up|lit|glowing|written|read|logo|arrow|visible|tactile line)\b/i;
const TIME_DEPENDENT = /\b(smell|smells|stall|vendor|hawker|shop|music|radio|tv|crowd|queue|guard|parked|cart|tea|chai|food|closed|today|usually|sometimes)\b/i;
const ARRIVAL = /\b(until|till|when you (feel|hear|reach|touch|smell)|you'?ll (feel|hear|reach|touch|smell|know)|you know you'?re there|you reach|reach the|hits?|touches|stop at|you'?re there)\b/i;
const FILLER = /^(okay|ok|so|um+|uh+|alright|right|now)[, ]+(so[, ]+)?/i;

function sentences(text) {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim().replace(FILLER, "").replace(/^i'?m at/i, "You're at"))
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1));
}

function clauseAfter(sentence, re) {
  const m = sentence.match(re);
  if (!m) return "";
  return sentence.slice(m.index + m[0].length).replace(/^[\s,]+/, "").replace(/[.!?]$/, "").split(/,?\s+(and then|then|and)\b/)[0].trim();
}

export function flagsFor(cp) {
  const flags = [];
  const all = [cp.instruction, cp.arrival_cue, cp.backup_cue].join(" ");
  if (/[\[\]]/.test(all)) flags.push({ kind: "placeholder", text: "Still has template text in [brackets]. Replace it with what you actually find on site." });
  const visual = all.match(VISUAL);
  if (visual) flags.push({ kind: "visual", text: `Needs sight ("${visual[0]}"). Add something the person can feel, hear or count instead.` });
  if (!cp.arrival_cue) flags.push({ kind: "arrival", text: "No arrival cue. How will the person know they've reached this point?" });
  if (!cp.backup_cue) flags.push({ kind: "backup", text: "No backup cue. Add a second thing to check against." });
  const timed = all.match(TIME_DEPENDENT);
  if (timed) flags.push({ kind: "time", text: `May change with time of day ("${timed[0]}"). Add a cue that is always there.` });
  if (/\band then\b|,\s*then\b/i.test(cp.instruction)) flags.push({ kind: "two", text: "Two actions in one step. Consider splitting it." });
  return flags;
}

export function narrationToCheckpoints(text) {
  const chunks = String(text || "")
    .split(/\n\s*\n|\[new checkpoint\]/i)
    .map((c) => c.trim())
    .filter(Boolean);

  return chunks.map((chunk) => {
    const ss = sentences(chunk);
    let arrival = "";
    for (const s of ss) {
      const after = clauseAfter(s, ARRIVAL);
      if (after) { arrival = after; break; }
    }
    const cp = {
      instruction: ss.join(" "),
      arrival_cue: arrival,
      backup_cue: "",
      overshoot_warning: "",
      ask_phrase: "",
      hazard: /\b(steps?|stairs?|escalator|ramp|edge|slope)\b/i.test(chunk) ? (chunk.match(/[^.]*\b(steps?|stairs?|escalator|ramp|edge|slope)\b[^.]*\./i)?.[0].trim() || "") : "",
      wait_action: "",
    };
    cp.flags = flagsFor(cp);
    return cp;
  });
}
