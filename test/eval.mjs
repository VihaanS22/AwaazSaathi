// Runs the reply-engine test set and a scripted walk through the bank route.
import { parseIntent, findNumbers, answerFromStep } from "../js/intent.js";
import { EVAL_CASES } from "../js/eval-cases.js";
import { GuideSession } from "../js/engine.js";
import { SAMPLE_ROUTES } from "../js/data.js";
import { matchAnnouncement } from "../js/announce.js";
import { narrationToCheckpoints } from "../js/narration.js";
import { SAMPLE_NARRATIONS } from "../js/data.js";

let fail = 0;
const byAction = {};
for (const c of EVAL_CASES) {
  const r = parseIntent(c.text, { phase: c.phase, routes: SAMPLE_ROUTES, expectNumber: c.expectNumber });
  const ok = r.action === c.expect && (!c.token || r.token_number === c.token) && (!c.hedged || (r.hedged && r.confidence < 0.7));
  byAction[c.expect] ??= { ok: 0, n: 0 };
  byAction[c.expect].n++;
  if (ok) byAction[c.expect].ok++;
  else { fail++; console.log(`MISS "${c.text}" -> ${r.action} ${r.token_number ?? ""} (want ${c.expect})`); }
}
console.log(`Intent cases: ${EVAL_CASES.length - fail}/${EVAL_CASES.length}`);

console.log("numbers:", findNumbers("token number twenty four to counter three"), findNumbers("two four"), findNumbers("one hundred and five"));
console.log("announce:", matchAnnouncement("Token number twenty four, please come to counter three", "24"));
console.log("announce wrong:", matchAnnouncement("Token number 23 counter 24", "24"));

const s = new GuideSession(SAMPLE_ROUTES, { contact: { name: "Riya" } });
const say = (o) => console.log("  APP:", o.say, o.events.length ? `[${o.events.join(",")}]` : "");
const user = (t, extra = {}) => {
  console.log("USER:", t);
  const st = s.status();
  const i = parseIntent(t, { phase: s.phase, routes: SAMPLE_ROUTES, expectNumber: s.step?.wait_action === "get_token" || s.phase === "confirmToken", ...extra });
  say(s.handle(i));
};
say(s.start());
for (const t of ["bank", "yes", "reached", "not yet", "I'm holding the railing", "is the door heavy?", "uh", "the cricket match was great yesterday", "I'm on the mat", "okay got the token", "got token 24", "yes", "I'm sitting"]) user(t);
console.log("ANNOUNCEMENT heard");
const m = matchAnnouncement("Token number twenty four counter three", s.token);
say(s.tokenCalled(m.counter));
for (const t of ["is the counter on my left?", "I think I went too far", "I'm lost", "yes", "ruko", "chalo", "reached", "return", "reached", "reached"]) user(t);

console.log("\nNarration:");
for (const cp of narrationToCheckpoints(SAMPLE_NARRATIONS[0].text)) console.log("-", cp.instruction, "| arrival:", cp.arrival_cue, "| flags:", cp.flags.map((f) => f.kind).join(","));
process.exit(fail ? 1 : 0);
