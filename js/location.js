// Location, tracked continuously while the guide is open.


const listeners = new Set();
let watchId = null;
const fixes = []; // recent readings, newest last

export const Loc = {
  status: "off", // off | waiting | on | denied | unavailable
  problem: "", // why there's no location, in words a person can act on
  get latest() { return fixes[fixes.length - 1] || null; },
  // The most precise reading from the last `ms` milliseconds.
  best(ms = 60000) {
    const now = Date.now();
    return fixes.filter((f) => now - f.at <= ms).sort((a, b) => a.acc - b.acc)[0] || null;
  },
  // Where the phone is now: the most precise reading taken within a few
  // seconds of the newest one, so an old precise reading from somewhere
  // else never wins after the person has moved.
  current(maxAge = 20000) {
    const last = fixes[fixes.length - 1];
    if (!last || Date.now() - last.at > maxAge) return null;
    return fixes.filter((f) => last.at - f.at <= 8000).sort((a, b) => a.acc - b.acc)[0];
  },
  onUpdate(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};

function emit() { listeners.forEach((fn) => { try { fn(Loc); } catch {} }); }

export function startTracking() {
  if (watchId !== null) return;
  if (!navigator.geolocation) { Loc.status = "unavailable"; Loc.problem = "This browser can't share location."; emit(); return; }
  if (!window.isSecureContext) {
    // Browsers only give location to https pages or localhost.
    Loc.status = "denied";
    Loc.problem = `Location only works on https or localhost. This page is on ${location.origin}. Open the GitHub Pages link, or http://localhost:3000 on this computer.`;
    emit();
    return;
  }
  Loc.problem = "";
  fixes.length = 0; // a fresh watch: don't mix in readings from before
  Loc.status = "waiting";
  emit();
  watchId = navigator.geolocation.watchPosition(
    (p) => {
      fixes.push({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy), at: Date.now() });
      while (fixes.length > 30) fixes.shift();
      Loc.status = "on";
      emit();
    },
    (err) => {
      if (err.code === 3) {
        // Took too long, often indoors. The watch keeps trying; not fatal.
        if (!fixes.length) Loc.problem = "Still waiting for a location. Move near a window or step outside.";
        emit();
        return;
      }
      Loc.status = err.code === 1 ? "denied" : "unavailable";
      Loc.problem = explain(err);
      if (err.code === 1) stopTracking();
      emit();
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
  );
}

// Turn the browser's error into something a person can fix.
function explain(err) {
  const ua = navigator.userAgent;
  const device = /Android/i.test(ua)
    ? "phone Settings → Location (turn it on, and use precise location)"
    : /iPhone|iPad/i.test(ua)
      ? "Settings → Privacy & Security → Location Services (on, and allowed for the browser)"
      : /Windows/i.test(ua)
        ? "Windows Settings → Privacy & security → Location: turn on Location services and 'Let desktop apps access your location'"
        : /Mac/i.test(ua)
          ? "System Settings → Privacy & Security → Location Services: turn it on for your browser"
          : "the device's own location settings";
  if (err.code === 1) {
    return `Location is blocked. If the browser already allows this site, the device is blocking it: check ${device}. Then reload the page.`;
  }
  return `The device couldn't work out where it is. Check ${device}. A laptop finds itself through Wi-Fi, so Wi-Fi must be on. Then try again.`;
}

export function stopTracking() {
  if (watchId !== null && navigator.geolocation) navigator.geolocation.clearWatch(watchId);
  watchId = null;
  if (Loc.status !== "denied" && Loc.status !== "unavailable") Loc.status = "off";
  emit();
}

// Wait for a reading at least as precise as `goodAcc` metres, up to
// `timeout` ms, reporting progress. Returns the best reading seen, or null.
export function preciseFix({ goodAcc = 20, timeout = 15000, onProgress } = {}) {
  return new Promise((resolve) => {
    const wasTracking = watchId !== null;
    startTracking();
    const started = Date.now();
    const check = () => {
      const b = fixes.filter((f) => f.at >= started - 3000).sort((x, y) => x.acc - y.acc)[0] || null;
      if (b) onProgress?.(b);
      if (b && b.acc <= goodAcc) return finish(b);
      if (Date.now() - started >= timeout) return finish(b);
      if (Loc.status === "denied" || Loc.status === "unavailable") return finish(null);
    };
    const off = Loc.onUpdate(check);
    const timer = setInterval(check, 500);
    function finish(v) {
      off(); clearInterval(timer);
      if (!wasTracking) stopTracking(); // leave things as we found them
      resolve(v);
    }
    check();
  });
}

export function metresBetween(a, b) {
  const R = 6371000, rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// The nearest saved place within `radius` metres of a reading.
export function nearestPlace(fix, routes, radius = 300) {
  if (!fix) return null;
  let best = null;
  for (const r of routes) {
    if (!r.place_location) continue;
    const d = metresBetween(fix, r.place_location);
    if (d <= radius && (!best || d < best.d)) best = { d: Math.round(d), place: r.building };
  }
  return best;
}

export const mapsLink = (f) => `https://maps.google.com/?q=${f.lat.toFixed(6)},${f.lng.toFixed(6)}`;
