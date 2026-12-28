# CLAUDE.md: MiM 2027 training site

Static site (no framework, no build tooling beyond plain Node scripts) for an 18-week build to FUGA Penyagolosa Trails MiM, Sat 2027-04-24 06:00. Served from `site/` by GitHub Pages (`.github/workflows/pages.yml`) on every push to `main` that touches `site/`.

## Invariants

1. Data flows one way: Strava → `data/raw/` → `data/summary/` → `site/data.js`. The site never talks to Strava.
2. `data/raw/*.json` is gitignored: raw pulls carry full activity titles and descriptions (friends' names). Only summaries are published. Never commit raw files or copy descriptions anywhere else.
3. `data/plan.json` is the plan's single source of truth (weeks, targets, controls, cut-offs, pace-model fade). Edit it, then run `node scripts/build.mjs`. Pages read it from `site/data.js`; never hand-edit `site/data.js`.
4. All dates are Europe/London; a week is Mon 00:00 to Sun 23:59. W1 = Mon 2026-12-21 (ISO 2026-W52); W18 = 2027-W16.
5. Relative URLs only in `site/` (it is served at a subpath).
6. Styling follows penyagolosatrails.com: `--bg #1c1c16`, `--green #2b3220`, `--red #fa0018`, olive `#a4b78c`, mint `#d6edaf`, sand `#e8c76a`; Antonio (display caps), Anonymous Pro (body), JetBrains Mono (numbers). No race logos.
7. Each refresh is one commit (`refresh: 2027-W03 (mid-week)`), then `git push`.

## Refresh (owner asks to "refresh" or "update the dashboard")

1. Spawn `data-agent` for the week(s) wanted, only plan weeks (2026-W52 … 2027-W16). It writes `data/raw/<iso-week>.json`; Gate A runs on its stop via the SubagentStop hook.
2. `node scripts/refresh.mjs <iso-week>`: Gate A → `scripts/summary.mjs` → Gate B → `scripts/build.mjs`. Exit 2 = blocked; read the gate output and fix.
3. Check the week's flags (see below), tell the owner anything notable, then commit and push.

Completed weeks: refetch once after Sunday so `days_elapsed` is 7 (Gate B enforces 7 for past weeks).

## Weekly report (after a week completes, or when the owner asks for last week's report / debrief)

1. Make sure the week's summary is final (`days_elapsed` 7): refetch and refresh if not.
2. Spawn `report-agent` for the week. It writes `data/reports/<iso-week>.json` (prose only) and its `index.json`; Gate R runs on its stop.
3. `node scripts/report.mjs <iso-week>`: index rewrite → Gate R → `scripts/build.mjs`. One commit, `report: 2026-W52`, then `git push`.

The report shows in `site/debrief.js`: the dashboard's "Last week" strip gets a "Coach's report" button, the plan page's week number becomes a button, and `index.html#report-2026-W52` opens it directly. Every number in it renders live from the summary and plan.

Report schema: `{ iso_week, training_week, generated_at, headline (≤60 chars), narrative: [1–3 paragraphs, 40–250 words] }`. Figures are referenced loosely, never quoted; no friends' names or verbatim descriptions.

## Raw schema (`data/raw/YYYY-Www.json`)

```json
{
  "iso_week": "2027-W01", "training_week": 3, "fetched_at": "<ISO datetime>",
  "window": { "start": "2027-01-04T00:00:00", "end": "2027-01-10T23:59:59", "tz": "Europe/London" },
  "activities": [
    { "id": 0, "name": "", "sport_type": "", "start_date_local": "<ISO>", "distance_m": 0,
      "moving_time_s": 0, "elapsed_time_s": 0, "elevation_gain_m": 0, "description": null }
  ]
}
```

On-foot = Run, TrailRun, VirtualRun, Hike. Walks never count (a Walk is a Walk).

## Summary (`data/summary/YYYY-Www.json`, written only by `scripts/summary.mjs`)

Same shape as GTCB: `vert` (actual / target / prorated / pct), `time_on_feet.actual_s`, `distance.actual_m`, `sessions`, `daily[7]`, `flags[]`. `data/summary/index.json` lists the weeks present.

Flags:
- `ankle`: primary watch. The ankle rolled at GTCB (2026-11-13). Fine on the flat since, untested on technical ground.
- `injury`: quad / knee / cramp etc. The right distal quad on descents is the secondary watch.
- `calf`: kept as a precaution.
- `unlogged_vert`: a 0 m stair-machine/treadmill session with the ascent in its description (`2100 ft ↗️`) and no "Elevation Log" activity that day. The owner adds the Elevation Log by hand afterwards. Tell them; never fabricate the entry.

A high vert % can mean machine ascent with no descent, which is low eccentric load. Check where the vert came from before calling a week overreaching.

## Other data

- `data/refs/course-profile.json`: GPX resampled every 100 m (`scripts/profile-from-gpx.mjs`).
- `data/refs/baseline.json`: on-foot weekly totals for the 4 weeks before W1 (numbers only), drawn as the dashboard's "coming in" line.

## Pages

`index.html` dashboard (`dashboard.js`, `debrief.js`) · `plan.html` (`plan.js`, `debrief.js`) · `workouts.html` · `strength.html` · `venues.html` · `course.html` (`course.js`: profile, pace planner, rutómetro) · `rules.html`. The shared menu is in `nav.js`.

Strength stays minimal (A ankle & feet, B legs, C maintain). The owner's physio rehab takes priority; don't grow it back into a GTCB-style book.
