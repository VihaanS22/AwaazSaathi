// A passport-office visit where the counter is only known on the day:
// token -> called to counter B4 -> sent on to C2 -> way back. English and Hindi.
import { parseIntent } from "../js/intent.js";
import { GuideSession } from "../js/engine.js";
import { SAMPLE_ROUTES } from "../js/data.js";
import { matchAnnouncement } from "../js/announce.js";
import { translate } from "../js/i18n.js";

let bad = 0;
function run(lang, script) {
  const s = new GuideSession(SAMPLE_ROUTES, { contact: { name: "Riya" }, lang });
  console.log(`\n=== ${lang} ===\n  APP: ${s.start().say}`);
  for (const [kind, text, expect] of script) {
    let out;
    if (kind === "announce") {
      const m = matchAnnouncement(text, s.token);
      if (!m.match) { bad++; console.log(`!! announcement not matched: ${text}`); continue; }
      console.log(`  SPEAKER: ${text}  (counter ${m.counter})`);
      out = s.tokenCalled(m.counter);
    } else {
      const i = parseIntent(text, { phase: s.phase, routes: s.routes, expectNumber: s.step?.wait_action === "get_token" || s.phase === "confirmToken" });
      if (expect && i.action !== expect) { bad++; console.log(`!! "${text}" -> ${i.action}, expected ${expect}`); }
      out = s.handle(i);
      console.log(`USER [${s.phase}]: ${text} -> ${i.action}${i.counter ? " " + i.counter : ""}`);
    }
    console.log(`  APP: ${out.say}`);
  }
}
run("en", [
  ["say", "passport office"], ["say", "yes, start"], ["say", "yes, reached"], ["say", "token 105"], ["say", "yes, correct"], ["say", "yes, reached"],
  ["announce", translate("en", "announcement", { token: 105, counter: "B4" })],
  ["say", "yes, reached", "next"],
  ["say", "they sent me to counter C 2", "counter"],
  ["say", "yes, reached"], ["say", "yes, reached"],
  ["announce", translate("en", "announcement", { token: 105, counter: "C2" })],
  ["say", "counter C2 door is locked", "problem"],
  ["say", "yes, reached"], ["say", "yes, way back"], ["say", "yes, reached"], ["say", "yes, reached"], ["say", "yes, reached"],
]);
run("hi", [
  ["say", "पासपोर्ट दफ़्तर"], ["say", "हाँ, शुरू करो"], ["say", "हाँ, पहुँच गए"], ["say", "टोकन नंबर एक सौ पाँच"], ["say", "हाँ, सही है"], ["say", "हाँ, पहुँच गए"],
  ["announce", translate("hi", "announcement", { token: 105, counter: "A3" })],
  ["say", "हाँ, पहुँच गए"],
  ["say", "मुझे काउंटर बी 2 पर भेजा है", "counter"],
]);
run("en", [
  ["say", "passport office"], ["say", "start", "yes"], ["say", "yes, reached"], ["say", "token A105", "token"], ["say", "yes, correct"],
  ["announce", "Token number A105, please come to counter A3"],
  ["say", "yes, reached"],
]);
run("en", [
  ["say", "passport office"], ["say", "start"], ["say", "yes, reached"],
  ["say", "they told me to go straight to counter C 2", "gonow"], ["say", "yes, reached", "next"],
]);
console.log(bad ? `\n${bad} problems` : "\nCounter walk OK.");
process.exit(bad ? 1 : 0);
