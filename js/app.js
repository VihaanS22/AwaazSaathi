import { SAMPLE_NARRATIONS } from "./data.js";
import { parseIntent, parseAlternatives, answerFromStep, normalise } from "./intent.js";
import { GuideSession } from "./engine.js";
import { matchAnnouncement } from "./announce.js";
import { narrationToCheckpoints, flagsFor } from "./narration.js";
import { EVAL_CASES } from "./eval-cases.js";
import { Speech, tone, vibrate } from "./speech.js";
import * as store from "./store.js";
import { llmIntent, llmCheckpoints, llmEnabled } from "./llm.js";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let settings = store.getSettings();
function applySettings() {
  Speech.rate = settings.rate;
  Speech.voiceURI = settings.voiceURI;
  Speech.muted = !settings.appVoice;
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
    expectNumber: s.step?.wait_action === "get_token" || s.phase === "confirmToken",
  };
}
function changeRate(delta) {
  settings = store.saveSettings({ rate: Math.max(0.6, Math.min(1.4, +(settings.rate + delta).toFixed(2))) });
  applySettings();
}

// ------------------------------------------------------------------ routing
const VIEWS = ["guide", "phone", "volunteer", "admin", "eval", "settings"];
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
    guide.session.routes = store.getPublishedRoutes();
  }
  if (view === "admin") renderAdmin();
  if (view === "eval") renderEval();
  if (view === "settings") renderSettings();
}
window.addEventListener("hashchange", route);

// ================================================================== GUIDE
const guide = { session: null, listening: false, silenceCount: 0, gen: 0, tokenOn: false, simulating: false, idleTimer: null };

function newSession() {
  return new GuideSession(store.getPublishedRoutes(), { contact: { name: settings.contactName } });
}

function setMicState(state) {
  const labels = {
    idle: "Ready",
    listening: "Listening…",
    thinking: "Thinking…",
    speaking: "Speaking…",
    token: "Listening for your number",
    resting: "Waiting. Tap anywhere on the screen to talk",
  };
  $("#btn-mic").dataset.state = state;
  $("#mic-state").dataset.state = state;
  $("#mic-state").textContent = labels[state] || "";
  $("#mic-label").textContent = state === "listening" ? "Listening" : state === "speaking" ? "Speaking" : state === "token" ? "Waiting for your number" : "Tap anywhere to talk";
}

function addLog(who, text, how = "") {
  const li = document.createElement("li");
  li.className = who === "user" ? "user" : "app";
  const name = who === "user" ? "You" : who === "announce" ? "Announcement" : "AwaazSaathi";
  li.innerHTML = `<span class="who">${name}${how ? ` <span class="how">· ${esc(how)}</span>` : ""}</span>${esc(text)}`;
  const log = $("#log");
  log.appendChild(li);
  log.scrollTop = log.scrollHeight;
}

function renderStatus(st) {
  $("#route-name").textContent = st.routeName || "Choose a place";
  $("#sample-badge").hidden = !st.sample;
  const pct = st.phase === "arrived" ? 100 : st.total ? ((st.stepNumber - 1) / st.total) * 100 : 0;
  $("#progress-bar").style.width = `${pct}%`;
  $("#step-count").textContent = st.phase === "arrived" ? "Arrived" : st.total && st.phase !== "confirmRoute" ? `Step ${st.stepNumber} of ${st.total}` : "";
  $("#step-text").textContent = ["step", "paused", "confirmToken", "lost"].includes(st.phase) || st.phase === "arrived" ? st.stepText : "Where are you going?";
  $("#token-panel").hidden = !st.listening;
  $("#token-number").textContent = st.token || "";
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
  if (ev.includes("call")) toast(`Calling ${settings.contactName} (simulated in the prototype)`);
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
    guide.silenceCount < 2 && !["paused"].includes(s.phase) && settings.appVoice;
}

async function listen(auto = false) {
  if (!guide.session) return;
  if (guide.listening) { Speech.stopOnce(); return; }
  if (!Speech.sttSupported) { banner("Voice input needs Chrome or Edge. For this demo you can type in Demo tools instead."); return; }
  if (micDenied) { banner("The microphone is blocked. Allow it in your browser's site settings, or type in Demo tools for this demo."); return; }
  clearTimeout(guide.idleTimer);
  stopTokenListener();
  Speech.cancel();
  guide.gen++;
  guide.listening = true;
  setMicState("listening");
  tone("start");
  const res = await Speech.listenOnce();
  guide.listening = false;
  tone("stop");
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
    if (guide.silenceCount === 2) {
      await present({ say: "I'll wait. Tap anywhere on the screen when you're ready to talk.", events: [], status: s.status() });
    }
    setMicState("resting");
    return;
  }
  if (err === "denied") {
    micDenied = true;
    banner("The microphone is blocked. Allow it in your browser's site settings. For this demo you can also type in Demo tools.");
    return present({ say: "I can't use the microphone. Please ask someone to allow the microphone in the browser settings.", events: [], status: s.status() });
  }
  if (err === "offline") {
    banner("No internet. Chrome needs internet to understand speech. Saved routes still open offline.");
    return present({ say: "I need internet to understand you. You can ask someone nearby for help.", events: [], status: s.status() });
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
  addLog("user", transcript, how);
  setMicState("thinking");
  let intent = parseAlternatives(alternatives, ctxFor(s));
  const sc = alternatives[0]?.confidence;
  const unplaced = intent.action === "unclear" || intent.action === "offtopic";

  // Weak recognition in a noisy room: ask for one clear word.
  if (how === "spoken" && typeof sc === "number" && sc > 0 && sc < 0.45 && unplaced) {
    return present(s.noisy());
  }
  // Optional layer 2: Gemini, only if a key was added in Settings.
  const noLocalAnswer = intent.action === "question" && !answerFromStep(transcript, s.step, { stepNumber: s.index + 1, total: s.steps.length });
  if (llmEnabled(settings) && (unplaced || noLocalAnswer) && s.phase === "step") {
    const li = await llmIntent(settings, transcript, s.step, s.steps[s.index - 1]);
    if (li) intent = li;
  }
  return present(s.handle(intent));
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
    present({ say: "Are you okay? Say yes when you get there, or say help.", events: [], status: s.status() });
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
    if (isFinal) {
      const i = parseIntent(text, ctxFor(s));
      if (["heard", "lost", "help", "call", "repeat", "pause"].includes(i.action)) {
        stopTokenListener();
        addLog("user", text, "spoken");
        present(s.handle(i));
      }
    }
  });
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
  const text = `Token number ${s.token}, please come to counter 3.`;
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

// ---- wire up the guide ----
function startGuide() {
  if (guide.session) return;
  $("#guide-start").hidden = true;
  $("#guide-live").hidden = false;
  guide.session = newSession();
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

$("#btn-start").addEventListener("click", startGuide);
$("#btn-mic").addEventListener("click", talkNow);

// Tap anywhere on the guide screen to talk. A blind user doesn't have to find
// a button. With TalkBack, the mic button keeps focus, so a double-tap anywhere
// activates it.
$("#view-guide").addEventListener("click", (e) => {
  if (e.target.closest("#btn-mic, #btn-start, .demo-panel, a, input, textarea, select, button, summary, details")) return;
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
    .replace("Say yes to start.", "Press 1 to start.")
    .replace(/is that right\?/, "is that right? Press 1 for yes, or 3 for no.")
    .replace(/Say yes or no\./g, "Press 1 for yes, or 3 for no.")
    .replace("What's the number on your token?", "Type the number on your token, then press hash.")
    .replace("Okay. Tell me the number on your token again.", "Okay. Type the number on your token again, then press hash.")
    .replace(/Say yes when you're there\./g, "Press 1 when you're there.")
    .replace(/Say yes when you get there\./g, "Press 1 when you get there.")
    .replace(/Then say yes when you're back on track\./g, "Then press 1 when you're back on track.")
    .replace("Just say yes when you're there, or say help.", "Press 1 when you're there, or 0 for help.")
    .replace("Then tell me your token number.", "Then type your token number and press hash.")
    .replace("Say my number if you hear it first.", "Press 1 when you hear your number.")
    .replace("I'll listen for your number.", "Press 1 when you hear your number called.")
    .replace(/I'll listen for number (\d+)\./, "Press 1 when you hear number $1 called.")
    .replace("Say continue when you're ready.", "Press 1 when you're ready.")
    .replace("Say repeat to hear your step.", "Press 2 to hear your step.")
    .replace("Or say help, and I'll call", "Or press 0, and I'll call")
    .replace("If you can't find it, say I'm lost.", "If you can't find it, press 9.")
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
  $("#phone-timer").textContent = `Connected · ${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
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
  phone.session = newSession();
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
  tone("start");
  const res = await Speech.listenOnce();
  tone("stop");
  $("#phone-speak").textContent = "Speak";
  if (res.error) return phoneSay(res.error === "silence" ? "I didn't hear you. Press Speak and try again, or use the keypad." : "Voice isn't available. Please use the keypad.");
  const s = phone.session;
  const intent = parseAlternatives(res.alternatives, ctxFor(s));
  phoneOut(s.handle(intent));
});

// ================================================================== VOLUNTEER
const vol = { checkpoints: [], editingId: null, dictating: false };

SAMPLE_NARRATIONS.forEach((n) => {
  const o = document.createElement("option");
  o.value = n.id;
  o.textContent = n.title;
  $("#vol-sample").appendChild(o);
});
$("#vol-sample").addEventListener("change", (e) => {
  const n = SAMPLE_NARRATIONS.find((x) => x.id === e.target.value);
  if (!n) return;
  $("#vol-building").value = n.building;
  $("#vol-destination").value = n.destination;
  $("#vol-text").value = n.text;
  vol.editingId = null;
});

function stopDictation() {
  if (!vol.dictating) return;
  vol.dictating = false;
  Speech.stopContinuous();
  $("#vol-record").textContent = "Record narration";
  $("#vol-newcp").disabled = true;
  $("#vol-ai-note").textContent = "";
}
$("#vol-record").addEventListener("click", () => {
  if (vol.dictating) return stopDictation();
  if (!Speech.sttSupported) { toast("Recording needs Chrome or Edge. You can paste a transcript instead."); return; }
  vol.dictating = true;
  $("#vol-record").textContent = "Stop recording";
  $("#vol-newcp").disabled = false;
  const ta = $("#vol-text");
  Speech.startContinuous((text, conf, isFinal) => {
    if (!isFinal) { $("#vol-ai-note").textContent = `Hearing: ${text}`; return; }
    const sep = ta.value && !/\s$/.test(ta.value) ? " " : "";
    ta.value += sep + text.trim().replace(/^\w/, (c) => c.toUpperCase()) + ".";
    $("#vol-ai-note").textContent = "";
  });
});
$("#vol-newcp").addEventListener("click", () => {
  const ta = $("#vol-text");
  ta.value = ta.value.trimEnd() + "\n\n";
  toast("New checkpoint marked");
});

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
      <label>Special step
        <select data-k="wait_action">
          <option value="">None</option>
          <option value="get_token" ${cp.wait_action === "get_token" ? "selected" : ""}>Ask for their token number</option>
          <option value="listen_token" ${cp.wait_action === "listen_token" ? "selected" : ""}>Listen for the token announcement</option>
        </select>
      </label>`;
    wrap.appendChild(card);
    const flagsEl = $(".flags", card);
    renderFlags(cp, flagsEl);
    $$("[data-k]", card).forEach((input) => input.addEventListener("input", () => {
      cp[input.dataset.k] = input.value;
      renderFlags(cp, flagsEl);
    }));
    $("[data-del]", card).addEventListener("click", () => {
      vol.checkpoints.splice(i, 1);
      renderCheckpoints();
    });
  });
  $("#vol-submit-row").hidden = vol.checkpoints.length === 0;
}

$("#vol-convert").addEventListener("click", async () => {
  stopDictation();
  const text = $("#vol-text").value;
  if (!text.trim()) { toast("Add a narration first, or pick a sample."); return; }
  let cps = null;
  if (llmEnabled(settings)) {
    $("#vol-ai-note").textContent = "Asking Gemini to draft checkpoints…";
    cps = await llmCheckpoints(settings, text);
    $("#vol-ai-note").textContent = cps ? "Drafted with Gemini. Check every cue." : "Gemini didn't answer, so the offline converter was used.";
  }
  if (!cps) {
    if (!llmEnabled(settings)) $("#vol-ai-note").textContent = "Gemini key not set, so the offline converter was used.";
    cps = narrationToCheckpoints(text);
  }
  vol.checkpoints = cps.map((c) => ({
    instruction: c.instruction || "", arrival_cue: c.arrival_cue || "", backup_cue: c.backup_cue || "",
    overshoot_warning: c.overshoot_warning || "", ask_phrase: c.ask_phrase || "", hazard: c.hazard || "", wait_action: c.wait_action || "",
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
function keywordsFor(building, destination) {
  const words = `${building} ${destination}`.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !KW_STOP.has(w));
  return [...new Set([building.toLowerCase(), destination.toLowerCase(), ...words])];
}

$("#vol-submit").addEventListener("click", () => {
  const building = $("#vol-building").value.trim();
  const destination = $("#vol-destination").value.trim();
  const steps = vol.checkpoints.filter((c) => c.instruction.trim());
  if (!building || !destination) { $("#vol-status").textContent = "Add the building and destination first."; return; }
  if (!steps.length) { $("#vol-status").textContent = "Add at least one checkpoint with an instruction."; return; }
  const existing = vol.editingId && store.getAllRoutes().find((r) => r.id === vol.editingId);
  store.saveRoute({
    id: vol.editingId || `vol-${Date.now()}`,
    building, destination,
    keywords: keywordsFor(building, destination),
    language: "en-IN",
    status: "review",
    sample: true,
    last_verified: "Not verified",
    steps: steps.map((c) => ({ ...c })),
    return_steps: existing?.return_steps || [],
  });
  vol.editingId = null;
  $("#vol-status").innerHTML = `Submitted for review. <a href="#/admin">Open Admin</a> to verify and publish it.`;
});

// ================================================================== ADMIN
function routeFlags(r) {
  const all = r.steps.flatMap((s) => flagsFor(s));
  return { total: all.length, visual: all.filter((f) => f.kind === "visual").length };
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
      <p class="muted" style="margin:0">${r.steps.length} checkpoints · ${isUser ? "Volunteer route (test data)" : "Sample route (test data)"} · Last checked: ${esc(r.last_verified)}</p>
      <p style="margin:0">${f.visual ? `<strong style="color:var(--red)">${f.visual} sight-only cue${f.visual > 1 ? "s" : ""} must be fixed before publishing.</strong> ` : ""}${f.total ? `${f.total} warning${f.total > 1 ? "s" : ""} in total.` : "No warnings."}</p>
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
      }, f.visual > 0);
    }
    if (r.status === "published") {
      button("Disable", "btn-alert", () => { r.status = "disabled"; store.saveRoute(r); renderAdmin(); });
    }
    if (isUser) {
      button("Edit", "", () => {
        vol.editingId = r.id;
        $("#vol-building").value = r.building;
        $("#vol-destination").value = r.destination;
        $("#vol-text").value = "";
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
  $("#key-status").textContent = settings.geminiKey
    ? "Gemini key set. Unclear replies will also be checked by Gemini."
    : "Gemini key not set. The app is using its offline reply engine, which handles everything in the demo.";
  $("#set-model").value = settings.geminiModel;
  const sel = $("#set-voice");
  const voices = Speech.voices();
  sel.innerHTML = `<option value="">Automatic (Indian English if available)</option>` +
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
$("#set-key").addEventListener("change", (e) => { save({ geminiKey: e.target.value.trim() }); renderSettings(); });
$("#set-model").addEventListener("change", (e) => save({ geminiModel: e.target.value.trim() || "gemini-2.5-flash" }));
$("#set-reset").addEventListener("click", () => {
  store.resetAll();
  store.savePhoneState(null);
  $("#set-status").textContent = "Routes reset to the sample test data.";
});

// ================================================================== start up
if (!Speech.sttSupported) {
  banner("Voice input works in Chrome or Edge (Android or desktop). In this browser you can use the buttons or type instead.");
}
window.addEventListener("offline", () => banner("You're offline. Saved routes and buttons still work. Chrome needs internet to understand speech."));
window.addEventListener("online", () => banner(""));
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
route();
