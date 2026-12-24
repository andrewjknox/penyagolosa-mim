# penyagolosa-mim
Training hub for the 2027 edition of the FUGA Penyagolosa Marató i Mitja trail race

Live at https://andrewjknox.github.io/penyagolosa-mim/

## Layout

- `site/`: the pages. `index.html` is the Strava dashboard; then the plan, strength, locations, course and race rules. The menu is in `nav.js`.
- `data/plan.json`: the 18-week plan (W1 = Mon 2026-12-21), controls, cut-offs and pace-model fade. Edit this, not the pages.
- `data/summary/`: weekly Strava summaries (published). `data/raw/` holds the raw pulls, local-only and gitignored.
- `data/refs/`: course profile (from the official GPX) and the pre-plan baseline.
- `scripts/`: `refresh.mjs` (Gate A → summary → Gate B → build), `build.mjs` (writes `site/data.js`), `summary.mjs`, `reconcile.mjs`, `gates/`, `profile-from-gpx.mjs`.

## Oura recovery trend

Runs on your own machine only. The site gets the trend against your baseline; nightly readings stay in `data/raw/oura/` (gitignored).

1. Register an app at https://developer.ouraring.com/applications with the redirect URI `http://localhost:8000/callback` and the `daily` scope.
2. Create `oura.local.json` in the repo root (gitignored): `{ "client_id": "…", "client_secret": "…" }`
3. `node scripts/oura.mjs login`, once.
4. `node scripts/oura.mjs pull`, then `node scripts/refresh.mjs`.

Tests: `node --test scripts/oura.test.mjs`

See `CLAUDE.md` for the refresh procedure.
