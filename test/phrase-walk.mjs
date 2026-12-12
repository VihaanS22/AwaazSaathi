// A full bank trip using only the two-word phrases the guide asks for,
// in English and in Hindi. Fails loudly if any reply isn't understood.
import { parseIntent } from "../js/intent.js";
import { GuideSession } from "../js/engine.js";
import { SAMPLE_ROUTES } from "../js/data.js";
import { routeHasLang } from "../js/i18n.js";

let bad = 0;
function walk(lang, replies, routes) {
  const s = new GuideSession(routes, { contact: { name: "Riya" }, lang });
  console.log(`\n=== ${lang} ===\n  APP:`, s.start().say);
  for (const [t, expect] of replies) {
    const i = parseIntent(t, { phase: s.phase, routes: s.routes, expectNumber: s.step?.wait_action === "get_token" || s.phase === "confirmToken" });
    const phase = s.phase;
    const out = s.handle(i);
    const ok = !expect || i.action === expect;
    if (!ok) bad++;
    console.log(`${ok ? "" : "!! "}USER [${phase}]: ${t} -> ${i.action}\n  APP: ${out.say}`);
  }
  return s;
}
const s1 = walk("en", [["bank"], ["yes, start", "yes"], ["yes, reached", "next"], ["not yet", "notyet"], ["yes, reached", "next"], ["yes, reached", "next"],
  ["got token 24"], ["yes, correct", "yes"], ["yes, reached", "next"]], SAMPLE_ROUTES);
console.log("  APP:", s1.tokenCalled(3).say);
walk; for (const [t, e] of [["I'm lost", "lost"], ["yes, I can", "yes"], ["help me", "help"], ["no, thanks", "no"]]) {
  const i = parseIntent(t, { phase: s1.phase }); const ph = s1.phase; const out = s1.handle(i);
  if (i.action !== e) bad++; console.log(`${i.action === e ? "" : "!! "}USER [${ph}]: ${t} -> ${i.action}\n  APP: ${out.say}`);
}
const s2 = walk("hi", [["बैंक"], ["हाँ, शुरू करो", "yes"], ["हाँ, पहुँच गए", "next"], ["अभी नहीं", "notyet"], ["हाँ, पहुँच गए", "next"], ["हाँ, पहुँच गए", "next"],
  ["टोकन नंबर चौबीस"], ["हाँ, सही है", "yes"], ["हाँ, पहुँच गए", "next"]], SAMPLE_ROUTES.filter((r) => routeHasLang(r, "hi")));
console.log("  APP:", s2.tokenCalled(3).say);
for (const [t, e] of [["हाँ, पहुँच गए", "next"], ["हाँ, वापसी चाहिए", null]]) {
  const i = parseIntent(t, { phase: s2.phase }); const ph = s2.phase; const out = s2.handle(i);
  if (e && i.action !== e) bad++; console.log(`USER [${ph}]: ${t} -> ${i.action}\n  APP: ${out.say}`);
}
console.log(bad ? `\n${bad} replies misunderstood` : "\nAll phrase replies understood.");
process.exit(bad ? 1 : 0);
