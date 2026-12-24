#!/usr/bin/env node
// Deterministic analyst (ported from GTCB). Computes data/summary/<week>.json from
// data/raw/<week>.json + data/plan.json (schema in CLAUDE.md) and updates
// data/summary/index.json. Same math as scripts/reconcile.mjs (which Gate B
// uses to verify this output), so summary generation and verification can
// never drift apart. Dependency-free Node. Exit 0 = written, 2 = failed.
//
// Module use:   import { buildSummary } from "./summary.mjs";
// CLI use:      node scripts/summary.mjs 2026-W52   (from repo root)
//
// Flags emitted (deterministic):
//   ankle   — the MiM 2027 primary watch: any mention of ankle / sprain /
//             rolled / achilles / peroneal (ankle rolled at GTCB, 2026-11-13).
//   injury  — the secondary watch: quad/knee/cramp/adductor/groin/hamstring/
//             IT band/patella/tendon (right distal quad on descents, from the
//             GTCB block).
//   calf    — kept from GTCB as a precaution (left-calf rehab resolved).
//   unlogged_vert — a 0 m machine session whose description carries the
//             ascent ("4354 ft ↗️") with no "Elevation Log" activity that day.
//   (Walks never count and are never flagged: a Walk is a Walk.)

import { existsSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { reconcileWeek, parseLocalIso, nowLondonKey } from "./reconcile.mjs";
import { withRecovery } from "./recovery.mjs";

function round(n) {
  return Math.round(n);
}

// Days Mon..today inclusive in Europe/London, clamped to 1..7.
function daysElapsed(windowStart, nowKey) {
  const today = parseLocalIso(`${nowKey.slice(0, 10)}T00:00:00`);
  const days = Math.floor((today.utc - windowStart.utc) / 86400000) + 1;
  return Math.min(7, Math.max(1, days));
}

// Injury-surveillance keyword sets. `calf` is kept as a standalone type for
// continuity with existing summaries; everything else surfaces under the
// generic `injury` type so the watch can move body-to-body without a schema
// change. Word-boundary anchored so "calf"/"knee" don't match inside words.
const WATCHES = [
  { type: "calf", re: /\bcalf\b/i },
  // MiM 2027 primary watch: the ankle rolled at GTCB (2026-11-13).
  { type: "ankle", re: /\b(ankles?|sprain\w*|rolled|roll(ed)? (it|my)|achilles|peroneal)\b/i },
  {
    type: "injury",
    re: /\b(quad|knee|cramp|adductor|groin|hamstring|it[\s-]?band|patella|patellar|tendon|tendin\w*)\b/i,
  },
];

function surveil(a, re, type) {
  const date = typeof a.start_date_local === "string" ? a.start_date_local.slice(0, 10) : "?";
  const desc = typeof a.description === "string" ? a.description : "";
  const name = typeof a.name === "string" ? a.name : "";
  if (re.test(desc)) {
    const sentence =
      desc.split(/(?<=[.!?…])\s+/).find((s) => re.test(s))?.trim() ?? desc.trim();
    return { type, detail: `"${sentence}" — "${name}", ${date}` };
  }
  if (re.test(name)) {
    return { type, detail: `Activity name flags ${type}: "${name}", ${date}` };
  }
  return null;
}

// Machine sessions (stair machine / treadmill) are logged with 0 m vert and
// the real ascent in the description ("4354 ft ↗️"), plus a separate
// "Elevation Log" Hike carrying the vert, added by hand later. Flag a
// 0 m session whose description has an ft/m ascent and no Elevation Log
// activity on the same day, so missing vert is surfaced, never invented.
const ASCENT_RE = /(\d[\d,]*)\s*(ft|m)\s*↗/i;
function unloggedVertFlags(activities) {
  const flags = [];
  const logDays = new Set(activities
    .filter((a) => /elevation log/i.test(a?.name ?? ""))
    .map((a) => String(a.start_date_local).slice(0, 10)));
  for (const a of activities) {
    const m = ASCENT_RE.exec(a?.description ?? "");
    if (!m || (a.elevation_gain_m ?? 0) > 0 || /elevation log/i.test(a?.name ?? "")) continue;
    const day = String(a.start_date_local).slice(0, 10);
    if (logDays.has(day)) continue;
    const metres = Math.round(Number(m[1].replace(/,/g, "")) * (m[2].toLowerCase() === "ft" ? 0.3048 : 1));
    flags.push({ type: "unlogged_vert", detail: `"${a.name}", ${day}: ${m[0].trim()} (~${metres} m) in the description but no Elevation Log that day` });
  }
  return flags;
}

function injuryFlags(activities) {
  const flags = [];
  for (const a of activities) {
    for (const { type, re } of WATCHES) {
      const flag = surveil(a, re, type);
      if (flag) flags.push(flag);
    }
  }
  return flags;
}

/**
 * Compute a summary document from a parsed raw week + plan.
 * @param {object} raw   parsed data/raw/YYYY-Www.json
 * @param {object} plan  parsed data/plan.json
 * @param {object} [opts] { nowKey, generatedAt } overrides for testing
 */
export function buildSummary(raw, plan, opts = {}) {
  const rec = reconcileWeek(raw, plan);
  if (rec.training_week === null || rec.vert_target_m === null) {
    throw new Error(`iso_week ${raw.iso_week} not found in plan.json`);
  }
  const start = parseLocalIso(raw.window.start);
  const nowKey = opts.nowKey ?? nowLondonKey();
  const de = daysElapsed(start, nowKey);
  const target = rec.vert_target_m;
  const prorated = round((target * de) / 7);
  const activities = Array.isArray(raw.activities) ? raw.activities : [];

  return {
    iso_week: raw.iso_week,
    training_week: rec.training_week,
    phase: rec.phase,
    generated_at: opts.generatedAt ?? new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    window: { start: raw.window.start, end: raw.window.end, tz: raw.window.tz },
    days_elapsed: de,
    vert: {
      actual_m: rec.vert_actual_m,
      target_m: target,
      prorated_target_m: prorated,
      pct_of_target: target === 0 ? 0 : round((100 * rec.vert_actual_m) / target),
      pct_of_prorated: prorated === 0 ? 0 : round((100 * rec.vert_actual_m) / prorated),
    },
    time_on_feet: { actual_s: rec.time_on_feet_s },
    distance: { actual_m: rec.distance_m },
    sessions: { count: rec.sessions_count, on_foot_count: rec.on_foot_count },
    daily: rec.daily,
    flags: [...injuryFlags(activities), ...unloggedVertFlags(activities)],
  };
}

// ---------- CLI ----------

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const week = process.argv[2];
  if (!/^\d{4}-W\d{2}$/.test(week ?? "")) {
    console.error("usage: node scripts/build/summary.mjs <iso-week>   e.g. 2026-W29");
    process.exit(2);
  }
  let summary;
  try {
    const raw = JSON.parse(readFileSync(`data/raw/${week}.json`, "utf8"));
    const plan = JSON.parse(readFileSync("data/plan.json", "utf8"));
    summary = buildSummary(raw, plan);
    // A Strava-only refresh (no Oura data on this machine) must not drop the
    // recovery trend already published for the week.
    const path = `data/summary/${week}.json`;
    const prev = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")).recovery : null;
    if (prev) summary = withRecovery(summary, prev);
  } catch (e) {
    console.error(`summary: ${e.message}`);
    process.exit(2);
  }
  writeFileSync(`data/summary/${week}.json`, `${JSON.stringify(summary, null, 2)}\n`);

  // index.json = exactly the summary files present, sorted (Gate B check 7)
  const weeks = readdirSync("data/summary")
    .filter((f) => /^\d{4}-W\d{2}\.json$/.test(f))
    .map((f) => f.replace(/\.json$/, ""))
    .sort();
  writeFileSync("data/summary/index.json", `${JSON.stringify({ weeks }, null, 2)}\n`);

  console.log(
    `summary: data/summary/${week}.json written — vert ${summary.vert.actual_m}m ` +
    `(${summary.vert.pct_of_prorated}% of prorated), ${summary.flags.length} flag(s); ` +
    `index.json ${weeks.length} weeks`
  );
}
