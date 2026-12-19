# penyagolosa-mim-2027
Training hub for the 2027 edition of the FUGA Penyagolosa Marató i Mitja trail race

Live at https://andrewjknox.github.io/penyagolosa-mim-2027/

## Layout

- `site/`: the pages. `index.html` is the Strava dashboard; then the plan, strength, locations, course and race rules. The menu is in `nav.js`.
- `data/plan.json`: the 18-week plan (W1 = Mon 2026-12-21), controls, cut-offs and pace-model fade. Edit this, not the pages.
- `data/summary/`: weekly Strava summaries (published). `data/raw/` holds the raw pulls, local-only and gitignored.
- `data/refs/`: course profile (from the official GPX) and the pre-plan baseline.
- `scripts/`: `refresh.mjs` (Gate A → summary → Gate B → build), `build.mjs` (writes `site/data.js`), `summary.mjs`, `reconcile.mjs`, `gates/`, `profile-from-gpx.mjs`.

See `CLAUDE.md` for the refresh procedure.
