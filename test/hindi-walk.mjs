// A scripted bank trip in Hindi, the way the hi-IN recogniser would hear it.
import { parseIntent } from "../js/intent.js";
import { GuideSession } from "../js/engine.js";
import { SAMPLE_ROUTES } from "../js/data.js";
import { matchAnnouncement } from "../js/announce.js";
import { routeHasLang } from "../js/i18n.js";

const routes = SAMPLE_ROUTES.filter((r) => routeHasLang(r, "hi"));
const s = new GuideSession(routes, { contact: { name: "रिया" }, lang: "hi" });
const show = (o) => console.log("  APP:", o.say);
const user = (t) => {
  console.log("USER:", t);
  const i = parseIntent(t, { phase: s.phase, routes: s.routes, expectNumber: s.step?.wait_action === "get_token" || s.phase === "confirmToken" });
  show(s.handle(i));
};
show(s.start());
for (const t of ["बैंक", "हाँ", "हो गया", "अभी नहीं", "हाँ पहुँच गया", "दरवाज़ा भारी है क्या", "हाँ", "टोकन नंबर चौबीस", "हाँ", "बैठ गया"]) user(t);
const m = matchAnnouncement("टोकन नंबर चौबीस काउंटर नंबर तीन पर आइए", s.token);
console.log("ANNOUNCEMENT matched:", m.match, "counter", m.counter);
show(s.tokenCalled(m.counter));
for (const t of ["मैं खो गया", "हाँ", "English please", "yes", "हिंदी में बोलो", "हाँ"]) user(t);
