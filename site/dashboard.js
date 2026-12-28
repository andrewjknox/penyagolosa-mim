/* MiM 2027 dashboard: this week vs plan (vert or time on feet), the 18-week
   build chart, day-by-day bars and the injury watch list. Reads
   window.MIM_DATA (site/data.js, built by scripts/build.mjs from data/). */
(function () {
  "use strict";
  var D = window.MIM_DATA;
  if (!D) return;
  var plan = D.plan, weeks = plan.weeks, S = D.summaries || {}, B = D.baseline;
  var NS = "http://www.w3.org/2000/svg";
  var $ = function (id) { return document.getElementById(id); };
  var fmt = function (n) { return Math.round(n).toLocaleString("en-GB"); };
  var hm = function (s) { s = Math.round(s / 60); return Math.floor(s / 60) + "h" + (s % 60 < 10 ? "0" : "") + (s % 60); };
  var dayMs = 86400000;
  var short = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  var dayName = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });

  /* ---------- where are we ---------- */
  var today = new Intl.DateTimeFormat("en-CA", { timeZone: plan.timezone }).format(new Date());
  var tNow = Date.parse(today + "T00:00:00Z");
  var t0 = Date.parse(plan.week1_start + "T00:00:00Z");
  var tRace = Date.parse(plan.race.date + "T00:00:00Z");
  var cur = Math.floor((tNow - t0) / (7 * dayMs)) + 1;            // training week (can be <1 or >18)
  var pre = cur < 1, post = tNow > tRace;
  var wk = weeks[Math.min(Math.max(cur, 1), weeks.length) - 1];   // week shown in section 01
  var sum = pre ? null : S[wk.iso_week] || null;
  var metric = "vert";

  var tofH = function (w) { var t = w.tof_target_h; if (Array.isArray(t)) t = t[t.length - 1]; return typeof t === "number" ? t : null; };
  var actualOf = function (w, m) {
    var s = S[w.iso_week];
    if (!s) return null;
    return m === "vert" ? s.vert.actual_m : s.time_on_feet.actual_s;
  };
  var targetOf = function (w, m) { return m === "vert" ? w.vert_target_m : (tofH(w) == null ? null : tofH(w) * 3600); };
  var show = function (v, m) { return v == null ? "—" : m === "vert" ? fmt(v) + " m" : hm(v); };
  var statusClass = function (pct) { return pct >= 90 ? "buf--ok" : pct >= 60 ? "buf--tight" : "buf--crit"; };

  /* ---------- hero ---------- */
  var days = Math.round((tRace - tNow) / dayMs);
  $("dash-eyebrow").textContent = "( Dashboard · " + (pre ? "pre-plan" : post ? "race done" : "W" + cur + " of " + weeks.length + " · " + wk.phase) + " )";
  $("dash-title").textContent = pre ? "Week 1 starts " + dayName.format(new Date(t0)) + " " + short.format(new Date(t0)) :
    post ? "Sant Joan reached" : "Week " + cur + " of " + weeks.length;
  var cd = $("countdown");
  [[days > 0 ? days : 0, "days to go"], [pre ? weeks.length : Math.max(0, weeks.length - cur + 1), pre ? "weeks" : "weeks to go, incl. this one"], ["24.04", "06:00, Castelló"], [fmt(plan.race.distance_km), "km to Sant Joan"], [fmt(plan.race.vert_m), "m of climbing"]].forEach(function (p) {
    var d = document.createElement("div");
    var dt = document.createElement("dt"); dt.textContent = p[1];
    var dd = document.createElement("dd"); dd.textContent = p[0];
    d.appendChild(dd); d.appendChild(dt); cd.appendChild(d);
  });

  /* ---------- tooltip ---------- */
  var tip = $("tip");
  var tipShow = function (lines, x, y) {
    tip.textContent = "";
    lines.forEach(function (l, k) { var e = document.createElement(k ? "span" : "strong"); e.textContent = l; tip.appendChild(e); });
    tip.hidden = false;
    var r = tip.getBoundingClientRect();
    tip.style.left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x + 14)) + "px";
    tip.style.top = (y - r.height - 14 < 8 ? y + 18 : y - r.height - 14) + "px";
  };
  var tipHide = function () { tip.hidden = true; };

  /* ---------- section 01: this week ---------- */
  function renderWeek() {
    var isVert = metric === "vert";
    var stats = $("week-stats"); stats.textContent = "";
    var stat = function (label, value) {
      var d = document.createElement("div");
      var dt = document.createElement("dt"); dt.textContent = label;
      var dd = document.createElement("dd"); dd.textContent = value;
      d.appendChild(dt); d.appendChild(dd); stats.appendChild(d);
    };
    var callout = $("callout");
    $("week-eyebrow").textContent = pre ? "( 01 · Coming in )" : "( 01 · This week · w/c " + short.format(new Date(wk.start + "T00:00:00Z")) + " )";
    $("week-title").textContent = pre ? "Where you're starting" : "W" + wk.week + " · " + wk.phase + (wk.notes === "recovery" ? " · deload" : "");

    var actual, target, de, done;
    if (pre) {
      actual = B ? (isVert ? B.avg.vert_m : B.avg.time_s) : 0;
      target = targetOf(weeks[0], metric);
      $("big-vs").textContent = "a week on average over the last " + (B ? B.weeks.length : 0) + " weeks · W1 asks for " + show(target, metric);
      $("week-focus").textContent = "W1 · " + weeks[0].focus;
      if (weeks[0].key) { var k1 = $("week-focus").appendChild(document.createElement("a")); k1.className = "key-session"; k1.href = "workouts.html"; k1.textContent = "Key · " + weeks[0].key; }
      if (B) {
        stat("Time on feet", hm(B.avg.time_s) + " /wk");
        stat("Distance", (B.avg.distance_m / 1000).toFixed(1) + " km /wk");
        stat("Climb", fmt(B.avg.vert_m) + " m /wk");
        stat("W1 target", fmt(weeks[0].vert_target_m) + " m · " + tofH(weeks[0]) + "h");
        var ratio = weeks[0].vert_target_m / Math.max(1, B.avg.vert_m);
        callout.textContent = "W1 asks for about " + ratio.toFixed(0) + "× the climbing you've been doing (" + fmt(B.avg.vert_m) + " m a week since GTCB, almost all flat running). Most of that can be hiked, which is kinder on the ankle, but it's a big step: if the ankle grumbles on the first hill days, take W1 at half the vert and let W2 catch up.";
        callout.hidden = false;
      }
    } else {
      de = post ? 7 : Math.min(7, Math.max(1, Math.floor((tNow - Date.parse(wk.start + "T00:00:00Z")) / dayMs) + 1));
      actual = sum ? (isVert ? sum.vert.actual_m : sum.time_on_feet.actual_s) : 0;
      target = targetOf(wk, metric);
      done = post;
      $("big-vs").textContent = target == null ? "no target this week" : "/ " + show(target, metric) + " for the week" + (actual < target ? " · " + show(target - actual, metric) + " to go" : " · target reached");
      $("week-focus").textContent = wk.focus + (wk.strength && wk.strength !== "—" ? " · Strength " + wk.strength : "");
      if (wk.key) { var ka = $("week-focus").appendChild(document.createElement("a")); ka.className = "key-session"; ka.href = "workouts.html"; ka.textContent = "Key · " + wk.key; }
      stat("Time on feet", sum ? hm(sum.time_on_feet.actual_s) : "—");
      stat("Distance", sum ? (sum.distance.actual_m / 1000).toFixed(1) + " km" : "—");
      stat("Sessions", sum ? sum.sessions.on_foot_count + " on foot" : "—");
      stat("Day", de + " of 7");
      callout.hidden = !!sum;
      if (!sum) callout.textContent = "No Strava data fetched for this week yet. Run a refresh to pull it in.";
    }
    $("big-actual").textContent = isVert ? fmt(actual) : hm(actual).replace(/h(\d\d)$/, "h$1");
    $("big-unit").textContent = isVert ? "m" : "";
    var pct = target ? Math.round(100 * actual / target) : 0;
    var fillPct = target ? Math.min(100, pct) : 0;
    var bar = $("progress");
    bar.querySelector(".progress-fill").style.width = fillPct + "%";
    bar.querySelector(".progress-fill").className = "progress-fill " + (pre ? "buf--crit" : done || pct >= 100 ? statusClass(pct) : "is-progress");
    bar.querySelector(".progress-mark").hidden = true;
    bar.setAttribute("aria-label", show(actual, metric) + " of " + show(target, metric) + (pre ? "" : ", " + pct + "% of the week's target"));
    renderLastWeek();
  }

  /* last finished week, so Monday's empty week doesn't hide what was just done */
  function renderLastWeek() {
    var el = $("last-week"); el.textContent = "";
    var lw = pre ? null : weeks[Math.min(cur, weeks.length + 1) - 2];
    var ls = lw && S[lw.iso_week];
    el.hidden = !ls;
    if (!ls) return;
    var isVert = metric === "vert", a = isVert ? ls.vert.actual_m : ls.time_on_feet.actual_s, t = targetOf(lw, metric);
    var p = t ? Math.round(100 * a / t) : null;
    var span = function (cls, txt) { var e = el.appendChild(document.createElement("span")); e.className = cls; e.textContent = txt; return e; };
    span("last-week-label", "Last week · W" + lw.week + (ls.days_elapsed < 7 ? " (partial)" : ""));
    span("last-week-num", show(a, metric) + " / " + show(t, metric));
    if (p != null) span("last-week-pct " + statusClass(p), p + "%");
    span("last-week-rest", (isVert ? hm(ls.time_on_feet.actual_s) : fmt(ls.vert.actual_m) + " m") + " · " + (ls.distance.actual_m / 1000).toFixed(1) + " km · " + ls.sessions.on_foot_count + " on foot" + (ls.flags && ls.flags.length ? " · " + ls.flags.length + " flag" + (ls.flags.length > 1 ? "s" : "") : ""));
    if (window.MIMDebrief && window.MIMDebrief.has(lw.iso_week)) {
      var b = el.appendChild(document.createElement("button"));
      b.type = "button"; b.className = "last-week-report"; b.textContent = "Coach's report ▸";
      b.addEventListener("click", function () { window.MIMDebrief.open(lw.iso_week, b); });
    } else {
      span("last-week-pending", "Coach's report to come");
    }
  }

  /* ---------- section 02: build chart ---------- */
  var host = $("build-chart");
  function renderBuild() {
    var isVert = metric === "vert";
    var W = host.clientWidth || 900, narrow = W < 640;
    var H = narrow ? 240 : 320;
    var m = { l: narrow ? 38 : 56, r: 8, t: 20, b: narrow ? 46 : 52 };
    var pw = W - m.l - m.r, ph = H - m.t - m.b;
    var vals = weeks.map(function (w) { return Math.max(targetOf(w, metric) || 0, actualOf(w, metric) || 0); });
    var maxV = Math.max.apply(null, vals) * 1.08;
    var step = isVert ? 1000 : 3 * 3600;
    maxV = Math.ceil(maxV / step) * step;
    var bw = pw / weeks.length;
    var X = function (i) { return m.l + i * bw; };
    var Y = function (v) { return m.t + ph - v / maxV * ph; };
    host.textContent = "";
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("width", W); svg.setAttribute("height", H);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Weekly " + (isVert ? "climb" : "time on feet") + ", target versus actual, weeks 1 to " + weeks.length + ". Full figures in the data table below.");
    host.appendChild(svg);
    var mk = function (tag, a, text) { var e = document.createElementNS(NS, tag); for (var k in a) e.setAttribute(k, a[k]); if (text != null) e.textContent = text; svg.appendChild(e); return e; };
    for (var v = 0; v <= maxV; v += step) {
      mk("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: v ? "grid" : "base" });
      mk("text", { x: m.l - 8, y: Y(v) + 4, class: "axis", "text-anchor": "end" }, isVert ? (v ? fmt(v) : "0 m") : v / 3600 + "h");
    }
    // phase bands along the bottom
    var phases = [];
    weeks.forEach(function (w, i) { var last = phases[phases.length - 1]; if (last && last.name === w.phase) last.end = i; else phases.push({ name: w.phase, start: i, end: i }); });
    phases.forEach(function (p) {
      var x1 = X(p.start) + 2, x2 = X(p.end + 1) - 2;
      mk("line", { x1: x1, x2: x2, y1: H - 18, y2: H - 18, class: "phase-line phase-line--" + p.name.toLowerCase() });
      if (x2 - x1 > 34) mk("text", { x: (x1 + x2) / 2, y: H - 4, class: "axis", "text-anchor": "middle" }, p.name.toUpperCase());
    });
    weeks.forEach(function (w, i) {
      var t = targetOf(w, metric), a = actualOf(w, metric);
      var x = X(i) + bw * 0.14, wdt = bw * 0.72;
      var future = !pre && w.week > cur || pre;
      if (i === cur - 1) mk("rect", { x: X(i), y: m.t, width: bw, height: ph, class: "now-band" });
      if (t) mk("rect", { x: x, y: Y(t), width: wdt, height: Y(0) - Y(t), class: "bar-target" + (w.notes === "recovery" ? " is-deload" : "") + (future ? " is-future" : "") });
      if (a != null) {
        var pct = t ? 100 * a / t : 100;
        var open = !post && w.week === cur && pct < 100;
        mk("rect", { x: x + wdt * 0.18, y: Y(a), width: wdt * 0.64, height: Math.max(0, Y(0) - Y(a)), class: "bar-actual " + (open ? "is-progress" : statusClass(pct)) });
      }
      if (!narrow || w.week % 2 === 1) mk("text", { x: X(i) + bw / 2, y: m.t + ph + 16, class: "axis" + (i === cur - 1 ? " axis--now" : ""), "text-anchor": "middle" }, String(w.week));
      var hit = mk("rect", { x: X(i), y: m.t, width: bw, height: ph, class: "hit" });
      var lines = [
        "W" + w.week + " · w/c " + short.format(new Date(w.start + "T00:00:00Z")) + " · " + w.phase + (w.notes === "recovery" ? " (deload)" : ""),
        "Target " + show(t, metric) + (a != null ? "  ·  actual " + show(a, metric) : ""),
        w.focus
      ];
      var on = function (ev) { tipShow(lines, ev.clientX, ev.clientY); };
      hit.addEventListener("pointermove", on); hit.addEventListener("pointerdown", on); hit.addEventListener("pointerleave", tipHide);
    });
    if (B) {
      var bv = isVert ? B.avg.vert_m : B.avg.time_s;
      mk("line", { x1: m.l, x2: W - m.r, y1: Y(bv), y2: Y(bv), class: "baseline" });
    }
    $("legend-base").textContent = B ? "Coming in: " + show(isVert ? B.avg.vert_m : B.avg.time_s, metric) + "/wk" : "";
    var done = weeks.filter(function (w) { return S[w.iso_week]; }).length;
    $("build-note").textContent = "Outlined bars are the plan's targets (dimmer for deload weeks); filled bars are what Strava says you did. The colour shows how close a finished week came to its target; the current week stays olive until it's done. The dashed line is your average for the four weeks before W1. " +
      (done ? done + " of " + weeks.length + " weeks logged so far." : "Nothing logged yet: the first bar fills in during W1.") + " Hover over or tap a week for its focus.";
    renderTable();
  }

  function renderTable() {
    var isVert = metric === "vert";
    $("th-target").textContent = isVert ? "Target m" : "Target h";
    $("th-actual").textContent = isVert ? "Actual m" : "Actual h";
    var tb = $("build-table").querySelector("tbody"); tb.textContent = "";
    weeks.forEach(function (w) {
      var t = targetOf(w, metric), a = actualOf(w, metric);
      var tr = document.createElement("tr");
      if (w.week === cur) tr.className = "is-now";
      [String(w.week), short.format(new Date(w.start + "T00:00:00Z")), w.phase + (w.notes === "recovery" ? " · deload" : ""),
        t == null ? "—" : isVert ? fmt(t) : hm(t), a == null ? "—" : isVert ? fmt(a) : hm(a), a == null || !t ? "—" : Math.round(100 * a / t) + "%"]
        .forEach(function (txt, k) { var td = document.createElement("td"); td.textContent = txt; if (k === 0 || k > 2) td.className = "num"; tr.appendChild(td); });
      tb.appendChild(tr);
    });
  }

  /* ---------- section 03: daily ---------- */
  var dhost = $("daily-chart");
  function renderDaily() {
    dhost.textContent = "";
    if (pre || !sum) {
      var p = document.createElement("p"); p.className = "note";
      p.textContent = pre ? "Day-by-day bars appear once W1 starts on Monday " + short.format(new Date(t0)) + "." : "No Strava data for this week yet.";
      dhost.appendChild(p); return;
    }
    var isVert = metric === "vert";
    var W = dhost.clientWidth || 500, H = 200, m = { l: 44, r: 6, t: 18, b: 26 };
    var pw = W - m.l - m.r, ph = H - m.t - m.b;
    var vals = sum.daily.map(function (d) { return isVert ? d.vert_m : d.time_s; });
    var step = isVert ? 250 : 3600;
    var maxV = Math.max(step, Math.ceil(Math.max.apply(null, vals) * 1.1 / step) * step);
    var bw = pw / 7;
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("width", W); svg.setAttribute("height", H);
    svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "Daily " + (isVert ? "climb" : "time on feet") + " this week, Monday to Sunday");
    dhost.appendChild(svg);
    var mk = function (tag, a, text) { var e = document.createElementNS(NS, tag); for (var k in a) e.setAttribute(k, a[k]); if (text != null) e.textContent = text; svg.appendChild(e); return e; };
    var Y = function (v) { return m.t + ph - v / maxV * ph; };
    for (var v = 0; v <= maxV; v += step * (maxV / step > 4 ? 2 : 1)) {
      mk("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: v ? "grid" : "base" });
      mk("text", { x: m.l - 6, y: Y(v) + 4, class: "axis", "text-anchor": "end" }, isVert ? fmt(v) : v / 3600 + "h");
    }
    sum.daily.forEach(function (d, i) {
      var val = vals[i], x = m.l + i * bw;
      var isToday = d.date === today, future = d.date > today;
      if (val > 0) mk("rect", { x: x + bw * 0.2, y: Y(val), width: bw * 0.6, height: Y(0) - Y(val), class: "bar-day" });
      if (val > 0) mk("text", { x: x + bw / 2, y: Y(val) - 5, class: "bar-val", "text-anchor": "middle" }, isVert ? fmt(val) : hm(val));
      mk("text", { x: x + bw / 2, y: H - 6, class: "axis" + (isToday ? " axis--now" : "") + (future ? " axis--future" : ""), "text-anchor": "middle" }, dayName.format(new Date(d.date + "T00:00:00Z")).toUpperCase());
    });
  }

  /* ---------- section 04: flags ---------- */
  function renderFlags() {
    var ul = $("flags"); ul.textContent = "";
    var LABEL = { ankle: "Ankle", injury: "Injury", calf: "Calf", unlogged_vert: "Missing vert" };
    var recent = weeks.filter(function (w) { return S[w.iso_week] && w.week <= cur && w.week >= cur - 1; }).reverse();
    var n = 0;
    recent.forEach(function (w) {
      (S[w.iso_week].flags || []).forEach(function (f) {
        var li = document.createElement("li");
        var tag = document.createElement("span"); tag.className = "flag-tag flag-tag--" + f.type; tag.textContent = (LABEL[f.type] || f.type) + " · W" + w.week;
        var p = document.createElement("p"); p.textContent = f.detail;
        li.appendChild(tag); li.appendChild(p); ul.appendChild(li); n++;
      });
    });
    if (!n) {
      var li = document.createElement("li"); li.className = "flags-empty";
      li.textContent = pre ? "Watching from W1: any mention of the ankle (rolled, sprain, achilles), the quad or knee, cramp or calf in a Strava title or description shows up here, along with machine sessions whose vert hasn't been logged yet."
        : "Nothing flagged in this week or last: no mentions of the ankle, quad, knee, cramp or calf, and no machine sessions missing their Elevation Log.";
      ul.appendChild(li);
    }
  }

  /* ---------- metric toggle ---------- */
  var pills = document.querySelectorAll("[data-metric]");
  pills.forEach(function (b) {
    b.addEventListener("click", function () {
      metric = b.getAttribute("data-metric");
      pills.forEach(function (o) { o.setAttribute("aria-pressed", String(o === b)); });
      renderWeek(); renderBuild(); renderDaily();
    });
  });

  var fetched = Object.keys(S).map(function (k) { return S[k].generated_at; }).sort().pop();
  $("footer-meta").textContent = "Personal training dashboard · not affiliated with the race organisers · " +
    (fetched ? "Strava data refreshed " + new Date(fetched).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: plan.timezone }) : "baseline from Strava, " + (B ? B.fetched_at.slice(0, 10) : "—"));

  renderWeek(); renderBuild(); renderDaily(); renderFlags();
  var rt;
  window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(function () { renderBuild(); renderDaily(); }, 120); });
})();
