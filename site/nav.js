/* Shared site header: renders the menu into <header class="site-header"> on
   every page, so the links live in one place. Entries are ["href", "Label"]
   or a group ["Label", [entries]], shown as a dropdown on desktop and an
   expandable section in the mobile menu. */
(function () {
  "use strict";
  var PAGES = [
    ["index.html", "Dashboard"],
    ["Training", [
      ["plan.html", "The Plan"],
      ["workouts.html", "Workouts"],
      ["strength.html", "Strength"],
      ["venues.html", "Locations"]
    ]],
    ["course.html", "Course"],
    ["rules.html", "Race Rules"]
  ];

  var header = document.querySelector(".site-header");
  if (!header) return;
  var here = location.pathname.split("/").pop() || "index.html";

  var link = function (p) {
    return '<a href="' + p[0] + '"' + (p[0] === here ? ' aria-current="page"' : "") + ">" + p[1] + "</a>";
  };
  var html = [
    '<a class="brand" href="index.html" aria-label="MiM 2027 dashboard, home"><span>MiM</span><span class="brand-yr">27</span></a>',
    '<button class="menu-toggle" type="button" aria-expanded="false" aria-controls="menu">Menu</button>',
    '<nav id="menu" class="menu" aria-label="Site">'
  ];
  PAGES.forEach(function (p, i) {
    if (Array.isArray(p[1])) {
      var current = p[1].some(function (c) { return c[0] === here; });
      html.push(
        '<div class="menu-group">',
        '<button class="menu-group-btn' + (current ? " is-current" : "") + '" type="button" aria-expanded="false" aria-controls="sub-' + i + '">' + p[0] + ' <span aria-hidden="true">+</span></button>',
        '<div class="menu-sub" id="sub-' + i + '">' + p[1].map(link).join("") + "</div>",
        "</div>"
      );
    } else {
      html.push(link(p));
    }
  });
  html.push("</nav>");
  header.innerHTML = html.join("");

  var toggle = header.querySelector(".menu-toggle");
  toggle.addEventListener("click", function () {
    var open = toggle.getAttribute("aria-expanded") !== "true";
    toggle.setAttribute("aria-expanded", String(open));
    header.classList.toggle("is-open", open);
  });
  var groups = header.querySelectorAll(".menu-group-btn");
  var closeAll = function (except) {
    groups.forEach(function (b) { if (b !== except) b.setAttribute("aria-expanded", "false"); });
  };
  groups.forEach(function (btn) {
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      var open = btn.getAttribute("aria-expanded") !== "true";
      closeAll(btn);
      btn.setAttribute("aria-expanded", String(open));
    });
  });
  document.addEventListener("click", function (e) { if (!header.contains(e.target)) closeAll(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeAll(); });
})();
