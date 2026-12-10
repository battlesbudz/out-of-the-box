// Out of the Box — the Skyhook Climber widget (Stage 8, fixed).
// Earned by climbing 100 m in the Skyhook game. On the My Board he
// sits in his slot as a little drawn climber (the same fellow as in
// the game — not an emoji in a badge). Let him loose and he climbs
// the page furniture — along the top edges of the doors, cards,
// shelves and the top bar — until somebody clicks him, which sends
// him home to his slot.
//   Climber.release()  — let him loose on this page
//   Climber.recall()   — send him back (same as clicking him)
//   Climber.isOut()    — is he out climbing right now?
//   Climber.figure(px) — the drawn climber as an SVG string (his slot
//                        face uses this too)
// He announces himself with an "oob-climber" CustomEvent on document
// ({out: true/false}) so his Board slot can update its sign.
//
// Anchoring: he is positioned ABSOLUTELY in document coordinates and
// his spots are computed in document coordinates, so he rides the
// page content when it scrolls — no fixed-position drift, no
// slingshot. (The first version used position:fixed + viewport
// rects, which is exactly why he slingshotted around on scroll.)
// Self-styled and dependency-free.
(function () {
  "use strict";

  var FURNITURE = ".topbar-inner, .door, .tile, .widget, .pt-card, " +
    ".book-card, .door-link, .pt-hero, .board-inner, .shelf, " +
    ".game-stage, .lib-tab, .app-card, h1";
  var FW = 52, FH = 60;      // figure box, px
  var out = false;
  var moving = false;
  var node = null;
  var timer = null;
  var styled = false;

  /* The little climber, drawn — helmet, face, red body, arms up
     gripping, legs bent. Limbs carry classes so the stylesheet can
     work them while he climbs. */
  function figure(px) {
    var s = px || 52;
    return '<svg class="climber-fig" width="' + s + '" height="' + Math.round(s * FH / FW) +
      '" viewBox="0 0 52 60" aria-hidden="true" focusable="false">' +
      '<line class="cl-leg-l" x1="24" y1="36" x2="16" y2="52" stroke="#37474f" stroke-width="5.5" stroke-linecap="round"/>' +
      '<line class="cl-leg-r" x1="28" y1="36" x2="36" y2="52" stroke="#37474f" stroke-width="5.5" stroke-linecap="round"/>' +
      '<line x1="26" y1="20" x2="26" y2="37" stroke="#ef5350" stroke-width="7" stroke-linecap="round"/>' +
      '<line class="cl-arm-l" x1="25" y1="23" x2="13" y2="9" stroke="#f2b183" stroke-width="4.5" stroke-linecap="round"/>' +
      '<line class="cl-arm-r" x1="27" y1="23" x2="39" y2="9" stroke="#f2b183" stroke-width="4.5" stroke-linecap="round"/>' +
      '<circle cx="26" cy="13" r="7" fill="#f2b183"/>' +
      '<path d="M18.6 12.4 A7.4 7.4 0 0 1 33.4 12.4 Z" fill="#f59e1b"/>' +
      '<rect x="17.6" y="11.6" width="16.8" height="3" rx="1.5" fill="#f59e1b"/>' +
      '<circle cx="23.4" cy="13.6" r="1" fill="#263238"/>' +
      '<circle cx="28.6" cy="13.6" r="1" fill="#263238"/>' +
      '</svg>';
  }

  function ensureStyle() {
    if (styled) { return; }
    styled = true;
    var st = document.createElement("style");
    st.textContent =
      "#climber{position:absolute;z-index:1600;width:" + FW + "px;height:" + FH + "px;" +
      "background:transparent;border:none;padding:0;margin:0;cursor:pointer;" +
      "filter:drop-shadow(0 3px 3px rgba(16,36,62,.35));-webkit-tap-highlight-color:transparent}" +
      "#climber:focus-visible{outline:3px solid #1e3f8f;outline-offset:2px;border-radius:10px}" +
      ".climber-fig{display:block;overflow:visible}" +
      ".climber-fig .cl-arm-l,.climber-fig .cl-arm-r,.climber-fig .cl-leg-l,.climber-fig .cl-leg-r{" +
      "transform-box:fill-box}" +
      ".climber-fig .cl-arm-l{transform-origin:100% 100%;animation:cl-reach 1.15s ease-in-out infinite alternate}" +
      ".climber-fig .cl-arm-r{transform-origin:0% 100%;animation:cl-reach 1.15s ease-in-out infinite alternate-reverse}" +
      ".climber-fig .cl-leg-l{transform-origin:100% 0%;animation:cl-step 1.15s ease-in-out infinite alternate-reverse}" +
      ".climber-fig .cl-leg-r{transform-origin:0% 0%;animation:cl-step 1.15s ease-in-out infinite alternate}" +
      "#climber.climbing .climber-fig .cl-arm-l,#climber.climbing .climber-fig .cl-arm-r{animation-duration:.34s}" +
      "#climber.climbing .climber-fig .cl-leg-l,#climber.climbing .climber-fig .cl-leg-r{animation-duration:.34s}" +
      "@keyframes cl-reach{from{transform:rotate(-13deg)}to{transform:rotate(15deg)}}" +
      "@keyframes cl-step{from{transform:rotate(10deg)}to{transform:rotate(-12deg)}}";
    document.head.appendChild(st);
  }

  function announce() {
    try {
      document.dispatchEvent(new CustomEvent("oob-climber", { detail: { out: out } }));
    } catch (e) {}
  }

  function docRect(el) {
    var r = el.getBoundingClientRect();
    return {
      left: r.left + window.scrollX, top: r.top + window.scrollY,
      right: r.right + window.scrollX, bottom: r.bottom + window.scrollY,
      width: r.width, height: r.height
    };
  }

  function furniture() {
    var els = [];
    document.querySelectorAll(FURNITURE).forEach(function (n) {
      if (n.id === "climber" || n.closest("#bp-overlay")) { return; }
      var r = n.getBoundingClientRect();
      if (r.width < 50 || r.height < 16) { return; }
      els.push(docRect(n));
    });
    return els;
  }

  // his feet (bottom-centre of the figure box) in document coords
  function feet() {
    if (!node) { return { x: 0, y: 0 }; }
    return { x: parseFloat(node.style.left || 0) + FW / 2, y: parseFloat(node.style.top || 0) + FH };
  }
  function place(fx, fy) {
    node.style.left = (fx - FW / 2) + "px";
    node.style.top = (fy - FH) + "px";
  }

  function slotSpot() {
    var slot = document.querySelector('[data-widget="skyhook"]');
    if (slot) {
      var r = docRect(slot);
      return { x: r.left + r.width / 2, y: r.top + 6 };
    }
    var bar = document.querySelector(".topbar-inner");
    if (bar) {
      var b = docRect(bar);
      return { x: b.right - 40, y: b.top + 4 };
    }
    return { x: window.scrollX + window.innerWidth - 60, y: window.scrollY + 90 };
  }

  function pickSpot() {
    var els = furniture();
    var f = feet();
    var near = [], all = [];
    els.forEach(function (r) {
      var n = Math.max(2, Math.floor(r.width / 46));
      for (var k = 0; k <= n; k++) {
        var x = r.left + 12 + (r.width - 24) * (n ? k / n : 0.5);
        var p = { x: x, y: r.top + 3 };
        all.push(p);
        var d = Math.abs(p.x - f.x) + Math.abs(p.y - f.y);
        if (d > 55 && d < 460) { near.push(p); }
      }
    });
    var pool = near.length ? near : all;
    if (!pool.length) {
      return { x: window.scrollX + 60 + Math.random() * Math.max(40, window.innerWidth - 120),
               y: window.scrollY + 120 };
    }
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function travelTo(target, done) {
    if (!node) { return; }
    var f = feet();
    var dist = Math.sqrt(Math.pow(target.x - f.x, 2) + Math.pow(target.y - f.y, 2));
    var secs = Math.min(4.2, Math.max(0.6, dist / 62));
    moving = true;
    node.classList.add("climbing");
    node.style.transition = "left " + secs + "s linear, top " + secs + "s linear, opacity .35s";
    place(target.x, target.y);
    timer = setTimeout(function () {
      moving = false;
      if (node) { node.classList.remove("climbing"); }
      if (done) { done(); }
    }, secs * 1000 + 40);
  }

  function wander() {
    if (!out || !node) { return; }
    travelTo(pickSpot(), function () {
      if (!out) { return; }
      timer = setTimeout(wander, 1300 + Math.random() * 1700);
    });
  }

  function release() {
    if (out) { return; }
    ensureStyle();
    if (node) { node.remove(); node = null; } // a previous him still travelling home
    out = true;
    node = document.createElement("button");
    node.id = "climber";
    node.type = "button";
    node.setAttribute("aria-label", "The Skyhook Climber is out climbing! Tap him to send him back to his slot");
    node.innerHTML = figure(FW);
    var s = slotSpot();
    node.style.transition = "none";
    place(s.x, s.y);
    node.addEventListener("click", function () { recall(); });
    document.body.appendChild(node);
    announce();
    timer = setTimeout(wander, 900);
  }

  function recall() {
    if (!out || !node) { return; }
    out = false;
    if (timer) { clearTimeout(timer); timer = null; }
    var n = node;
    var s = slotSpot();
    travelTo(s, function () {
      n.style.opacity = "0";
      setTimeout(function () {
        n.remove();
        if (node === n) { node = null; }
      }, 380);
    });
    announce();
  }

  window.Climber = {
    release: release,
    recall: recall,
    isOut: function () { return out; },
    figure: figure,
    debug: function () {
      if (!node) { return { out: out, moving: moving, x: null, y: null }; }
      var f = feet();
      return { out: out, moving: moving, x: f.x, y: f.y };
    }
  };
})();
