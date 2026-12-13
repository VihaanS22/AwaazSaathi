// The Awaaz Listener: which heard announcements count as the user's call.
import { matchAnnouncement } from "../js/announce.js";
const cases = [
  ["P305", "P305", true], ["pee three zero five", "P305", true], ["पी तीन सौ पाँच", "P305", true], ["P 305 counter B 4", "P305", true],
  ["B305", "P305", true], ["A305", "P305", false], ["Token number A 305 please come to counter B 2", "P305", false],
  ["305", "P305", false], ["Token number 305, counter 2", "P305", true], ["Token number 105, please come to counter 3", "105", true],
  ["Token number 106, please come to counter 3", "105", false], ["टोकन नंबर A105, कृपया काउंटर नंबर B4 पर आइए।", "A105", true],
];
let bad = 0;
for (const [heard, token, want] of cases) {
  const m = matchAnnouncement(heard, token, 0.9);
  if (m.match !== want) { bad++; console.log(`MISS "${heard}" for ${token}: got ${m.match}`); }
}
console.log(bad ? `${bad} announcement problems` : `Announcements: ${cases.length}/${cases.length}`);
process.exit(bad ? 1 : 0);
