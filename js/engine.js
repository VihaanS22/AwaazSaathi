// The checkpoint engine.

import { answerFromStep } from "./intent.js";
import { translate, localise } from "./i18n.js";
import { counterLeg, backLeg, findCounter, resolveCounter } from "./counter.js";

const CONFIDENCE_THRESHOLD = 0.7;

export class GuideSession {
  constructor(routes, opts = {}) {
    this.routes = routes;
    this.contact = opts.contact || { name: "your saved contact" };
    this.lang = opts.lang || "en";
    // The place this phone is at (e.g. "Scaler School of Technology"), if known
    // from location or Settings. Then the guide only offers that place's routes.
    this.place = opts.place || "";
    this.reset();
  }

  reset() {
    this.phase = "choose";
    this.routeId = null;
    this.index = 0;
    this.mode = "outbound";
    this.token = null;
    this.counter = null;
    this.pendingRow = null; // "counter B" said, waiting for which B
    this.transfer = null; // steps for moving on from one counter to the next
    this.misses = 0;
    this.pausedPhase = null;
    this.lastPrompt = "";
    this.helpReturn = null;
  }

  // ---------- helpers ----------
  t(key, vars) { return translate(this.lang, key, vars); }
  loc(obj, field) { return localise(obj, field, this.lang); }

  get route() { return this.routes.find((r) => r.id === this.routeId) || null; }
  get steps() {
    const r = this.route;
    if (!r) return [];
    if (this.mode === "return") {
      // From a counter, the way back starts by returning to the waiting area.
      const back = r.counters && this.counter ? backLeg(r.counters, this.counter) : null;
      return back ? [back, ...(r.return_steps || [])] : r.return_steps || [];
    }
    return this.transfer || r.steps;
  }
  // The "go to your counter" step is built on the spot once the counter is known.
  get step() {
    const raw = this.steps[this.index] || null;
    if (raw?.wait_action === "go_counter" && this.counter) return counterLeg(this.route?.counters, this.counter) || raw;
    return raw;
  }
  get rawStep() { return this.steps[this.index] || null; }

  fill(text) {
    const r = this.route;
    return String(text || "")
      .replaceAll("{counter}", this.counter || r?.default_counter || "")
      .replaceAll("{token}", this.token || this.t("yourNumber"));
  }

  askPhrase() { return this.fill(this.loc(this.step, "ask_phrase") || this.t("defaultAsk")); }

  // A step's text in the current language, ready to speak.
  stepText(i = this.index) {
    const s = i === this.index ? this.step : this.steps[i];
    if (!s) return "";
    let t = "";
    const hazard = this.loc(s, "hazard");
    if (hazard) t += this.t("careful", { hazard });
    let instr = this.loc(s, "instruction");
    if (s.wait_action === "go_counter") return this.pendingRow ? this.t("whichInRow", this.pendingRow) : this.t("whichCounter");
    if (s.wait_action === "listen_token" && this.token) {
      instr = instr.replace(this.t("yourNumber"), this.t("numberX", { token: this.token }));
    }
    t += this.fill(instr);
    // Steps recorded by volunteers may not say what to do next; add it.
    if (s.wait_action === "get_token" && !/(tell me|bataiye|बताइए|बताएँ|बताओ)/i.test(instr)) t += this.t("tellToken");
    if (s.wait_action === "listen_token" && !/(listen|called|सुन|बुलाया|बुलाए)/i.test(instr)) t += this.t("listenNote");
    // Every ordinary step ends with the same simple question, so the user
    // only ever needs to say "yes" (though "reached", "ho gaya" etc. work too).
    if (!s.wait_action) t += this.t("sayYesThere");
    return t;
  }

  routeLabel(r, field) { return this.loc(r, field); }

  // Only used after a miss, as a few examples, never as the full list.
  destinationOptions(max = 3) {
    const name = (r) => this.place
      ? this.loc(r, "spoken_name") || this.loc(r, "destination").toLowerCase()
      : this.loc(r, "spoken_name") || (r.keywords && r.keywords[0]) || r.building.toLowerCase();
    const names = [...new Set(this.routes.map(name))].slice(0, max);
    if (names.length <= 1) return names.join("");
    return `${names.slice(0, -1).join(", ")} ${this.t("or")} ${names[names.length - 1]}`;
  }

  status() {
    const r = this.route;
    return {
      phase: this.phase,
      lang: this.lang,
      routeName: r ? `${this.loc(r, "building")}: ${this.mode === "return" ? this.t("wayBackLabel") : this.loc(r, "destination")}` : "",
      sample: !!(r?.sample || r?.testing),
      stepNumber: this.steps.length ? Math.min(this.index + 1, this.steps.length) : 0,
      total: this.steps.length,
      stepText: this.phase === "arrived" ? this.t("arrivedLabel") : this.stepText(),
      whereLabel: this.t("whereLabel"),
      token: this.token,
      listening: this.phase === "step" && this.step?.wait_action === "listen_token",
      // For the tactile-tile progress strip: which steps carry a hazard.
      hazards: this.steps.map((st) => !!st.hazard),
      place: this.place,
    };
  }

  out(say, events = [], { prompt = true } = {}) {
    if (prompt) this.lastPrompt = say;
    return { say, events, status: this.status() };
  }

  setLang(lang) {
    this.lang = lang;
  }

  // ---------- conversation ----------
  start() {
    this.reset();
    if (this.place) {
      // Say the place in the current language when the route has it.
      const r = this.routes.find((x) => x.building === this.place);
      return this.out(this.t("welcomeAt", { place: (r && this.loc(r, "building")) || this.place, options: this.destinationOptions() }));
    }
    return this.out(this.t("welcome", { options: this.destinationOptions() }));
  }

  chooseRoute(routeId, counter) {
    this.routeId = routeId;
    this.index = 0;
    this.mode = "outbound";
    this.token = null;
    this.counter = null;
    // "I have to go to counter B4 at the passport office": keep the counter.
    const c = String(counter || "").toUpperCase();
    if (c && this.route?.counters && findCounter(this.route.counters, c)) this.counter = c;
    this.transfer = null;
    this.phase = "confirmRoute";
    const r = this.route;
    return this.out(this.t("routeIntro", {
      building: this.loc(r, "building"),
      destination: this.loc(r, "destination"),
      n: r.steps.length,
      sample: r.sample ? this.t("sample") : r.testing ? this.t("testing") : "",
    }));
  }

  giveStep(prefix = "") {
    const events = ["vibrate"];
    if (this.step?.wait_action === "listen_token") events.push("startListener");
    return this.out(`${prefix}${this.stepText()}`, events);
  }

  // A way back is offered only when it's recorded, and in Hindi only when
  // every step of it has Hindi text.
  hasReturn() {
    const rs = this.route?.return_steps || [];
    if (!rs.length) return false;
    return this.lang === "en" || rs.every((st) => st[this.lang]?.instruction);
  }

  advance(prefix = "") {
    this.index += 1;
    this.misses = 0;
    if (this.index >= this.steps.length) {
      this.phase = "arrived";
      const r = this.route;
      if (this.mode === "return") {
        return this.out(`${prefix}${this.t("backAtEntrance")}`, ["vibrate", "stopListener", "arrived"]);
      }
      const msg = this.fill(this.loc(r, "arrival_message") || this.t("reachedDest", { destination: this.loc(r, "destination") }));
      const after = r.counters && this.counter ? this.t("anotherCounterQ") : this.hasReturn() ? this.t("wayBackQ") : this.t("noReturnEnd");
      return this.out(`${prefix}${msg}${after}`, ["vibrate", "stopListener", "arrived"]);
    }
    return this.giveStep(prefix);
  }

  // The person (or the AI) named their counter.
  setCounter(name, token) {
    // "P55 counter B": keep the token too, if we didn't have it yet.
    if (token && !this.token) this.token = String(token);
    const res = resolveCounter(this.route?.counters, name);
    if (res.unknown) return this.out(name ? this.t("unknownCounter", { counter: String(name).toUpperCase() }) : this.t("whichCounter"));
    if (res.row) {
      // "counter B" when there are several B counters: ask which number.
      this.pendingRow = { prefix: res.row, example: res.example };
      return this.out(this.t("whichInRow", this.pendingRow));
    }
    const c = res.counter;
    this.pendingRow = null;
    this.counter = c;
    if (this.goNowPending) return this.goNow(c);
    if (this.rawStep?.wait_action === "go_counter") return this.giveStep(this.t("okCounter", { counter: c }));
    // Waiting to be called and they tell us their counter: they've been called.
    if (this.rawStep?.wait_action === "listen_token") return this.tokenCalled(c);
    if (token) return this.out(this.t("tokenCounterNoted", { token: this.token, counter: c }), [], { prompt: false });
    return this.out(this.t("counterNoted", { counter: c }), [], { prompt: false });
  }

  // The desk said "go straight to counter A3": skip the waiting and go.
  goNow(name) {
    const r = this.route;
    const at = this.steps.findIndex((st) => st.wait_action === "go_counter");
    if (!r?.counters || at < 0) return this.out(this.t("noCounterLayout"));
    const res = name ? resolveCounter(r.counters, name) : this.counter ? { counter: this.counter } : null;
    if (!res) { this.goNowPending = true; return this.out(this.t("whichCounter")); }
    if (res.row) { this.goNowPending = true; this.pendingRow = { prefix: res.row, example: res.example }; return this.out(this.t("whichInRow", this.pendingRow)); }
    if (res.unknown) return this.out(this.t("unknownCounter", { counter: String(name).toUpperCase() }));
    const c = res.counter;
    this.counter = c;
    this.goNowPending = false;
    this.index = at;
    this.phase = "step";
    return this.giveStep(this.t("okCounter", { counter: c }));
  }

  // After one counter, on to the next: back to the waiting area, wait for the
  // call, then the new counter.
  nextCounter(name) {
    const r = this.route;
    const c = String(name || "").toUpperCase().replace(/\s+/g, "");
    if (!findCounter(r.counters, c)) return this.out(this.t("unknownCounter", { counter: c }));
    const back = backLeg(r.counters, this.counter);
    const waits = r.steps.some((st) => st.wait_action === "listen_token");
    const wait = { instruction: translate("en", "waitHall"), wait_action: "listen_token", hi: { instruction: translate("hi", "waitHall") } };
    this.transfer = [back, ...(waits ? [wait] : []), { instruction: "", wait_action: "go_counter" }].filter(Boolean);
    this.counter = c;
    this.index = 0;
    this.phase = "step";
    return this.giveStep(this.t("okNextCounter", { counter: c }));
  }

  tokenCalled(counter) {
    if (counter) {
      // The announcement may name only the row ("counter B"): ask which one.
      const res = resolveCounter(this.route?.counters, counter);
      if (res.counter) { this.counter = res.counter; this.pendingRow = null; }
      else if (res.row) this.pendingRow = { prefix: res.row, example: res.example };
      else this.counter = String(counter);
    }
    if (!this.counter && this.route?.default_counter) this.counter = this.route.default_counter;
    const forCounter = this.counter ? this.t("forCounter", { counter: this.counter }) : "";
    const prefix = this.token
      ? this.t("numberCalled", { token: this.token, forCounter })
      : this.t("yourNumberCalled", { forCounter });
    const o = this.advance(prefix);
    o.events = ["stopListener", ...o.events.filter((e) => e !== "stopListener")];
    return o;
  }

  miss(kind) {
    this.misses += 1;
    if (this.misses >= 2) {
      this.misses = 0;
      const ask = this.phase === "step" ? this.t("alsoAsk", { ask: this.askPhrase() }) : "";
      return this.out(`${this.t("keepSimple")}${ask}`, [], { prompt: false });
    }
    if (kind === "offtopic") return this.out(this.t("offtopic"), [], { prompt: false });
    if (this.phase === "step") {
      if (this.step?.wait_action === "listen_token") {
        return this.out(this.t("stillListeningSorry", { token: this.token || "" }), [], { prompt: false });
      }
      return this.out(this.t("reachedQ"), [], { prompt: false });
    }
    if (this.phase === "choose") return this.out(this.t("whereGoingSorry", { options: this.destinationOptions() }), [], { prompt: false });
    return this.out(this.t("yesNoSorry"), [], { prompt: false });
  }

  // Low speech-recognition confidence usually means a noisy room.
  noisy() {
    this.misses += 1;
    if (this.misses >= 2) return this.miss("unclear");
    return this.out(this.t("noisy"), [], { prompt: false });
  }

  silence() {
    return this.out(this.t("silence"), [], { prompt: false });
  }

  // intent: { action, confidence, token_number, routeId, text, answer }
  handle(intent) {
    const a = intent.action;
    const lowConfidence = (intent.confidence ?? 1) < CONFIDENCE_THRESHOLD;

    // Switching language works at any moment: "Hindi mein bolo", "English please".
    if (a === "lang_hi" || a === "lang_en") {
      this.setLang(a === "lang_hi" ? "hi" : "en");
      const again = this.phase === "choose"
        ? this.t("whereGoing", { options: this.destinationOptions() })
        : this.phase === "step" ? this.stepText() : "";
      return this.out(`${this.t("langSwitched")} ${again}`.trim(), ["lang"]);
    }

    if (intent.hedged && lowConfidence && this.phase === "step") {
      return this.out(this.t("hedgeQ"), [], { prompt: false });
    }
    if (a === "unclear" || a === "offtopic" || (lowConfidence && a !== "question")) {
      return this.miss(a === "offtopic" ? "offtopic" : "unclear");
    }
    this.misses = 0;

    // ----- commands that work almost anywhere -----
    if (this.phase === "paused") {
      if (["resume", "next", "yes", "repeat"].includes(a)) {
        this.phase = this.pausedPhase || "step";
        return this.out(`${this.t("resuming")}${this.phase === "step" ? this.stepText() : this.lastPrompt}`);
      }
      return this.out(this.t("paused"), [], { prompt: false });
    }
    // "start" right after "Say 'yes, start' to begin" means begin, not a new trip.
    if (a === "start" && this.phase === "confirmRoute" && !intent.newTrip) return this.handle({ ...intent, action: "yes" });
    if (a === "start") return this.start();
    if (a === "repeat") return this.out(this.lastPrompt || this.stepText(), [], { prompt: false });
    if (a === "slower") return this.out(`${this.t("slower")}${this.lastPrompt}`, ["slower"], { prompt: false });
    if (a === "faster") return this.out(`${this.t("faster")}${this.lastPrompt}`, ["faster"], { prompt: false });
    if (a === "pause" && this.phase !== "choose") {
      this.pausedPhase = this.phase;
      this.phase = "paused";
      return this.out(this.t("pausedNow"), ["stopListener"], { prompt: false });
    }
    if (a === "call") return this.out(this.t("calling", { contact: this.contact.name }), ["call"], { prompt: false });
    if (a === "help") {
      this.helpReturn = this.phase === "help" ? this.helpReturn : this.phase;
      this.phase = "help";
      return this.out(this.t("callQ", { contact: this.contact.name }), ["help"], { prompt: false });
    }
    if (a === "ask") return this.out(this.t("askNearby", { ask: this.askPhrase() }), [], { prompt: false });
    // Something blocking the way or not working: stop, don't guess, offer help.
    // The step stays where it is, so nothing advances by mistake.
    if (a === "problem") {
      const hint = this.phase === "step" && this.step ? this.loc(this.step, "backup_cue") : "";
      return this.out(this.t("problem", { contact: this.contact.name, ask: this.askPhrase(), hint: hint ? this.t("problemHint", { hint: this.fill(hint) }) : "" }), ["problem"], { prompt: false });
    }
    if (a === "battery") return this.out(this.t("battery", { ask: this.askPhrase() }), ["battery"], { prompt: false });

    switch (this.phase) {
      case "help": {
        this.phase = this.helpReturn || "step";
        if (a === "yes" || a === "next") return this.out(this.t("calling", { contact: this.contact.name }), ["call"], { prompt: false });
        const tail = this.phase === "step" ? this.t("sayYesThere") : "";
        return this.out(`${this.t("okAsk", { ask: this.askPhrase() })}${tail}`, [], { prompt: false });
      }

      case "choose": {
        if (a === "destination" && intent.routeId) return this.chooseRoute(intent.routeId, intent.counter);
        return this.out(this.t("whereGoing", { options: this.destinationOptions() }));
      }

      case "confirmRoute": {
        if (["yes", "next", "resume"].includes(a)) {
          this.phase = "step";
          this.index = 0;
          return this.giveStep();
        }
        if (a === "no") return this.start();
        if (a === "destination") return this.chooseRoute(intent.routeId, intent.counter);
        return this.out(this.t("startOrNo"));
      }

      case "confirmToken": {
        if (a === "yes" || a === "next") {
          this.phase = "step";
          return this.advance(this.t("okNumber", { token: this.token }));
        }
        if (a === "token" && intent.token_number) {
          this.token = intent.token_number;
          return this.out(this.t("tokenRight", { token: this.token }));
        }
        if (a === "no" || a === "notyet") {
          this.token = null;
          this.phase = "step";
          return this.out(this.t("tokenAgain"));
        }
        return this.out(this.t("tokenIs", { token: this.token }));
      }

      case "lost": {
        if (a === "yes" || a === "next") {
          this.phase = "step";
          return this.giveStep(this.t("fromThere"));
        }
        this.phase = "step";
        return this.out(this.t("stayAsk", { ask: this.askPhrase(), contact: this.contact.name }));
      }

      case "arrived": {
        if (a === "no") return this.out(this.t("tripComplete"), ["tripDone"]);
        // Sent on to another counter: back to the waiting area, wait to be called, then go.
        if (a === "counter" && this.mode === "outbound" && this.route?.counters) return this.nextCounter(intent.counter);
        // Already back at the entrance: the trip is over, there's no "way back" to offer.
        if (this.mode === "return" && a !== "destination") return this.out(this.t("tripComplete"), ["tripDone"]);
        if (a === "return" || a === "yes") {
          const r = this.route;
          if (this.hasReturn() && this.mode === "outbound") {
            this.mode = "return";
            this.index = 0;
            this.phase = "step";
            return this.giveStep(this.t("wayBackStart"));
          }
          return this.out(this.t("noWayBack"), ["tripDone"]);
        }
        if (a === "destination" && intent.routeId) return this.chooseRoute(intent.routeId, intent.counter);
        if (this.mode === "outbound" && !this.hasReturn()) return this.out(`${this.t("arrivedLabel")}${this.t("noReturnEnd")}`);
        return this.out(this.t("arrivedQ"));
      }

      case "step":
      default:
        return this.handleStep(intent);
    }
  }

  handleStep(intent) {
    const a = intent.action;
    const s = this.step;
    const waitingForToken = s?.wait_action === "get_token";
    const listening = s?.wait_action === "listen_token";

    // After "Which B counter?", a bare number ("2", "B 2", "counter 2") completes it.
    if (this.pendingRow && (a === "token" || a === "counter" || a === "unclear")) {
      const n = String(intent.counter || intent.token_number || "").replace(/^[A-Z]/, "") || (String(intent.text || "").match(/\d+/) || [""])[0];
      if (/^\d+$/.test(n)) return this.setCounter(`${this.pendingRow.prefix}${Number(n)}`);
    }
    switch (a) {
      case "counter":
        return this.setCounter(intent.counter, intent.token_number);

      case "gonow":
        return this.goNow(intent.counter);

      case "token":
        if (waitingForToken || (!this.token && intent.token_number)) {
          this.token = intent.token_number;
          if (waitingForToken) {
            this.phase = "confirmToken";
            return this.out(this.t("tokenRight", { token: this.token }));
          }
        }
        if (listening) return this.out(this.t("listeningFor", { token: this.token }), [], { prompt: false });
        return this.advance();

      case "yes":
      case "next":
        if (waitingForToken && !this.token) return this.out(this.t("askTokenNumber", { ask: this.askPhrase() }));
        if (this.rawStep?.wait_action === "go_counter" && !this.counter) return this.out(this.t("whichCounter"));
        if (listening) return this.out(this.t("waitThere", { token: this.token || "" }), [], { prompt: false });
        return this.advance();

      case "heard":
        if (listening) return this.tokenCalled(intent.counter);
        return this.out(this.t("finishStep"), [], { prompt: false });

      case "notyet":
      case "no":
        if (listening) return this.out(this.t("stillListening"), [], { prompt: false });
        return this.out(this.t("takeTime"), ["notyet"], { prompt: false });

      case "overshoot":
        return this.out(`${this.fill(this.loc(s, "overshoot_warning") || this.t("stopWhere"))}${this.t("backOnTrack")}`, ["overshoot"], { prompt: false });

      case "back":
        if (this.index > 0) {
          this.index -= 1;
          return this.giveStep(this.t("goingBack"));
        }
        return this.out(`${this.t("firstStep")}${this.stepText()}`);

      case "lost": {
        this.phase = "lost";
        const prev = (this.index > 0 && this.fill(this.loc(this.steps[this.index - 1], "arrival_cue"))) || this.t("lostStart");
        return this.out(this.t("lost", { prev }), ["stopListener", "lost"]);
      }

      case "question": {
        const local = {
          instruction: this.loc(s, "instruction"),
          hazard: this.loc(s, "hazard"),
          arrival_cue: this.loc(s, "arrival_cue"),
          backup_cue: this.loc(s, "backup_cue"),
        };
        const answer = intent.answer || answerFromStep(intent.text, local, {
          stepNumber: this.index + 1, total: this.steps.length, prefix: this.t("fromRoute"), t: (k, v) => this.t(k, v),
          knowWhen: this.t("knowWhen"), anotherSign: this.t("anotherSign"),
        });
        if (answer) return this.out(this.fill(answer), [], { prompt: false });
        return this.out(this.t("noDetail", { ask: this.askPhrase() }), [], { prompt: false });
      }

      case "return":
        return this.out(this.t("finishFirst"), [], { prompt: false });

      case "destination":
        return this.out(this.t("midRoute"), [], { prompt: false });

      default:
        return this.miss("unclear");
    }
  }

  // ---------- phone simulator support ----------
  toJSON() {
    const { phase, routeId, index, mode, token, counter, pausedPhase, lastPrompt, lang } = this;
    return { phase, routeId, index, mode, token, counter, pausedPhase, lastPrompt, lang };
  }

  restore(state) {
    Object.assign(this, state);
    this.misses = 0;
  }
}
