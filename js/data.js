import { withHindi } from "./data-hi.js";
// Sample routes (test data). These places are fictional.

const step = (s) => ({ hazard: "", wait_action: "", ...s });

const ROUTES_EN = [
  {
    id: "bank-kyc",
    building: "City Bank",
    destination: "KYC counter",
    keywords: ["bank", "kyc", "city bank"],
    language: "en-IN",
    status: "published",
    sample: true,
    last_verified: "Not verified (test data)",
    default_counter: "3",
    arrival_message: "You've reached counter {counter}.",
    steps: [
      step({
        instruction: "You're at the bank gate. Walk straight on the smooth tiled path until your cane touches the bottom step.",
        arrival_cue: "your cane touches the bottom step",
        backup_cue: "a metal railing starts on your right at hand height",
        overshoot_warning: "If your cane touches a wall and there are no steps, you've drifted. Turn around and walk five paces back.",
        ask_phrase: "Are these the steps to City Bank?",
      }),
      step({
        instruction: "Climb three steps, holding the metal railing on your right.",
        arrival_cue: "the railing ends and the ground is flat",
        backup_cue: "the glass door is one step ahead, and you can feel cool air from the gap under it",
        overshoot_warning: "If you count more than three steps, stop and hold the railing.",
        ask_phrase: "Is this the bank door?",
        hazard: "Steps ahead.",
      }),
      step({
        instruction: "Push the heavy glass door. It opens inward. Step inside onto the rubber mat.",
        arrival_cue: "a soft rubber mat under your feet",
        backup_cue: "the door swings shut behind you with a soft thud",
        overshoot_warning: "If the floor turns hard and smooth again, you've walked past the mat. Take two steps back.",
        ask_phrase: "Am I inside City Bank?",
      }),
      step({
        instruction: "The token machine is two steps to your right, at waist height. It has one large round button with a raised edge. Press it and take the paper slip. Then tell me your token number.",
        arrival_cue: "the paper slip is in your hand",
        backup_cue: "the machine makes a short printing sound when you press the button",
        overshoot_warning: "If you touch a bench, the machine is two steps behind you on your right.",
        ask_phrase: "Could you read my token number, please?",
        wait_action: "get_token",
      }),
      step({
        instruction: "Turn left. The waiting benches start five steps ahead. The first bench has a metal armrest at the end nearest you. Sit there. I'll listen for your number.",
        arrival_cue: "you're sitting with the metal armrest at your side",
        backup_cue: "the token speaker is just above and behind the first bench",
        overshoot_warning: "If you reach the counters, the benches are behind you.",
        ask_phrase: "Is this the waiting bench?",
        wait_action: "listen_token",
      }),
      step({
        instruction: "Stand up and walk along the benches, keeping them on your left, about eight steps to the end. Turn right. Counter {counter} is the first counter on your left. It has a small bell on the desk.",
        arrival_cue: "your hand finds the bell on the desk",
        backup_cue: "a cool glass partition with a speaking gap at chest height",
        overshoot_warning: "If you reach the back wall, you've gone past it. Turn around; the counter is two steps back.",
        ask_phrase: "Is this counter {counter}?",
      }),
    ],
    return_steps: [
      step({
        instruction: "Turn around so the counter is behind you. Walk straight back along the benches, keeping them on your right, until you feel the rubber mat.",
        arrival_cue: "the rubber mat under your feet",
        backup_cue: "the glass door is right in front of you",
        overshoot_warning: "If you touch glass, you're at the door already.",
        ask_phrase: "Is this the way out?",
      }),
      step({
        instruction: "Pull the glass door towards you and step outside. Go down three steps, holding the railing on your left.",
        arrival_cue: "flat ground and the railing ends",
        backup_cue: "the smooth tiled path to the gate",
        overshoot_warning: "If you count more than three steps, stop and hold the railing.",
        ask_phrase: "Is this the bank gate?",
        hazard: "Steps going down.",
      }),
    ],
  },
  {
    id: "hospital-eye-opd",
    building: "District Hospital",
    destination: "Eye OPD",
    keywords: ["hospital", "eye", "opd", "doctor"],
    language: "en-IN",
    status: "published",
    sample: true,
    last_verified: "Not verified (test data)",
    steps: [
      step({
        instruction: "You're at the main hospital gate. Walk straight up the ramp, with the metal handrail on your right.",
        arrival_cue: "the ramp levels out and the handrail ends",
        backup_cue: "a doormat with stiff bristles at the top of the ramp",
        overshoot_warning: "If the ground starts sloping down, you've crossed the ramp. Turn back.",
        ask_phrase: "Is this the hospital entrance?",
      }),
      step({
        instruction: "Go through the doorway and keep your cane on the wall to your left. After about fifteen steps, the registration counter is on your right. It's a long, chest-high stone counter.",
        arrival_cue: "your right hand touches the cold stone counter",
        backup_cue: "the OPD token speaker is directly above the counter",
        overshoot_warning: "If you hear the lift doors beeping just ahead, you've gone past registration. Go back ten steps.",
        ask_phrase: "Is this the OPD registration counter?",
      }),
      step({
        instruction: "Keep the wall on your left. Count two openings in the wall, and turn left into the second one.",
        arrival_cue: "a rubber runner on the corridor floor",
        backup_cue: "the corridor is narrow enough to touch both walls with your cane",
        overshoot_warning: "If you count a third opening, you've gone too far. Turn back to the one before it.",
        ask_phrase: "Is this the corridor to the eye OPD?",
      }),
      step({
        instruction: "Walk to the end of the corridor, about twenty steps. The eye OPD door is straight ahead and has a metal push bar.",
        arrival_cue: "your hand finds the metal push bar",
        backup_cue: "the corridor ends with no opening on either side",
        overshoot_warning: "If you turn a corner, you've missed the door. It's at the dead end.",
        ask_phrase: "Is this the eye OPD?",
      }),
      step({
        instruction: "Push the door and step in. The waiting chairs are joined in a row on your right, and the first chair is right next to the door. Sit there.",
        arrival_cue: "you're sitting on the first chair, next to the door",
        backup_cue: "the nurse's desk is straight ahead, where names are called",
        overshoot_warning: "If you reach a desk, the chairs are behind you on the right.",
        ask_phrase: "Is this the eye OPD waiting area?",
      }),
    ],
    return_steps: [
      step({
        instruction: "Stand up. The door is right beside the first chair. Pull it towards you and step out into the corridor.",
        arrival_cue: "the rubber runner is under your feet again",
        backup_cue: "the door swings shut behind you",
        overshoot_warning: "If you touch the nurse's desk, you've turned the wrong way. The door is next to the first chair.",
        ask_phrase: "Is this the way out of the eye OPD?",
      }),
      step({
        instruction: "Walk straight down the corridor, about twenty steps, until the rubber runner ends.",
        arrival_cue: "the runner ends and the corridor opens out on both sides",
        backup_cue: "you can no longer touch both walls with your cane",
        overshoot_warning: "If you touch a wall straight ahead, you've reached the main corridor. Stop there.",
        ask_phrase: "Is this the main corridor?",
      }),
      step({
        instruction: "Turn right into the main corridor and keep your cane on the wall to your right. Walk past the registration counter on your left, about twenty-five steps, to the main doorway.",
        arrival_cue: "your feet find the bristly doormat at the doorway",
        backup_cue: "the OPD token speaker is above the counter on your left as you pass it",
        overshoot_warning: "If you hear the lift doors beeping close by, you've turned the wrong way. Turn around.",
        ask_phrase: "Is this the way out of the hospital?",
      }),
      step({
        instruction: "Step over the doormat and walk down the ramp, holding the metal handrail on your left.",
        arrival_cue: "the ramp levels out and the handrail ends",
        backup_cue: "you can hear traffic at the main gate",
        overshoot_warning: "If the handrail ends and the ground still slopes, slow down. The ramp is nearly over.",
        ask_phrase: "Is this the main hospital gate?",
        hazard: "Ramp going down.",
      }),
    ],
  },
  {
    id: "station-platform-2",
    building: "Railway Station",
    destination: "Platform 2",
    keywords: ["station", "railway", "train", "platform"],
    language: "en-IN",
    status: "published",
    sample: true,
    last_verified: "Not verified (test data)",
    steps: [
      step({
        instruction: "You're at the station entrance. Walk straight in and find the raised guide tiles on the floor, the long straight ridges. Follow them with your cane.",
        arrival_cue: "the ridges change to a square of raised dots",
        backup_cue: "the metal queue rails of the ticket counters are on your right",
        overshoot_warning: "If you lose the ridges, stop and sweep your cane left and right to find them.",
        ask_phrase: "Is this the way to the foot overbridge?",
      }),
      step({
        instruction: "The dots mean a turn. Turn left and follow the ridges about twenty steps to the foot overbridge stairs.",
        arrival_cue: "your cane touches the first stair",
        backup_cue: "a handrail on both sides of the stairs",
        overshoot_warning: "If you hear a train very close, stop. You've reached platform 1. Step back from the edge and turn around.",
        ask_phrase: "Are these the stairs to the overbridge?",
        hazard: "Stairs going up. About twenty-four steps, with a landing halfway.",
      }),
      step({
        instruction: "Climb the stairs holding the left rail. At the top, walk straight across the bridge, about thirty steps.",
        arrival_cue: "the left rail turns down into a second staircase",
        backup_cue: "the bridge floor is metal and sounds hollow under your feet",
        overshoot_warning: "If you reach a staircase going up, go back. Platform 2 is the first staircase going down.",
        ask_phrase: "Do these stairs go down to platform 2?",
      }),
      step({
        instruction: "Go down these stairs holding the left rail. This is platform 2. At the bottom, stop and stay next to the stair rail.",
        arrival_cue: "flat ground and the end of the stair rail",
        backup_cue: "a round concrete pillar right beside the bottom of the stairs",
        overshoot_warning: "Do not walk forward from the stairs. The platform edge is about eight steps ahead.",
        ask_phrase: "Is this platform 2?",
        hazard: "Stairs going down. The platform edge is about eight steps ahead of the stairs. Stay next to the stairs.",
      }),
    ],
    return_steps: [
      step({
        instruction: "Turn around to face the stairs. Climb them holding the rail on your right.",
        arrival_cue: "the rail levels out at the top",
        backup_cue: "the bridge floor is metal and sounds hollow under your feet",
        overshoot_warning: "Stay next to the stairs. Never step towards the platform edge.",
        ask_phrase: "Are these the stairs to the overbridge?",
        hazard: "Stairs going up. About twenty-four steps, with a landing halfway.",
      }),
      step({
        instruction: "Walk straight across the bridge, about thirty steps, to the first staircase going down on your right.",
        arrival_cue: "the right rail turns down into a staircase",
        backup_cue: "the hollow metal floor ends at the top step",
        overshoot_warning: "If the bridge ends at a wall, you've gone past it. Turn back to the last staircase.",
        ask_phrase: "Do these stairs go down to the station entrance?",
      }),
      step({
        instruction: "Go down the stairs holding the right rail. At the bottom, find the raised guide tiles and follow the ridges about twenty steps.",
        arrival_cue: "the ridges change to a square of raised dots",
        backup_cue: "the station announcements sound louder and closer",
        overshoot_warning: "If you lose the ridges, stop and sweep your cane left and right to find them.",
        ask_phrase: "Is this the way to the station exit?",
        hazard: "Stairs going down.",
      }),
      step({
        instruction: "At the dots, turn right and follow the ridges straight out to the station entrance.",
        arrival_cue: "the ridges end and you can feel outside air",
        backup_cue: "the metal queue rails of the ticket counters pass on your left",
        overshoot_warning: "If you reach a staircase, you've turned the wrong way. Go back to the dots.",
        ask_phrase: "Is this the station entrance?",
      }),
    ],
  },
  {
    id: "airport-checkin",
    building: "Airport Terminal 1",
    destination: "Special assistance desk",
    keywords: ["airport", "flight", "check in", "checkin", "terminal", "assistance"],
    language: "en-IN",
    status: "published",
    sample: true,
    last_verified: "Not verified (test data)",
    steps: [
      step({
        instruction: "You're at Gate 1 of the departures terminal. Keep your ID and ticket in your hand. Walk five steps to the doorway. The security guard's podium is on your right, at chest height.",
        arrival_cue: "your hand touches the guard's podium",
        backup_cue: "the guard asks for your ID and ticket",
        overshoot_warning: "If you walk through sliding doors and no one has stopped you, stop and say 'ID check please'.",
        ask_phrase: "Is this the ID check for departures?",
      }),
      step({
        instruction: "After the ID check, walk straight in and find the raised guide tiles, the long straight ridges. Follow them about forty steps.",
        arrival_cue: "the ridges end in a square of raised dots",
        backup_cue: "an escalator is humming just to your right",
        overshoot_warning: "If you reach a security scanner and hear it beep, you've gone past. Turn back about ten steps.",
        ask_phrase: "Is this the way to check-in row B?",
      }),
      step({
        instruction: "At the dots, turn left into check-in row B. Walk along the metal queue posts on your right, touching each post with your cane. Count four posts.",
        arrival_cue: "your cane touches the fourth post",
        backup_cue: "a fabric belt runs at waist height between the posts",
        overshoot_warning: "If the posts end and you reach a wall, you've passed it. Turn around and count back to the fourth post.",
        ask_phrase: "Is this check-in row B?",
      }),
      step({
        instruction: "Turn right through the gap after the fourth post. The special assistance desk, counter B4, is straight ahead, about six steps. Its front edge is padded.",
        arrival_cue: "your hand touches the padded edge of the desk",
        backup_cue: "a small bell on the left corner of the desk",
        overshoot_warning: "If you touch a moving baggage belt, step back. The assistance desk is one counter to your left.",
        ask_phrase: "Is this the special assistance desk?",
      }),
    ],
    return_steps: [
      step({
        instruction: "Turn around so the desk is behind you. Walk about six steps back to the gap beside the fourth queue post, and go through it.",
        arrival_cue: "your cane touches the fourth post",
        backup_cue: "the fabric belt between the posts is at waist height",
        overshoot_warning: "If you touch a wall, you've walked past the gap. Turn back two steps.",
        ask_phrase: "Is this the way out of row B?",
      }),
      step({
        instruction: "Turn left and walk along the queue posts, keeping them on your left, to the end of row B. Keep going straight until you feel the square of raised dots.",
        arrival_cue: "a square of raised dots under your feet",
        backup_cue: "the queue posts have ended",
        overshoot_warning: "If you hear a security scanner beep, you've gone too far. Turn back a few steps.",
        ask_phrase: "Is this the main walkway?",
      }),
      step({
        instruction: "At the dots, turn right and follow the ridges about forty steps, back towards the entrance doors.",
        arrival_cue: "the ridges end near the sliding doors",
        backup_cue: "an escalator is humming just to your left",
        overshoot_warning: "If you lose the ridges, stop and sweep your cane left and right to find them.",
        ask_phrase: "Is this the way out of the terminal?",
      }),
      step({
        instruction: "Tell the guard at the doors that you need to go back out. At most airports you leave by a separate exit, and the guard will walk you or point you there.",
        arrival_cue: "you're outside the terminal, with traffic sounds ahead",
        backup_cue: "the air changes from cool to warm",
        overshoot_warning: "Don't walk out of the doors on your own. Wait for the guard.",
        ask_phrase: "Could you help me to the exit, please?",
      }),
    ],
  },
  {
    id: "passport-office",
    building: "Passport Office",
    destination: "your counter",
    keywords: ["passport", "passport office", "passport seva", "psk"],
    spoken_name: "passport office",
    language: "en-IN",
    status: "published",
    sample: true,
    last_verified: "Not verified (test data)",
    demo_counter: "B4",
    arrival_message: "You've reached counter {counter}.",
    // The counter is only known when the token is called, so the last step is
    // built from this layout on the spot. Rows are described from the waiting
    // chairs, where every counter trip starts.
    counters: {
      hub_cue: "you're back at the aisle chair in the first row",
      hi: { hub_cue: "आप पहली कतार की किनारे वाली कुर्सी पर वापस होते हैं" },
      rows: [
        {
          prefix: "A", first: 1, last: 8, side: "right",
          lead: "Stand up and turn left. Walk about six steps until your cane touches the counter wall.",
          along: "Turn right and walk with the counters on your right, sliding your hand along the counter ledge.",
          divider: "glass partition", dividers: "glass partitions",
          backup: "each counter has a small slot in the glass at chest height",
          back: "Then turn left and walk about six steps back to the first row of chairs.",
          hi: {
            lead: "खड़े हो जाइए और बाईं ओर मुड़िए। लगभग छह कदम चलिए, जब तक छड़ी काउंटरों की दीवार से न टकराए।",
            along: "दाईं ओर मुड़िए और काउंटरों को दाईं ओर रखते हुए चलिए, हाथ काउंटर के किनारे पर फिसलाते हुए।",
            divider: "काँच का पार्टिशन", dividers: "काँच के पार्टिशन",
            backup: "हर काउंटर पर छाती की ऊँचाई पर काँच में एक छोटी खिड़की है",
            back: "फिर बाईं ओर मुड़िए और लगभग छह कदम चलकर कुर्सियों की पहली कतार तक वापस आइए।",
          },
        },
        {
          prefix: "B", first: 1, last: 6, side: "left",
          lead: "Stand up and walk straight ahead along the aisle, about ten steps, past the last row of chairs, until you reach the B counters in front of you.",
          along: "Turn right and walk with the counters on your left, sliding your hand along the counter ledge.",
          divider: "wooden divider", dividers: "wooden dividers",
          backup: "a small bell sits on each B counter",
          back: "Then turn left and walk about ten steps along the aisle, back to the first row of chairs.",
          hi: {
            lead: "खड़े हो जाइए और गलियारे में सीधे चलिए, लगभग दस कदम, कुर्सियों की आख़िरी कतार के पार, जब तक सामने बी काउंटर न आ जाएँ।",
            along: "दाईं ओर मुड़िए और काउंटरों को बाईं ओर रखते हुए चलिए, हाथ काउंटर के किनारे पर फिसलाते हुए।",
            divider: "लकड़ी का डिवाइडर", dividers: "लकड़ी के डिवाइडर",
            backup: "हर बी काउंटर पर एक छोटी घंटी रखी है",
            back: "फिर बाईं ओर मुड़िए और गलियारे में लगभग दस कदम चलकर कुर्सियों की पहली कतार तक वापस आइए।",
          },
        },
        {
          prefix: "C", first: 1, last: 4, side: "right",
          lead: "Stand up and turn right. Walk about eight steps to an open doorway into the C room. Go in.",
          along: "Keep the right wall and the counters on your right.",
          divider: "door frame", dividers: "door frames",
          backup: "the C room is quieter, with carpet under your feet",
          back: "Then walk out of the C room doorway and about eight steps back to the first row of chairs.",
          hazard: "There's a small raised threshold at the doorway.",
          hi: {
            lead: "खड़े हो जाइए और दाईं ओर मुड़िए। लगभग आठ कदम चलकर सी कमरे के खुले दरवाज़े तक जाइए और अंदर जाइए।",
            along: "दाईं दीवार और काउंटरों को अपनी दाईं ओर रखिए।",
            divider: "दरवाज़े का फ़्रेम", dividers: "दरवाज़ों के फ़्रेम",
            backup: "सी कमरे में शांति है और पैरों के नीचे कालीन है",
            back: "फिर सी कमरे के दरवाज़े से बाहर निकलिए और लगभग आठ कदम चलकर कुर्सियों की पहली कतार तक वापस आइए।",
            hazard: "दरवाज़े पर एक छोटी उभरी हुई चौखट है।",
          },
        },
      ],
    },
    steps: [
      step({
        instruction: "You're at the passport office gate. Keep your appointment slip and documents in your hand. Walk straight about ten steps on the paved path to the entrance, where a guard checks your appointment.",
        arrival_cue: "a guard asks for your appointment slip",
        backup_cue: "the paved path ends at a doormat",
        overshoot_warning: "If you walk through a door and nobody has checked your slip, stop and ask for the appointment check.",
        ask_phrase: "Is this the passport office entrance?",
      }),
      step({
        instruction: "After the check, the token desk is straight ahead, about eight steps, at waist height. Hand over your appointment slip and ask them to read your token number to you. Then tell me the number.",
        arrival_cue: "the token slip is in your hand",
        backup_cue: "you can hear a printer and people talking at the desk",
        overshoot_warning: "If you reach rows of chairs, the token desk is behind you.",
        ask_phrase: "Could you read my token number to me, please?",
        wait_action: "get_token",
      }),
      step({
        instruction: "Turn right. The waiting chairs start about five steps ahead. Sit on the first row, on the chair at the aisle end. I'll listen for your number and your counter.",
        arrival_cue: "you're sitting on the aisle chair of the first row",
        backup_cue: "the announcement speaker is just above the first row",
        overshoot_warning: "If you reach a wall, the chairs are behind you.",
        ask_phrase: "Is this the waiting area?",
        wait_action: "listen_token",
      }),
      { instruction: "", arrival_cue: "", backup_cue: "", overshoot_warning: "", ask_phrase: "", hazard: "", wait_action: "go_counter" },
    ],
    return_steps: [
      step({
        instruction: "Stand up and walk back towards the entrance: about five steps to the token desk, then turn left and walk about eight steps to the doormat at the door.",
        arrival_cue: "the doormat is under your feet",
        backup_cue: "the printer at the token desk is behind you",
        overshoot_warning: "If you touch the token desk, turn left; the door is about eight steps away.",
        ask_phrase: "Is this the way out?",
      }),
      step({
        instruction: "Go out through the door and walk straight about ten steps on the paved path to the gate.",
        arrival_cue: "you're at the gate, with traffic sounds ahead",
        backup_cue: "the paved path ends",
        overshoot_warning: "If you step off the paving onto rough ground, step back onto it.",
        ask_phrase: "Is this the passport office gate?",
      }),
    ],
  },
];

export const SAMPLE_ROUTES = withHindi(ROUTES_EN);

// Sample volunteer narrations, as if transcribed from a walk (for example by
// Wispr Flow). A blank line marks where the volunteer tapped "New checkpoint".
export const SAMPLE_NARRATIONS = [
  {
    id: "scaler-template",
    title: "Scaler: main gate to classroom (template to fill in on site)",
    building: "Scaler School of Technology",
    destination: "Classroom",
    short: "Scaler",
    hi: { building: "स्केलर स्कूल ऑफ़ टेक्नोलॉजी", destination: "क्लासरूम", spoken_name: "स्केलर" },
    text:
`I'm at the main gate. [What's under your feet: tar, tiles, paving stones? What can a cane or hand follow from here: a kerb, a wall, a railing? Walk until something changes, and say what it is and roughly how many steps it took.]

[Security desk or turnstile. Which side is it on? What do you touch or hear when you reach it: a metal barrier, a beep, a mat? What does the person say to the guard?]

[Entrance to the building. Are there steps or a ramp? How many steps, and which side is the railing? Is the door push or pull, heavy or automatic? What changes underfoot once you're inside?]

[Inside. Which way do you turn? Follow a wall and count doors, pillars or benches. If there's a lift, which side are its buttons, and do they have raised numbers or Braille? Which floor?]

[The classroom door. What makes this door different from the ones before it: a door stop, the handle shape, a water cooler humming beside it, the number of doors from the corner? You know you're there when ... ]`,
  },
  {
    id: "post-office",
    title: "Post Office: gate to Speed Post counter",
    building: "Head Post Office",
    destination: "Speed Post counter",
    text:
`Okay so I'm at the post office gate. Walk straight on the paved path until your cane hits the two steps. There's a railing on the left.

Go up the two steps. You'll see a big red board saying Speed Post on the right, go towards it.

Inside the door the floor changes to rough tiles. Walk straight and you'll smell the tea stall outside the window on your left.

The Speed Post counter is the third window. Count the windows with your hand along the counter ledge and stop at the third one, and then ask for a form.`,
  },
  {
    id: "pharmacy",
    title: "Hospital pharmacy: OPD exit to pharmacy window",
    building: "District Hospital",
    destination: "Pharmacy window",
    text:
`From the eye OPD door turn right and walk with the wall on your right side.

After about twenty steps you'll hear the pharmacy queue, people talking and the token speaker.

The pharmacy window has a metal grill and a small sliding tray at chest height. You know you're there when your hand touches the tray.`,
  },
  {
    id: "metro",
    title: "Metro station: street entry to ticket gate",
    building: "MG Road Metro",
    destination: "Ticket gates",
    text:
`At the street entrance there's a lift on the left and escalator straight ahead. Take the lift, it beeps when the door opens.

Press the button for level 1, it's the second button from the bottom. When the door opens walk straight out.

Follow the yellow tactile line on the floor. Look for the green display above the gates.

The ticket gates are a row of waist high barriers. Tap your card on the reader on the right side of the gate, you'll hear a beep and the flaps open.`,
  },
];

export const SAMPLE_CONTACT = { name: "Riya (daughter)", phone: "Sample contact" };
