// node --test scripts/oura.test.mjs      All readings here are made up.
import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addDays, computeRecovery, recoveryFlag, validateNights } from "./recovery.mjs";
import { toNights } from "./oura.mjs";

const END = "2026-12-24";
const wave = [-4, 2, 0, 5, -3, 1, -1];
// 60 nights ending END; `shift` changes the HRV of the last 7.
const fake = (shift) => Array.from({ length: 60 }, (_, i) => ({
  day: addDays(END, i - 59), hrv_ms: 50 + wave[i % 7] + (i >= 53 ? shift : 0),
  rhr_bpm: 50 + (i >= 53 ? 3 : 0), sleep_s: 27000 - (i >= 53 ? 1800 : 0),
}));

test("status follows HRV, and only a drop raises the flag", () => {
  assert.equal(computeRecovery(fake(0), END).status, "normal");
  assert.equal(computeRecovery(fake(8), END).status, "above");
  const low = computeRecovery(fake(-8), END);
  assert.equal(low.status, "below");
  assert.deepEqual([low.hrv_pct, low.rhr_delta_bpm, low.sleep_delta_min], [-16, 3, -30]);
  assert.ok(recoveryFlag(low));
  assert.equal(recoveryFlag(computeRecovery(fake(0), END)), null);
});

test("too few nights is reported, not guessed", () => {
  const r = computeRecovery(fake(0).slice(-10), END);
  assert.equal(r.status, "insufficient");
  assert.equal(r.hrv_pct, null);
});

test("one main sleep per day; naps ignored; 0 means no reading", () => {
  const s = (day, type, dur, hrv) => ({ day, type, total_sleep_duration: dur, average_hrv: hrv, lowest_heart_rate: 48 });
  assert.deepEqual(
    toNights([s("2026-12-02", "long_sleep", 20000, 0), s("2026-12-01", "long_sleep", 11000, 40), s("2026-12-01", "long_sleep", 25000, 55), s("2026-12-01", "late_nap", 90000, 99)]),
    [{ day: "2026-12-01", hrv_ms: 55, rhr_bpm: 48, sleep_s: 25000 }, { day: "2026-12-02", hrv_ms: null, rhr_bpm: 48, sleep_s: 20000 }]);
});

test("bad raw data is rejected", () => {
  const n = fake(0);
  assert.deepEqual(validateNights({ fetched_at: END, nights: n }), []);
  assert.ok(validateNights({ fetched_at: END, nights: [n[1], n[0]] }).length);
  assert.ok(validateNights({ fetched_at: END, nights: [{ ...n[0], hrv_ms: "50" }] }).length);
});

const sandbox = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mim-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const p of ["scripts", "data/plan.json", "data/refs", "data/summary", "site"]) cpSync(p, join(dir, p), { recursive: true });
  mkdirSync(join(dir, "data/raw/oura"), { recursive: true });
  return dir;
};
const run = (cwd, ...args) => spawnSync(process.execPath, args, { cwd, encoding: "utf8" });
const load = (dir, p) => JSON.parse(readFileSync(join(dir, p), "utf8"));
const WEEK = "2026-W52", SUM = `data/summary/${WEEK}.json`;

test("pipeline: trend published, readings not, Strava-only refresh keeps the trend, gate B blocks leaks", (t) => {
  const dir = sandbox(t);
  const nights = join(dir, "data/raw/oura/nights.json");
  writeFileSync(nights, JSON.stringify({ fetched_at: END, nights: fake(-8) }));
  let r = run(dir, "scripts/refresh.mjs", WEEK);
  assert.equal(r.status, 0, r.stderr);
  const first = load(dir, SUM);
  assert.equal(first.recovery.status, "below");
  assert.equal(first.flags.filter((f) => f.type === "recovery").length, 1);
  assert.ok(!/hrv_ms|rhr_bpm|sleep_s\b/.test(readFileSync(join(dir, "site/data.js"), "utf8")));

  rmSync(nights);
  writeFileSync(join(dir, `data/raw/${WEEK}.json`), JSON.stringify({
    iso_week: WEEK, training_week: 1, fetched_at: "2026-12-24T12:00:00Z",
    window: first.window, activities: [],
  }));
  r = run(dir, "scripts/refresh.mjs", WEEK);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(load(dir, SUM).recovery, first.recovery);

  const leak = load(dir, SUM);
  leak.recovery.hrv_ms = 50;
  writeFileSync(join(dir, SUM), JSON.stringify(leak));
  assert.equal(run(dir, "scripts/gates/gate-b.mjs").status, 2);
});

test("pull: refreshes an expired token, saves the new one, follows pagination", async (t) => {
  const dir = sandbox(t);
  const day = (n) => ({ day: addDays(END, n), type: "long_sleep", total_sleep_duration: 27000, average_hrv: 50, lowest_heart_rate: 50 });
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c)).on("end", () => {
      const u = new URL(req.url, "http://x");
      const send = (code, o) => res.writeHead(code, { "Content-Type": "application/json" }).end(JSON.stringify(o));
      if (u.pathname === "/oauth/token") {
        const ok = new URLSearchParams(body).get("refresh_token") === "old-refresh";
        return send(ok ? 200 : 400, { access_token: "new-access", refresh_token: "new-refresh", expires_in: 3600 });
      }
      if (req.headers.authorization !== "Bearer new-access") return send(401, {});
      return u.searchParams.get("next_token") ? send(200, { data: [day(0)], next_token: null }) : send(200, { data: [day(-1)], next_token: "p2" });
    });
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  t.after(() => server.close());
  writeFileSync(join(dir, "oura.local.json"), '{"client_id":"fake","client_secret":"fake"}');
  writeFileSync(join(dir, "oura-token.local.json"), '{"access_token":"old","refresh_token":"old-refresh","expires_at":0}');
  const env = { ...process.env, OURA_API_BASE: `http://127.0.0.1:${server.address().port}`, NO_PROXY: "127.0.0.1" };
  const code = await new Promise((ok) => spawn(process.execPath, ["scripts/oura.mjs", "pull"], { cwd: dir, env, stdio: "inherit" }).on("exit", ok));
  assert.equal(code, 0);
  assert.equal(load(dir, "oura-token.local.json").refresh_token, "new-refresh");
  assert.equal(load(dir, "data/raw/oura/nights.json").nights.length, 2);
  assert.ok(existsSync(join(dir, "data/raw/oura/nights.json")));
});
