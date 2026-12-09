// Out of the Box — KidNet skin top bar (Stage 1).
// Include on any page in the skin:
//   <link rel="stylesheet" href="<prefix>assets/shell.css">
//   <link rel="stylesheet" href="<prefix>assets/skin.css">
//   <script src="<prefix>assets/skin.js" defer></script>
// It works out its own root from the script's address, so the same file
// serves the Pi tree (absolute /assets/) and the preview tree
// (relative ../../assets/) alike. No external requests.
(function () {
  "use strict";
  var script = document.currentScript;
  var root = "";
  if (script && script.src) {
    root = script.src.replace(/assets\/skin\.js.*$/, "");
  }
  var compact = script && script.getAttribute("data-compact") !== null;
  var dark = script && script.getAttribute("data-dark") !== null;

  document.body.classList.add("skin");
  if (compact) { document.body.classList.add("skin-compact"); }
  if (dark) { document.body.classList.add("app-dark"); }

  var here = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  var pages = [
    { key: "index.html", label: "HUB" },
    { key: "mystuff.html", label: "MY STUFF" },
    { key: "portal.html", label: "PORTAL" },
    { key: "media/index.html", label: "MOVIES" }
  ];

  var bar = document.createElement("header");
  bar.className = "topbar";
  var inner = document.createElement("div");
  inner.className = "topbar-inner";

  var mark = document.createElement("a");
  mark.className = "wordmark";
  mark.href = root + "index.html";
  mark.setAttribute("aria-label", "Out of the Box home");
  var colors = ["#ef5350", "#f59e1b", "#58b368", "#3f8fd2", "#8e44ad", "#ff8c1a"];
  var text = "Out of the Box";
  var ci = 0;
  for (var i = 0; i < text.length; i++) {
    var ch = text[i];
    var span = document.createElement("span");
    span.textContent = ch;
    if (ch !== " ") {
      span.style.color = colors[ci % colors.length];
      ci++;
    }
    mark.appendChild(span);
  }
  inner.appendChild(mark);

  var nav = document.createElement("nav");
  nav.setAttribute("aria-label", "Main menu");
  pages.forEach(function (p) {
    var a = document.createElement("a");
    a.href = root + p.key;
    a.textContent = p.label;
    if (here === p.key.split("/").pop()) { a.className = "active"; }
    nav.appendChild(a);
  });
  inner.appendChild(nav);

  var bp = document.createElement("button");
  bp.className = "bp-btn";
  bp.type = "button";
  bp.textContent = "🎒 Backpack";
  bp.setAttribute("aria-label", "Open your Backpack");
  inner.appendChild(bp);

  bar.appendChild(inner);
  document.body.insertBefore(bar, document.body.firstChild);

  /* --- the Backpack panel: shows what is really in it right now ---- */
  var overlay = document.createElement("div");
  overlay.id = "bp-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-label", "Backpack");
  var panel = document.createElement("div");
  panel.id = "bp-panel";
  var h = document.createElement("h2");
  h.textContent = "🎒 Backpack";
  panel.appendChild(h);
  var intro = document.createElement("p");
  intro.textContent = "What you carry around the box lives here — on every page, right where you left it.";
  panel.appendChild(intro);

  function section(title, body) {
    var s = document.createElement("h3");
    s.textContent = title;
    panel.appendChild(s);
    var p = document.createElement("p");
    p.textContent = body;
    panel.appendChild(p);
  }
  section("📚 Books", "No books checked out yet. Books you check out of the Library will ride along here, and you can read them without leaving the page you are on.");
  section("🧩 Widgets", "No widgets yet. Widgets you earn while exploring will live here.");
  section("🐾 Pets", "No pets found yet. They hide inside the Portal — keep exploring.");

  var addLink = document.createElement("a");
  addLink.className = "bp-add";
  addLink.href = root + "add.html";
  addLink.textContent = "Grown-ups: add videos to the box →";
  panel.appendChild(addLink);

  var close = document.createElement("button");
  close.className = "bp-close";
  close.type = "button";
  close.textContent = "Close Backpack";
  panel.appendChild(close);

  overlay.appendChild(panel);
  document.body.appendChild(overlay);

  function openBp() { overlay.classList.add("open"); }
  function closeBp() { overlay.classList.remove("open"); }
  bp.addEventListener("click", openBp);
  close.addEventListener("click", closeBp);
  overlay.addEventListener("click", function (e) { if (e.target === overlay) { closeBp(); } });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") { closeBp(); } });
})();
