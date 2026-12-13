import { SAMPLE_NARRATIONS } from "./data.js";
import { parseIntent, parseAlternatives, answerFromStep, normalise } from "./intent.js";
import { GuideSession } from "./engine.js";
import { matchAnnouncement } from "./announce.js";
import { splitToken, soundsAlike } from "./counter.js";
import { Loc, startTracking, stopTracking, preciseFix, nearestPlace, mapsLink } from "./location.js";
import { narrationToCheckpoints, flagsFor, detectWaitAction } from "./narration.js";
import { EVAL_CASES } from "./eval-cases.js";
import { Speech, tone, vibrate } from "./speech.js";
import * as store from "./store.js";
import { detectAI, aiOn, aiCooling, aiUnderstand, aiCheckpoints, AI } from "./llm.js";
import { LANGS, routeHasLang, translate } from "./i18n.js";
import { toRoman, hasDevanagari } from "./translit.js";
import { keepToNarration } from "./ai-prompt.js";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let settings = store.getSettings();
function applySettings() {
  Speech.rate = settings.rate;
  Speech.voiceURI = settings.voiceURI;
  Speech.muted = !settings.appVoice;
  Speech.lang = (LANGS[settings.lang] || LANGS.en).code;
}
applySettings();

let micDenied = false;
let currentView = "guide";

// ------------------------------------------------------------------ helpers
function banner(msg) {
  const b = $("#banner");
  b.textContent = msg || "";
  b.hidden = !msg;
}
let toastTimer = null;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3500);
}
function ctxFor(s) {
  return {
    phase: s.phase,
    routes: s.routes,
    expectNumber: s.step?.wait_action === "get_token" || s.phase === "confirmToken" || !!s.pendingRow,
  };
}
function changeRate(delta) {
  settings = store.saveSettings({ rate: Math.max(0.6, Math.min(1.4, +(settings.rate + delta).toFixed(2))) });
  applySettings();
}

// ------------------------------------------------------------------ routing
const VIEWS = ["guide", "phone", "volunteer", "admin", "results", "eval", "settings"];
function route() {
  const v = (location.hash.match(/#\/(\w+)/) || [])[1];
  const view = VIEWS.includes(v) ? v : "guide";
  if (view !== currentView) {
    Speech.cancel();
    Speech.stopOnce();
    stopTokenListener();
    stopDictation();
  }
  currentView = view;
  $("#toast").hidden = true;
  for (const name of VIEWS) $(`#view-${name}`).hidden = name !== view;
  $$("nav a").forEach((a) => {
    if (a.dataset.view === view) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  if (view === "guide" && guide.session && ["choose", "arrived"].includes(guide.session.phase)) {
    guide.session.routes = guideRoutes(guide.session.lang);
  }
  syncTracking();
  if (view === "admin") renderAdmin();
  if (view === "eval") renderEval();
  if (view === "results") renderResults();
  if (view === "settings") renderSettings();
}
window.addEventListener("hashchange", route);

// ================================================================== GUIDE
const guide = { place: "", session: null, listening: false, silenceCount: 0, quietSince: 0, gen: 0, tokenOn: false, simulating: false, idleTimer: null };

// Routes the guide can offer in a language (Hindi only lists routes with Hindi text).
function routesFor(lang) {
  return store.getPublishedRoutes().filter((r) => routeHasLang(r, lang));
}

// ---------- places ----------
// A real guide shouldn't ask a blind person "bank, hospital or airport?" when
// they're standing at one particular building. If the phone knows where it is
// (from location, or pinned in Settings), the guide only offers that place's
// routes: "You're at Scaler School of Technology. Say classroom or reception."
function guideRoutes(lang) {
  const all = routesFor(lang);
  if (!guide.place) return all;
  const here = all.filter((r) => r.building === guide.place);
  return here.length ? here : all;
}
// The place is only announced when it has routes in this language; otherwise
// the guide falls back to every route rather than claim a place it can't serve.
function placeFor(lang) {
  return guide.place && routesFor(lang).some((r) => r.building === guide.place) ? guide.place : "";
}
function knownPlaces() {
  return [...new Set(store.getPublishedRoutes().map((r) => r.building))];
}
async function pickPlace() {
  const pinned = settings.place;
  if (pinned && pinned !== "auto") return knownPlaces().includes(pinned) ? pinned : "";
  if (pinned === "") return "";
  const located = store.getPublishedRoutes().filter((r) => r.place_location);
  if (!located.length) return "";
  // Use the best recent reading if tracking already has one; otherwise wait
  // a few seconds for a reasonably precise fix.
  const now = Loc.current();
  const fix = now && now.acc <= 50 ? now : await preciseFix({ goodAcc: 50, timeout: 5000 });
  return nearestPlace(fix, located)?.place || "";
}

// ---------- live location ----------
// While the guide is open the phone keeps tracking location (if allowed in
// Settings), so the place is recognised as soon as someone arrives, the
// reading stays precise, and a call for help can carry their position.
function renderLocation() {
  const el = $("#loc-status");
  if (!el) return;
  if (!settings.trackLocation) { el.textContent = "Location: tracking is off (Settings)"; return; }
  const f = Loc.current();
  const msg = {
    off: "Location: off",
    waiting: "Location: finding your position…",
    denied: `Location: blocked. ${Loc.problem}`,
    unavailable: `Location: not available. ${Loc.problem}`,
  }[Loc.status];
  if (msg) { el.textContent = msg; return; }
  if (!f) { el.textContent = "Location: finding your position…"; return; }
  const near = nearestPlace(f, store.getPublishedRoutes());
  el.textContent = `Location: accurate to about ${f.acc} m${near ? `, ${near.d} m from ${near.place}` : ", not near a saved place"}.`;
}
Loc.onUpdate(() => {
  renderLocation();
  // Walking into a known place while the guide is waiting for a destination:
  // tell them where they are and offer only that place's routes.
  const s = guide.session;
  if (!s || s.phase !== "choose" || settings.place !== "auto" || guide.place) return;
  const f = Loc.current();
  if (!f || f.acc > 50) return;
  const near = nearestPlace(f, store.getPublishedRoutes().filter((r) => r.place_location));
  if (!near) return;
  guide.place = near.place;
  s.routes = guideRoutes(s.lang);
  s.place = placeFor(s.lang);
  if (s.place && !Speech.speaking && !guide.listening) present(s.start());
});
function syncTracking() {
  if (settings.trackLocation && currentView === "guide" && guide.session) startTracking();
  else if (settings.trackLocation && currentView === "volunteer") startTracking();
  else stopTracking();
  renderLocation();
}

const tr = (key, vars) => translate(guide.session?.lang || settings.lang, key, vars);

function newSession() {
  return new GuideSession(guideRoutes(settings.lang), { contact: { name: settings.contactName }, lang: settings.lang, place: placeFor(settings.lang) });
}

function setMicState(state) {
  const labels = {
    idle: "Ready",
    listening: "Listening…",
    thinking: "Thinking…",
    speaking: "Speaking…",
    token: "Listening for your number",
    resting: "Not listening right now. Tap anywhere to talk",
  };
  $("#btn-mic").dataset.state = state;
  $("#mic-state").dataset.state = state;
  $("#mic-state").textContent = labels[state] || "";
  $("#mic-label").textContent = state === "listening" ? "Listening" : state === "speaking" ? "Speaking" : state === "token" ? "Waiting for your number" : "Tap anywhere to talk";
}

function addLog(who, text, how = "") {
  const li = document.createElement("li");
  li.className = who === "user" ? "user" : "app";
  const name = who === "user" ? "You" : who === "announce" ? "Speaker" : "Guide";
  li.innerHTML = `<span class="who">${name}</span><span class="said">${esc(text)}${how ? ` <span class="how">(${esc(how)})</span>` : ""}</span>`;
  const log = $("#log");
  log.appendChild(li);
  log.scrollTop = log.scrollHeight;
  return li;
}

// Shows judges which engine understood each reply, and what it understood.
function tagLog(li, intent) {
  if (!li) return;
  const tag = document.createElement("span");
  tag.className = "understood";
  const by = intent.source || "offline engine";
  tag.textContent = `Understood as "${intent.action}" by ${by.startsWith("offline") ? "the " : ""}${by}`;
  ($(".said", li) || li).appendChild(tag);
}

function renderStatus(st) {
  $("#route-name").textContent = st.routeName || (st.place ? st.place : "Choose a place");
  $("#sample-badge").hidden = !st.sample;
  renderTiles(st);
  $("#step-count").textContent = st.phase === "arrived" ? "Arrived" : st.total && st.phase !== "confirmRoute" ? `Step ${st.stepNumber} of ${st.total}` : "";
  $("#step-text").textContent = ["step", "paused", "confirmToken", "lost"].includes(st.phase) || st.phase === "arrived" ? st.stepText : st.whereLabel;
  $("#step-text").lang = st.lang === "hi" ? "hi" : "en";
  $("#lang-pill").textContent = (LANGS[st.lang] || LANGS.en).name;
  $("#token-panel").hidden = !st.listening;
  $("#token-number").textContent = st.token || "";
}

// Progress drawn as tactile paving: ridged tiles mean "keep going", dotted
// tiles mean "careful" (a step with a hazard), as on Indian footpaths.
function renderTiles(st) {
  const strip = $("#tiles");
  const n = st.total || 0;
  const started = !["choose", "confirmRoute"].includes(st.phase);
  const done = st.phase === "arrived" ? n : started ? st.stepNumber - 1 : 0;
  strip.innerHTML = "";
  for (let i = 0; i < n; i++) {
    const t = document.createElement("span");
    t.className = `tile ${st.hazards?.[i] ? "tile-dots" : "tile-bars"}${i < done ? " done" : ""}${started && i === done && st.phase !== "arrived" ? " now" : ""}`;
    strip.appendChild(t);
  }
  strip.hidden = n === 0;
}

async function present(output) {
  const s = guide.session;
  const gen = ++guide.gen;
  renderStatus(output.status || s.status());
  addLog("app", output.say);
  $("#spoken").textContent = output.say;
  const ev = output.events || [];
  if (ev.includes("stopListener")) stopTokenListener();
  if (ev.includes("vibrate")) vibrate(150);
  if (ev.includes("arrived")) vibrate([120, 80, 120, 80, 300]);
  if (ev.includes("slower")) changeRate(-0.15);
  if (ev.includes("faster")) changeRate(0.15);
  if (ev.includes("call")) {
    toast(`Calling ${settings.contactName} (simulated in the prototype)`);
    const f = Loc.current(120000) || Loc.latest;
    if (f) addLog("app", `Location sent with the call: ${mapsLink(f)} (accurate to about ${f.acc} m).`, "demo");
  }
  if (ev.includes("lang")) switchLanguage(s.lang);
  trip.track(output, s);
  guide.lastSpoken = output.say;
  setMicState("speaking");
  await Speech.speak(output.say);
  // A short pause so the microphone doesn't catch the end of our own voice.
  await new Promise((r) => setTimeout(r, 400));
  if (gen !== guide.gen || guide.listening) return; // the user interrupted
  setMicState("idle");
  resetIdleTimer();
  if (s.status().listening) startTokenListener();
  else if (shouldAutoListen()) listen(true);
}

function shouldAutoListen() {
  const s = guide.session;
  return settings.autoListen && currentView === "guide" && Speech.sttSupported && !micDenied &&
    !document.hidden && !["paused"].includes(s.phase) && settings.appVoice;
}

async function listen(auto = false, { quiet = false } = {}) {
  if (!guide.session) return;
  if (guide.listening) { Speech.stopOnce(); return; }
  if (!Speech.sttSupported) { banner("Voice input needs Chrome or Edge. For this demo you can type in Demo tools instead."); return; }
  if (micDenied) { banner("The microphone is blocked. Allow it in your browser's site settings, or type in Demo tools for this demo."); return; }
  clearTimeout(guide.idleTimer);
  stopTokenListener();
  Speech.cancel();
  guide.gen++;
  guide.listening = true;
  setMicState("thinking");
  const res = await Speech.listenOnce({
    // The tone means "speak now", so it plays only once the mic is really on.
    // In quiet mode (after a few silences) it keeps listening without beeping.
    onStart: () => { setMicState("listening"); if (!quiet) tone("start"); },
  });
  guide.listening = false;
  if (!quiet || !res.error) tone("stop");
  setMicState("idle");
  if (res.error) return handleListenError(res.error, auto);
  guide.silenceCount = 0;
  await handleUtterance(res.alternatives, "spoken");
}

async function handleListenError(err, auto) {
  const s = guide.session;
  if (err === "aborted") {
    if (s.status().listening) startTokenListener();
    return;
  }
  if (err === "silence") {
    guide.silenceCount += 1;
    if (guide.silenceCount <= 1) return present({ ...s.silence() });
    if (s.status().listening) { setMicState("token"); startTokenListener(); return; }
    // A blind user can't be asked to find the screen, so we never stop
    // listening. Second silence: one reminder. After that, listen quietly
    // (no beeps, no talking), and check in once a minute.
    if (guide.silenceCount === 2) {
      guide.quietSince = Date.now();
      return present({ say: tr("keepListening"), events: [], status: s.status() });
    }
    if (Date.now() - guide.quietSince > 60000) {
      guide.quietSince = Date.now();
      return present({ say: tr("idleCheck"), events: [], status: s.status() });
    }
    if (!shouldAutoListen()) { setMicState("resting"); return; }
    return setTimeout(() => { if (!guide.listening && !Speech.speaking && currentView === "guide") listen(true, { quiet: true }); }, 250);
  }
  if (err === "denied") {
    micDenied = true;
    banner("The microphone is blocked. Allow it in your browser's site settings. For this demo you can also type in Demo tools.");
    return present({ say: tr("micBlocked"), events: [], status: s.status() });
  }
  if (err === "offline") {
    banner("No internet. Chrome needs internet to understand speech. Saved routes still open offline.");
    return present({ say: tr("needInternet"), events: [], status: s.status() });
  }
  if (err === "nomic") banner("No microphone was found. For this demo you can type in Demo tools.");
}

async function handleUtterance(alternatives, how) {
  const s = guide.session;
  const transcript = alternatives[0]?.transcript ?? alternatives[0] ?? "";
  // If the microphone caught the end of our own sentence, ignore it and listen again.
  if (how === "spoken" && isEcho(transcript)) {
    addLog("user", transcript, "my own voice, ignored");
    return listen(true);
  }
  const li = addLog("user", transcript, how);
  setMicState("thinking");
  // Layer 1: the offline reply engine. Instant, private, works without internet.
  let intent = parseAlternatives(alternatives, ctxFor(s));
  intent.source = "offline engine";
  const sc = alternatives[0]?.confidence;
  const unplaced = intent.action === "unclear" || intent.action === "offtopic";
  const unsure = (intent.confidence ?? 1) < 0.7;
  // A "crisp" reply is one of the short phrases the guide asks for ("yes,
  // reached", "haan pahunch gaye", "not yet", "help me"): answered instantly.
  // Anything longer is free speech, and with AI on it gets a second opinion.
  const words = String(transcript).trim().split(/\s+/).filter(Boolean).length;
  const freeSpeech = words > 4 && s.phase !== "choose";

  // Layer 2: AI (Gemini, then Groq) when layer 1 isn't sure, for questions,
  // and for longer free speech. Short clear replies never wait for it.
  if (aiOn() && (unplaced || unsure || intent.action === "question" || freeSpeech)) {
    if (aiCooling()) {
      intent.source = "offline engine (AI busy, skipped)";
    } else {
      // A soft tick if Gemini is slow, so a blind user knows it's working.
      const tick = setTimeout(() => tone("tick"), 700);
      const ai = await aiUnderstand(settings, {
        transcript, lang: s.lang, phase: s.phase, current: s.step, previous: s.steps[s.index - 1], routes: s.routes,
      });
      clearTimeout(tick);
      if (ai) intent = mergeUnderstanding(intent, ai);
      else intent.source = "offline engine (AI didn't answer)";
      showAIStatus();
    }
  }
  tagLog(li, intent);

  // Weak recognition in a noisy room: ask for one clear word.
  const stillUnplaced = intent.action === "unclear" || intent.action === "offtopic";
  if (how === "spoken" && typeof sc === "number" && sc > 0 && sc < 0.45 && stillUnplaced) {
    return present(s.noisy());
  }
  trip.reply(intent, how);
  const out = s.handle(intent);
  // The AI's short acknowledgement goes first; the route's own instructions follow.
  if (intent.ack && out?.say && !["next", "yes"].includes(intent.action)) out.say = `${intent.ack} ${out.say}`;
  return present(out);
}

// When the offline engine and the AI disagree, the more careful reading wins.
// Moving someone on ("next"/"yes") is the only risky choice, so the AI may
// stop a "next", but may never turn a stop into a "next".
const MOVES_ON = new Set(["next", "yes"]);
const STOPS = new Set(["notyet", "lost", "problem", "overshoot", "help", "call", "pause", "battery"]);
function mergeUnderstanding(offline, ai) {
  const aiSure = (ai.confidence ?? 0) >= 0.6;
  if (MOVES_ON.has(ai.action) && STOPS.has(offline.action)) {
    return { ...offline, source: `offline engine (kept: safer than ${ai.source})` };
  }
  if (!aiSure && offline.action !== "unclear" && offline.action !== "offtopic") return offline;
  // The AI alone says "you've arrived" when the offline engine heard no such
  // thing: only accept it if the AI is very sure, otherwise double-check first.
  if (MOVES_ON.has(ai.action) && !MOVES_ON.has(offline.action) && (ai.confidence ?? 0) < 0.85) {
    return { ...ai, confidence: 0.6, hedged: true };
  }
  return ai;
}

function isEcho(transcript) {
  const heard = normalise(transcript).replace(/\?/g, "");
  const said = normalise(guide.lastSpoken || "").replace(/\?/g, "");
  return heard.split(" ").length >= 3 && said.includes(heard);
}

function resetIdleTimer() {
  clearTimeout(guide.idleTimer);
  const s = guide.session;
  if (!s || s.phase !== "step" || s.status().listening) return;
  guide.idleTimer = setTimeout(() => {
    if (currentView !== "guide" || guide.listening || Speech.speaking) return;
    guide.silenceCount = 0;
    present({ say: tr("idleCheck"), events: [], status: s.status() });
  }, 60000);
}

// ---- Awaaz Listener: waits for the token number to be announced ----
function startTokenListener() {
  const s = guide.session;
  if (!s.status().listening) return;
  setMicState("token");
  if (guide.tokenOn) return;
  guide.tokenOn = true;
  if (!Speech.sttSupported || micDenied) return;
  Speech.startContinuous((text, conf, isFinal) => {
    if (Speech.speaking || guide.simulating || !guide.tokenOn) return;
    const m = matchAnnouncement(text, s.token, conf);
    if (m.match) return onTokenCalled(m.counter, text);
    if (m.other) return; // someone else's number was called
    if (isFinal) {
      const i = parseIntent(text, ctxFor(s));
      // The person saying their own number ("P305") or their counter while
      // waiting means it was called.
      // Anything naming a different token is someone else's call: ignore it.
      if (i.token_number && !sameToken(i.token_number, s.token)) return;
      const own = i.action === "token" && i.token_number && sameToken(i.token_number, s.token);
      if (own) i.action = "heard";
      if (["heard", "counter", "gonow", "lost", "help", "call", "repeat", "pause", "problem", "battery"].includes(i.action)) {
        stopTokenListener();
        addLog("user", text, "spoken");
        present(s.handle(i));
      }
    }
  });
}

// "P305" and "p 305" are the same token; "A305" is not. A token said without
// a letter matches on the number.
function sameToken(a, b) {
  const x = splitToken(String(a).toUpperCase()), y = splitToken(String(b).toUpperCase());
  if (x.num !== y.num) return false;
  return !x.letter || !y.letter || soundsAlike(x.letter, y.letter);
}

function stopTokenListener() {
  if (!guide.tokenOn) return;
  guide.tokenOn = false;
  Speech.stopContinuous();
}

function onTokenCalled(counter, heard, logIt = true) {
  stopTokenListener();
  if (logIt) addLog("announce", heard, "heard by Awaaz Listener");
  vibrate([200, 100, 200, 100, 200]);
  present(guide.session.tokenCalled(counter));
}

async function simulateAnnouncement() {
  const s = guide.session;
  if (!s.token) return;
  guide.simulating = true;
  stopTokenListener();
  // For a place with counter rows, call a counter that exists there.
  const row = s.route?.counters?.rows?.[0];
  const demoCounter = row ? `${row.prefix || ""}${Math.min(row.first + 2, row.last)}` : "";
  const text = tr("announcement", { token: s.token, counter: s.counter || s.route?.demo_counter || demoCounter || s.route?.default_counter || "3" });
  addLog("announce", text, "sample announcement, matched by Awaaz Listener");
  Speech.cancel();
  const oldRate = Speech.rate;
  Speech.rate = 1.05;
  await Speech.speak(text);
  Speech.rate = oldRate;
  guide.simulating = false;
  // The sample announcement goes through the same matcher as live audio.
  const m = matchAnnouncement(text, s.token);
  if (m.match) onTokenCalled(m.counter, text, false);
}

// ---- language ----
function switchLanguage(lang) {
  settings = store.saveSettings({ lang });
  applySettings();
  const s = guide.session;
  if (s && ["choose", "arrived"].includes(s.phase)) { s.routes = guideRoutes(lang); s.place = placeFor(lang); }
  checkVoice(lang);
}

function checkVoice(lang) {
  if (lang !== "hi" || !Speech.ttsSupported) return;
  setTimeout(() => {
    if (!Speech.hasVoiceFor("hi")) {
      banner("No Hindi voice is installed on this device, so Hindi may sound wrong. On Android: Settings › Text-to-speech › install Hindi. On a computer, Chrome includes 'Google हिन्दी'.");
    }
  }, 800);
}

// ---- wire up the guide ----
async function startGuide(lang = settings.lang) {
  if (guide.session || guide.starting) return;
  guide.starting = true;
  switchLanguage(lang);
  $("#guide-start").hidden = true;
  $("#guide-live").hidden = false;
  $("#step-text").textContent = "Finding where you are…";
  if (settings.trackLocation) startTracking();
  guide.place = await pickPlace();
  guide.starting = false;
  guide.session = newSession();
  keepAwake();
  guide.silenceCount = 0;
  $("#btn-mic").focus();
  present(guide.session.start());
}

function talkNow() {
  if (!guide.session) return startGuide();
  if (Speech.speaking) Speech.cancel();
  guide.silenceCount = 0;
  listen(false);
}

$("#btn-start-en").addEventListener("click", () => startGuide("en"));
$("#btn-start-hi").addEventListener("click", () => startGuide("hi"));
$("#btn-mic").addEventListener("click", talkNow);

// Tap anywhere on the guide screen to talk. A blind user doesn't have to find
// a button. With TalkBack, the mic button keeps focus, so a double-tap anywhere
// activates it.
$("#view-guide").addEventListener("click", (e) => {
  if (e.target.closest("#btn-mic, .start-panel, .demo-panel, a, input, textarea, select, button, summary, details")) return;
  talkNow();
});

$("#btn-simulate").addEventListener("click", simulateAnnouncement);
$("#type-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const v = $("#type-input").value.trim();
  if (!v || !guide.session) return;
  $("#type-input").value = "";
  Speech.cancel();
  handleUtterance([{ transcript: v }], "typed");
});
document.addEventListener("keydown", (e) => {
  if (e.code !== "Space" || currentView !== "guide") return;
  const tag = document.activeElement?.tagName;
  if (["INPUT", "TEXTAREA", "SELECT", "BUTTON", "SUMMARY"].includes(tag)) return;
  e.preventDefault();
  talkNow();
});

// ================================================================== PHONE
const phone = { session: null, on: false, started: 0, timer: null, buffer: "", resume: null, mode: "" };

function phoneText(t) {
  return t
    .replace("Say 'yes, start' to begin.", "Press 1 to start.")
    .replace("Say 'yes, start' to begin, or 'no, another place' to pick again.", "Press 1 to start, or 3 to pick another place.")
    .replace("What's the number on your token?", "Type the number on your token, then press hash.")
    .replace("Okay. Tell me the number on your token again.", "Okay. Type the number on your token again, then press hash.")
    .replace(/Say 'yes, reached' when you're there\./g, "Press 1 when you're there.")
    .replace(/Say 'yes, reached' when you get there\./g, "Press 1 when you get there.")
    .replace(/Then say 'yes, reached' when you're back on track\./g, "Then press 1 when you're back on track.")
    .replace("Say 'yes, reached' when you're there, or say 'help me'.", "Press 1 when you're there, or 0 for help.")
    .replace("Say 'yes, reached' when you're there, or 'help me'.", "Press 1 when you're there, or 0 for help.")
    .replace("Say 'yes, reached' when you get there, or 'help me'.", "Press 1 when you get there, or 0 for help.")
    .replace("Say 'yes, reached', 'repeat that' or 'help me'.", "Press 1 when you're there, 2 to repeat, or 0 for help.")
    .replace("Whenever you're there, say 'yes, reached'. Or say 'help me'.", "Press 1 when you're there, or 0 for help.")
    .replace(/Say '[^.]+?' or '[^.]+?'\./g, "Press 1 for yes, or 3 for no.")
    .replace("Then tell me your token number.", "Then type your token number and press hash.")
    .replace("Say my number if you hear it first.", "Press 1 when you hear your number.")
    .replace("I'll listen for your number.", "Press 1 when you hear your number called.")
    .replace(/I'll listen for number (\d+)\./, "Press 1 when you hear number $1 called.")
    .replace("Say continue when you're ready.", "Press 1 when you're ready.")
    .replace("Say 'repeat that' to hear your step.", "Press 2 to hear your step.")
    .replace("Or say 'help me', and I'll call", "Or press 0, and I'll call")
    .replace("If you can't find it, say 'I'm lost'.", "If you can't find it, press 9.")
    .replace("Say new trip when you want to go somewhere else.", "You can hang up now.");
}

function phoneWelcome() {
  const rs = phone.session.routes.slice(0, 9);
  return `Welcome to the AwaazSaathi helpline. ${rs.map((r, i) => `Press ${i + 1} for ${r.building}.`).join(" ")} Or press Speak and say the place.`;
}

function phoneSay(text) {
  const t = phoneText(text);
  $("#phone-say").textContent = t;
  Speech.speak(t);
}

function phoneOut(o) {
  phoneSay(o.say);
  const s = phone.session;
  if (s.phase === "arrived" && s.mode === "return") store.savePhoneState(null);
  else if (s.routeId) store.savePhoneState(s.toJSON());
}

function phoneTick() {
  const sec = Math.floor((Date.now() - phone.started) / 1000);
  $("#phone-timer").textContent = `Connected ${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
}

function phoneConnect() {
  phone.on = true;
  phone.started = Date.now();
  phone.buffer = "";
  $("#phone-buffer").textContent = "";
  phoneTick();
  phone.timer = setInterval(phoneTick, 1000);
  $("#phone-call").textContent = "Hang up";
  $("#phone-speak").disabled = !Speech.sttSupported;
  $("#phone-drop").disabled = false;
  phone.session = new GuideSession(routesFor("en"), { contact: { name: settings.contactName }, lang: "en" });
  const saved = store.getPhoneState();
  const r = saved && phone.session.routes.find((x) => x.id === saved.routeId);
  if (saved && r && saved.phase !== "choose" && saved.phase !== "confirmRoute") {
    phone.resume = saved;
    phoneSay(`Welcome back to AwaazSaathi. Your call was cut off at step ${saved.index + 1} of ${r.building}. Press 1 to continue from there, or 2 to start again.`);
  } else {
    phone.resume = null;
    phoneSay(phoneWelcome());
  }
}

function phoneEnd(dropped) {
  phone.on = false;
  clearInterval(phone.timer);
  Speech.cancel();
  Speech.stopOnce();
  $("#phone-call").textContent = dropped ? "Call again" : "Call";
  $("#phone-speak").disabled = true;
  $("#phone-drop").disabled = true;
  $("#phone-timer").textContent = dropped ? "Call dropped" : "Call ended";
  if (dropped) {
    if (phone.session?.routeId) store.savePhoneState(phone.session.toJSON());
    toast("Call dropped. Press Call again to carry on from the same step.");
  } else {
    store.savePhoneState(null);
  }
}

function phoneKey(k) {
  if (!phone.on) { toast("Press Call first."); return; }
  Speech.cancel();
  const s = phone.session;
  const handle = (action, extra = {}) => phoneOut(s.handle({ action, confidence: 1, text: `key ${k}`, ...extra }));

  if (phone.resume) {
    if (k === "1") {
      s.restore(phone.resume);
      phone.resume = null;
      const text = s.phase === "step" ? s.stepText() : s.lastPrompt;
      return phoneOut({ say: `Continuing from where you were. ${text}` });
    }
    if (k === "2") {
      phone.resume = null;
      store.savePhoneState(null);
      return phoneSay(phoneWelcome());
    }
    return;
  }

  if (s.phase === "choose") {
    const r = s.routes[parseInt(k, 10) - 1];
    if (r) return phoneOut(s.chooseRoute(r.id));
    return phoneSay(phoneWelcome());
  }

  // Typing a token number at the token machine step
  if (s.phase === "step" && s.step?.wait_action === "get_token" && /\d/.test(k) && (phone.buffer || k !== "0")) {
    phone.buffer += k;
    $("#phone-buffer").textContent = phone.buffer;
    return;
  }
  if (k === "#") {
    if (phone.buffer) {
      const n = phone.buffer;
      phone.buffer = "";
      $("#phone-buffer").textContent = "";
      return handle("token", { token_number: n });
    }
    return;
  }

  const listening = s.status().listening;
  switch (k) {
    case "1":
      if (s.phase === "arrived") return handle("return");
      return handle(listening ? "heard" : s.phase === "paused" ? "resume" : "next");
    case "2":
    case "*":
      return handle("repeat");
    case "3":
      if (["confirmRoute", "confirmToken", "lost", "help", "arrived"].includes(s.phase)) return handle("no");
      return handle("back");
    case "0":
      return handle("help");
    case "7":
      return handle("call");
    case "8":
      return handle("ask");
    case "9":
      return handle("lost");
    default:
      return phoneSay("Press 1 for next, 2 to repeat, 3 to go back, or 0 for help.");
  }
}

$("#phone-call").addEventListener("click", () => (phone.on ? phoneEnd(false) : phoneConnect()));
$("#phone-drop").addEventListener("click", () => phoneEnd(true));
$$(".keypad button").forEach((b) => b.addEventListener("click", () => phoneKey(b.dataset.key)));
$("#phone-speak").addEventListener("click", async () => {
  if (!phone.on) return;
  Speech.cancel();
  $("#phone-speak").textContent = "Listening…";
  const res = await Speech.listenOnce({ onStart: () => tone("start") });
  tone("stop");
  $("#phone-speak").textContent = "Speak";
  if (res.error) return phoneSay(res.error === "silence" ? "I didn't hear you. Press Speak and try again, or use the keypad." : "Voice isn't available. Please use the keypad.");
  const s = phone.session;
  const intent = parseAlternatives(res.alternatives, ctxFor(s));
  phoneOut(s.handle(intent));
});

// ================================================================== VOLUNTEER
const vol = { checkpoints: [], editingId: null, dictating: false, location: null, rows: [] };

SAMPLE_NARRATIONS.forEach((n) => {
  const o = document.createElement("option");
  o.value = n.id;
  o.textContent = n.title;
  $("#vol-sample").appendChild(o);
});
$("#vol-locate").addEventListener("click", async () => {
  const out = $("#vol-loc-out");
  out.textContent = "Getting a precise location. Stand still at the start point…";
  // Wait up to 20 seconds for a reading within 15 m, showing progress.
  const here = await preciseFix({ goodAcc: 15, timeout: 20000, onProgress: (f) => { out.textContent = `Getting a precise location… accurate to about ${f.acc} m so far. Stand still.`; } });
  if (!here) { out.textContent = `Couldn't get your location. ${Loc.problem || "Allow location for this site and try again, standing at the start point."}`; return; }
  if (here.acc > 50) out.textContent = `Only accurate to about ${here.acc} m. Saved anyway; try again outside or near a window for a better fix.`;
  vol.location = { lat: +here.lat.toFixed(6), lng: +here.lng.toFixed(6) };
  out.textContent = `Saved: ${vol.location.lat}, ${vol.location.lng} (accurate to about ${here.acc} m). Phones within 300 m will offer this place's routes.${here.acc > 50 ? " The fix was rough; save it again for a better one." : ""}`;
});
$("#vol-sample").addEventListener("change", (e) => {
  const n = SAMPLE_NARRATIONS.find((x) => x.id === e.target.value);
  if (!n) return;
  $("#vol-building").value = n.building;
  $("#vol-destination").value = n.destination;
  $("#vol-short").value = n.short || "";
  $("#vol-building-hi").value = n.hi?.building || "";
  $("#vol-destination-hi").value = n.hi?.destination || "";
  $("#vol-short-hi").value = n.hi?.spoken_name || "";
  $("#vol-text").value = n.text;
  vol.editingId = null;
});

function stopDictation() {
  if (!vol.dictating) return;
  vol.dictating = false;
  Speech.stopContinuous();
  $("#vol-record").textContent = "Record narration";
  $("#vol-return-record").textContent = "Record the way back";
  $("#vol-newcp").disabled = true;
  $("#vol-ai-note").textContent = "";
}
$("#vol-record").addEventListener("click", () => startDictation("#vol-text", "#vol-record"));
$("#vol-return-record").addEventListener("click", () => startDictation("#vol-return-text", "#vol-return-record"));
function startDictation(target, button) {
  if (vol.dictating) return stopDictation();
  if (!Speech.sttSupported) { toast("Recording needs Chrome or Edge. You can paste a transcript instead."); return; }
  vol.dictating = true;
  vol.target = target;
  $(button).textContent = "Stop recording";
  $("#vol-newcp").disabled = false;
  const ta = $(target);
  Speech.startContinuous((text, conf, isFinal) => {
    if (!isFinal) { $("#vol-ai-note").textContent = `Hearing: ${text}`; return; }
    $("#vol-ai-note").textContent = "";
    if (/^\s*(stop recording|recording band karo)[.!]?\s*$/i.test(text)) return stopDictation();
    // Hands-free recording: the volunteer says "next checkpoint" (or "agla
    // checkpoint") instead of tapping. Whatever came before it in the same
    // breath still goes into the current checkpoint.
    const parts = text.split(/\b(?:next checkpoint|new checkpoint|agla checkpoint|naya checkpoint|अगला चेकपॉइंट|नया चेकपॉइंट)\b[.,]?/i);
    parts.forEach((part, i) => {
      if (i > 0) markCheckpoint();
      const t = part.trim();
      if (!t) return;
      const sep = ta.value && !/\s$/.test(ta.value) ? " " : "";
      ta.value += sep + t.replace(/^\w/, (c) => c.toUpperCase()) + (/[.?!।]$/.test(t) ? "" : ".");
    });
  });
}
function markCheckpoint() {
  const ta = $(vol.target || "#vol-text");
  ta.value = ta.value.trimEnd() + "\n\n";
  tone("ok");
  toast("New checkpoint marked");
}
$("#vol-newcp").addEventListener("click", markCheckpoint);

const CP_FIELDS_HI = [
  ["instruction", "Instruction in Hindi", true],
  ["arrival_cue", "Arrival cue in Hindi (needed when the English one is filled in)"],
  ["backup_cue", "Backup cue in Hindi"],
  ["overshoot_warning", "If they go too far, in Hindi"],
  ["ask_phrase", "Line to ask someone, in Hindi"],
  ["hazard", "Hazard in Hindi"],
];
const CP_FIELDS = [
  ["instruction", "Instruction", true],
  ["arrival_cue", "Arrival cue (how they know they're there)"],
  ["backup_cue", "Backup cue (a second thing to check)"],
  ["overshoot_warning", "If they go too far"],
  ["ask_phrase", "Line to ask someone nearby"],
  ["hazard", "Hazard to warn about first"],
];

function renderFlags(cp, el) {
  const flags = flagsFor(cp);
  el.innerHTML = flags.length
    ? flags.map((f) => `<li>${esc(f.text)}</li>`).join("")
    : `<li class="ok">Looks usable without sight.</li>`;
  el.closest(".cp").classList.toggle("has-flags", flags.length > 0);
}

function renderCheckpoints() {
  const wrap = $("#vol-checkpoints");
  wrap.innerHTML = "";
  vol.checkpoints.forEach((cp, i) => {
    const card = document.createElement("div");
    card.className = "card cp";
    card.innerHTML = `
      <div class="cp-head"><h3>Checkpoint ${i + 1}</h3><button class="btn btn-alert" data-del="${i}">Remove</button></div>
      <ul class="flags" aria-live="polite"></ul>
      ${CP_FIELDS.map(([k, label, big]) => `<label>${label}${big ? `<textarea rows="3" data-k="${k}">${esc(cp[k])}</textarea>` : `<input data-k="${k}" value="${esc(cp[k])}">`}</label>`).join("")}
      <details class="cp-hi"${cp.hi?.instruction ? " open" : ""}>
        <summary>Hindi${cp.hi?.instruction ? "" : " (not added yet)"}</summary>
        ${CP_FIELDS_HI.map(([k, label, big]) => `<label>${label}${big ? `<textarea rows="3" lang="hi" data-hi="${k}">${esc(cp.hi?.[k])}</textarea>` : `<input lang="hi" data-hi="${k}" value="${esc(cp.hi?.[k])}">`}</label>`).join("")}
      </details>
      <label>What happens here?
        <select data-k="wait_action">
          <option value="">Just walk to the next point</option>
          <option value="get_token" ${cp.wait_action === "get_token" ? "selected" : ""}>They get a token (the guide asks for the number)</option>
          <option value="listen_token" ${cp.wait_action === "listen_token" ? "selected" : ""}>They wait for their number to be called</option>
          <option value="go_counter" ${cp.wait_action === "go_counter" ? "selected" : ""}>They go to the counter that's called</option>
        </select>
      </label>
      ${cp.wait_action === "go_counter" ? `<p class="muted">The directions for this step are built on the day from the counter rows below, so the instruction above can stay short.</p>` : ""}`;
    wrap.appendChild(card);
    const flagsEl = $(".flags", card);
    renderFlags(cp, flagsEl);
    $$("[data-hi]", card).forEach((input) => input.addEventListener("input", () => {
      cp.hi = { ...(cp.hi || {}), [input.dataset.hi]: input.value };
    }));
    $$("[data-k]", card).forEach((input) => input.addEventListener("input", () => {
      cp[input.dataset.k] = input.value;
      if (input.dataset.k === "wait_action") return renderCheckpoints();
      renderFlags(cp, flagsEl);
    }));
    $("[data-del]", card).addEventListener("click", () => {
      vol.checkpoints.splice(i, 1);
      renderCheckpoints();
    });
  });
  $("#vol-submit-row").hidden = vol.checkpoints.length === 0;
  $("#vol-return").hidden = vol.checkpoints.length === 0;
  $("#vol-counters").hidden = vol.checkpoints.length === 0;
  if (vol.checkpoints.some((c) => c.wait_action === "go_counter") && !vol.rows.length) addRow();
  else renderRows();
}

// ---------- counter rows ----------
const ROW_FIELDS = [
  ["lead", "How to get to this row from where people wait", true, "Stand up and turn left. Walk about six steps until your cane touches the counter wall."],
  ["along", "How to walk along the row", true, "Turn right and walk with the counters on your right, sliding your hand along the ledge."],
  ["divider", "What you feel between two counters", false, "glass partition"],
  ["back", "From the end of the row back to where they waited", true, "Then turn left and walk about six steps back to the first row of chairs."],
  ["backup", "Something else they can check at each counter (optional)", false, "a small slot in the glass at chest height"],
  ["hazard", "Anything to be careful of on the way (optional)", false, "a small raised step at the doorway"],
];
function addRow() {
  vol.rows.push({ prefix: "", first: 1, last: 6, side: "right", lead: "", along: "", divider: "", back: "", backup: "", hazard: "", hi: {} });
  renderRows();
}
function renderRows() {
  const wrap = $("#vol-rows");
  if (!wrap) return;
  wrap.innerHTML = "";
  vol.rows.forEach((row, i) => {
    const el = document.createElement("div");
    el.className = "cp counter-row";
    el.innerHTML = `
      <div class="cp-head"><h3>Row ${esc(row.prefix || "")}${row.first}–${esc(row.prefix || "")}${row.last}</h3><button class="btn btn-alert" type="button" data-del-row>Remove row</button></div>
      <div class="row-nums">
        <label>Letter <span class="muted">(A, B… or empty)</span><input data-r="prefix" maxlength="1" value="${esc(row.prefix)}"></label>
        <label>First counter<input data-r="first" inputmode="numeric" value="${esc(row.first)}"></label>
        <label>Last counter<input data-r="last" inputmode="numeric" value="${esc(row.last)}"></label>
        <label>Counters are on their
          <select data-r="side"><option value="right"${row.side === "right" ? " selected" : ""}>right</option><option value="left"${row.side === "left" ? " selected" : ""}>left</option></select>
        </label>
      </div>
      ${ROW_FIELDS.map(([k, label, big, ph]) => `<label>${label}${big ? `<textarea rows="2" data-r="${k}" placeholder="${esc(ph)}">${esc(row[k])}</textarea>` : `<input data-r="${k}" placeholder="${esc(ph)}" value="${esc(row[k])}">`}</label>`).join("")}
      <details class="cp-hi"${row.hi?.lead ? " open" : ""}>
        <summary>Hindi${row.hi?.lead ? "" : " (not added yet)"}</summary>
        ${ROW_FIELDS.map(([k, label, big]) => `<label>${label}, in Hindi${big ? `<textarea rows="2" lang="hi" data-rhi="${k}">${esc(row.hi?.[k])}</textarea>` : `<input lang="hi" data-rhi="${k}" value="${esc(row.hi?.[k])}">`}</label>`).join("")}
      </details>`;
    wrap.appendChild(el);
    $$("[data-r]", el).forEach((input) => input.addEventListener("input", () => {
      const k = input.dataset.r;
      row[k] = k === "first" || k === "last" ? Number(input.value) || 0 : k === "prefix" ? input.value.toUpperCase().replace(/[^A-Z]/g, "") : input.value;
      if (["prefix", "first", "last"].includes(k)) $("h3", el).textContent = `Row ${row.prefix}${row.first}–${row.prefix}${row.last}`;
    }));
    $$("[data-rhi]", el).forEach((input) => input.addEventListener("input", () => { row.hi = { ...(row.hi || {}), [input.dataset.rhi]: input.value }; }));
    $("[data-del-row]", el).addEventListener("click", () => { vol.rows.splice(i, 1); renderRows(); });
  });
}
$("#vol-add-row").addEventListener("click", addRow);

// The rows as the engine reads them, or null if none are complete.
function buildCounters() {
  const ok = (r) => r.first > 0 && r.last >= r.first && r.lead.trim() && r.along.trim() && r.divider.trim() && r.back.trim();
  const rows = vol.rows.filter(ok).map((r) => {
    const hiOk = ["lead", "along", "divider", "back"].every((k) => r.hi?.[k]?.trim());
    const plural = (w) => (/s$/i.test(w) ? w : `${w}s`);
    const row = {
      prefix: r.prefix || "", first: r.first, last: r.last, side: r.side,
      lead: r.lead.trim(), along: r.along.trim(), divider: r.divider.trim(), dividers: plural(r.divider.trim()),
      back: r.back.trim(), backup: r.backup.trim(), hazard: r.hazard.trim(),
    };
    if (hiOk) row.hi = { lead: r.hi.lead.trim(), along: r.hi.along.trim(), divider: r.hi.divider.trim(), dividers: r.hi.divider.trim(), back: r.hi.back.trim(), backup: (r.hi.backup || "").trim(), hazard: (r.hi.hazard || "").trim() };
    return row;
  });
  if (!rows.length) return null;
  const hub = $("#vol-hub-cue").value.trim(), hubHi = $("#vol-hub-cue-hi").value.trim();
  return { hub_cue: hub, ...(hubHi ? { hi: { hub_cue: hubHi } } : {}), rows, hindi: rows.every((r) => r.hi) && !!hubHi };
}

$("#vol-convert").addEventListener("click", async () => {
  stopDictation();
  const text = $("#vol-text").value;
  if (!text.trim()) { toast("Add a narration first, or pick a sample."); return; }
  let cps = null;
  if (aiOn()) {
    $("#vol-ai-note").textContent = "Asking the AI to draft checkpoints…";
    // Draft in the language the volunteer actually spoke, not the guide's language.
    const lang = hasDevanagari(text) ? "hi" : "en";
    const draft = await aiCheckpoints(settings, text, lang);
    cps = draft ? keepToNarration(draft, text, lang) : null;
    // The AI doesn't decide what happens at a step; the volunteer's words do.
    const paras = text.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
    if (cps) cps = cps.map((c, i) => ({ ...c, wait_action: detectWaitAction(paras[i] || c.instruction || "") }));
    $("#vol-ai-note").textContent = cps
      ? "Tidied by the AI, keeping only what you said. Check every cue: the flags below are AwaazSaathi's own checks."
      : draft ? "The AI's draft added things you didn't say, so the offline converter was used." : "The AI didn't answer, so the offline converter was used.";
  }
  if (!cps) {
    if (!aiOn()) $("#vol-ai-note").textContent = "AI key not set, so the offline converter was used.";
    cps = narrationToCheckpoints(text);
  }
  vol.checkpoints = cps.map((c) => ({
    instruction: c.instruction || "", arrival_cue: c.arrival_cue || "", backup_cue: c.backup_cue || "",
    overshoot_warning: c.overshoot_warning || "", ask_phrase: c.ask_phrase || "", hazard: c.hazard || "", wait_action: c.wait_action || "",
    ...(c.hi ? { hi: c.hi } : {}),
  }));
  renderCheckpoints();
  $("#vol-status").textContent = "";
  $("#vol-checkpoints").querySelector("h3")?.focus?.();
});
$("#vol-add").addEventListener("click", () => {
  vol.checkpoints.push({ instruction: "", arrival_cue: "", backup_cue: "", overshoot_warning: "", ask_phrase: "", hazard: "", wait_action: "" });
  renderCheckpoints();
});

const KW_STOP = new Set("the of and a an to at for in on main head".split(" "));
function keywordsFor(building, destination, short = "") {
  const words = `${short} ${building} ${destination}`.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !KW_STOP.has(w));
  // The first keyword is what the guide reads out when it lists places.
  return [...new Set([short.toLowerCase(), building.toLowerCase(), destination.toLowerCase(), ...words].filter(Boolean))];
}

$("#vol-submit").addEventListener("click", () => {
  const building = $("#vol-building").value.trim();
  const destination = $("#vol-destination").value.trim();
  let steps = vol.checkpoints.filter((c) => c.instruction.trim() || c.wait_action === "go_counter");
  if (!building || !destination) { $("#vol-status").textContent = "Add the building and destination first."; return; }
  if (!steps.length) { $("#vol-status").textContent = "Add at least one checkpoint with an instruction."; return; }
  // Counters called on the day: the rows, and a "go to your counter" step.
  const counters = buildCounters();
  const hasGo = steps.some((c) => c.wait_action === "go_counter");
  if (hasGo && !counters) {
    $("#vol-status").textContent = "A checkpoint is set to \"Go to the counter that's called\", but no counter row is complete. Fill in at least one row: letter or numbers, how to get there, how to walk along it, what's between counters, and the way back.";
    return;
  }
  let counterNote = "";
  if (counters) {
    if (!hasGo) steps = [...steps, { instruction: "", arrival_cue: "", backup_cue: "", overshoot_warning: "", ask_phrase: "", hazard: "", wait_action: "go_counter" }];
    const names = counters.rows.map((r) => `${r.prefix}${r.first}–${r.prefix}${r.last}`).join(", ");
    counterNote = ` Counters ${names} are built on the day${hasGo ? "" : " (a \"go to your counter\" step was added at the end)"}.`;
    if (!steps.some((c) => c.wait_action === "listen_token")) counterNote += " Tip: mark the waiting checkpoint \"They wait for their number to be called\", so the guide listens for the announcement.";
  }
  const existing = vol.editingId && store.getAllRoutes().find((r) => r.id === vol.editingId);
  // The way back, if the volunteer recorded one. Hindi paragraphs are matched
  // to the English checkpoints by position, so they must be the same count.
  const retText = $("#vol-return-text").value.trim();
  let returnSteps = retText ? narrationToCheckpoints(retText) : existing?.return_steps || [];
  const retHi = $("#vol-return-text-hi").value.trim().split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  let retNote = "";
  if (retText) {
    if (retHi.length && retHi.length === returnSteps.length) returnSteps = returnSteps.map((c, i) => ({ ...c, hi: { instruction: retHi[i] } }));
    else if (retHi.length) retNote = ` The Hindi way back has ${retHi.length} paragraphs but the English has ${returnSteps.length}, so the way back is English only.`;
    retNote = ` Way back: ${returnSteps.length} checkpoints.` + retNote;
  }
  // Hindi is offered only when the names and every checkpoint have Hindi text,
  // so a Hindi user never hears half a route in English.
  const hiB = $("#vol-building-hi").value.trim(), hiD = $("#vol-destination-hi").value.trim(), hiS = $("#vol-short-hi").value.trim();
  // A step counts as translated when it has a Hindi instruction, plus a Hindi
  // arrival cue if the English one has one (the guide uses it when someone's lost).
  const walkSteps = steps.filter((c) => c.wait_action !== "go_counter");
  const hiSteps = walkSteps.filter((c) => c.hi?.instruction?.trim() && (!c.arrival_cue?.trim() || c.hi?.arrival_cue?.trim())).length;
  const hindiReady = hiB && hiD && hiSteps === walkSteps.length && (!counters || counters.hindi);
  const hiKeywords = hindiReady ? [hiS, hiB, hiD].filter(Boolean).map((x) => toRoman(x).toLowerCase().trim()) : [];
  store.saveRoute({
    id: vol.editingId || `vol-${Date.now()}`,
    building, destination,
    keywords: [...new Set([...keywordsFor(building, destination, $("#vol-short").value.trim()), ...hiKeywords])],
    ...(hindiReady ? { hi: { building: hiB, destination: hiD, spoken_name: hiS || hiB, ...(counters ? { arrival_message: "आप काउंटर {counter} पर पहुँच गए हैं।" } : {}) } } : {}),
    // Half-finished Hindi names are kept so they're there when the route is edited.
    hi_draft: { building: hiB, destination: hiD, spoken_name: hiS },
    language: "en-IN",
    status: "review",
    sample: false,
    testing: true,
    last_verified: "Not verified",
    steps: steps.map((c) => ({ ...c })),
    return_steps: returnSteps,
    place_location: vol.location || existing?.place_location || null,
    ...(counters ? {
      counters: { hub_cue: counters.hub_cue, ...(counters.hi ? { hi: counters.hi } : {}), rows: counters.rows },
      arrival_message: "You've reached counter {counter}.",
    } : {}),
  });
  vol.editingId = null;
  vol.location = null;
  $("#vol-loc-out").textContent = "Stand at the entrance and save it, so phones that arrive here offer this place's routes on their own.";
  const hiNote = hindiReady ? " It will be offered in Hindi too."
    : hiSteps || hiB ? ` Hindi isn't complete yet (${hiSteps} of ${walkSteps.length} checkpoints have a Hindi instruction and arrival cue${hiB && hiD ? "" : ", and the Hindi building and destination names are needed"}), so it plays in English only.` : "";
  $("#vol-status").innerHTML = `Submitted for review.${esc(counterNote + retNote + hiNote)} <a href="#/admin">Open Admin</a> to verify and publish it.`;
  vol.rows = [];
  $("#vol-hub-cue").value = "";
  $("#vol-hub-cue-hi").value = "";
  $("#vol-return-text").value = "";
  $("#vol-return-text-hi").value = "";
});

// ================================================================== ADMIN
function routeFlags(r) {
  const all = [...r.steps, ...(r.return_steps || [])].flatMap((s) => flagsFor(s));
  const visual = all.filter((f) => f.kind === "visual").length;
  const placeholder = all.filter((f) => f.kind === "placeholder").length;
  return { total: all.length, visual, placeholder, blocking: visual + placeholder };
}

function renderAdmin() {
  const routes = store.getAllRoutes();
  const order = { review: 0, published: 1, disabled: 2 };
  routes.sort((a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3));
  const wrap = $("#admin-list");
  wrap.innerHTML = "";
  if (!routes.length) { wrap.innerHTML = `<p class="muted">No routes yet.</p>`; return; }
  for (const r of routes) {
    const f = routeFlags(r);
    const isUser = r.id.startsWith("vol-");
    const card = document.createElement("div");
    card.className = "card admin-route";
    const statusLabel = { review: "In review", published: "Published", disabled: "Disabled" }[r.status] || r.status;
    card.innerHTML = `
      <div class="row"><h2 style="margin:0">${esc(r.building)}: ${esc(r.destination)}</h2><span class="status ${esc(r.status)}">${statusLabel}</span></div>
      <p class="muted" style="margin:0">${r.steps.length} checkpoints, ${isUser ? "recorded by a volunteer" : "sample test data"}. Last checked: ${esc(r.last_verified)}.${r.place_location ? " Start point saved, so phones at this place find it on their own." : ""}</p>
      <p style="margin:0">${f.blocking ? `<strong style="color:var(--red)">${f.blocking} cue${f.blocking > 1 ? "s" : ""} must be fixed before publishing${f.placeholder ? " (template text still in [brackets])" : " (needs sight)"}.</strong> ` : ""}${f.total ? `${f.total} warning${f.total > 1 ? "s" : ""} in total.` : "No warnings."}</p>
      <details><summary>Show checkpoints</summary><ol class="steps-list">${r.steps.map((s) => `<li>${esc(s.instruction)}${s.arrival_cue ? ` <em>(arrival: ${esc(s.arrival_cue)})</em>` : ""}</li>`).join("")}</ol></details>
      <div class="row"></div>`;
    const row = $$(".row", card)[1];
    const button = (label, cls, fn, disabled = false) => {
      const b = document.createElement("button");
      b.className = `btn ${cls}`;
      b.textContent = label;
      b.disabled = disabled;
      b.addEventListener("click", fn);
      row.appendChild(b);
    };
    if (r.status !== "published") {
      button("Verify and publish", "btn-primary", () => {
        r.status = "published";
        r.last_verified = `${new Date().toLocaleDateString("en-IN")} (prototype review)`;
        store.saveRoute(r);
        toast(`${r.building} is now live in the guide.`);
        renderAdmin();
      }, f.blocking > 0);
    }
    if (r.status === "published") {
      button("Disable", "btn-alert", () => { r.status = "disabled"; store.saveRoute(r); renderAdmin(); });
    }
    if (isUser) {
      button("Edit", "", () => {
        vol.editingId = r.id;
        vol.location = null;
        const pl = r.place_location;
        $("#vol-loc-out").textContent = pl
          ? `Start point saved: ${pl.lat}, ${pl.lng}. Save it again only if you're standing at a better spot.`
          : "No start point saved yet. Stand at the entrance and save it.";
        $("#vol-building").value = r.building;
        $("#vol-destination").value = r.destination;
        $("#vol-short").value = r.keywords?.[0] && r.keywords[0] !== r.building.toLowerCase() ? r.keywords[0] : "";
        $("#vol-return-note").textContent = r.return_steps?.length ? `This route already has a way back with ${r.return_steps.length} checkpoints. Leave the box empty to keep it.` : "";
        const hiNames = r.hi || r.hi_draft || {};
        $("#vol-building-hi").value = hiNames.building || "";
        $("#vol-destination-hi").value = hiNames.destination || "";
        $("#vol-short-hi").value = hiNames.spoken_name || "";
        $("#vol-text").value = "";
        vol.rows = (r.counters?.rows || []).map((row) => ({ ...row, hi: { ...(row.hi || {}) } }));
        $("#vol-hub-cue").value = r.counters?.hub_cue || "";
        $("#vol-hub-cue-hi").value = r.counters?.hi?.hub_cue || "";
        vol.checkpoints = r.steps.map((s) => ({ ...s }));
        renderCheckpoints();
        location.hash = "#/volunteer";
      });
      button("Delete", "btn-alert", () => { store.deleteRoute(r.id); renderAdmin(); });
    }
    wrap.appendChild(card);
  }
}

// ================================================================== EVAL
function renderEval() {
  const routes = store.getAllRoutes();
  const tbody = $("#eval-table tbody");
  tbody.innerHTML = "";
  let pass = 0;
  let unsafe = 0;
  const by = {};
  for (const c of EVAL_CASES) {
    const r = parseIntent(c.text, { phase: c.phase, routes, expectNumber: c.expectNumber });
    const ok = r.action === c.expect && (!c.token || r.token_number === c.token);
    if (ok) pass++;
    if (c.expect === "notyet" && r.action === "next") unsafe++;
    by[c.expect] = by[c.expect] || { ok: 0, n: 0 };
    by[c.expect].n++;
    if (ok) by[c.expect].ok++;
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${esc(c.text)}</td><td>${esc(c.phase)}</td><td>${esc(c.expect)}${c.token ? ` (${c.token})` : ""}</td><td>${esc(r.action)}${r.token_number ? ` (${r.token_number})` : ""}</td><td class="${ok ? "pass" : "fail"}">${ok ? "Pass" : "Fail"}</td>`;
    tbody.appendChild(tr);
  }
  const pct = Math.round((pass / EVAL_CASES.length) * 100);
  $("#eval-summary").textContent = `${pass} of ${EVAL_CASES.length} replies understood (${pct}%). "Not yet" read as "reached": ${unsafe} times.`;
  $("#eval-by-action").innerHTML = Object.entries(by)
    .map(([a, v]) => `<span class="chip ${v.ok < v.n ? "bad" : ""}">${esc(a)}: ${v.ok}/${v.n}</span>`).join("");
}
$("#eval-try").addEventListener("submit", (e) => {
  e.preventDefault();
  const v = $("#eval-input").value.trim();
  if (!v) return;
  const r = parseIntent(v, { phase: "step", routes: store.getAllRoutes() });
  $("#eval-try-out").textContent = `Understood as "${r.action}" (confidence ${r.confidence})${r.token_number ? `, token ${r.token_number}` : ""}.`;
});

// ================================================================== SETTINGS
function renderSettings() {
  $("#set-rate").value = settings.rate;
  $("#rate-out").textContent = `${settings.rate}×`;
  $("#set-autolisten").checked = settings.autoListen;
  $("#set-appvoice").checked = settings.appVoice;
  $("#set-contact").value = settings.contactName;
  $("#set-key").value = settings.geminiKey;
  $("#set-lang").value = settings.lang;
  const placeSel = $("#set-place");
  placeSel.innerHTML = `<option value="auto">Work it out from location</option><option value="">Anywhere (offer every route)</option>` +
    knownPlaces().map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join("");
  placeSel.value = settings.place ?? "auto";
  $("#set-track").checked = settings.trackLocation !== false;
  if (placeSel.value !== (settings.place ?? "auto")) placeSel.value = "auto";
  $("#key-status").textContent = AI.message + (AI.lastError ? ` Last problem: ${AI.lastError}` : "");
  $("#set-model").value = settings.geminiModel;
  $("#set-groq-key").value = settings.groqKey || "";
  $("#set-groq-model").value = settings.groqModel || "openai/gpt-oss-20b";
  const sel = $("#set-voice");
  const voices = Speech.voices();
  sel.innerHTML = `<option value="">Automatic (${settings.lang === "hi" ? "Hindi" : "Indian English"} if available)</option>` +
    voices.map((v) => `<option value="${esc(v.voiceURI)}" ${v.voiceURI === settings.voiceURI ? "selected" : ""}>${esc(v.name)} (${esc(v.lang)})</option>`).join("");
}
if (Speech.ttsSupported) window.speechSynthesis.onvoiceschanged = () => currentView === "settings" && renderSettings();

const save = (patch) => { settings = store.saveSettings(patch); applySettings(); };
$("#set-rate").addEventListener("input", (e) => { save({ rate: +e.target.value }); $("#rate-out").textContent = `${settings.rate}×`; });
$("#set-rate").addEventListener("change", () => Speech.speak("This is how fast I'll speak."));
$("#set-voice").addEventListener("change", (e) => { save({ voiceURI: e.target.value }); Speech.speak("Hello, I'm AwaazSaathi."); });
$("#set-autolisten").addEventListener("change", (e) => save({ autoListen: e.target.checked }));
$("#set-appvoice").addEventListener("change", (e) => save({ appVoice: e.target.checked }));
$("#set-contact").addEventListener("change", (e) => save({ contactName: e.target.value.trim() || "your saved contact" }));
$("#set-key").addEventListener("change", async (e) => { save({ geminiKey: e.target.value.trim() }); await detectAI(settings); renderSettings(); showAIStatus(); });
$("#set-model").addEventListener("change", async (e) => { save({ geminiModel: e.target.value.trim() || "gemini-3.5-flash-lite" }); await detectAI(settings); renderSettings(); });
$("#set-groq-key").addEventListener("change", async (e) => { save({ groqKey: e.target.value.trim() }); await detectAI(settings); renderSettings(); showAIStatus(); });
$("#set-groq-model").addEventListener("change", async (e) => { save({ groqModel: e.target.value.trim() || "openai/gpt-oss-20b" }); await detectAI(settings); renderSettings(); });
$("#set-place").addEventListener("change", (e) => save({ place: e.target.value }));
$("#set-track").addEventListener("change", (e) => { save({ trackLocation: e.target.checked }); syncTracking(); });
$("#set-lang").addEventListener("change", (e) => {
  switchLanguage(e.target.value);
  if (guide.session && ["choose", "arrived"].includes(guide.session.phase)) guide.session.setLang(e.target.value);
  renderSettings();
  Speech.speak(translate(e.target.value, "langSwitched"));
});
$("#set-reset").addEventListener("click", () => {
  store.resetAll();
  store.savePhoneState(null);
  $("#set-status").textContent = "Routes reset to the sample test data.";
});

// ================================================================== TRIP LOG
// Every guided trip is logged on this device, so a real test walk turns into
// numbers: finished or not, time taken, repeats, "I'm lost", help used.
const trip = {
  cur: null,
  save() { if (this.cur) store.saveTrip(this.cur); },
  track(output, s) {
    const ev = output.events || [];
    const r = s.route;
    if (s.phase === "step" && s.mode === "outbound" && s.index === 0 && r &&
        (!this.cur || this.cur.finished || this.cur.routeId !== s.routeId)) {
      this.cur = {
        id: `trip-${Date.now()}`, routeId: r.id, route: `${r.building}: ${r.destination}`, lang: s.lang,
        startedAt: new Date().toISOString(), endedAt: null, seconds: null, steps: r.steps.length,
        finished: false, replies: 0, typed: 0, repeats: 0, notyet: 0, overshoot: 0, lost: 0, help: 0,
        questions: 0, misses: 0, ai: 0, neededPerson: null, notes: "",
      };
      this.save();
    }
    if (!this.cur || this.cur.finished) return;
    if (ev.includes("arrived") && s.mode === "outbound") {
      this.cur.finished = true;
      this.cur.endedAt = new Date().toISOString();
      this.cur.seconds = Math.round((Date.parse(this.cur.endedAt) - Date.parse(this.cur.startedAt)) / 1000);
      this.save();
    }
  },
  reply(intent, how) {
    const c = this.cur;
    if (!c || c.finished) return;
    c.replies++;
    if (how === "typed") c.typed++;
    const map = { repeat: "repeats", notyet: "notyet", overshoot: "overshoot", lost: "lost", help: "help", call: "help", question: "questions", unclear: "misses", offtopic: "misses" };
    if (map[intent.action]) c[map[intent.action]]++;
    if (/^(Gemini|Groq)/.test(String(intent.source || ""))) c.ai++;
    this.save();
  },
};

function renderResults() {
  const trips = store.getTrips().slice().reverse();
  const done = trips.filter((t) => t.finished);
  const marked = done.filter((t) => t.neededPerson !== null);
  const solo = marked.filter((t) => t.neededPerson === false).length;
  const avg = (k, list) => (list.length ? (list.reduce((a, t) => a + (Number(t[k]) || 0), 0) / list.length).toFixed(1) : "–");
  $("#results-summary").innerHTML = trips.length
    ? `<div class="chips">
        <span class="chip">${trips.length} trips</span>
        <span class="chip">${done.length} finished</span>
        <span class="chip">${marked.length ? `${solo} of ${marked.length} finished without a person's help (${Math.round((solo / marked.length) * 100)}%)` : "Mark each trip: did they need a person's help?"}</span>
        <span class="chip">Average time ${done.length ? `${Math.round(avg("seconds", done))} s` : "–"}</span>
        <span class="chip">Repeats per trip ${avg("repeats", trips)}</span>
        <span class="chip">"I'm lost" per trip ${avg("lost", trips)}</span>
      </div>`
    : `<p class="muted">No trips yet. Every guided trip on this device is logged here automatically.</p>`;
  const body = $("#results-table tbody");
  body.innerHTML = "";
  for (const t of trips) {
    const row = document.createElement("tr");
    row.innerHTML = `<td>${esc(new Date(t.startedAt).toLocaleString("en-IN"))}</td><td>${esc(t.route)} <span class="muted">(${t.lang === "hi" ? "Hindi" : "English"})</span></td>
      <td>${t.finished ? "Yes" : "No"}</td><td>${t.seconds != null ? `${t.seconds} s` : "–"}</td>
      <td>${t.repeats} / ${t.notyet} / ${t.lost} / ${t.help}</td><td>${t.ai}</td>
      <td><select aria-label="Needed a person's help"><option value="">Not marked</option><option value="no">No</option><option value="yes">Yes</option></select></td>
      <td><input aria-label="Notes" value="${esc(t.notes)}" placeholder="Notes"></td>`;
    const sel = $("select", row);
    sel.value = t.neededPerson === null ? "" : t.neededPerson ? "yes" : "no";
    sel.addEventListener("change", () => { t.neededPerson = sel.value === "" ? null : sel.value === "yes"; store.saveTrip(t); renderResults(); });
    $("input", row).addEventListener("change", (e) => { t.notes = e.target.value; store.saveTrip(t); });
    body.appendChild(row);
  }
}

function download(name, text, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

$("#results-csv").addEventListener("click", () => {
  const cols = ["startedAt", "route", "lang", "finished", "seconds", "steps", "replies", "typed", "repeats", "notyet", "overshoot", "lost", "help", "questions", "misses", "ai", "neededPerson", "notes"];
  const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [cols.join(","), ...store.getTrips().map((t) => cols.map((c) => q(t[c])).join(","))].join("\n");
  download("awaazsaathi-test-trips.csv", csv, "text/csv");
});
$("#results-clear").addEventListener("click", () => {
  if ($("#results-clear").dataset.confirm !== "1") {
    $("#results-clear").dataset.confirm = "1";
    $("#results-clear").textContent = "Tap again to delete all trips";
    return;
  }
  store.clearTrips();
  trip.cur = null;
  $("#results-clear").dataset.confirm = "";
  $("#results-clear").textContent = "Clear all trips";
  renderResults();
});

// ---- moving routes between devices (record on a phone, demo on a laptop) ----
$("#routes-export").addEventListener("click", () => {
  download("awaazsaathi-routes.json", JSON.stringify(store.exportRoutes(), null, 2), "application/json");
});
$("#routes-import").addEventListener("change", async (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  try {
    const n = store.importRoutes(JSON.parse(await f.text()));
    toast(`Imported ${n} route${n === 1 ? "" : "s"}.`);
    renderAdmin();
  } catch (err) {
    toast(`Couldn't import: ${err.message}`);
  }
  e.target.value = "";
});

function showAIStatus() {
  const el = $("#ai-status");
  if (!el) return;
  if (AI.mode === "off") { el.textContent = "Understanding: offline engine (AI key not set)"; return; }
  if (AI.mode === "waking") { el.textContent = "Understanding: offline engine. The AI server is waking up and will join in by itself."; return; }
  let t = `Understanding: offline engine + ${AI.message.replace(/^AI on: /, "")}`;
  if (aiCooling()) t += ` AI is pausing for 30 seconds: ${AI.lastError}`;
  else if (AI.lastError) t += ` Last AI problem: ${AI.lastError}`;
  el.textContent = t;
}

// ================================================================== start up
if (!Speech.sttSupported) {
  banner("Voice input works in Chrome or Edge (Android or desktop). In this browser you can use the buttons or type instead.");
}
window.addEventListener("offline", () => banner("You're offline. Saved routes and buttons still work. Chrome needs internet to understand speech."));
window.addEventListener("online", () => banner(""));
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
// Keep the screen awake during a trip. If the phone sleeps, Chrome stops the
// mic, and a blind user would have to find the power button to wake it.
let wakeLock = null;
async function keepAwake() {
  try {
    if ("wakeLock" in navigator && !document.hidden && guide.session && !wakeLock) {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => { wakeLock = null; });
    }
  } catch { wakeLock = null; }
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) keepAwake(); });

// Chrome stops the mic when the screen turns off. When it comes back, carry on.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && guide.session && currentView === "guide" && !guide.listening && !Speech.speaking && shouldAutoListen() && !guide.session.status().listening) listen(true);
});
window.__awaazReady = true;
route();
const onAIChange = () => { showAIStatus(); if (currentView === "settings") renderSettings(); };
detectAI(settings, onAIChange).then(onAIChange);
