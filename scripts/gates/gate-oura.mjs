#!/usr/bin/env node
// Gate A for Oura: validates data/raw/oura/nights.json. Separate from gate-a.mjs
// because that one runs when data-agent stops, and data-agent can't fix Oura data.
// Messages name fields, never readings. Exit 0 = pass (or no file), 2 = block.
import { existsSync, readFileSync } from "node:fs";
import { NIGHTS_PATH, validateNights } from "../recovery.mjs";

if (!existsSync(NIGHTS_PATH)) {
  console.log("gate-oura: no local Oura data, nothing to check");
  process.exit(0);
}
let errs, doc;
try {
  doc = JSON.parse(readFileSync(NIGHTS_PATH, "utf8"));
  errs = validateNights(doc);
} catch (e) {
  errs = ["nights.json does not parse as JSON"];
}
if (errs.length) {
  console.error(`gate-oura: FAIL — ${errs.join("; ")}`);
  process.exit(2);
}
console.log(`gate-oura: OK (${doc.nights.length} nights)`);
