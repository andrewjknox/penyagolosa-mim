#!/usr/bin/env node
// Oura API v2 client. Run on the owner's own machine, never in CI:
//   node scripts/oura.mjs login   one-off browser approval (OAuth2 + PKCE)
//   node scripts/oura.mjs pull    last 90 nights -> data/raw/oura/nights.json
//
// Needs oura.local.json in the repo root: { "client_id": "", "client_secret": "" }
// Tokens go to oura-token.local.json. Both match *.local.json in .gitignore.
// Oura refresh tokens are single-use, so each new pair is saved before it is used.
// Dependency-free Node. Exit 0 = OK, 2 = failed.

import { createServer } from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { nowLondonKey } from "./reconcile.mjs";
import { NIGHTS_PATH, addDays, validateNights } from "./recovery.mjs";

const AUTHORIZE = "https://cloud.ouraring.com/oauth/authorize";
const API = process.env.OURA_API_BASE ?? "https://api.ouraring.com"; // override is for tests
const REDIRECT = "http://localhost:8000/callback"; // must match the Oura app exactly
const CONFIG = "oura.local.json", TOKENS = "oura-token.local.json";
const UA = "penyagolosa-mim/1.0";
const DAYS = 90;

function writeAtomic(path, value, mode) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp.local.json`, `${JSON.stringify(value, null, 2)}\n`, { mode });
  renameSync(`${path}.tmp.local.json`, path);
}

function config() {
  if (!existsSync(CONFIG)) throw new Error(`${CONFIG} is missing: create it with client_id and client_secret (see README)`);
  const c = JSON.parse(readFileSync(CONFIG, "utf8"));
  if (!c.client_id || !c.client_secret) throw new Error(`${CONFIG} needs client_id and client_secret`);
  return c;
}

async function requestToken(params) {
  const { client_id, client_secret } = config();
  const res = await fetch(`${API}/oauth/token`, {
    method: "POST",
    headers: { "User-Agent": UA },
    body: new URLSearchParams({ ...params, client_id, client_secret }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`Oura refused the token request (HTTP ${res.status}). Run: node scripts/oura.mjs login`);
  const t = await res.json();
  if (!t.access_token || !t.refresh_token) throw new Error("Oura's token response was incomplete");
  const saved = {
    access_token: t.access_token, refresh_token: t.refresh_token,
    expires_at: Date.now() + (t.expires_in ?? 0) * 1000,
  };
  writeAtomic(TOKENS, saved, 0o600);
  return saved.access_token;
}

async function accessToken(force = false) {
  if (!existsSync(TOKENS)) throw new Error("not logged in. Run: node scripts/oura.mjs login");
  const t = JSON.parse(readFileSync(TOKENS, "utf8"));
  if (!force && t.expires_at > Date.now() + 60000) return t.access_token;
  return requestToken({ grant_type: "refresh_token", refresh_token: t.refresh_token });
}

async function login() {
  const { client_id } = config();
  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const url = `${AUTHORIZE}?${new URLSearchParams({
    response_type: "code", client_id, redirect_uri: REDIRECT, scope: "daily", state,
    code_challenge: challenge, code_challenge_method: "S256",
  })}`;
  const code = await new Promise((done, fail) => {
    const server = createServer((req, res) => {
      const u = new URL(req.url, REDIRECT);
      if (u.pathname !== "/callback" || u.searchParams.get("state") !== state) {
        res.writeHead(404).end();
        return;
      }
      const c = u.searchParams.get("code");
      res.writeHead(200, { "Content-Type": "text/plain" })
        .end(c ? "Received. Go back to the terminal." : "Oura login was not approved.");
      finish(c ? null : new Error("login was not approved"), c);
    });
    const timer = setTimeout(() => finish(new Error("login timed out after 5 minutes")), 300000);
    function finish(err, c) {
      clearTimeout(timer);
      server.close();
      server.closeIdleConnections();
      err ? fail(err) : done(c);
    }
    server.on("error", (e) => finish(e));
    server.listen(8000, "localhost", () => console.log(`Open this in a browser on this machine:\n\n${url}\n`));
  });
  await requestToken({ grant_type: "authorization_code", code, redirect_uri: REDIRECT, code_verifier: verifier });
  console.log("oura: logged in. Next: node scripts/oura.mjs pull");
}

async function fetchSleep(start, end) {
  let token = await accessToken(), retried = false, next = null;
  const rows = [];
  do {
    const q = new URLSearchParams({ start_date: start, end_date: end, ...(next ? { next_token: next } : {}) });
    const res = await fetch(`${API}/v2/usercollection/sleep?${q}`, {
      headers: { Authorization: `Bearer ${token}`, "User-Agent": UA }, signal: AbortSignal.timeout(30000),
    });
    if (res.status === 401 && !retried) { retried = true; token = await accessToken(true); continue; }
    if (!res.ok) throw new Error(`Oura sleep request failed (HTTP ${res.status})`);
    const body = await res.json();
    if (!Array.isArray(body.data)) throw new Error("Oura's sleep response had no data array");
    rows.push(...body.data);
    next = body.next_token ?? null;
    if (!next) break;
  } while (true);
  return rows;
}

/** One row per day: the longest main sleep. Naps and rejected sleeps are ignored. */
export function toNights(rows) {
  const byDay = new Map();
  for (const s of rows) {
    if (s.type !== "long_sleep") continue;
    const cur = byDay.get(s.day);
    if (!cur || (s.total_sleep_duration ?? 0) > (cur.total_sleep_duration ?? 0)) byDay.set(s.day, s);
  }
  const num = (v) => (typeof v === "number" && v > 0 ? v : null); // 0 = no reading
  return [...byDay.values()]
    .map((s) => ({ day: s.day, hrv_ms: num(s.average_hrv), rhr_bpm: num(s.lowest_heart_rate), sleep_s: num(s.total_sleep_duration) }))
    .sort((a, b) => (a.day < b.day ? -1 : 1));
}

async function pull() {
  const today = nowLondonKey().slice(0, 10);
  // Ask for a day past today in case end_date is exclusive.
  const fresh = toNights(await fetchSleep(addDays(today, -DAYS), addDays(today, 1)));
  if (!fresh.length) throw new Error("Oura returned no nights; existing data left alone");
  // Keep older nights already pulled, so past weeks can still be recomputed.
  const old = existsSync(NIGHTS_PATH) ? JSON.parse(readFileSync(NIGHTS_PATH, "utf8")).nights : [];
  const merged = [...new Map([...old, ...fresh].map((n) => [n.day, n])).values()].sort((a, b) => (a.day < b.day ? -1 : 1));
  const doc = { fetched_at: new Date().toISOString(), nights: merged };
  const errs = validateNights(doc);
  if (errs.length) throw new Error(`unexpected Oura data: ${errs.join("; ")}`);
  writeAtomic(NIGHTS_PATH, doc, 0o600);
  const withHrv = fresh.filter((n) => n.hrv_ms !== null).length;
  console.log(`oura: ${fresh.length} nights fetched (${withHrv} with HRV), latest ${fresh.at(-1).day}. Next: node scripts/refresh.mjs`);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const cmd = { login, pull }[process.argv[2]];
  if (!cmd) {
    console.error("usage: node scripts/oura.mjs login|pull");
    process.exit(2);
  }
  cmd().catch((e) => { console.error(`oura: ${e.message}`); process.exitCode = 2; });
}
