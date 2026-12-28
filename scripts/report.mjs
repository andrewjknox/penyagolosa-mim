#!/usr/bin/env node
// Weekly report runner: everything after report-agent has written the
// coach's notes, as one command:
//
//   reports index rewrite  ->  gate R  ->  build.mjs (site/data.js)
//
// Run from the repo root after report-agent has written data/reports/<week>.json:
//   node scripts/report.mjs <iso-week>
//
// Dependency-free Node. Exit 0 = all gates pass, 2 = blocked.

import { writeFileSync, existsSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";

const week = process.argv[2];
if (!/^\d{4}-W\d{2}$/.test(week ?? "")) {
  console.error("usage: node scripts/report.mjs <iso-week>   e.g. 2026-W52");
  process.exit(2);
}
if (!existsSync(`data/reports/${week}.json`)) {
  console.error(`report: data/reports/${week}.json not found; run report-agent first`);
  process.exit(2);
}

function step(name, args) {
  console.log(`report: ${name}`);
  const res = spawnSync(process.execPath, args, { stdio: "inherit" });
  if (res.status !== 0) {
    console.error(`report: BLOCKED at ${name} (exit ${res.status ?? "?"})`);
    process.exit(2);
  }
}

// index.json = exactly the report files present, sorted (Gate R index check)
const weeks = readdirSync("data/reports")
  .filter((f) => /^\d{4}-W\d{2}\.json$/.test(f))
  .map((f) => f.replace(/\.json$/, ""))
  .sort();
writeFileSync("data/reports/index.json", `${JSON.stringify({ weeks }, null, 2)}\n`);
console.log(`report: index.json ${weeks.length} report(s)`);

step("gate R (reports)", ["scripts/gates/gate-r.mjs"]);
step("build site/data.js", ["scripts/build.mjs"]);

console.log(`report: OK. Commit as: report: ${week}`);
