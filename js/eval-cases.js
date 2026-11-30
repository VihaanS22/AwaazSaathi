// Test replies for the reply engine. Each has the phase it was said in and the
// action we expect. Covers Indian English, Hindi words, negation, numbers,
// questions and fragments. Run in the browser (Eval tab) or with:
//   node test/eval.mjs

export const EVAL_CASES = [
  // reaching a checkpoint
  { text: "Reached", phase: "step", expect: "next" },
  { text: "yes", phase: "step", expect: "yes" },
  { text: "I've reached", phase: "step", expect: "next" },
  { text: "I have reached the steps", phase: "step", expect: "next" },
  { text: "I'm holding the railing", phase: "step", expect: "next" },
  { text: "ho gaya", phase: "step", expect: "next" },
  { text: "haan pahunch gaya", phase: "step", expect: "next" },
  { text: "okay I am on the mat now", phase: "step", expect: "next" },
  { text: "I can feel the bell", phase: "step", expect: "next" },
  { text: "reach it", phase: "step", expect: "next" },
  // negation must never count as next
  { text: "not yet", phase: "step", expect: "notyet" },
  { text: "not yet reached", phase: "step", expect: "notyet" },
  { text: "abhi nahi pahunchi", phase: "step", expect: "notyet" },
  { text: "I haven't reached the steps", phase: "step", expect: "notyet" },
  { text: "I can't find the railing", phase: "step", expect: "notyet" },
  // repeat, slower, pause, back
  { text: "phir se bolo", phase: "step", expect: "repeat" },
  { text: "sorry what did you say", phase: "step", expect: "repeat" },
  { text: "I didn't hear that", phase: "step", expect: "repeat" },
  { text: "dheere bolo please", phase: "step", expect: "slower" },
  { text: "ruko ek minute", phase: "step", expect: "pause" },
  { text: "go back one step", phase: "step", expect: "back" },
  // trouble
  { text: "I think I went too far", phase: "step", expect: "overshoot" },
  { text: "main kho gaya", phase: "step", expect: "lost" },
  { text: "I'm lost, I don't know where I am", phase: "step", expect: "lost" },
  { text: "help me", phase: "step", expect: "help" },
  { text: "call my daughter", phase: "step", expect: "call" },
  // questions
  { text: "is the counter on my left?", phase: "step", expect: "question" },
  { text: "bhaiya counter kahan hai", phase: "step", expect: "question" },
  { text: "how many steps are left", phase: "step", expect: "question" },
  // tokens and announcements
  { text: "got token 24", phase: "step", expect: "token", token: "24" },
  { text: "my token number is twenty four", phase: "step", expect: "token", token: "24" },
  { text: "twenty four", phase: "step", expect: "token", token: "24", expectNumber: true },
  { text: "they called my number", phase: "step", expect: "heard" },
  // confirmations and choosing a place
  { text: "haan ji", phase: "confirmToken", expect: "yes" },
  { text: "nahi", phase: "confirmToken", expect: "no" },
  { text: "I want to go to the bank", phase: "choose", expect: "destination" },
  { text: "railway station", phase: "choose", expect: "destination" },
  { text: "take me back out", phase: "arrived", expect: "return" },
  // noise fragments and off-topic speech
  { text: "uh the", phase: "step", expect: "unclear" },
  { text: "the cricket match was really good yesterday", phase: "step", expect: "offtopic" },
];
