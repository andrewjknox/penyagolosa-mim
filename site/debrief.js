/* Weekly debrief: a modal coach's report for every completed week that has a
   report in data/reports/ (inlined as MIM_DATA.reports). The report carries
   only prose; every number here is computed live from MIM_DATA.summaries and
   the plan, so later data corrections can never strand the text.

   Entry points: the dashboard's "Last week" strip (dashboard.js calls
   MIMDebrief.open) and, on plan.html, the week-number cell of each reported
   week. Load after plan.js / dashboard.js. */
(function () {
  "use strict";
  var D = window.MIM_DATA;
  if (!D || !D.plan) return;
  var reports = D.reports || {}, S = D.summaries || {}, weeks = D.plan.weeks;
  var byIso = {};
  weeks.forEach(function (w) { byIso[w.iso_week] = w; });

  var fmt = function (n) { return Math.round(n).toLocaleString("en-GB"); };
  var hm = function (s) { s = Math.round(s / 60); return Math.floor(s / 60) + "h" + (s % 60 < 10 ? "0" : "") + (s % 60); };
  var signed = function (n, unit) { return (n < 0 ? "−" : "+") + fmt(Math.abs(n)) + unit; };
  var short = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  var range = function (a, b) { return short.format(new Date(a + "T00:00:00Z")) + " – " + short.format(new Date(b + "T00:00:00Z")); };
  var el = function (tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  var LABEL = { ankle: "Ankle", injury: "Injury", calf: "Calf", unlogged_vert: "Unlogged vert" };

  function has(iso) { return !!(reports[iso] && S[iso] && byIso[iso]); }

  function verdict(s, w) {
    var d = s.vert.actual_m - s.vert.target_m;
    if (w.notes === "recovery") return d <= 0 ? ["ok", "Deload respected"] : ["tight", "Deload overshot " + signed(d, " m")];
    var p = s.vert.target_m ? s.vert.actual_m / s.vert.target_m : 1;
    return d >= 0 ? ["ok", "Target met " + signed(d, " m")] : [p >= 0.6 ? "tight" : "crit", "Short " + signed(d, " m")];
  }

  /* ---------- modal shell ---------- */
  var backdrop = el("div", "debrief-backdrop"); backdrop.hidden = true;
  var dialog = backdrop.appendChild(el("div", "debrief"));
  dialog.setAttribute("role", "dialog"); dialog.setAttribute("aria-modal", "true"); dialog.setAttribute("aria-labelledby", "debrief-title");
  var head = dialog.appendChild(el("div", "debrief-head"));
  var headText = head.appendChild(el("div"));
  var eyebrow = headText.appendChild(el("p", "eyebrow"));
  var title = headText.appendChild(el("h2", "debrief-title")); title.id = "debrief-title";
  var closeBtn = head.appendChild(el("button", "debrief-close", "×"));
  closeBtn.type = "button"; closeBtn.setAttribute("aria-label", "Close report");
  var body = dialog.appendChild(el("div", "debrief-body"));
  document.body.appendChild(backdrop);

  var openIso = null, returnTo = null;

  function render(iso) {
    var r = reports[iso], s = S[iso], w = byIso[iso];
    body.textContent = "";
    eyebrow.textContent = "( Coach's report · " + w.phase + (w.notes === "recovery" ? " · deload" : "") + " · " + range(s.window.start.slice(0, 10), s.window.end.slice(0, 10)) + " )";
    title.textContent = "Week " + w.week + " debrief";

    var v = verdict(s, w);
    body.appendChild(el("p", "debrief-verdict buf--" + v[0], v[1]));

    var stats = body.appendChild(el("dl", "debrief-stats"));
    var stat = function (k, val) { var d = stats.appendChild(el("div")); d.appendChild(el("dt", null, k)); d.appendChild(el("dd", null, val)); };
    stat("Vert", fmt(s.vert.actual_m) + " / " + fmt(s.vert.target_m) + " m");
    stat("Time on feet", hm(s.time_on_feet.actual_s) + (typeof w.tof_target_h === "number" ? " / " + w.tof_target_h + "h" : ""));
    stat("Distance", (s.distance.actual_m / 1000).toFixed(1) + " km");
    stat("Sessions", s.sessions.on_foot_count + " on foot" + (s.sessions.count > s.sessions.on_foot_count ? " · " + s.sessions.count + " in all" : ""));

    /* daily vert, Mon..Sun */
    var days = body.appendChild(el("div", "debrief-days"));
    days.setAttribute("role", "img"); days.setAttribute("aria-label", "Daily climb, Monday to Sunday");
    var max = Math.max.apply(null, s.daily.map(function (d) { return d.vert_m; }).concat([1]));
    ["M", "T", "W", "T", "F", "S", "S"].forEach(function (L, i) {
      var d = s.daily[i] || { vert_m: 0, date: "" };
      var col = days.appendChild(el("div", "debrief-day"));
      col.title = d.date + " · " + fmt(d.vert_m) + " m";
      var box = col.appendChild(el("div", "debrief-bar-box"));
      var bar = box.appendChild(el("div", "debrief-bar" + (d.vert_m ? "" : " zero")));
      bar.style.height = d.vert_m ? Math.max(4, Math.round(100 * d.vert_m / max)) + "%" : "2px";
      col.appendChild(el("span", "debrief-day-num", d.vert_m ? fmt(d.vert_m) : ""));
      col.appendChild(el("span", "debrief-day-label", L));
    });

    /* campaign so far */
    var cv = 0, ct = 0, tv = 0, tt = 0;
    weeks.forEach(function (x) {
      if (x.week > w.week) return;
      ct += x.vert_target_m || 0; tt += typeof x.tof_target_h === "number" ? x.tof_target_h : 0;
      if (S[x.iso_week]) { cv += S[x.iso_week].vert.actual_m; tv += S[x.iso_week].time_on_feet.actual_s; }
    });
    var togo = weeks.length - w.week;
    var camp = body.appendChild(el("p", "debrief-campaign"));
    camp.appendChild(el("span", "debrief-h", w.week > 1 ? "W1–" + w.week : "W1"));
    camp.appendChild(document.createTextNode(fmt(cv) + " m climbed of " + fmt(ct) + " planned (" + signed(cv - ct, " m") + ") · " + hm(tv) + " on feet of " + tt + "h · " + togo + " week" + (togo === 1 ? "" : "s") + " to Penyagolosa"));

    /* coach's notes */
    var notes = body.appendChild(el("div", "debrief-notes"));
    notes.appendChild(el("h3", "debrief-headline", r.headline));
    r.narrative.forEach(function (p) { notes.appendChild(el("p", null, p)); });

    if (s.flags && s.flags.length) {
      var fl = body.appendChild(el("div", "debrief-flags"));
      s.flags.forEach(function (f) {
        var p = fl.appendChild(el("p"));
        p.appendChild(el("span", "flag-tag flag-tag--" + f.type, LABEL[f.type] || f.type));
        p.appendChild(document.createTextNode(" " + (f.detail || "")));
      });
    }

    var next = byIso[(weeks[w.week] || {}).iso_week];
    if (next) {
      var nx = body.appendChild(el("p", "debrief-next"));
      nx.appendChild(el("span", "debrief-h", "Next · W" + next.week));
      nx.appendChild(document.createTextNode(fmt(next.vert_target_m) + " m · " + next.tof_target_h + "h · " + next.focus + (next.key ? " · Key: " + next.key : "")));
    }

    body.appendChild(el("p", "debrief-footer", "Report written " + short.format(new Date(r.generated_at)) + " " + r.generated_at.slice(0, 4)));
  }

  function open(iso, trigger) {
    if (!has(iso)) return;
    openIso = iso; returnTo = trigger || null;
    render(iso);
    backdrop.hidden = false;
    document.documentElement.classList.add("debrief-lock");
    dialog.scrollTop = 0;
    closeBtn.focus();
  }
  function close() {
    if (openIso === null) return;
    openIso = null; backdrop.hidden = true;
    document.documentElement.classList.remove("debrief-lock");
    if (returnTo) returnTo.focus();
    returnTo = null;
  }
  closeBtn.addEventListener("click", close);
  backdrop.addEventListener("click", function (e) { if (e.target === backdrop) close(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });

  window.MIMDebrief = { has: has, open: open };

  /* deep link: page.html#report-2026-W52 opens that week's report */
  var m = /^#report-(\d{4}-W\d{2})$/.exec(location.hash);
  if (m) open(m[1]);

  /* plan.html: the week-number cell of each reported week becomes a button */
  var rows = document.querySelectorAll("table.plan tbody tr");
  weeks.forEach(function (w, i) {
    var row = rows[i];
    if (!row || !has(w.iso_week)) return;
    var cell = row.querySelector(".wk");
    if (!cell || parseInt(cell.textContent, 10) !== w.week) return;
    var btn = el("button", "wk-report-btn");
    btn.type = "button"; btn.setAttribute("aria-label", "Week " + w.week + " coach's report");
    btn.appendChild(document.createTextNode(String(w.week)));
    btn.appendChild(el("span", "wk-report-mark", "▸"));
    btn.addEventListener("click", function () { open(w.iso_week, btn); });
    cell.textContent = ""; cell.appendChild(btn);
  });
})();
