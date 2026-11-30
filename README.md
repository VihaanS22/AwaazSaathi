# AwaazSaathi

**Your voice. Your way. Your independence.**

AwaazSaathi is a voice-first guide for blind and low-vision people in India. It walks you through a bank, hospital, railway station or airport one small checkpoint at a time, using things you can feel, hear or count: a railing, a rubber mat, a beeping token machine. It moves on only when you say you've reached the checkpoint.

Maps say "in 400 metres, turn right", which doesn't help if you can't see where 400 metres ends. In India we find our way by asking: *"Bhaiya, counter kahan hai?"* AwaazSaathi turns that habit into a guide you can rely on, with no beacons or hardware installed in the building.

> **Prototype.** All routes here are made-up test data. They have not been walked or checked by blind users. AwaazSaathi works alongside the white cane. It does not detect obstacles.

## Run it

No API keys, accounts or `.env` file are needed.

### With Docker (one command)

```bash
git clone https://github.com/ajoys24/awaazsaathi.git
cd awaazsaathi
docker compose up --build
```

Open **http://localhost:3000** in **Chrome or Edge** and allow the microphone.

The app is static HTML, CSS and JavaScript, served by nginx on port 3000. Browsers only allow the microphone on `localhost` or `https://`. If you open it from another machine over plain `http://`, use **Demo tools → type what you'd say** to try the same flow.

### Without Docker

```bash
cd awaazsaathi
python3 -m http.server 3000
```

Then open **http://localhost:3000**. Any static file server works.

### Live link

The same files run on GitHub Pages (Settings → Pages → deploy from `main`), which gives an HTTPS link that works with the microphone on an Android phone.

**Browser support:** voice input uses the browser's built-in Web Speech API. It works in Chrome and Edge on Android and desktop. Chrome sends the audio to Google's speech service, so voice input needs internet. Speaking and saved routes work offline. In other browsers, judges can still try the flow by typing in Demo tools.

**API keys:** none needed. Settings shows "Gemini key not set" and the app uses its offline reply engine. A Gemini key is optional and stays in the browser. See `.env.example`.

## Try the main flow (2 minutes)

1. Open **Guide** and tap anywhere to start.
2. Say **"bank"**, then **"yes"**.
3. Every step ends with "Say yes when you're there", so **"yes"** is all a user needs. Natural replies like **"I've reached"**, **"ho gaya"** and **"I'm holding the railing"** work too.
4. Try the hard cases: **"abhi nahi"** (not yet), **"is the door heavy?"**, **"I think I went too far"**, **"I'm lost"**, **"dheere bolo"** (slower), **"help"**.
5. At the token machine, say **"got token 24"** and confirm with **"yes"**.
6. On the bench, Awaaz Listener waits for your number. In **Demo tools**, tap **Play a sample token announcement** to hear "Token number 24, please come to counter 3". The app recognises it, vibrates and guides you to the counter.
7. Ask **"is the counter on my left?"**, then say **"yes"**. When asked about the way back, say **"yes"** again.

## What's in the prototype

| Screen | What it shows |
| --- | --- |
| **Guide** | Voice guidance one checkpoint at a time. It listens by itself after each step. To talk at any other time, tap anywhere on the screen. The on-screen text and the Demo tools (typing, sample announcement) are only for judges and testers. |
| **Awaaz Listener** | During the wait step it listens for the user's token number in live announcements (digits or words) and alerts by voice and vibration. Audio is never saved. |
| **Phone call** | Simulates a toll-free call from a basic keypad phone: 1 next, 2 repeat, 3 back, 0 help, typing the token number then #. If the call drops, calling back resumes from the same step. |
| **Volunteer** | A sighted volunteer narrates a walk (speak, paste a Wispr Flow transcript, or type). It's turned into checkpoints, and any cue that needs sight, has no backup or depends on time of day is flagged in amber. |
| **Admin** | Routes go live only after review. A route with a sight-only cue cannot be published until it's fixed. |
| **Eval** | 40 test replies in Indian English and Hindi run through the reply engine, with accuracy per action. The key safety check is that "not yet" is never read as "reached". |
| **Settings** | Speaking speed, voice, auto-listen, a screen-reader mode, the help contact and an optional Gemini key. |

## Accessibility: why a blind user never has to find a button

- **It listens by itself.** After every step the app speaks, plays a short rising tone and starts listening. The user just answers.
- **One word is enough.** Every step ends with "Say yes when you're there". Confirmations, help and the way back are all yes/no questions too.
- **Tap anywhere to talk.** If the user wants to speak at another time, the whole screen is the target, so there's nothing to find.
- **Works with TalkBack.** The talk button keeps focus, so with TalkBack on, a double-tap anywhere starts listening. Every spoken line is also sent to the screen reader, and a setting switches off the app's own voice so the two don't talk over each other.
- **Tones and vibration.** A rising tone means "I'm listening", a falling tone means "done". The phone vibrates at each new step and in a pattern when you arrive or your token is called.
- **Specific, physical cues.** Checkpoints use things that are fixed and unique to that spot (a padded desk edge, a hollow metal bridge floor, counting queue posts), not things heard everywhere, like crowds or announcements.
- **Keypad phones.** On a basic phone the same guide runs over a call with physical keys. Most keypads have a raised dot on 5 to find the keys by touch.
- **The one tap.** Phone browsers require one tap before a page may speak. In an installed app this would be replaced by a home-screen shortcut or "Hey Google, open AwaazSaathi".

## How it understands people

1. **Speech to text:** the browser's speech recogniser in `en-IN`, keeping up to 3 alternatives so different accents get more than one chance.
2. **Reply engine (offline, `js/intent.js`):** a keyword matcher for Indian English and common Hindi words (*haan, nahi, ho gaya, aage, phir se, ruko, madad, kho gaya*). It handles negation ("not yet", "abhi nahi" are never "next"), questions, and token numbers written as digits or words ("twenty four", "two four").
3. **Optional Gemini fallback (`js/llm.js`):** only if you add a key in Settings. It's used for replies the keyword engine can't place, and must return a fixed JSON format from a fixed list of actions.
4. **Safety rules (`js/engine.js`):**
   - Below 0.7 confidence it never acts. It asks "Did you reach it? Say yes or no."
   - Token numbers are always read back and confirmed.
   - Questions are answered only from the route data. If the route doesn't say, it gives a line to ask someone nearby instead of guessing.
   - After two misses in a row it offers the buttons, or a phrase to ask someone.
   - It never tells anyone when to cross a road.

### When things go wrong

| Situation | What AwaazSaathi does |
| --- | --- |
| Silence | "I didn't hear you. Say yes when you're there, or say help." It listens again. After a second silence it says it will wait until the user taps anywhere on the screen. |
| Noisy room or weak recognition | "It's noisy here. Just say next, repeat or help." After two misses: "Let's keep it simple. Just say yes when you're there, or say help." |
| Not sure what was meant | Doesn't act. Asks a yes/no question. |
| Off-topic speech | "I can only help with this route. Say repeat to hear your step." |
| "I went too far" | Plays that step's overshoot warning. |
| "I'm lost" | Stops, takes them back to the last landmark they confirmed, then offers a phrase to ask someone or a call to their contact. |
| No mic permission or no internet | Says so out loud and suggests asking someone nearby. Saved routes still open offline. |
| The mic hears the app's own voice | Waits 0.4 seconds after speaking before listening, and ignores anything that matches what it just said. |
| No reply for 60 seconds | "Are you okay? Say yes when you get there, or say help." |

## Code layout

```
index.html            all screens
styles.css            navy / teal / white, large targets, high contrast
js/engine.js          checkpoint engine shared by the app and the phone simulator
js/intent.js          offline reply engine (keywords, negation, numbers, questions)
js/announce.js        Awaaz Listener: matches announcements to the user's token
js/narration.js       volunteer narration -> checkpoints, with sight-only flags
js/speech.js          Web Speech API wrappers, tones, vibration
js/store.js           routes and settings in localStorage (works offline)
js/llm.js             optional Gemini fallback
js/data.js            sample routes and sample narrations (test data)
js/eval-cases.js      test replies
test/eval.mjs         runs the test replies and a scripted bank trip in Node
sw.js                 offline cache (PWA)
Dockerfile            nginx image serving the app on port 3000
docker-compose.yml    one-command start: docker compose up --build
nginx.conf            web server settings
.env.example          no variables are required (documents the optional Gemini key)
```

Run the tests with Node 18 or later:

```bash
node test/eval.mjs
```

## Limits, stated honestly

- **Test data only.** No route has been walked in a real building, and nothing has been tested with blind users yet. Real routes must be walked by volunteers and checked by blind testers and mobility trainers before anyone relies on them.
- **English only for now.** The reply engine understands common Hindi words. Each route stores a language code so Hindi, Bengali and others can be added (for example through Bhashini).
- **The phone call is simulated.** The engine is kept separate from the screen so a real toll-free line (Exotel or Twilio) can drive it later.
- **Voice input depends on the browser's speech service.** Recognition quality varies with accent and noise, which is why every voice action has a button fallback.
- **Routes are stored in the browser.** A shared database (such as Supabase) would replace `localStorage` once real volunteers are adding routes.
