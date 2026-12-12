# AwaazSaathi

**Your voice. Your way. Your independence.**

AwaazSaathi is a voice-first guide for blind and low-vision people in India. It walks you through a bank, hospital, railway station or airport one small checkpoint at a time, using things you can feel, hear or count: a railing, a rubber mat, a beeping token machine. It moves on only when you say you've reached the checkpoint.

Maps say "in 400 metres, turn right", which doesn't help if you can't see where 400 metres ends. In India we find our way by asking: *"Bhaiya, counter kahan hai?"* AwaazSaathi turns that habit into a guide you can rely on, with no beacons or hardware installed in the building.

> **Prototype.** All routes here are made-up test data. They have not been walked or checked by blind users. AwaazSaathi works alongside the white cane. It does not detect obstacles.

## Run it

No API keys, accounts or `.env` file are needed to start.

### With npm (recommended)

You need Node 18 or later. There are no packages to install.

```bash
git clone https://github.com/VihaanS22/AwaazSaathi.git
cd AwaazSaathi
npm start
```

Open **http://localhost:3000** in **Chrome or Edge** and allow the microphone.

| Command | What it does |
| --- | --- |
| `npm start` | Runs the app on port 3000 |
| `npm run dev` | Same, but restarts by itself when you edit `server.mjs` |
| `npm test` | Runs the 101 reply tests (36 of them off-script), a full Hindi trip, and full trips using only the spoken phrases |

Browsers only allow the microphone on `localhost` or `https://`. If you open it from another machine over plain `http://`, use **Demo tools → type what you'd say** to try the same flow.

### Turn on the AI layer (optional)

Copy `.env.example` to `.env`, put your Gemini key after `GEMINI_API_KEY=` and/or a Groq key after `GROQ_API_KEY=`, then run `npm start` again. With both, Gemini is tried first and Groq takes over when Gemini is busy.

The key stays on the server and never reaches the browser. Without it, Settings and Demo tools say **"AI key not set"** and the offline engine handles everything.

### With Docker (optional)

```bash
docker compose up --build
```

This runs the same server on **http://localhost:3000**, and reads the same `.env` if there is one.

### Live link

https://vihaans22.github.io/AwaazSaathi/ runs the same files on GitHub Pages, an HTTPS link that works with the microphone on an Android phone. Static hosting has no server, so there the AI layer is off unless you paste a key in Settings.

**Browser support:** voice input uses the browser's built-in Web Speech API (`en-IN` and `hi-IN`). It works in Chrome and Edge on Android and desktop. Chrome sends the audio to Google's speech service, so voice input needs internet. Speaking and saved routes work offline. For Hindi speech the device needs a Hindi voice (Android: Settings › Text-to-speech; Chrome on a computer includes "Google हिन्दी").

## Try the main flow (2 minutes)

1. Open **Guide** and tap **English** or **हिंदी**.
2. Say **"bank"** (or **"बैंक"**), then **"yes, start"** (or **"हाँ, शुरू करो"**).
3. Every step ends with "Say 'yes, reached' when you're there". Two words are heard much more reliably than a bare "yes", though "yes" alone still works. Natural replies work too: **"I've reached"**, **"ho gaya"**, **"हाँ, पहुँच गए"**.
4. Try the hard cases: **"abhi nahi"** (not yet), **"is the door heavy?"**, **"I think I went too far"**, **"मैं खो गया"** (I'm lost), **"dheere bolo"** (slower), **"help"**.
5. At the token machine, say **"got token 24"** or **"टोकन नंबर चौबीस"**, and confirm.
6. On the bench, Awaaz Listener waits for your number. In **Demo tools**, tap **Play a sample token announcement**. The app recognises it, vibrates and guides you to the counter.
7. Switch language mid-trip by saying **"English please"** or **"Hindi mein bolo"**.
8. Open **Results** to see the trip logged, with time taken, repeats and "I'm lost" counts.

## What's in the prototype

| Screen | What it shows |
| --- | --- |
| **Guide** | Voice guidance one checkpoint at a time, in English or Hindi. It listens by itself after each step. To talk at any other time, tap anywhere on the screen. The on-screen text and the Demo tools (typing, sample announcement) are only for judges and testers. |
| **Awaaz Listener** | During the wait step it listens for the user's token number in live announcements (digits or words) and alerts by voice and vibration. Audio is never saved. |
| **Phone call** | Simulates a toll-free call from a basic keypad phone: 1 next, 2 repeat, 3 back, 0 help, typing the token number then #. If the call drops, calling back resumes from the same step. |
| **Volunteer** | A sighted volunteer narrates a walk (speak, paste a Wispr Flow transcript, or type). It's turned into checkpoints, and any cue that needs sight, has no backup or depends on time of day is flagged in amber. |
| **Admin** | Routes go live only after review. A route with a sight-only cue cannot be published until it's fixed. Routes can be downloaded and imported, so a route recorded on a phone can be demoed on a laptop. |
| **Results** | Every guided trip is logged on the device: finished or not, time, repeats, "not yet", "I'm lost", help, and how often AI was used. Mark whether a sighted person had to help, then download a CSV. This turns real test walks into evidence. See `TESTING.md`. |
| **Eval** | 101 test replies in Indian English, Hinglish and Hindi (Devanagari) run through the reply engine, with accuracy per action. 36 are off-script: what a tester says to try to break it ("I'm at the door but it's locked", "my phone is about to die", "lift kharab hai"). The safety rule: a problem, a doubt or a "but" never moves the person on. |
| **Settings** | Language, speaking speed, voice, auto-listen, a screen-reader mode, the help contact, and the AI status. |

## Real places, not "bank or hospital"

A route belongs to a real building. When a volunteer records one, they stand at the gate and tap **Save this spot as the start**, which stores its location. Later, a phone that arrives within about 300 m of that gate says *"You're at Scaler School of Technology. Where would you like to go? Say classroom 3 or reception."* instead of asking the person to pick from a list of every building in the system. For a live demo with an unreliable location, **Settings → Where is this phone?** pins the venue.

`TESTING.md` explains how to record the gate-to-classroom route at the final's venue, using the on-site template in **Volunteer**. The template's [bracketed] questions block publishing until they're replaced with what's actually there.

Volunteers can also record **the way back**, with optional Hindi, because blind users need to get out again. The guide only offers "Would you like the way back?" when one is recorded; otherwise it says so and gives a line to ask someone for the exit. All four sample routes have a way back in English and Hindi.

Recording is voice-only too: while recording, the volunteer says **"next checkpoint"** to start a new one and **"stop recording"** at the end. A route can also carry Hindi: Hindi names for the place, and a Hindi box on each checkpoint. It's offered to Hindi users only once every checkpoint has Hindi text, so nobody hears half a route in English.

The start screen shows a QR code for the live link, so judges and testers can try it on their own phones.

## How it looks

The current step is shown like an Indian Railways station board: yellow with black lettering. Under it, progress is drawn as tactile paving tiles, ridged for "keep going" and dotted for steps with a hazard, the way those tiles are used on Indian footpaths and metro platforms. The type is Atkinson Hyperlegible, designed by the Braille Institute for low-vision readers, with Mukta for Hindi. Both are bundled in `assets/fonts`, so the app looks the same offline. The phone-call screen is drawn as a basic keypad phone, with the raised dot on 5.

## Accessibility: why a blind user never has to find a button

- **It listens by itself.** After every step the app speaks, plays a short rising tone and starts listening. The user just answers.
- **One short phrase is enough.** Every step ends with "Say 'yes, reached' when you're there". Every question tells the user exactly what to say: "yes, start", "yes, correct", "yes, call", "no, thanks". We use two words because speech recognisers often drop a single short "yes".
- **It never stops listening.** If the user is quiet, it reminds them once, then keeps listening without beeping and checks in once a minute. A blind user is never asked to find the screen.
- **Tap anywhere to talk.** If the user wants to speak at another time, the whole screen is the target, so there's nothing to find.
- **Works with TalkBack.** The talk button keeps focus, so with TalkBack on, a double-tap anywhere starts listening. Every spoken line is also sent to the screen reader, and a setting switches off the app's own voice so the two don't talk over each other.
- **Tones and vibration.** A rising tone means "I'm listening", a falling tone means "done". The phone vibrates at each new step and in a pattern when you arrive or your token is called.
- **Specific, physical cues.** Checkpoints use things that are fixed and unique to that spot (a padded desk edge, a hollow metal bridge floor, counting queue posts), not things heard everywhere, like crowds or announcements.
- **Keypad phones.** On a basic phone the same guide runs over a call with physical keys. Most keypads have a raised dot on 5 to find the keys by touch.
- **The one tap.** Phone browsers require one tap before a page may speak. In an installed app this would be replaced by a home-screen shortcut or "Hey Google, open AwaazSaathi".

## How it understands people

1. **Speech to text:** the browser's speech recogniser in `en-IN` or `hi-IN`, keeping up to 3 alternatives so different accents get more than one chance.
2. **Layer 1, offline reply engine (`js/intent.js`, `js/translit.js`):** Hindi in Devanagari is first turned into roman Hinglish (हो गया → "ho gaya", चौबीस → 24), so one set of rules covers English, Hinglish and Hindi. It handles negation ("not yet", "abhi nahi", "नहीं पहुँचा" are never "next"), questions, and token numbers as digits or words. It is instant, private and works without internet.
3. **Layer 2, AI understanding with Gemini, backed up by Groq (`js/llm.js`, `js/ai-prompt.js`, `server.mjs`):** used only when layer 1 isn't sure, or to answer a question in natural words. The model can only choose from a fixed list of actions and answer only from the current checkpoint's data; anything else is rejected. Clear replies like "yes" or "not yet" never wait for it. The conversation log shows which layer understood each reply.
4. **Safety rules (`js/engine.js`):**
   - Below 0.7 confidence it never acts. It asks "Have you reached it? Say 'yes, reached' or 'not yet'."
   - Token numbers are always read back and confirmed.
   - Questions are answered only from the route data. If the route doesn't say, it gives a line to ask someone nearby instead of guessing.
   - It never tells anyone when to cross a road.
5. **Languages (`js/i18n.js`, `js/data-hi.js`):** every line the guide speaks exists in English and Hindi, and routes carry Hindi text beside English. Adding Bengali or Kannada means adding one more block.

### When things go wrong

| Situation | What AwaazSaathi does |
| --- | --- |
| Silence | "I didn't hear you. Say 'yes, reached' when you're there, or 'help me'." After a second silence: "I'm still listening." Then it keeps listening quietly, without beeps, and checks in once a minute. It never asks the user to tap the screen. |
| Noisy room or weak recognition | "It's noisy here. Say 'yes, reached', 'repeat that' or 'help me'." |
| Not sure what was meant | Doesn't act. Asks a yes/no question. |
| Off-topic speech | "I can only help with this route. Say repeat to hear your step." |
| "I went too far" | Plays that step's overshoot warning. |
| "I'm lost" | Stops, takes them back to the last landmark they confirmed, then offers a phrase to ask someone or a call to their contact. |
| No mic permission or no internet | Says so out loud and suggests asking someone nearby. Saved routes still open offline. |
| The mic hears the app's own voice | Waits 0.4 seconds after speaking before listening, and ignores anything that matches what it just said. |
| No reply for 60 seconds | "Are you okay? Say 'yes, reached' when you get there, or 'help me'." |
| Something is wrong: "the door is locked", "there's a bag in the way", "lift kharab hai" | It never moves on. It says to stop, reminds them what they should be able to feel there, and offers a line to ask someone nearby or a call to their contact. |
| "I'm at the bench, but there's no armrest" | A "but" means something doesn't match, so it checks first: "Is it as I described? Say 'yes, reached' or 'not yet'." |
| "I fell" or "I feel dizzy" | Straight to "Shall I call {contact}?" |
| Phone screen turns off mid-trip | The screen is kept awake during a trip, because Chrome stops the mic when the phone sleeps. |
| A short "yes" missed or misheard | The prompts ask for two words ("yes, reached"). The rising tone plays only once the mic is really recording, so the first word isn't clipped. If Chrome hears a word but never finalises it, the app uses its best guess. "Yash", "yeah" and "s" count as yes; a lone "s" is double-checked. |
| Gemini is slow, rate-limited or down | Each AI call is capped at about 6 seconds in total. It tries a second Gemini model once, then Groq if there's a Groq key, then falls back to the offline engine. A soft tick plays if it's slow. After two failures in a row, AI pauses for 30 seconds and the reason shows in Settings, Demo tools and `/api/health`. The trip never stops waiting for the AI. |

## Code layout

```
index.html            all screens
styles.css            navy / teal / white, large targets, high contrast
server.mjs            serves the app on port 3000 and the optional AI endpoint (no npm packages)
js/engine.js          checkpoint engine shared by the app and the phone simulator
js/i18n.js            everything the guide says, in English and Hindi
js/intent.js          offline reply engine (keywords, negation, numbers, questions)
js/translit.js        Hindi (Devanagari) -> roman Hinglish, incl. number words
js/ai-prompt.js       AI prompts, Gemini and Groq calls, answer checks (shared by browser and server)
js/llm.js             decides where AI runs: server, browser key, or off
js/announce.js        Awaaz Listener: matches announcements to the user's token
js/narration.js       volunteer narration -> checkpoints, with sight-only flags
js/speech.js          Web Speech API wrappers, voices per language, tones, vibration
js/store.js           routes, settings and the trip log in localStorage (works offline)
js/data.js            sample routes and narrations (test data)
js/data-hi.js         Hindi text for the bank and airport routes
js/eval-cases.js      test replies
test/eval.mjs         runs the test replies and a scripted bank trip in Node
test/hindi-walk.mjs   a scripted bank trip in Hindi
sw.js                 offline cache (PWA)
Dockerfile            Node image serving the app on port 3000
docker-compose.yml    one-command start: docker compose up --build
.env.example          optional settings (Gemini and Groq keys and models, port); none are required
TESTING.md            how to record a real route and run a safe test walk
```

Run the tests with Node 18 or later:

```bash
node test/eval.mjs
node test/hindi-walk.mjs
```

## Limits, stated honestly

- **Test data only.** The sample routes are made up. `TESTING.md` explains how to record a real route and run a safe test walk; the Results screen records what happens. Real routes must be checked by blind testers and mobility trainers before anyone relies on them.
- **Two languages so far.** English and Hindi. Only the bank and airport sample routes have Hindi text. Bengali, Kannada and others can be added the same way, for example with Bhashini voices.
- **The phone call is simulated.** The engine is kept separate from the screen so a real toll-free line (Exotel or Twilio) can drive it later.
- **Voice input depends on the browser's speech service.** Recognition quality varies with accent and noise, which is why the guide asks for a short two-word phrase ("yes, reached") and falls back to a yes/no question when unsure.
- **Routes are stored in the browser.** A shared database (such as Supabase) would replace `localStorage` once real volunteers are adding routes.
