#!/usr/bin/env node
// Refresh runner: everything after the Strava fetch, as one command.
//
//   gate A  ->  summary.mjs <week>  ->  recovery.mjs <week>  ->  gate B  ->  build.mjs (site/data.js)
//
// Run from the repo root after data-agent has written data/raw/<week>.json:
//   node scripts/refresh.mjs [iso-week]      (default: current week, Europe/London)
//
// Dependency-free Node. Exit 0 = all gates pass, 2 = blocked.

import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { isoWeekOf, nowLondonKey, dayOfWeek } from "./reconcile.mjs";

const nowKey = nowLondonKey();
const [y, mo, d] = nowKey.slice(0, 10).split("-").map(Number);
const week = process.argv[2] ?? isoWeekOf(y, mo, d);
if (!/^\d{4}-W\d{2}$/.test(week)) {
  console.error("usage: node scripts/refresh.mjs [iso-week]   e.g. 2026-W52");
  process.exit(2);
}

function step(name, args) {
  console.log(`refresh: ${name}`);
  const res = spawnSync(process.execPath, args, { stdio: "inherit" });
  if (res.status !== 0) {
    console.error(`refresh: BLOCKED at ${name} (exit ${res.status ?? "?"})`);
    process.exit(2);
  }
}

step("gate A (raw)", ["scripts/gates/gate-a.mjs"]);
step("gate A (oura)", ["scripts/gates/gate-oura.mjs"]);
if (existsSync(`data/raw/${week}.json`)) {
  step(`summary ${week}`, ["scripts/summary.mjs", week]);
} else {
  console.log(`refresh: no data/raw/${week}.json, rebuilding from committed summaries`);
}
step(`recovery ${week}`, ["scripts/recovery.mjs", week]);
step("gate B (summary)", ["scripts/gates/gate-b.mjs"]);
step("build site/data.js", ["scripts/build.mjs"]);

const midWeek = dayOfWeek(y, mo, d) !== 7 ? " (mid-week)" : "";
console.log(`refresh: OK. Commit as: refresh: ${week}${midWeek}`);
