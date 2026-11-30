// The checkpoint engine. It knows nothing about screens, microphones or phone
// lines: it takes an understood reply (an "intent") and returns what to say
// next plus a few events. The app and the phone simulator both drive it, so a
// real telephony provider (Exotel, Twilio) can plug into the same engine later.

import { answerFromStep } from "./intent.js";

const CONFIDENCE_THRESHOLD = 0.7;

export class GuideSession {
  constructor(routes, opts = {}) {
    this.routes = routes;
    this.contact = opts.contact || { name: "your saved contact" };
    this.reset();
  }

  reset() {
    this.phase = "choose";
    this.routeId = null;
    this.index = 0;
    this.mode = "outbound";
    this.token = null;
    this.counter = null;
    this.misses = 0;
    this.pausedPhase = null;
    this.lastPrompt = "";
    this.helpReturn = null;
  }

  // ---------- helpers ----------
  get route() { return this.routes.find((r) => r.id === this.routeId) || null; }
  get steps() {
    const r = this.route;
    if (!r) return [];
    return this.mode === "return" ? r.return_steps || [] : r.steps;
  }
  get step() { return this.steps[this.index] || null; }

  fill(text) {
    const r = this.route;
    return String(text || "")
      .replaceAll("{counter}", this.counter || r?.default_counter || "")
      .replaceAll("{token}", this.token || "your number");
  }

  askPhrase() { return this.fill(this.step?.ask_phrase || "Excuse me, could you help me find my way?"); }

  stepText(i = this.index) {
    const s = this.steps[i];
    if (!s) return "";
    let t = "";
    if (s.hazard) t += `Careful. ${s.hazard} `;
    let instr = s.instruction;
    if (s.wait_action === "listen_token" && this.token) {
      instr = instr.replace("your number", `number ${this.token}`);
    }
    t += this.fill(instr);
    // Every ordinary step ends with the same simple question, so the user
    // only ever needs to say "yes" (though "reached", "ho gaya" etc. work too).
    if (!s.wait_action && !/\bsay\b/i.test(instr)) {
      t += " Say yes when you're there.";
    }
    return t;
  }

  destinationOptions() {
    const names = [...new Set(this.routes.map((r) => (r.keywords && r.keywords[0]) || r.building.toLowerCase()))];
    if (names.length <= 1) return names.join("");
    return `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
  }

  status() {
    const r = this.route;
    return {
      phase: this.phase,
      routeName: r ? `${r.building}: ${this.mode === "return" ? "way back" : r.destination}` : "",
      sample: !!r?.sample,
      stepNumber: this.steps.length ? Math.min(this.index + 1, this.steps.length) : 0,
      total: this.steps.length,
      stepText: this.phase === "arrived" ? "You've arrived." : this.stepText(),
      token: this.token,
      listening: this.phase === "step" && this.step?.wait_action === "listen_token",
    };
  }

  out(say, events = [], { prompt = true } = {}) {
    if (prompt) this.lastPrompt = say;
    return { say, events, status: this.status() };
  }

  // ---------- conversation ----------
  start() {
    this.reset();
    return this.out(`Welcome to AwaazSaathi. Where are you going? Say ${this.destinationOptions()}.`);
  }

  chooseRoute(routeId) {
    this.routeId = routeId;
    this.index = 0;
    this.mode = "outbound";
    this.token = null;
    this.counter = null;
    this.phase = "confirmRoute";
    const r = this.route;
    const sample = r.sample ? " This is a sample route." : "";
    return this.out(`${r.building}, ${r.destination}, ${r.steps.length} steps.${sample} Say yes to start.`);
  }

  giveStep(prefix = "") {
    const events = ["vibrate"];
    if (this.step?.wait_action === "listen_token") events.push("startListener");
    return this.out(`${prefix}${this.stepText()}`, events);
  }

  advance(prefix = "") {
    this.index += 1;
    this.misses = 0;
    if (this.index >= this.steps.length) {
      this.phase = "arrived";
      const r = this.route;
      if (this.mode === "return") {
        return this.out(`${prefix}You're back at the entrance. Trip complete.`, ["vibrate", "stopListener", "arrived"]);
      }
      const msg = this.fill(r.arrival_message || (r.id === "bank-kyc" ? "You've reached counter {counter}." : `You've reached the ${r.destination}.`));
      return this.out(`${prefix}${msg} Would you like the way back? Say yes or no.`, ["vibrate", "stopListener", "arrived"]);
    }
    return this.giveStep(prefix);
  }

  tokenCalled(counter) {
    if (counter) this.counter = String(counter);
    if (!this.counter && this.route?.default_counter) this.counter = this.route.default_counter;
    const c = this.counter;
    const prefix = `${this.token ? `Number ${this.token}` : "Your number"} was called${c ? ` for counter ${c}` : ""}. `;
    const o = this.advance(prefix);
    o.events = ["stopListener", ...o.events.filter((e) => e !== "stopListener")];
    return o;
  }

  miss(kind) {
    this.misses += 1;
    if (this.misses >= 2) {
      this.misses = 0;
      const ask = this.phase === "step" ? ` You can also ask someone nearby: "${this.askPhrase()}"` : "";
      return this.out(`Let's keep it simple. Just say yes when you're there, or say help.${ask}`, [], { prompt: false });
    }
    if (kind === "offtopic") {
      return this.out("I can only help with this route. Say repeat to hear your step.", [], { prompt: false });
    }
    if (this.phase === "step") {
      if (this.step?.wait_action === "listen_token") {
        return this.out(`Sorry, I didn't get that. I'm still listening for number ${this.token || ""}.`.replace(" .", "."), [], { prompt: false });
      }
      return this.out("Sorry, I didn't catch that. Have you reached it? Say yes or no.", [], { prompt: false });
    }
    if (this.phase === "choose") return this.out(`Sorry, where are you going? Say ${this.destinationOptions()}.`, [], { prompt: false });
    return this.out("Sorry, I didn't get that. Say yes or no.", [], { prompt: false });
  }

  // Low speech-recognition confidence usually means a noisy room.
  noisy() {
    this.misses += 1;
    if (this.misses >= 2) return this.miss("unclear");
    return this.out("It's noisy here. Just say next, repeat or help, or press a button.", [], { prompt: false });
  }

  silence() {
    return this.out("I didn't hear you. Say yes when you're there, or say help.", [], { prompt: false });
  }

  // intent: { action, confidence, token_number, routeId, text, answer }
  handle(intent) {
    const a = intent.action;
    const lowConfidence = (intent.confidence ?? 1) < CONFIDENCE_THRESHOLD;

    if (a === "unclear" || a === "offtopic" || (lowConfidence && a !== "question")) {
      return this.miss(a === "offtopic" ? "offtopic" : "unclear");
    }
    this.misses = 0;

    // ----- commands that work almost anywhere -----
    if (this.phase === "paused") {
      if (["resume", "next", "yes", "repeat"].includes(a)) {
        this.phase = this.pausedPhase || "step";
        return this.out(`Resuming. ${this.phase === "step" ? this.stepText() : this.lastPrompt}`);
      }
      return this.out("I'm paused. Say continue when you're ready.", [], { prompt: false });
    }
    if (a === "start") return this.start();
    if (a === "repeat") return this.out(this.lastPrompt || this.stepText(), [], { prompt: false });
    if (a === "slower") return this.out(`Okay, slower. ${this.lastPrompt}`, ["slower"], { prompt: false });
    if (a === "faster") return this.out(`Okay, a bit faster. ${this.lastPrompt}`, ["faster"], { prompt: false });
    if (a === "pause" && this.phase !== "choose") {
      this.pausedPhase = this.phase;
      this.phase = "paused";
      return this.out("Paused. Say continue when you're ready.", ["stopListener"], { prompt: false });
    }
    if (a === "call") {
      return this.out(`Calling ${this.contact.name} now. In this prototype the call is simulated.`, ["call"], { prompt: false });
    }
    if (a === "help") {
      this.helpReturn = this.phase === "help" ? this.helpReturn : this.phase;
      this.phase = "help";
      return this.out(`Shall I call ${this.contact.name}? Say yes or no.`, [], { prompt: false });
    }
    if (a === "ask") {
      return this.out(`Ask someone nearby: "${this.askPhrase()}"`, [], { prompt: false });
    }

    switch (this.phase) {
      case "help": {
        this.phase = this.helpReturn || "step";
        if (a === "yes" || a === "next") {
          return this.out(`Calling ${this.contact.name} now. In this prototype the call is simulated.`, ["call"], { prompt: false });
        }
        const tail = this.phase === "step" ? " Say yes when you're there." : "";
        return this.out(`Okay. You can ask someone nearby: "${this.askPhrase()}"${tail}`, [], { prompt: false });
      }

      case "choose": {
        if (a === "destination" && intent.routeId) return this.chooseRoute(intent.routeId);
        return this.out(`Where are you going? Say ${this.destinationOptions()}.`);
      }

      case "confirmRoute": {
        if (["yes", "next", "resume"].includes(a)) {
          this.phase = "step";
          this.index = 0;
          return this.giveStep();
        }
        if (a === "no") return this.start();
        if (a === "destination") return this.chooseRoute(intent.routeId);
        return this.out("Say yes to start, or no to pick another place.");
      }

      case "confirmToken": {
        if (a === "yes" || a === "next") {
          this.phase = "step";
          return this.advance(`Okay, number ${this.token}. `);
        }
        if (a === "token" && intent.token_number) {
          this.token = intent.token_number;
          return this.out(`Token ${this.token}, is that right?`);
        }
        if (a === "no" || a === "notyet") {
          this.token = null;
          this.phase = "step";
          return this.out("Okay. Tell me the number on your token again.");
        }
        return this.out(`Is your token number ${this.token}? Say yes or no.`);
      }

      case "lost": {
        if (a === "yes" || a === "next") {
          this.phase = "step";
          return this.giveStep("Good. From there: ");
        }
        this.phase = "step";
        return this.out(`Okay, stay where you are. Ask someone nearby: "${this.askPhrase()}" Or say help, and I'll call ${this.contact.name}.`);
      }

      case "arrived": {
        if (a === "no") return this.out("Okay. Trip complete. Say new trip when you want to go somewhere else.");
        if (a === "return" || a === "yes") {
          const r = this.route;
          if (r?.return_steps?.length && this.mode === "outbound") {
            this.mode = "return";
            this.index = 0;
            this.phase = "step";
            return this.giveStep("Okay, the way back. ");
          }
          return this.out(`The way back isn't recorded for this route yet. You can ask someone nearby: "Which way is the exit, please?"`);
        }
        if (a === "destination" && intent.routeId) return this.chooseRoute(intent.routeId);
        return this.out("You've arrived. Would you like the way back? Say yes or no.");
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

    switch (a) {
      case "token":
        if (waitingForToken || (!this.token && intent.token_number)) {
          this.token = intent.token_number;
          if (waitingForToken) {
            this.phase = "confirmToken";
            return this.out(`Token ${this.token}, is that right?`);
          }
        }
        if (listening) return this.out(`I'm listening for number ${this.token}.`, [], { prompt: false });
        return this.advance();

      case "yes":
      case "next":
        if (waitingForToken && !this.token) {
          return this.out(`What's the number on your token? If you can't read it, ask someone nearby: "${this.askPhrase()}"`);
        }
        if (listening) {
          return this.out(`Good. Wait there. I'm listening for number ${this.token || "on your token"}. Say my number if you hear it first.`, [], { prompt: false });
        }
        return this.advance();

      case "heard":
        if (listening) return this.tokenCalled();
        return this.out("Okay. Let's finish this step first.", [], { prompt: false });

      case "notyet":
      case "no":
        if (listening) return this.out("Okay. I'm still listening for your number.", [], { prompt: false });
        return this.out("Okay, take your time. Say yes when you get there. If you can't find it, say I'm lost.", [], { prompt: false });

      case "overshoot":
        return this.out(`${this.fill(s?.overshoot_warning || "Stop where you are.")} Then say yes when you're back on track.`, [], { prompt: false });

      case "back":
        if (this.index > 0) {
          this.index -= 1;
          return this.giveStep("Going back one step. ");
        }
        return this.out(`This is the first step. ${this.stepText()}`);

      case "lost": {
        this.phase = "lost";
        const prev = this.index > 0 ? this.steps[this.index - 1].arrival_cue : "the entrance where you started";
        return this.out(`Okay, let's stop here. Don't worry. The last place you were sure of was where ${this.fill(prev).replace(/^the entrance/, "you were at the entrance")}. Can you get back there? Say yes or no.`, ["stopListener"]);
      }

      case "question": {
        const answer = intent.answer || answerFromStep(intent.text, s, { stepNumber: this.index + 1, total: this.steps.length });
        if (answer) return this.out(this.fill(answer), [], { prompt: false });
        return this.out(`I don't have that detail for this step. You could ask someone nearby: "${this.askPhrase()}"`, [], { prompt: false });
      }

      case "return":
        return this.out("Let's finish this route first. Say repeat to hear your step.", [], { prompt: false });

      case "destination":
        return this.out("You're in the middle of a route. Say new trip to pick another place.", [], { prompt: false });

      default:
        return this.miss("unclear");
    }
  }

  // ---------- phone simulator support ----------
  toJSON() {
    const { phase, routeId, index, mode, token, counter, pausedPhase, lastPrompt } = this;
    return { phase, routeId, index, mode, token, counter, pausedPhase, lastPrompt };
  }

  restore(state) {
    Object.assign(this, state);
    this.misses = 0;
  }
}
