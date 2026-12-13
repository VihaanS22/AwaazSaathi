// Turns Hindi speech (Devanagari text from the recogniser) into the roman
// Hinglish the reply engine already understands, so one set of rules covers
// "ho gaya", "हो गया" and "I've reached". Common words come from a small
// dictionary; anything else is transliterated letter by letter.

const DIGITS = { "०": "0", "१": "1", "२": "2", "३": "3", "४": "4", "५": "5", "६": "6", "७": "7", "८": "8", "९": "9" };

// Hindi number words, so "टोकन चौबीस" becomes "token 24".
const NUMBERS = {
  "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पाँच": 5, "पांच": 5, "छह": 6, "छः": 6, "छे": 6, "सात": 7, "आठ": 8, "नौ": 9, "दस": 10,
  "ग्यारह": 11, "बारह": 12, "तेरह": 13, "चौदह": 14, "पंद्रह": 15, "पन्द्रह": 15, "सोलह": 16, "सत्रह": 17, "अठारह": 18, "उन्नीस": 19, "बीस": 20,
  "इक्कीस": 21, "बाईस": 22, "तेईस": 23, "चौबीस": 24, "पच्चीस": 25, "छब्बीस": 26, "सत्ताईस": 27, "अट्ठाईस": 28, "उनतीस": 29, "तीस": 30,
  "इकतीस": 31, "बत्तीस": 32, "तैंतीस": 33, "चौंतीस": 34, "पैंतीस": 35, "छत्तीस": 36, "सैंतीस": 37, "अड़तीस": 38, "उनतालीस": 39, "चालीस": 40,
  "इकतालीस": 41, "बयालीस": 42, "तैंतालीस": 43, "चवालीस": 44, "पैंतालीस": 45, "छियालीस": 46, "सैंतालीस": 47, "अड़तालीस": 48, "उनचास": 49, "पचास": 50,
};

// Common words in the way people answer the guide. Spelling variants included.
const WORDS = {
  "हाँ": "haan", "हां": "haan", "हा": "haan", "हाँजी": "haan ji", "हांजी": "haan ji", "जी": "ji",
  "नहीं": "nahi", "नही": "nahi", "नहि": "nahi", "ना": "na", "मत": "mat",
  "हो": "ho", "गया": "gaya", "गई": "gayi", "गयी": "gayi", "गए": "gaye", "गये": "gaye",
  "पहुँच": "pahunch", "पहुंच": "pahunch", "पहुच": "pahunch", "पहुँचा": "pahuncha", "पहुंचा": "pahuncha", "पहुँची": "pahunchi", "पहुंची": "pahunchi", "पहुँचे": "pahunche", "पहुंचे": "pahunche",
  "आ": "aa", "अभी": "abhi", "फिर": "phir", "से": "se", "दोबारा": "dobara", "दुबारा": "dubara",
  "बोलो": "bolo", "बोलिए": "bolo", "बोलिये": "bolo", "क्या": "kya", "बोला": "bola", "कहा": "kaha",
  "खो": "kho", "मैं": "main", "में": "mein", "मदद": "madad", "सहायता": "sahayata", "बचाओ": "bachao",
  "रुको": "ruko", "रुकिए": "ruko", "रुकिये": "ruko", "रुक": "ruk", "जाओ": "jao", "जाइए": "jao", "मिनट": "minute",
  "धीरे": "dheere", "आराम": "aaram", "तेज़": "tez", "तेज": "tez", "जल्दी": "jaldi",
  "पीछे": "peeche", "आगे": "aage", "वापस": "wapas", "बाहर": "bahar", "निकल": "nikal", "चला": "chala", "चली": "chali",
  "मिल": "mil", "मिला": "mila", "मिली": "mili", "बैठ": "baith", "बैठा": "baitha", "बैठी": "baithi",
  "ठीक": "theek", "है": "hai", "हैं": "hain", "हूँ": "hoon", "हूं": "hoon", "चलो": "chalo", "चलिए": "chalo",
  "समझ": "samajh", "पता": "pata", "मालूम": "maloom", "भटक": "bhatak", "सुनाई": "sunai", "दिया": "diya",
  "टोकन": "token", "नंबर": "number", "नम्बर": "number", "पर्ची": "slip", "काउंटर": "counter", "खिड़की": "window",
  "बैंक": "bank", "अस्पताल": "hospital", "हॉस्पिटल": "hospital", "स्टेशन": "station", "रेलवे": "railway", "प्लेटफ़ॉर्म": "platform", "प्लेटफॉर्म": "platform",
  "एयरपोर्ट": "airport", "हवाई": "hawai", "अड्डा": "adda", "अड्डे": "adda",
  "यस": "yes", "येस": "yes", "ओके": "okay", "ओक": "okay", "नेक्स्ट": "next", "रिपीट": "repeat", "हेल्प": "help",
  "पासपोर्ट": "passport", "दफ़्तर": "daftar", "दफ्तर": "daftar", "ऑफ़िस": "office", "ऑफिस": "office", "काउंटर": "counter", "विंडो": "window", "खिड़की": "khidki", "स्केलर": "scaler", "क्लासरूम": "classroom", "क्लास": "class", "हॉल": "hall", "हैकथॉन": "hackathon", "रीच्ड": "reached", "रिच्ड": "reached", "रीच": "reach", "रिच": "reach", "डन": "done", "कॉल": "call", "काल": "call",
  "फ़ोन": "phone", "फोन": "phone", "मेरा": "mera", "मेरी": "meri", "मुझे": "mujhe", "बुलाया": "bulaya", "बुलाई": "bulayi",
  "कहाँ": "kahan", "कहां": "kahan", "किधर": "kidhar", "कितने": "kitne", "कितना": "kitna", "बाकी": "baaki", "बाक़ी": "baaki",
  "लेफ्ट": "left", "राइट": "right", "बाएं": "left", "बाएँ": "left", "बायें": "left", "बाईं": "left", "दाएं": "right", "दाएँ": "right", "दायें": "right", "दाईं": "right",
  "सीढ़ी": "step", "सीढ़ियां": "steps", "सीढ़ियाँ": "steps", "दरवाज़ा": "door", "दरवाजा": "door", "भारी": "heavy", "मशीन": "machine", "बेंच": "bench", "घंटी": "bell", "रेलिंग": "railing", "चटाई": "mat",
  "हिंदी": "hindi", "हिन्दी": "hindi", "इंग्लिश": "english", "अंग्रेज़ी": "english", "अंग्रेजी": "english",
  "नई": "nayi", "नयी": "nayi", "यात्रा": "yatra", "रास्ता": "raasta", "घर": "ghar",
};

const VOWELS = { "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo", "ऋ": "ri", "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au", "ऑ": "o", "ऍ": "e" };
const MATRAS = { "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o", "ॅ": "e" };
const CONS = {
  "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n", "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "n",
  "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n", "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
  "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m", "य": "y", "र": "r", "ल": "l", "व": "v", "श": "sh", "ष": "sh", "स": "s", "ह": "h",
  "क़": "q", "ख़": "kh", "ग़": "g", "ज़": "z", "ड़": "d", "ढ़": "rh", "फ़": "f",
};
const VIRAMA = "्";
const NUKTA = "़";

function letters(word) {
  let out = "";
  const chars = [...word.normalize("NFC")];
  for (let i = 0; i < chars.length; i++) {
    let c = chars[i];
    if (chars[i + 1] === NUKTA) { c += NUKTA; i++; }
    if (c in VOWELS) { out += VOWELS[c]; continue; }
    if (c in CONS) {
      out += CONS[c];
      const next = chars[i + 1];
      if (next === VIRAMA) { i++; continue; }
      if (next in MATRAS) { out += MATRAS[next]; i++; continue; }
      // Keep the inherent "a" except at the end of a word ("kam", not "kama").
      if (i + 1 < chars.length && !(chars[i + 1] in { "ं": 1, "ँ": 1, "ः": 1 })) out += "a";
      else if (chars[i + 1] in { "ं": 1, "ँ": 1 }) out += "a";
      continue;
    }
    if (c === "ं" || c === "ँ") { out += "n"; continue; }
    if (c === "ः") { out += "h"; continue; }
    if (c in DIGITS) { out += DIGITS[c]; continue; }
    out += c;
  }
  return out;
}

export function hasDevanagari(text) {
  return /[ऀ-ॿ]/.test(String(text || ""));
}

export function toRoman(text) {
  const s = String(text || "").replace(/[०-९]/g, (d) => DIGITS[d]);
  if (!hasDevanagari(s)) return s;
  return s
    .split(/(\s+|[,.!?।]+)/)
    .map((w) => {
      if (!hasDevanagari(w)) return w === "।" ? "." : w;
      if (w in NUMBERS) return String(NUMBERS[w]);
      if (w in WORDS) return WORDS[w];
      return letters(w);
    })
    .join("");
}
