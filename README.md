# penyagolosa-mim-2027
Training hub for the 2027 edition of the FUGA Penyagolosa Marató i Mitja trail race

## Layout

- `data/plan.json`: the 18-week plan (W1 = Mon 2026-12-21, race Sat 2027-04-24) and the 2027 control/cut-off table. Edit this file, not the page.
- `data/refs/course-profile.json`: elevation profile resampled every 100 m from the official GPX track (`node scripts/profile-from-gpx.mjs <gpx> 100 > data/refs/course-profile.json`).
- `node scripts/build.mjs`: regenerates `site/data.js` from the two files above, so the page also works opened straight from disk.
- `site/`: five pages sharing `nav.js` (menu) and `styles.css`: `index.html` (plan), `strength.html`, `venues.html`, `course.html`, `rules.html`. `plan.js` renders the plan table; `course.js` renders the course page (interactive profile, pace planner, rutómetro). The planner fade lives in `data/plan.json` under `race.pace_model`.
