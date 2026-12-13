# AwaazSaathi

**Navigation shouldn't end at the entrance.**

Google Maps can get a blind person to the gate of their bank. Then it says "You have arrived" and goes quiet. The KYC counter is still somewhere inside: past a turnstile, down three steps, after a token desk and a wait for a number called over a speaker. Today, the only way through is to find someone free to help, every single visit.

AwaazSaathi (आवाज़ साथी, "a companion in your voice") covers that last stretch. It guides blind and low-vision people through banks, hospitals, passport offices, stations and campuses one small checkpoint at a time, using things they can feel, hear or count: a railing, a rubber mat, the third step, the hum of a water cooler. It moves on only when the person says they've reached the checkpoint. There's nothing to look at and nothing to tap, and they can answer in English, Hindi or Hinglish.

**[Try the live demo](https://vihaans22.github.io/AwaazSaathi/)** in Chrome on an Android phone, and allow the microphone.

> **This is a hackathon prototype.** The bundled routes are test routes, not checked directions for real buildings, and they haven't yet been walked by blind users. AwaazSaathi is meant to be used alongside a white cane, never instead of one, and it can't detect obstacles.

## What makes it different

**Directions you can feel, not see.** Every checkpoint is built on something you can feel, hear or count, with a backup cue in case you miss it and a warning if you've gone too far. "Walk ahead until your cane touches the metal turnstile" works for someone who can't see. "Walk 20 metres and turn at the blue sign" doesn't.

**It understands the way people actually talk.** "Haan pahunch gaya", "हाँ, पहुँच गया", "yes reached", "ek sau paanch": the guide understands English, Hindi written in Devanagari, and Hinglish typed in Roman letters. Hindi is converted to Roman Hinglish first, so one set of rules covers all three.

**It never moves you on by mistake.** "Reached, but I can't find the railing" isn't a yes. A "but", a "lekin", a "not yet", a "maybe" or a problem makes it stop and check instead of moving on. On a route, a wrong "go ahead" could mean a missed step, so this is the rule we hold everything else to.

**The AI can't invent a direction.** Most replies are understood instantly by our own rules on the phone. Only unusual or unclear replies go to an AI (Gemini, with Groq as the backup), which can only choose from a fixed list of actions and is told never to make up landmarks or distances. The AI can stop the guide from moving on, but it can never make it move on by itself. If the AI is slow or down, the guide carries on without it within about six seconds. Every direction the person hears comes from a volunteer who walked the route.

**Counters decided on the day.** Indian offices rarely tell you your counter in advance. Say "P55, counter B" and AwaazSaathi works out the token and the counter, then builds the walk to that counter from a layout the volunteer recorded. If they send you to another counter, just say which one.

**The Awaaz Listener.** While you wait, it listens to the hall announcements for your token number, ignores everyone else's, copes with letters that sound alike (B, D and P, or M and N), and tells you, with a vibration, when it's your turn and which counter to go to.

**A way back.** Getting in is half the trip. Routes can include the walk back out, in English and Hindi, and "way back" starts it from wherever you are.

**Help when something goes wrong.** "I'm lost" takes you back to the last checkpoint you were sure of. "The door is locked" or "the lift isn't working" gets a calm stop and a line to ask someone nearby. "I fell" or "help me" goes straight to calling your contact, with a map link to where you are. If your battery is low, it gives you a short line to ask a passer-by for help.

**It knows which building you're in.** When you're within 300 metres of a saved entrance, the guide says "You're at Scaler School of Technology" and offers only that building's routes. It uses location only for that: phone GPS is off by 5–20 metres, wider than a corridor, so inside the building the checkpoints you can feel do the guiding. Tracking stops when you close the guide, and you can turn it off in Settings.

**Anyone can map a building, in about half an hour.** A sighted volunteer walks the route once and talks: "next checkpoint" starts a new one and "stop recording" finishes. They can also paste a Wispr Flow transcript or type. AwaazSaathi turns the narration into checkpoints and spots the waiting steps on its own (get a token, wait for your number, go to your counter). It flags anything that depends on sight ("the blue sign"), has no backup cue or still has template text, and nothing goes live until someone approves it in Admin. Volunteers can add Hindi text, a way back and a counter layout, and routes can be moved between phones as a file.

**Not just for smartphones.** A phone-call simulator runs the same guide with keypad presses, and picks up where you left off if the call drops. It shows how AwaazSaathi would work as a helpline for people with basic phones.

**Built for a screen nobody looks at.** Tap anywhere to talk, or double-tap with TalkBack on. Every spoken line also goes to the screen reader, and you can switch the app's own voice off so the two don't talk over each other. The screen stays awake during a trip, and you can change the speaking speed and get vibration cues. On screen, the guide looks like a yellow station board, set in Atkinson Hyperlegible (a font designed for low-vision readers) with Mukta for Hindi.

**We measure it instead of just claiming it.** The Results screen logs every trip: whether it finished, how long it took, repeats, "not yet", "I'm lost", calls for help and AI use. You can download it as a CSV. The Eval screen runs 125 test replies in Indian English, Hinglish and Hindi, including the ones testers use to try to break it ("I'm at the door but it's locked", "lift kharab hai", "my phone is about to die").

## How it works

```text
The person speaks
    -> browser speech recognition (en-IN, hi-IN)
    -> our reply engine: Hindi to Hinglish, rules, "but" and "not yet" checks
       -> only if unsure: Gemini, then Groq, checked against a fixed action list
    -> checkpoint engine (decides what happens next)
    -> spoken instruction + vibration
```

The checkpoint engine is a small state machine: choosing a destination, confirming the route, walking a step, waiting for a token, arriving, pausing, getting help. The reply engine and the AI only report what the person meant. The engine alone decides what happens next, and it never skips a checkpoint.

When the AI does answer, it returns structured JSON, which we check before using. These guard rails lower the risk of a wrong answer but can't remove it completely, which is why the AI can never move anyone forward on its own.

## Run it on your computer

You need Node 18 or later. There are no packages to install, and no keys or `.env` file are needed to start.

```bash
git clone https://github.com/VihaanS22/AwaazSaathi.git
cd AwaazSaathi
npm start
```

Open **http://localhost:3000** in Chrome or Edge and allow the microphone.

| Command | What it does |
| --- | --- |
| `npm start` | Runs the app on port 3000 |
| `npm run dev` | Same, but restarts when you edit `server.mjs` |
| `npm test` | Runs the 125 reply tests, a full Hindi trip, trips using only spoken phrases, counters decided on the day, and token announcements |

**AI (optional):** copy `.env.example` to `.env`, add `GEMINI_API_KEY` and/or `GROQ_API_KEY`, and run `npm start` again. Without a key, the reply engine handles everything and the app says "AI key not set".

**Docker (optional):** `docker compose up --build` runs the same server on port 3000.

## How the live demo is hosted

Nobody should have to paste an API key into their phone, so the demo lives in two places:

- **GitHub Pages** serves the app, so it opens instantly from a QR code.
- **A small server on Render** (`server.mjs`) holds the AI key and answers `/api/understand` and `/api/checkpoints`. The key never reaches anyone's phone. The server only accepts calls from the app's own site, limits how many calls each phone can make, and times out slow AI answers.

The app finds the server through `js/config.js`. A free Render server sleeps when nobody has used it for a while and takes up to a minute to wake. Opening the app wakes it. Until it answers, the reply engine handles everything, and the AI joins in by itself once the server is up.

## Adding a route

1. Stand at the entrance and tap **Save this spot as the start** (it waits for a precise reading).
2. Walk the route and narrate what someone who can't see would notice. Say "next checkpoint" between stops.
3. Review the checkpoints, fix anything flagged in amber, and add Hindi text, a way back or a counter layout if needed.
4. Submit it, then approve it in **Admin**. It goes live only after that.

[TESTING.md](TESTING.md) has the on-site recording template and how to run a safe test walk, with someone walking beside the tester.

## Project structure

```text
index.html           app screens
styles.css           accessible layout and the station-board design
server.mjs           static server and AI endpoints (no packages)
js/
  app.js             connects the screens, speech, AI and navigation
  engine.js          checkpoint state machine, shared with the phone simulator
  intent.js          reply engine: rules, "but" and negation checks
  translit.js        Hindi to Hinglish, and spoken numbers
  counter.js         tokens, counters and counter layouts
  announce.js        Awaaz Listener: matching token announcements
  ai-prompt.js       AI prompts, provider calls and answer checks
  llm.js             choosing between the server, browser keys and offline
  narration.js       turning narration into checkpoints, and the sight-only checker
  speech.js          speech recognition, speaking and vibration
  location.js        recognising the building, live location
  config.js          address of the hosted AI server
  store.js           routes, settings and trips saved on the device
  i18n.js            English and Hindi spoken lines
  data.js            sample routes and counter layouts
  data-hi.js         Hindi route text
  eval-cases.js      labelled test replies
test/                automated tests and scripted trips
sw.js                offline caching
TESTING.md           recording routes and running field tests
```

It's deliberately small: HTML, CSS, plain JavaScript, Node.js and the browser's own speech tools, with Gemini and Groq as optional extras.

## What we know, and what we don't yet

The tests check how the software behaves. They don't prove that a route is safe to walk, or how well speech recognition works in a crowded hall. That needs real trials, and the Results screen exists to collect them.

Still to do:

- Walk real routes with blind users and orientation and mobility trainers, and fix what they find.
- Make listening more reliable in noisy halls and with different accents.
- Add Kannada and more Indian languages, with checked route translations.
- Move routes from each phone's storage to a shared, signed-in database.
- Connect the phone simulator to a real helpline number.

Saved routes, the reply engine and spoken instructions work without internet once the app has been opened. Voice recognition in Chrome needs a connection, and the AI needs the server; when either is missing, typing or the keypad simulator still works.

We want everyday public places to be easier to get around for people who can't see, without them having to depend on someone else at every turn. This prototype is where that starts.
