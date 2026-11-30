// Speech in and out, using the browser's built-in Web Speech API.
// No API key is needed. In Chrome, recognition is sent to Google's speech
// service, so it needs an internet connection; speaking works offline.

const SR = typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);

export const Speech = {
  sttSupported: !!SR,
  ttsSupported: typeof window !== "undefined" && "speechSynthesis" in window,
  lang: "en-IN",
  rate: 0.95,
  voiceURI: "",
  muted: false,
  speaking: false,
  onSpeakingChange: () => {},

  voices() {
    if (!this.ttsSupported) return [];
    return window.speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang));
  },

  pickVoice() {
    const all = this.voices();
    return (
      all.find((v) => v.voiceURI === this.voiceURI) ||
      all.find((v) => v.lang === "en-IN") ||
      all.find((v) => /india/i.test(v.name)) ||
      all.find((v) => v.lang === "en-GB") ||
      all[0] || null
    );
  },

  // Resolves when the line has been spoken (or skipped).
  speak(text) {
    return new Promise((resolve) => {
      if (!text || this.muted || !this.ttsSupported) return resolve();
      const synth = window.speechSynthesis;
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = this.lang;
      u.rate = this.rate;
      const v = this.pickVoice();
      if (v) u.voice = v;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        this.speaking = false;
        this.onSpeakingChange(false);
        resolve();
      };
      u.onend = finish;
      u.onerror = finish;
      // Safety net: some browsers never fire onend.
      // Generous, because ending early would let the microphone hear our own voice.
      setTimeout(finish, 4000 + text.length * 120 / this.rate);
      this.speaking = true;
      this.onSpeakingChange(true);
      synth.speak(u);
    });
  },

  cancel() {
    if (this.ttsSupported) window.speechSynthesis.cancel();
    this.speaking = false;
    this.onSpeakingChange(false);
  },

  // Listens for one reply. Resolves with { alternatives: [{transcript, confidence}] }
  // or { error: "silence" | "denied" | "offline" | "nomic" | "unsupported" | "aborted" }.
  listenOnce({ timeoutMs = 9000 } = {}) {
    return new Promise((resolve) => {
      if (!SR) return resolve({ error: "unsupported" });
      const rec = new SR();
      rec.lang = this.lang;
      rec.interimResults = false;
      rec.continuous = false;
      rec.maxAlternatives = 3;
      let settled = false;
      const settle = (v) => { if (!settled) { settled = true; clearTimeout(timer); resolve(v); } };
      rec.onresult = (e) => {
        const res = e.results[0];
        const alternatives = [];
        for (let i = 0; i < res.length; i++) alternatives.push({ transcript: res[i].transcript, confidence: res[i].confidence });
        settle({ alternatives });
      };
      rec.onerror = (e) => {
        const map = { "no-speech": "silence", "not-allowed": "denied", "service-not-allowed": "denied", network: "offline", "audio-capture": "nomic", aborted: "aborted" };
        settle({ error: map[e.error] || "silence" });
      };
      rec.onend = () => settle({ error: "silence" });
      const timer = setTimeout(() => { try { rec.stop(); } catch {} }, timeoutMs);
      this._once = rec;
      try { rec.start(); } catch { settle({ error: "aborted" }); }
    });
  },

  stopOnce() { try { this._once?.abort(); } catch {} },

  // Keeps listening (for token announcements or dictation) until stop().
  startContinuous(onText) {
    if (!SR) return false;
    this.stopContinuous();
    const rec = new SR();
    rec.lang = this.lang;
    rec.interimResults = true;
    rec.continuous = true;
    rec.maxAlternatives = 2;
    this._cont = { rec, active: true };
    const state = this._cont;
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        onText(r[0].transcript, r[0].confidence, r.isFinal);
      }
    };
    rec.onerror = (e) => { if (e.error === "not-allowed") state.active = false; };
    // Chrome stops continuous recognition every so often; restart it.
    rec.onend = () => { if (state.active) setTimeout(() => { try { state.active && rec.start(); } catch {} }, 250); };
    try { rec.start(); } catch { return false; }
    return true;
  },

  stopContinuous() {
    if (this._cont) {
      this._cont.active = false;
      try { this._cont.rec.abort(); } catch {}
      this._cont = null;
    }
  },

  get continuousActive() { return !!this._cont?.active; },
};

// Short tones so a blind user knows when the app starts and stops listening.
let audioCtx = null;
export function tone(kind) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    const t = audioCtx.currentTime;
    const [from, to] = kind === "start" ? [520, 880] : kind === "stop" ? [700, 420] : [880, 880];
    o.frequency.setValueAtTime(from, t);
    o.frequency.linearRampToValueAtTime(to, t + 0.15);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(audioCtx.destination);
    o.start(t);
    o.stop(t + 0.2);
  } catch { /* no audio context available */ }
}

export function vibrate(pattern = 180) {
  try { navigator.vibrate?.(pattern); } catch {}
}
