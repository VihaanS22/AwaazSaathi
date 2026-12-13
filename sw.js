// Caches the app so saved routes and buttons work offline.
const CACHE = "awaazsaathi-v9";
const FILES = [
  "./", "./index.html", "./styles.css", "./manifest.webmanifest", "./assets/icon.svg", "./assets/qr-live.svg",
  "./assets/fonts/atkinson-hyperlegible-latin-400-normal.woff2", "./assets/fonts/atkinson-hyperlegible-latin-700-normal.woff2",
  "./assets/fonts/mukta-devanagari-400-normal.woff2", "./assets/fonts/mukta-devanagari-700-normal.woff2",
  "./js/app.js", "./js/data.js", "./js/engine.js", "./js/intent.js", "./js/announce.js",
  "./js/narration.js", "./js/i18n.js", "./js/translit.js", "./js/data-hi.js", "./js/ai-prompt.js", "./js/eval-cases.js", "./js/speech.js", "./js/store.js", "./js/llm.js", "./js/location.js", "./js/config.js",
];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.includes("/api/")) return;
  // Network first so updates show up, cache as the offline fallback.
  e.respondWith(
    fetch(e.request)
      .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request).then((r) => r || caches.match("./index.html")))
  );
});
