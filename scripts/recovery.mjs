#!/usr/bin/env node
// Recovery trend from Oura (the only code that turns nightly readings into
// something published). Reads data/raw/oura/nights.json (gitignored) and patches
// the `recovery` block and `recovery` flag into data/summary/<week>.json.
//
// Nightly readings never leave data/raw/oura/. The published block holds only
// differences from the owner's own baseline, never an absolute HRV, resting
// heart rate or sleep figure. Gate B rejects any key not in RECOVERY_KEYS.
//
// Method: the mean of ln(HRV) over the last 7 days against the 28 days before
// them. "below"/"above" means more than half a baseline SD away; anything
// smaller is ordinary night-to-night noise.
//
// CLI: node scripts/recovery.mjs 2026-W52     Exit 0 = written or nothing to do, 2 = failed.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { nowLondonKey } from "./reconcile.mjs";

export const NIGHTS_PATH = "data/raw/oura/nights.json";
export const RECOVERY_KEYS = [
  "as_of", "status", "nights", "baseline_nights", "hrv_pct", "rhr_delta_bpm", "sleep_delta_min",
];
export const STATUSES = ["below", "normal", "above", "insufficient"];
const WINDOW = 7, BASE = 28, MIN_NIGHTS = 4, MIN_BASE = 14;

export const addDays = (day, n) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
const pick = (rows, k) => rows.map((n) => n[k]).filter((v) => typeof v === "number");
const round = (n) => Math.round(n) || 0; // no -0

/** Recovery trend for the 7 days ending on `asOf` (YYYY-MM-DD). */
export function computeRecovery(nights, asOf) {
  const between = (from, to) => nights.filter((n) => n.day >= from && n.day <= to);
  const recent = between(addDays(asOf, 1 - WINDOW), asOf);
  const base = between(addDays(asOf, 1 - WINDOW - BASE), addDays(asOf, -WINDOW));
  const h = pick(recent, "hrv_ms").map(Math.log), hb = pick(base, "hrv_ms").map(Math.log);
  const out = {
    as_of: asOf, status: "insufficient", nights: h.length, baseline_nights: hb.length,
    hrv_pct: null, rhr_delta_bpm: null, sleep_delta_min: null,
  };
  if (h.length < MIN_NIGHTS || hb.length < MIN_BASE) return out;

  const diff = mean(h) - mean(hb), band = 0.5 * sd(hb);
  out.status = diff < -band ? "below" : diff > band ? "above" : "normal";
  out.hrv_pct = round(100 * (Math.exp(diff) - 1));
  const delta = (k, scale) => {
    const a = pick(recent, k), b = pick(base, k);
    return a.length < MIN_NIGHTS || b.length < MIN_BASE ? null : round((mean(a) - mean(b)) / scale);
  };
  out.rhr_delta_bpm = delta("rhr_bpm", 1);
  out.sleep_delta_min = delta("sleep_s", 60);
  return out;
}

export function recoveryFlag(r) {
  if (r?.status !== "below") return null;
  return {
    type: "recovery",
    detail: `7-day HRV ${Math.abs(r.hrv_pct)}% below baseline, to ${r.as_of}. A prompt to check sleep, illness and load; the plan is unchanged.`,
  };
}

/** Summary with its recovery block and flag replaced (or removed when r is null). */
export function withRecovery(summary, r) {
  const { recovery: _old, ...rest } = summary;
  const flags = (rest.flags ?? []).filter((f) => f.type !== "recovery");
  if (!r) return { ...rest, flags };
  const flag = recoveryFlag(r);
  return { ...rest, flags: flag ? [...flags, flag] : flags, recovery: r };
}

/** Problems with a parsed nights.json, as strings (empty = valid). */
export function validateNights(doc) {
  const errs = [];
  if (Number.isNaN(Date.parse(doc?.fetched_at))) errs.push("fetched_at does not parse");
  if (!Array.isArray(doc?.nights)) return [...errs, "nights is not an array"];
  const range = { hrv_ms: [1, 300], rhr_bpm: [20, 150], sleep_s: [1, 86400] };
  let prev = "";
  doc.nights.forEach((n, i) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(n?.day ?? "")) errs.push(`nights[${i}].day is not a date`);
    else if (n.day <= prev) errs.push(`nights[${i}].day ${n.day} is a duplicate or out of order`);
    prev = n?.day ?? prev;
    for (const [k, [lo, hi]] of Object.entries(range)) {
      const v = n?.[k];
      if (v !== null && !(typeof v === "number" && v >= lo && v <= hi)) errs.push(`nights[${i}].${k} is neither null nor within ${lo}-${hi}`);
    }
  });
  return errs;
}

// ---------- CLI ----------

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const week = process.argv[2];
  if (!/^\d{4}-W\d{2}$/.test(week ?? "")) {
    console.error("usage: node scripts/recovery.mjs <iso-week>   e.g. 2026-W52");
    process.exit(2);
  }
  const path = `data/summary/${week}.json`;
  if (!existsSync(NIGHTS_PATH) || !existsSync(path)) {
    console.log(`recovery: no local Oura data or no ${week} summary, nothing to do`);
    process.exit(0);
  }
  try {
    const doc = JSON.parse(readFileSync(NIGHTS_PATH, "utf8"));
    const errs = validateNights(doc);
    if (errs.length) throw new Error(`${NIGHTS_PATH}: ${errs.join("; ")}`);
    const summary = JSON.parse(readFileSync(path, "utf8"));
    const monday = summary.window.start.slice(0, 10), sunday = summary.window.end.slice(0, 10);
    // Up to the last night actually synced, so a late sync isn't read as missing sleep.
    const last = doc.nights.filter((n) => n.day <= sunday && n.day <= nowLondonKey().slice(0, 10)).at(-1)?.day;
    if (!last || last < monday) {
      console.log(`recovery: no Oura nights in ${week} yet, summary left as it is`);
      process.exit(0);
    }
    const r = computeRecovery(doc.nights, last);
    writeFileSync(path, `${JSON.stringify(withRecovery(summary, r), null, 2)}\n`);
    console.log(`recovery: ${week} ${r.status}, to ${r.as_of} (${r.nights} nights vs ${r.baseline_nights} baseline)`);
  } catch (e) {
    console.error(`recovery: ${e.message}`);
    process.exit(2);
  }
}
