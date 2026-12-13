# AwaazSaathi

**Navigation shouldn't end at the entrance.**

AwaazSaathi is a voice-first indoor navigation guide for blind and low-vision people. We built it around a simple problem: getting to a bank, hospital or passport office is one thing; finding your way around once you're inside is another.

Instead of asking users to follow a signboard or guess a distance, AwaazSaathi guides them through recorded checkpoints using things they can feel, hear or count, such as a railing, a rubber mat or a set of stairs. The user can confirm arrival, ask a question, repeat an instruction or ask for help, in English, Hindi or Hinglish.

[Try the live demo](https://vihaans22.github.io/AwaazSaathi/)

> This is a hackathon prototype. The bundled routes are fictional test routes, not verified directions for real buildings. AwaazSaathi is designed to work alongside a white cane, not replace it, and cannot detect obstacles.

## Getting started

You'll need Node.js 18+ and Chrome or Edge. There are no external npm dependencies.

```bash
git clone https://github.com/VihaanS22/AwaazSaathi.git
cd AwaazSaathi
npm start
```

Open [http://localhost:3000](http://localhost:3000) and allow microphone access. No account or API key is required to try the core guide.

```bash
npm run dev   # Restart the server when its code changes
npm test      # Run the intent tests and scripted navigation walkthroughs
```

If the microphone isn't available, open **Demo tools** and type what you would normally say. The same navigation logic runs either way. Microphone access requires HTTPS or localhost.

## Try it out

1. Open **Guide**, select a language and say "bank".
2. Say "yes, start" to begin, then "yes, reached" at each checkpoint.
3. Try "abhi nahi", "repeat that", "dheere bolo" or "I think I'm lost" to see how the guide responds.
4. At the token machine, say "got token 24" and confirm the number.
5. Once you reach the waiting step, play a sample token announcement from **Demo tools**. Awaaz Listener matches your token and notifies you.
6. Complete the trip and open **Results** to see the recorded statistics.

The Passport Office sample also demonstrates counters assigned during a visit, rather than a destination fixed at the beginning.

## What we built

- **Voice navigation:** A conversational guide that moves through recorded checkpoints, with repeat, recovery, help and return-route options.
- **Awaaz Listener:** Listens for the user's token in announcements, separates token and counter numbers, and alerts through speech and vibration.
- **Volunteer and Admin:** Volunteers narrate a route or paste a transcript. The app turns it into editable checkpoints, flags potentially inaccessible cues and provides a review workflow before publication.
- **Dynamic counters:** When a counter such as B4 is assigned, the guide builds the relevant route segment from a recorded counter layout rather than asking an LLM to invent directions.
- **Phone-call simulator:** A keypad-based version of the same navigation engine, with saved-session recovery after a simulated dropped call.
- **Results and Eval:** Trip logs, CSV export and labeled intent tests for measuring how the prototype performs.

## How it works

```text
User speaks
    -> Browser speech recognition
    -> Local intent classifier
       -> Optional Gemini / Groq interpretation for uncertain replies
    -> Checkpoint navigation engine
    -> Spoken instruction + haptic feedback
```

Common replies are handled by our own rule-based classifier. It normalizes English, Hindi and Hinglish, recognizes commands and assigns a heuristic confidence score. Uncertain replies and questions can be sent to an LLM for additional interpretation.

The LLM receives the current route context and returns structured JSON. Its prompt tells it not to invent landmarks, distances or directions. We validate supported actions and use a separate finite-state machine to control navigation. These guardrails reduce risk but do not guarantee that AI output is factually correct.

The guide uses the browser's Web Speech API for speech recognition and text-to-speech. It also supports automatic listening, adjustable speaking speed, vibration, audio cues, large touch targets and a screen-reader mode.

GPS helps identify the building, not the user's exact position inside it. Indoor guidance relies on the recorded checkpoints and the user's confirmations. Location tracking can be disabled in Settings.

## Adding a route

A volunteer can record a walk using voice or text, describe the physical landmarks and save the building entrance. The app converts the narration into checkpoints with fields such as arrival cues, backup cues, hazards and overshoot warnings.

The accessibility checker flags sight-dependent instructions, missing cues and other potential issues. Volunteers can correct the draft and submit it for review through the Admin screen. Routes can also include Hindi instructions, a return journey and a counter layout. JSON export and import allow routes to be transferred between devices.

See [TESTING.md](TESTING.md) for the on-site recording template and supervised test-walk procedure.

## Optional AI setup

To enable AI locally, copy `.env.example` to `.env` and add either API key (or both):

```env
GEMINI_API_KEY=your_gemini_key
GROQ_API_KEY=your_groq_key
```

Restart with `npm start`. Gemini is tried first when configured, with Groq available as a fallback. If neither is available, the local intent engine and route tools still work.

For the hosted demo, GitHub Pages serves the frontend and the configured Render backend handles AI requests. The backend URL is set in `js/config.js`. Keep production API keys on the server and never commit `.env` to GitHub.

The backend exposes `/api/health`, `/api/understand` and `/api/checkpoints`, with request limits, provider timeouts and origin restrictions. A sleeping Render instance may take time to wake up; the guide can use local logic in the meantime.

Docker is also supported:

```bash
docker compose up --build
```

## Project structure

```text
index.html           Application screens
styles.css           Accessible interface and layout
server.mjs           Static server and AI endpoints
js/
  app.js             Connects the UI, speech, AI and navigation
  engine.js          Checkpoint state machine
  intent.js          Offline intent classification
  translit.js        Hindi/Hinglish normalization and number parsing
  ai-prompt.js       LLM prompts, provider calls and response checks
  llm.js             AI routing and fallback
  announce.js        Token announcement matching
  narration.js       Narration parsing and accessibility checks
  speech.js          Speech recognition, synthesis and haptics
  location.js        Building detection and location tracking
  config.js          Hosted AI server configuration
  store.js           Local route, session and trip storage
  i18n.js            English and Hindi interface messages
  data.js            Sample route and counter layouts
  data-hi.js         Hindi route data
  eval-cases.js      Labeled intent test cases
test/                Automated tests and scripted trips
sw.js                Offline application caching
TESTING.md           Route recording and field-testing guide
```

The stack is deliberately small: HTML, CSS, vanilla JavaScript, Node.js, browser speech APIs and LocalStorage, with optional Gemini and Groq integration.

## Testing and limitations

The Eval screen and `npm test` cover English, Hindi and Hinglish replies, ambiguous confirmations, token recognition and scripted trips. These checks measure software behavior, not real-world navigation safety or speech recognition accuracy. The Results screen is intended to help us collect evidence from supervised field trials.

A few things we still need to address:

- Have real routes verified with blind users and orientation and mobility specialists.
- Improve recognition and confirmation handling in noisy spaces.
- Add more Indian languages and verified route translations.
- Replace browser-local route storage with a shared, authenticated database.
- Connect the phone simulator to a real telephone service.

The app caches its interface and routes, and the text-based navigation logic works without an AI connection. Voice recognition and remote AI still depend on network availability; offline speech playback depends on the device's installed voices.

Our goal is to make everyday public spaces easier to navigate without making people depend on visual instructions at every step. This prototype is our starting point.
