// Local storage for settings and routes. Everything stays on the device, so the
// app works offline and needs no backend or API keys. (A shared database such
// as Supabase would replace this once real volunteers are adding routes.)

import { SAMPLE_ROUTES, SAMPLE_CONTACT } from "./data.js";

const KEY = "awaazsaathi.v1";

function read() {
  try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; }
}
function write(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* private mode: keep in memory */ }
}

let cache = read();

export const DEFAULT_SETTINGS = {
  rate: 0.95,
  autoListen: true,
  appVoice: true,
  voiceURI: "",
  contactName: SAMPLE_CONTACT.name,
  geminiKey: "",
  geminiModel: "gemini-2.5-flash",
};

export function getSettings() { return { ...DEFAULT_SETTINGS, ...(cache.settings || {}) }; }
export function saveSettings(patch) {
  cache.settings = { ...getSettings(), ...patch };
  write(cache);
  return cache.settings;
}

// Sample routes come from data.js; the admin can change their status.
// Volunteer routes are stored in full.
export function getAllRoutes() {
  const overrides = cache.statusOverrides || {};
  const samples = SAMPLE_ROUTES.map((r) => ({ ...r, ...(overrides[r.id] || {}) }));
  return [...samples, ...(cache.userRoutes || [])];
}

export function getPublishedRoutes() {
  return getAllRoutes().filter((r) => r.status === "published");
}

export function saveRoute(route) {
  const isSample = SAMPLE_ROUTES.some((r) => r.id === route.id);
  if (isSample) {
    cache.statusOverrides = cache.statusOverrides || {};
    cache.statusOverrides[route.id] = { status: route.status, last_verified: route.last_verified };
  } else {
    cache.userRoutes = (cache.userRoutes || []).filter((r) => r.id !== route.id);
    cache.userRoutes.push(route);
  }
  write(cache);
}

export function deleteRoute(id) {
  cache.userRoutes = (cache.userRoutes || []).filter((r) => r.id !== id);
  write(cache);
}

export function resetAll() {
  cache = { settings: cache.settings };
  write(cache);
}

export function savePhoneState(state) {
  cache.phone = state ? { state, at: Date.now() } : null;
  write(cache);
}
export function getPhoneState(maxAgeMs = 30 * 60 * 1000) {
  const p = cache.phone;
  if (!p || Date.now() - p.at > maxAgeMs) return null;
  return p.state;
}
