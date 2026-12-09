// Out of the Box — the Skyhook Climber widget (Stage 8).
// Earned by climbing 100 m in the Skyhook game. On the My Board he
// sits in his slot; let him loose and he wanders off to climb the
// page furniture — doors, cards, shelves, the top bar — until
// somebody clicks him, which sends him home to his slot.
//   Climber.release()  — let him loose on this page
//   Climber.recall()   — send him back (same as clicking him)
//   Climber.isOut()    — is he out climbing right now?
// He announces himself with an "oob-climber" CustomEvent on document
// ({out: true/false}) so his Board slot can update its sign.
// Self-styled and dependency-free.
(function () {
  "use strict";

  var FURNITURE = ".topbar-inner, .door, .tile, .widget, .pt-card, " +
    ".book-card, .door-link, .pt-hero, .board-inner, .shelf, " +
    ".game-stage, .lib-tab, .app-card, h1";
  var out = false;
  var node = null;
  var timer = null;
  var styled = false;

  function ensureStyle() {
    if (styled) { return; }
    styled = true;
    var st = document.createElement("style");
    st.textContent =
      "#climber{position:fixed;z-index:1600;width:54px;height:54px;border-radius:50%;" +
      "border:3px solid #1e3f8f;background:#fff8dc;font-size:32px;line-height:1;cursor:pointer;" +
      "display:flex;align-items:center;justify-content:center;padding:0;" +
      "box-shadow:0 4px 12px rgba(16,36,62,.4);transition:left 1.5s ease-in-out,top 1.5s ease-in-out,opacity .4s}" +
      "#climber .cl-badge{position:absolute;right:-6px;bottom:-6px;width:22px;height:22px;border-radius:50%;" +
      "background:#ef5350;color:#fff;border:2px solid #1e3f8f;font-size:12px;font-weight:800;" +
      "display:flex;align-items:center;justify-content:center}";
    document.head.appendChild(st);
  }

  function announce() {
    try {
      document.dispatchEvent(new CustomEvent("oob-climber", { detail: { out: out } }));
    } catch (e) {}
  }

  function pickSpot() {
    var els = [];
    document.querySelectorAll(FURNITURE).forEach(function (n) {
      if (n.id === "climber" || n.closest("#bp-overlay")) { return; }
      var r = n.getBoundingClientRect();
      if (r.width < 40 || r.height < 20) { return; }
      if (r.bottom < 10 || r.top > window.innerHeight - 10) { return; }
      if (r.right < 10 || r.left > window.innerWidth - 10) { return; }
      els.push(r);
    });
    if (!els.length) {
      return { x: Math.random() * (window.innerWidth - 70) + 8,
               y: Math.random() * (window.innerHeight - 70) + 8 };
    }
    var r = els[Math.floor(Math.random() * els.length)];
    // Land on the element's top edge, somewhere along it — he climbs
    // the furniture, he doesn't float in front of it.
    var x = r.left + Math.random() * Math.max(10, r.width - 54);
    var y = r.top - 30;
    x = Math.min(Math.max(4, x), window.innerWidth - 58);
    y = Math.min(Math.max(4, y), window.innerHeight - 58);
    return { x: x, y: y };
  }

  function hop() {
    if (!out || !node) { return; }
    var s = pickSpot();
    node.style.left = s.x + "px";
    node.style.top = s.y + "px";
    timer = setTimeout(hop, 1900 + Math.random() * 1600);
  }

  function release() {
    if (out) { return; }
    ensureStyle();
    out = true;
    node = document.createElement("button");
    node.id = "climber";
    node.type = "button";
    node.setAttribute("aria-label", "The Skyhook Climber is out climbing! Tap him to send him back to his slot");
    node.textContent = "🧗";
    var badge = document.createElement("span");
    badge.className = "cl-badge";
    badge.textContent = "!";
    node.appendChild(badge);
    node.style.left = (window.innerWidth - 66) + "px";
    node.style.top = (window.innerHeight - 130) + "px";
    node.addEventListener("click", function () { recall(); });
    document.body.appendChild(node);
    announce();
    timer = setTimeout(hop, 350);
  }

  function recall() {
    if (!out || !node) { return; }
    out = false;
    if (timer) { clearTimeout(timer); timer = null; }
    var n = node;
    node = null;
    // Home is the corner perch spot; he scampers back and hops off.
    n.style.left = (window.innerWidth - 66) + "px";
    n.style.top = (window.innerHeight - 66) + "px";
    setTimeout(function () {
      n.style.opacity = "0";
      setTimeout(function () { n.remove(); }, 420);
    }, 1500);
    announce();
  }

  window.Climber = {
    release: release,
    recall: recall,
    isOut: function () { return out; }
  };
})();
