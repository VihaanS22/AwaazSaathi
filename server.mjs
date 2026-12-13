// AwaazSaathi server: serves the app and, if a Gemini key is set, an AI
// endpoint that understands free-form replies. No npm packages needed.
//
//   node server.mjs                 (port 3000, AI off)
//   GEMINI_API_KEY=... node server.mjs
//
// The key stays on the server; the browser never sees it. Without a key the
// app runs fully on its offline reply engine and says "AI key not set".

import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { extname, join, dirname, posix } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildUnderstandPrompt, buildCheckpointPrompt, validateUnderstanding, callAI, DEFAULT_MODEL, GROQ_DEFAULT_MODEL, AI_ERRORS,
} from "./js/ai-prompt.js";

const ROOT = dirname(fileURLToPath(import.meta.url));

// Read a local .env file if there is one (KEY=value lines). Optional.
const envFile = join(ROOT, ".env");
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const PORT = Number(process.env.PORT) || 3000;
const GEMINI = { key: (process.env.GEMINI_API_KEY || "").trim(), model: (process.env.GEMINI_MODEL || DEFAULT_MODEL).trim() };
const GROQ = { key: (process.env.GROQ_API_KEY || "").trim(), model: (process.env.GROQ_MODEL || GROQ_DEFAULT_MODEL).trim() };
// Either key turns AI on. With both, Gemini is tried first and Groq backs it up.
const KEY = GEMINI.key || GROQ.key;
const MODEL = [GEMINI.key && `Gemini ${GEMINI.model}`, GROQ.key && `Groq ${GROQ.model}`].filter(Boolean).join(", then ");

const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml",
  ".png": "image/png", ".woff2": "font/woff2", ".json": "application/json", ".md": "text/plain; charset=utf-8",
};
const PUBLIC = new Set(["index.html", "styles.css", "manifest.webmanifest", "sw.js"]);
const PUBLIC_DIRS = ["js/", "assets/"];

// If Gemini keeps failing (rate limit, overload), stop asking for 30 seconds so
// every reply isn't delayed; the app uses its offline engine meanwhile.
const health = { fails: 0, coolUntil: 0, lastError: null, lastErrorAt: null, lastOkAt: null };
function noteResult(r) {
  if (r.error) {
    health.fails += 1;
    health.lastError = r.error;
    health.lastErrorAt = new Date().toISOString();
    console.warn(`[AI] ${r.error}: ${AI_ERRORS[r.error] || ""}`);
    if (health.fails >= 2) health.coolUntil = Date.now() + 30_000;
  } else {
    health.fails = 0;
    health.lastOkAt = new Date().toISOString();
  }
}

// Limits so a public demo link can't run through the AI quota: 40 calls a
// minute per phone, 300 a minute in total.
const hits = new Map();
let total = [];
function allowed(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  list.push(now);
  hits.set(ip, list);
  total = total.filter((t) => now - t < 60_000);
  total.push(now);
  if (hits.size > 5000) hits.clear();
  return list.length <= 40 && total.length <= 300;
}
// Behind Render's proxy every request comes from the proxy, so use the
// address it forwards.
const clientIp = (req) => String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket.remoteAddress || "";

// Which websites may call this server's AI from a browser: the GitHub Pages
// copy of the app and local testing. Add more with ALLOWED_ORIGINS
// (comma-separated) in the server's environment.
const ORIGINS = new Set(
  ["https://vihaans22.github.io", "http://localhost:3000", "http://127.0.0.1:3000", ...(process.env.ALLOWED_ORIGINS || "").split(",")]
    .map((o) => o.trim().replace(/\/$/, "")).filter(Boolean),
);
function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Max-Age", "600");
  }
}

function send(res, code, body, type = "application/json") {
  res.writeHead(code, {
    "Content-Type": type,
    "Cache-Control": "no-cache",
    "Permissions-Policy": "microphone=(self)",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

async function readBody(req, limit = 20_000) {
  let data = "";
  for await (const chunk of req) {
    data += chunk;
    if (data.length > limit) throw new Error("too_large");
  }
  return JSON.parse(data || "{}");
}

async function api(req, res, path) {
  if (path === "/api/health") {
    return send(res, 200, {
      ok: true, ai: !!KEY, model: KEY ? MODEL : null,
      message: KEY ? "AI ready" : "AI key not set: using the offline reply engine",
      cooling: Date.now() < health.coolUntil,
      lastError: health.lastError ? { code: health.lastError, reason: AI_ERRORS[health.lastError] || "", at: health.lastErrorAt } : null,
      lastOkAt: health.lastOkAt,
    });
  }
  if (req.method !== "POST") return send(res, 405, { error: "method" });
  if (!KEY) return send(res, 503, { error: "key_not_set", message: "AI key not set: using the offline reply engine" });
  if (!allowed(clientIp(req))) return send(res, 429, { error: "slow_down" });
  if (Date.now() < health.coolUntil) return send(res, 503, { error: "cooling_down", reason: AI_ERRORS[health.lastError] || "" });

  let body;
  try { body = await readBody(req); } catch { return send(res, 400, { error: "bad_request" }); }

  if (path === "/api/understand") {
    const transcript = String(body.transcript || "").slice(0, 500);
    if (!transcript) return send(res, 400, { error: "empty" });
    const prompt = buildUnderstandPrompt({ ...body, transcript });
    const r = await callAI({ gemini: GEMINI, groq: GROQ, prompt });
    noteResult(r);
    if (r.error) return send(res, 502, { error: r.error, reason: AI_ERRORS[r.error] || "" });
    const v = validateUnderstanding(r.json, { routes: body.routes });
    return v ? send(res, 200, { ...v, model: `${r.provider} ${r.model}` }) : send(res, 502, { error: "invalid_reply" });
  }

  if (path === "/api/checkpoints") {
    const narration = String(body.narration || "").slice(0, 8000);
    if (!narration) return send(res, 400, { error: "empty" });
    const r = await callAI({ gemini: GEMINI, groq: GROQ, prompt: buildCheckpointPrompt({ narration, lang: body.lang }), timeoutMs: 20000, budgetMs: 40000, maxTokens: 4000 });
    noteResult(r);
    if (r.error) return send(res, 502, { error: r.error, reason: AI_ERRORS[r.error] || "" });
    const list = Array.isArray(r.json?.checkpoints) ? r.json.checkpoints.slice(0, 30) : null;
    return list ? send(res, 200, { checkpoints: list, model: r.model }) : send(res, 502, { error: "invalid_reply" });
  }

  return send(res, 404, { error: "not_found" });
}

async function file(res, path) {
  // URLs always use "/", so normalise with posix rules. (Plain normalize()
  // turns "/js/app.js" into "js\\app.js" on Windows, and nothing loads.)
  let rel = posix.normalize("/" + decodeURIComponent(path).replace(/\\/g, "/")).replace(/^\/+/, "");
  if (rel === "" || rel === ".") rel = "index.html";
  const ok = PUBLIC.has(rel) || PUBLIC_DIRS.some((d) => rel.startsWith(d));
  if (!ok || rel.includes("..")) return send(res, 404, "Not found", "text/plain");
  const full = join(ROOT, ...rel.split("/"));
  try {
    if (!(await stat(full)).isFile()) throw new Error();
    send(res, 200, await readFile(full), TYPES[extname(full)] || "application/octet-stream");
  } catch {
    send(res, 404, "Not found", "text/plain");
  }
}

http.createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  cors(req, res);
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  try {
    if (path.startsWith("/api/")) return await api(req, res, path);
    return await file(res, path);
  } catch {
    send(res, 500, { error: "server" });
  }
}).on("error", (e) => {
  if (e.code === "EADDRINUSE") {
    console.error(`Port ${PORT} is already in use (maybe another project is running).`);
    console.error(`Stop that one, or start this on another port:  PORT=3001 npm start   (Windows: set PORT=3001 && npm start)`);
  } else console.error(e.message);
  process.exit(1);
}).listen(PORT, () => {
  console.log(`AwaazSaathi running on http://localhost:${PORT}`);
  console.log(KEY ? `AI on (${MODEL})` : "AI key not set: the app uses its offline reply engine. Add GEMINI_API_KEY and/or GROQ_API_KEY to .env to turn AI on.");
});
