(function () {
  "use strict";
  var data = window.MIM_DATA;
  if (!data) return;
  var plan = data.plan;
  var fmt = function (n) { return n.toLocaleString("en-GB"); };
  var el = function (tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  // ---- Controls table -------------------------------------------------
  var cb = document.getElementById("controls-body");
  if (cb) plan.controls.forEach(function (c, i) {
    var tr = el("tr");
    if (i === 0) tr.className = "start";
    if (i === plan.controls.length - 1) tr.className = "finish";
    tr.appendChild(el("th", null, c.name)).setAttribute("scope", "row");
    tr.appendChild(el("td", "num", c.km.toLocaleString("en-GB", { minimumFractionDigits: 1 })));
    tr.appendChild(el("td", "num", c.up ? fmt(c.up) : "—"));
    tr.appendChild(el("td", "num", c.down ? fmt(c.down) : "—"));
    tr.appendChild(el("td", "num", c.cutoff || "—"));
    tr.appendChild(el("td", "num", c.clock));
    tr.appendChild(el("td", c.assist ? "yes" : "no", c.assist ? "Yes" : "—"));
    cb.appendChild(tr);
  });

  // ---- Elevation profile ----------------------------------------------
  var svg = document.getElementById("profile");
  if (svg) (function () {
  var NS = "http://www.w3.org/2000/svg";
  var W = 1200, H = 344, padL = 48, padR = 12, padT = 64, padB = 28;
  var prof = data.profile;
  var maxKm = prof[prof.length - 1][0], maxEle = 1600;
  var x = function (km) { return padL + (km / maxKm) * (W - padL - padR); };
  var y = function (m) { return padT + (1 - m / maxEle) * (H - padT - padB); };
  var mk = function (tag, attrs, text) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    svg.appendChild(e);
    return e;
  };
  [500, 1000, 1500].forEach(function (m) {
    mk("line", { x1: padL, x2: W - padR, y1: y(m), y2: y(m), class: "grid" });
    mk("text", { x: padL - 8, y: y(m) + 4, class: "axis", "text-anchor": "end" }, fmt(m));
  });
  var line = prof.map(function (p, i) { return (i ? "L" : "M") + x(p[0]).toFixed(1) + " " + y(p[1]).toFixed(1); }).join(" ");
  mk("path", { d: line + " L" + x(maxKm) + " " + y(0) + " L" + x(0) + " " + y(0) + " Z", class: "area" });
  mk("path", { d: line, class: "line" });
  plan.controls.forEach(function (c, i) {
    var km = Math.min(c.km, maxKm);
    var nearest = prof.reduce(function (a, p) { return Math.abs(p[0] - km) < Math.abs(a[0] - km) ? p : a; });
    var cx = x(km);
    var ly = i % 2 ? 42 : 20;
    mk("line", { x1: cx, x2: cx, y1: ly + 6, y2: y(nearest[1]), class: "tick" });
    mk("circle", { cx: cx, cy: y(nearest[1]), r: 4, class: c.assist ? "dot dot--crew" : "dot" });
    var anchor = i === 0 ? "start" : i === plan.controls.length - 1 ? "end" : "middle";
    mk("text", { x: cx, y: ly, class: "lbl", "text-anchor": anchor }, c.name.toUpperCase());
  });
  [0, 10, 20, 30, 40, 50, 60].forEach(function (k) {
    mk("text", { x: x(Math.min(k, maxKm)), y: H - 8, class: "axis", "text-anchor": k === 0 ? "start" : k === 60 ? "end" : "middle" }, k + " km");
  });

  })();

  // ---- Plan table -----------------------------------------------------
  var today = new Intl.DateTimeFormat("en-CA", { timeZone: plan.timezone }).format(new Date());
  var dayMs = 86400000;
  var t0 = Date.parse(plan.week1_start + "T00:00:00Z");
  var tNow = Date.parse(today + "T00:00:00Z");
  var current = Math.floor((tNow - t0) / (7 * dayMs)) + 1;
  var pb = document.getElementById("plan-body");
  if (pb) {
  var short = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  var maxVert = Math.max.apply(null, plan.weeks.map(function (w) { return w.vert_target_m; }));
  plan.weeks.forEach(function (w) {
    var tr = el("tr", "phase--" + w.phase.toLowerCase());
    if (w.notes === "recovery") tr.classList.add("deload");
    if (w.week === current) { tr.classList.add("now"); tr.setAttribute("aria-current", "true"); }
    tr.appendChild(el("td", "num wk", String(w.week)));
    tr.appendChild(el("td", "date", short.format(new Date(w.start + "T00:00:00Z"))));
    var ph = el("td", "ph");
    ph.appendChild(el("span", "chip chip--" + w.phase.toLowerCase(), w.phase));
    if (w.notes === "recovery") ph.appendChild(el("span", "tag", "deload"));
    if (w.where) { var sp = ph.appendChild(el("span", "tag tag--spain", "Spain")); sp.title = w.where; }
    if (w.week === current) ph.appendChild(el("span", "tag tag--now", "this week"));
    tr.appendChild(ph);
    var v = el("td", "num vert");
    v.appendChild(el("span", "bar")).style.setProperty("--w", (w.vert_target_m / maxVert * 100).toFixed(0));
    v.appendChild(document.createTextNode(fmt(w.vert_target_m) + " m"));
    tr.appendChild(v);
    tr.appendChild(el("td", "num", typeof w.tof_target_h === "number" ? w.tof_target_h + "h" : "—"));
    var fc = tr.appendChild(el("td", "focus", w.focus));
    if (w.key) { var ka = fc.appendChild(el("a", "key-session", "Key · " + w.key)); ka.href = "workouts.html"; }
    tr.appendChild(el("td", "str", w.strength));
    tr.appendChild(el("td", "venue", w.venue));
    pb.appendChild(tr);
  });
  }

  // ---- Countdown ------------------------------------------------------
  var days = Math.round((Date.parse(plan.race.date + "T00:00:00Z") - tNow) / dayMs);
  var cd = document.getElementById("countdown");
  if (!cd) return;
  if (days > 0) {
    cd.textContent = days + " days to go" + (current >= 1 && current <= plan.weeks.length ? " · training week " + current + " of " + plan.weeks.length : current < 1 ? " · week 1 starts Mon 21 Dec" : "");
    cd.hidden = false;
  } else if (days === 0) {
    cd.textContent = "Race day. Go easy to Les Useres.";
    cd.hidden = false;
  }
})();
