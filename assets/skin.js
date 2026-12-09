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

  /* --- Read Aloud --------------------------------------------------
     A Stage 8 Backpack tool, pulled forward on 2026-12-09 at
     Battles's word because Sophia is learning to read. Turn it on in
     the Backpack, then tap any words on any page and the box reads
     them out loud, with the words lit up while they are spoken.
     Speech is the device's own text-to-speech (speechSynthesis):
     no network, no cloud voices, nothing leaves the tablet, and
     nothing about what she reads is saved anywhere — the only thing
     kept is the on/off switch itself, for this visit only
     (sessionStorage), so the mode survives moving between pages. */
  var RA_KEY = "ootb_readaloud";
  var synth = ("speechSynthesis" in window) ? window.speechSynthesis : null;
  var raOn = false;
  var raHi = null;
  var raUtter = null;

  var raH = document.createElement("h3");
  raH.textContent = "🔊 Read Aloud";
  var raHelp = document.createElement("p");
  raHelp.textContent = "Learning to read? Turn this on, then tap any words on any page and the box will read them out loud.";
  var raToggle = document.createElement("button");
  raToggle.className = "ra-toggle";
  raToggle.type = "button";
  raToggle.textContent = "🔊 Turn Read Aloud ON";
  var raStatus = document.createElement("p");
  raStatus.className = "ra-status";
  raStatus.textContent = "Read Aloud is off.";
  var firstSection = panel.querySelector("h3");
  [raH, raHelp, raToggle, raStatus].forEach(function (n) {
    panel.insertBefore(n, firstSection);
  });

  var raStop = document.createElement("button");
  raStop.id = "ra-stop";
  raStop.type = "button";
  raStop.textContent = "🔊 Reading is ON — tap here to turn it off";
  raStop.style.display = "none";
  document.body.appendChild(raStop);

  function raCleanText(el) {
    var t = "";
    try { t = el.innerText || el.textContent || ""; }
    catch (e) { t = el.textContent || ""; }
    return String(t).replace(/\s+/g, " ").trim();
  }
  function raVoices() {
    if (!synth) { return []; }
    try { return synth.getVoices() || []; } catch (e) { return []; }
  }
  function raPickVoice() {
    var vs = raVoices();
    var i, v;
    for (i = 0; i < vs.length; i++) { v = vs[i]; if (v && v.default && /^en/i.test(v.lang || "")) { return v; } }
    for (i = 0; i < vs.length; i++) { v = vs[i]; if (v && /^en[-_]US/i.test(v.lang || "")) { return v; } }
    for (i = 0; i < vs.length; i++) { v = vs[i]; if (v && /^en/i.test(v.lang || "")) { return v; } }
    return null;
  }
  function raClearHi() {
    if (raHi) { try { raHi.classList.remove("ra-reading"); } catch (e) {} raHi = null; }
  }
  function raStopSpeak() {
    if (synth) { try { synth.cancel(); } catch (e) {} }
    raUtter = null;
    raClearHi();
  }
  function raSpeak(text, el) {
    if (!synth) { return; }
    raStopSpeak();
    if (el) { try { el.classList.add("ra-reading"); raHi = el; } catch (e) {} }
    var u = new SpeechSynthesisUtterance(text);
    u.lang = "en-US";
    u.rate = 0.95;
    var v = raPickVoice();
    if (v) { u.voice = v; }
    u.onend = function () { if (raUtter === u) { raUtter = null; raClearHi(); } };
    u.onerror = function () { if (raUtter === u) { raUtter = null; raClearHi(); } };
    raUtter = u;
    try { synth.speak(u); } catch (e) { raUtter = null; raClearHi(); }
  }

  var RA_SKIP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, INPUT: 1, TEXTAREA: 1, SELECT: 1, OPTION: 1 };
  function raPick(target) {
    var node = target, hops = 0;
    while (node && node.nodeType === 1 && hops < 10) {
      if (RA_SKIP[node.tagName]) { return null; }
      var t = raCleanText(node);
      if (t.length >= 2 && /[A-Za-z0-9]/.test(t)) {
        /* The first words-bearing thing she tapped is the thing to
           read — but if that thing is a whole screenful (a shelf, a
           page container), reading it all helps nobody: say nothing
           and let the tap do its normal job instead. */
        if (t.length > 900) { return null; }
        return { el: node, text: t };
      }
      node = node.parentElement;
      hops++;
    }
    return null;
  }
  function raHandleClick(e) {
    if (!raOn) { return; }
    var t = e.target;
    if (!t || t.nodeType !== 1) { return; }
    /* the box's own chrome keeps working while Read Aloud is on */
    if (t.closest && (t.closest(".topbar") || t.closest("#bp-overlay") || t.closest("#ra-stop"))) { return; }
    var picked = raPick(t);
    if (!picked) { return; } /* nothing to say: let the tap do its normal job */
    e.preventDefault();
    e.stopPropagation();
    raSpeak(picked.text, picked.el);
  }
  document.addEventListener("click", raHandleClick, true);

  /* Same-origin framed pages (frame.html wraps Wikipedia, Lessons,
     SculptGL and friends; game pages frame their games): hook the
     same tap handler into the framed document so words in there
     read aloud too. Cross-origin frames (a YouTube player) cannot
     be reached and are skipped. */
  var RA_FRAME_STYLE = ".ra-reading{outline:5px solid #ff8c1a !important;outline-offset:2px;border-radius:8px;}";
  function raHookDoc(doc) {
    if (!doc || doc.__ootbRaHooked) { return; }
    doc.__ootbRaHooked = true;
    try {
      var st = doc.createElement("style");
      st.textContent = RA_FRAME_STYLE;
      (doc.head || doc.documentElement).appendChild(st);
      doc.addEventListener("click", raHandleClick, true);
    } catch (e) {}
    raHookFrames(doc, 1);
  }
  function raHookFrames(doc, depth) {
    if (!doc || depth > 3) { return; }
    var frames = [];
    try { frames = doc.querySelectorAll("iframe"); } catch (e) { return; }
    for (var i = 0; i < frames.length; i++) {
      (function (fr) {
        try { raHookDoc(fr.contentDocument); } catch (e) {}
        fr.addEventListener("load", function () {
          try { raHookDoc(fr.contentDocument); } catch (e) {}
        });
      })(frames[i]);
    }
  }
  raHookFrames(document, 0);
  setTimeout(function () { raHookFrames(document, 0); }, 800);
  setTimeout(function () { raHookFrames(document, 0); }, 2500);

  function raSet(on) {
    raOn = !!on;
    try { sessionStorage.setItem(RA_KEY, raOn ? "1" : "0"); } catch (e) {}
    document.body.classList.toggle("ra-on", raOn);
    raStop.style.display = raOn ? "block" : "none";
    raToggle.textContent = raOn ? "🔊 Read Aloud is ON — tap to turn it off" : "🔊 Turn Read Aloud ON";
    raToggle.classList.toggle("on", raOn);
    if (!raOn) {
      raStopSpeak();
      raStatus.textContent = "Read Aloud is off.";
      return;
    }
    raHookFrames(document, 0);
    if (!synth) {
      raStatus.textContent = "This tablet has no voice for reading aloud yet. A grown-up can turn on text-to-speech in the tablet's Settings, then it will work.";
    } else if (raVoices().length === 0) {
      raStatus.textContent = "Read Aloud is on! Tap any words and the box will read them. If nothing talks, a grown-up can turn on text-to-speech in the tablet's Settings.";
    } else {
      raStatus.textContent = "Read Aloud is on! Tap any words on the page and the box will read them out loud.";
    }
    closeBp();
  }
  raToggle.addEventListener("click", function () { raSet(!raOn); });
  raStop.addEventListener("click", function () { raSet(false); });
  if (synth && synth.addEventListener) {
    synth.addEventListener("voiceschanged", function () {
      if (raOn && raVoices().length > 0) {
        raStatus.textContent = "Read Aloud is on! Tap any words on the page and the box will read them out loud.";
      }
    });
  }
  var raWas = null;
  try { raWas = sessionStorage.getItem(RA_KEY); } catch (e) {}
  if (raWas === "1") { raSet(true); }
})();
