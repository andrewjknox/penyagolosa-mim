/* MiM course page: responsive SVG elevation profile with hover/tap readout,
   a pace planner anchored to the official cut-offs, a race-clock "you are
   here" marker, and the rutómetro. Reads window.MIM_DATA (site/data.js). */
(function () {
  "use strict";
  var D = window.MIM_DATA;
  if (!D) return;
  var plan = D.plan, prof = D.profile, controls = plan.controls;
  var NS = "http://www.w3.org/2000/svg";
  var LIMIT = plan.race.cutoff_h * 60;          // minutes
  var START = 6 * 60;                           // 06:00 start, minutes after midnight

  var fmt = function (n) { return Math.round(n).toLocaleString("en-GB"); };
  var pad = function (n) { return (n < 10 ? "0" : "") + n; };
  var dur = function (min) { min = Math.round(min); return Math.floor(min / 60) + "h" + pad(min % 60); };
  var clock = function (min) { var t = Math.round(START + min); return pad(Math.floor(t / 60) % 24) + ":" + pad(t % 60); };
  var cutMin = function (s) { var m = /^(\d+)h(\d+)$/.exec(s || ""); return m ? +m[1] * 60 + +m[2] : null; };

  /* ---------- track model ---------- */
  var N = prof.length;
  var tKm = prof.map(function (p) { return p[0]; });
  var tEle = prof.map(function (p) { return p[1]; });
  var trackLen = tKm[N - 1];
  var officialLen = controls[controls.length - 1].km;
  var officialUp = controls[controls.length - 1].up;
  var cumUp = [0], cumDown = [0];
  for (var i = 1; i < N; i++) {
    var d = tEle[i] - tEle[i - 1];
    cumUp.push(cumUp[i - 1] + Math.max(0, d));
    cumDown.push(cumDown[i - 1] + Math.max(0, -d));
  }
  var upScale = officialUp / cumUp[N - 1];
  // effort-km: distance + 1 km per 100 m climbed (climb scaled to the official figure)
  var eff = tKm.map(function (k, i) { return k + cumUp[i] * upScale / 100; });

  // controls placed on the trace by official km, scaled to the trace length
  var toTrack = function (km) { return km * trackLen / officialLen; };
  var idxAt = function (km) {
    var lo = 0, hi = N - 1;
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (tKm[mid] < km) lo = mid; else hi = mid; }
    return km - tKm[lo] < tKm[hi] - km ? lo : hi;
  };
  var interp = function (arr, km) {
    if (km <= 0) return arr[0];
    if (km >= trackLen) return arr[N - 1];
    var lo = 0, hi = N - 1;
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (tKm[mid] < km) lo = mid; else hi = mid; }
    var t = (km - tKm[lo]) / (tKm[hi] - tKm[lo]);
    return arr[lo] + t * (arr[hi] - arr[lo]);
  };
  controls.forEach(function (c) { c.tkm = toTrack(c.km); c.cut = cutMin(c.cutoff); c.eff = interp(eff, c.tkm); });

  /* time fraction from effort fraction x (0..1), with a linear fade: time per
     effort-km rises from 1 at the start to 1 + fade at the finish.
     fade 0.5 puts a 15 h finisher just inside every 2027 cut-off. */
  var FADE = (plan.race.pace_model && plan.race.pace_model.fade) || 0.5;
  var fracFromX = function (x) { x = Math.max(0, Math.min(1, x)); return (x + FADE * x * x / 2) / (1 + FADE / 2); };
  var effEnd = eff[N - 1];
  var fracAtKm = function (km) { return fracFromX(interp(eff, km) / effEnd); };
  // controls use the official km / D+ so the table matches the rules exactly
  var mimEffOfficial = officialLen + officialUp / 100;
  controls.forEach(function (c) { c.frac = fracFromX((c.km + c.up / 100) / mimEffOfficial); });
  var kmAtFrac = function (f) {
    var lo = 0, hi = trackLen;
    for (var it = 0; it < 40; it++) { var mid = (lo + hi) / 2; if (fracAtKm(mid) < f) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  };
  var gradeAt = function (km) {
    var a = Math.max(0, km - 0.2), b = Math.min(trackLen, km + 0.2);
    return (interp(tEle, b) - interp(tEle, a)) / ((b - a) * 1000) * 100;
  };
  var nextControl = function (km) {
    for (var j = 1; j < controls.length; j++) if (controls[j].tkm > km + 0.05) return controls[j];
    return null;
  };

  /* ---------- "From GTCB": Riegel on effort-km from the 102K result ---------- */
  var G = plan.race.gtcb_result;
  var gtcbEff = G.distance_km + G.up_m / 100;
  var mimEff = officialLen + officialUp / 100;
  var gtcbMin = G.elapsed_s / 60 * Math.pow(mimEff / gtcbEff, 1.06);
  var gtcbTarget = Math.round(gtcbMin / 15) * 15;

  /* ---------- state ---------- */
  var targetEl = document.getElementById("target"), targetOut = document.getElementById("target-out");
  var clockEl = document.getElementById("clock"), clockOut = document.getElementById("clock-out");
  var gtcbBtn = document.getElementById("from-gtcb"), predNote = document.getElementById("pred-note");
  var hereEl = document.getElementById("here");
  var state = { target: +targetEl.value, clock: 0 };
  var youKm = function () { return state.clock <= 0 ? 0 : kmAtFrac(Math.min(1, state.clock / state.target)); };
  var arrival = function (c) { return c.frac * state.target; };

  /* ---------- tooltip ---------- */
  var tip = document.getElementById("tip");
  var tipShow = function (lines, x, y) {
    tip.textContent = "";
    lines.forEach(function (l, k) { var p = document.createElement(k ? "span" : "strong"); p.textContent = l; tip.appendChild(p); });
    tip.hidden = false;
    var r = tip.getBoundingClientRect();
    var left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x + 14));
    var top = y - r.height - 14 < 8 ? y + 18 : y - r.height - 14;
    tip.style.left = left + "px"; tip.style.top = top + "px";
  };
  var tipHide = function () { tip.hidden = true; };

  /* ---------- chart ---------- */
  var host = document.getElementById("chart");
  var svg, X, Y, crossLine, crossDot, youG;
  var mk = function (tag, attrs, parent, text) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    (parent || svg).appendChild(e);
    return e;
  };
  var markerClass = function (c, i) {
    if (i === 0) return "mk-start";
    if (c.assist) return "mk-crew";
    if (c.food) return "mk-aid";
    return "mk-water";
  };

  function render() {
    var W = host.clientWidth || 900;
    var narrow = W < 640;
    // Fit the first screen where there's room: stop at the bottom of the window, never below 280 px.
    var room = Math.round(window.innerHeight - (host.getBoundingClientRect().top + window.scrollY) - 12);
    var H = Math.max(280, Math.min(440, Math.round(W * 0.36), room));
    var m = { l: narrow ? 40 : 54, r: narrow ? 10 : 16, t: narrow ? 66 : 64, b: narrow ? 40 : 58 };
    var pw = W - m.l - m.r, ph = H - m.t - m.b;
    var yMax = 1600;
    X = function (km) { return m.l + km / trackLen * pw; };
    Y = function (e) { return m.t + (1 - e / yMax) * ph; };
    host.textContent = "";
    svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    svg.setAttribute("width", W); svg.setAttribute("height", H);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Elevation profile: from 65 m at Castelló, rolling to Les Useres at km 31.5, climbing to 1,507 m near Banyadera at km 57, finishing at 1,280 m at Sant Joan.");
    host.appendChild(svg);

    [0, 500, 1000, 1500].forEach(function (e) {
      mk("line", { x1: m.l, x2: W - m.r, y1: Y(e), y2: Y(e), class: e ? "grid" : "base" });
      mk("text", { x: m.l - 8, y: Y(e) + 4, class: "axis", "text-anchor": "end" }, null, e ? fmt(e) : "0 m");
    });
    var step = narrow ? 20 : 10;
    for (var k = 0; k <= 60; k += step) {
      mk("text", { x: X(Math.min(k, trackLen)), y: m.t + ph + 18, class: "axis", "text-anchor": k === 0 ? "start" : k === 60 ? "end" : "middle" }, null, k + " km");
    }
    var d = prof.map(function (p, j) { return (j ? "L" : "M") + X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1); }).join("");
    mk("path", { d: d + "L" + X(trackLen) + " " + Y(0) + "L" + X(0) + " " + Y(0) + "Z", class: "area" });
    // "done" overlay up to the race-clock position
    mk("clipPath", { id: "done-clip" }).appendChild(document.createElementNS(NS, "rect"));
    mk("path", { d: d + "L" + X(trackLen) + " " + Y(0) + "L" + X(0) + " " + Y(0) + "Z", class: "area-done", "clip-path": "url(#done-clip)" });
    mk("path", { d: d, class: "trace" });

    // legs along the bottom (desktop)
    if (!narrow) {
      for (var j = 1; j < controls.length; j++) {
        var a = controls[j - 1], b = controls[j];
        var cx = (X(a.tkm) + X(b.tkm)) / 2;
        mk("text", { x: cx, y: H - 20, class: "leg", "text-anchor": "middle" }, null, (b.leg_km != null ? b.leg_km : b.km - a.km).toFixed(1) + " km");
        mk("text", { x: cx, y: H - 4, class: "leg leg--up", "text-anchor": "middle" }, null, "+" + fmt(b.up - a.up));
      }
    }

    controls.forEach(function (c, j) {
      var x = X(c.tkm), y = Y(interp(tEle, c.tkm));
      var row = narrow ? [14, 30, 46][j % 3] : (j % 2 ? 40 : 20);
      mk("line", { x1: x, x2: x, y1: row + 6, y2: y, class: "tick" });
      var anchor = j === 0 ? "start" : j === controls.length - 1 ? "end" : "middle";
      var label = narrow ? c.name.replace("Torrosselles", "Torross.").replace("Les Useres", "Useres").replace("Sant Joan", "St Joan") : c.name;
      mk("text", { x: x, y: row, class: "lbl", "text-anchor": anchor }, null, label.toUpperCase());
      mk("rect", { x: x - 5, y: y - 5, width: 10, height: 10, rx: 2, class: "mk " + markerClass(c, j) });
    });

    crossLine = mk("line", { x1: 0, x2: 0, y1: m.t, y2: m.t + ph, class: "cross", visibility: "hidden" });
    crossDot = mk("circle", { r: 4, class: "cross-dot", visibility: "hidden" });
    youG = mk("g", { class: "you" });
    mk("line", { x1: 0, x2: 0, y1: m.t - 6, y2: m.t + ph, class: "you-line" }, youG);
    mk("circle", { r: 6, class: "you-dot" }, youG);
    var hit = mk("rect", { x: m.l, y: 0, width: pw, height: m.t + ph, class: "hit" });

    var move = function (ev) {
      var r = svg.getBoundingClientRect();
      var px = (ev.clientX - r.left) * (W / r.width);
      var km = Math.max(0, Math.min(trackLen, (px - m.l) / pw * trackLen));
      var e = interp(tEle, km), x = X(km);
      crossLine.setAttribute("x1", x); crossLine.setAttribute("x2", x); crossLine.setAttribute("visibility", "visible");
      crossDot.setAttribute("cx", x); crossDot.setAttribute("cy", Y(e)); crossDot.setAttribute("visibility", "visible");
      var g = gradeAt(km), nc = nextControl(km);
      var offKm = km * officialLen / trackLen;
      var lines = [
        "km " + offKm.toFixed(1) + " · " + fmt(e) + " m",
        "Gradient " + (g >= 0 ? "+" : "") + g.toFixed(0) + "%  ·  climbed " + fmt(interp(cumUp, km) * upScale) + " m",
        "At " + dur(state.target) + " pace: " + clock(fracAtKm(km) * state.target)
      ];
      if (nc) lines.push("Next: " + nc.name + " in " + (nc.km - offKm).toFixed(1) + " km (+" + fmt((nc.up) - interp(cumUp, km) * upScale) + " m)");
      tipShow(lines, ev.clientX, ev.clientY);
    };
    var leave = function () { crossLine.setAttribute("visibility", "hidden"); crossDot.setAttribute("visibility", "hidden"); tipHide(); };
    hit.addEventListener("pointermove", move);
    hit.addEventListener("pointerdown", move);
    hit.addEventListener("pointerleave", leave);
    svg._m = m; svg._ph = ph;
    placeYou();
  }

  function placeYou() {
    if (!youG) return;
    var km = youKm(), x = X(km), y = Y(interp(tEle, km));
    var show = state.clock > 0;
    youG.setAttribute("visibility", show ? "visible" : "hidden");
    youG.firstChild.setAttribute("x1", x); youG.firstChild.setAttribute("x2", x);
    youG.lastChild.setAttribute("cx", x); youG.lastChild.setAttribute("cy", y);
    var rect = svg.querySelector("#done-clip rect");
    rect.setAttribute("x", 0); rect.setAttribute("y", 0); rect.setAttribute("height", 9999);
    rect.setAttribute("width", show ? x : 0);
  }

  /* ---------- planner + you-are-here readout ---------- */
  var pb = document.getElementById("planner-body");
  function renderPlanner() {
    targetOut.textContent = dur(state.target);
    clockEl.max = state.target;
    if (state.clock > state.target) state.clock = state.target;
    clockEl.value = state.clock;
    clockOut.textContent = clock(state.clock);
    gtcbBtn.setAttribute("aria-pressed", String(state.target === gtcbTarget));
    predNote.hidden = state.target !== gtcbTarget;

    pb.textContent = "";
    controls.forEach(function (c, j) {
      var tr = document.createElement("tr");
      var arr = arrival(c);
      var cells = [
        [c.name, "name"],
        [c.km.toFixed(1), "num"],
        [j ? dur(arr) : "—", "num"],
        [clock(arr), "num"],
        [c.cutoff ? c.clock : "—", "num"]
      ];
      cells.forEach(function (v, k) {
        var td = document.createElement(k ? "td" : "th");
        if (!k) td.scope = "row";
        td.className = v[1]; td.textContent = v[0]; tr.appendChild(td);
      });
      var bt = document.createElement("td");
      bt.className = "num";
      if (c.cut != null) {
        var buf = c.cut - Math.round(arr);
        var span = document.createElement("span");
        span.className = "buf " + (buf >= 60 ? "buf--ok" : buf >= 20 ? "buf--tight" : "buf--crit");
        span.textContent = (buf < 0 ? "−" : "+") + dur(Math.abs(buf));
        bt.appendChild(span);
      } else bt.textContent = "—";
      tr.appendChild(bt);
      if (j && arr <= state.clock) tr.classList.add("passed");
      pb.appendChild(tr);
    });

    var km = youKm(), offKm = km * officialLen / trackLen, nc = nextControl(km);
    if (state.clock <= 0) {
      hereEl.textContent = "Drag the race clock to follow yourself up the course at this pace.";
    } else if (state.clock >= state.target) {
      hereEl.textContent = clock(state.clock) + " · finished at Sant Joan in " + dur(state.target) + ".";
    } else {
      var eta = nc ? arrival(nc) : 0;
      hereEl.textContent = clock(state.clock) + " (" + dur(state.clock) + " in) · km " + offKm.toFixed(1) + " · " + fmt(interp(tEle, km)) + " m" +
        (nc ? " · " + nc.name + " in " + (nc.km - offKm).toFixed(1) + " km, about " + clock(eta) : "");
    }
    placeYou();
  }

  targetEl.addEventListener("input", function () {
    var f = state.clock / state.target;
    state.target = +targetEl.value;
    state.clock = Math.round(f * state.target / 5) * 5;
    renderPlanner();
  });
  clockEl.addEventListener("input", function () { state.clock = +clockEl.value; renderPlanner(); });
  gtcbBtn.addEventListener("click", function () {
    var f = state.clock / state.target;
    state.target = gtcbTarget; targetEl.value = gtcbTarget;
    state.clock = Math.round(f * state.target / 5) * 5;
    renderPlanner();
  });
  predNote.textContent = "From GTCB: your 102K (" + G.distance_km + " km, +" + fmt(G.up_m) + " m in " + dur(G.elapsed_s / 60) +
    ") is " + Math.round(gtcbEff) + " effort-km against the MiM's " + Math.round(mimEff) + ". Scaling the time with Riegel's formula (exponent 1.06) gives about " +
    dur(gtcbMin) + ". That's a rough guide: GTCB was overnight, almost twice as long, and run on a rolled ankle, so a good day should beat it.";

  /* ---------- rutómetro ---------- */
  var rb = document.getElementById("ruto-body");
  controls.forEach(function (c, j) {
    var p = j ? controls[j - 1] : null;
    var tr = document.createElement("tr");
    if (c.cut != null) tr.className = "cut";
    var th = document.createElement("th"); th.scope = "row"; th.textContent = c.name; tr.appendChild(th);
    var add = function (txt, cls) { var td = document.createElement("td"); td.className = cls || ""; td.textContent = txt; tr.appendChild(td); return td; };
    add(c.km.toFixed(1), "num");
    add(p ? (c.leg_km != null ? c.leg_km : c.km - p.km).toFixed(1) : "—", "num");
    add(p ? "+" + fmt(c.up - p.up) : "—", "num");
    add(p ? "−" + fmt(c.down - p.down) : "—", "num");
    add(j ? fmt(c.up) : "—", "num");
    add(j ? fmt(c.down) : "—", "num");
    var aid = add("", "aid");
    var tag = function (t, cls) { var s = document.createElement("span"); s.className = "svc" + (cls ? " " + cls : ""); s.textContent = t; aid.appendChild(s); };
    if (j === 0) aid.textContent = "Start";
    if (c.liquid) tag("Water");
    if (c.food) tag("Food");
    if (c.assist) tag("Crew", "svc--crew");
    if (c.retire) tag("Out", "svc--out");
    add(c.cutoff || "—", "num");
    add(c.clock, "num");
    add(c.note || (j === 0 ? "UJI athletics track; start area closes 05:45" : ""), "notes");
    rb.appendChild(tr);
  });

  /* ---------- go ---------- */
  render();
  renderPlanner();
  var rt;
  window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(function () { render(); }, 120); });
})();
