// Out of the Box — the Retro Computer widget (Stage 8).
// A working fake-1998 desktop, earned by clicking gift.exe in the
// Portal's Computer Room. It mounts anywhere:
//   RetroComputer.mount(el)            — My Board size
//   RetroComputer.mount(el, {big:1})   — the Backpack's bigger window
// Inside it: a Desktop with four icons, and every one of them works —
//   🏠 Out of the Box — the box itself, running inside the computer
//      (an iframe of the home page, exactly as KidNet runs inside
//      its retro computer)
//   📝 Notepad — type and it stays typed (localStorage)
//   🎨 Sketch Pad — a little drawing canvas with colours
//   ❓ About — what this machine is
// …plus a taskbar with a Start button and a real clock. No dead
// buttons, no internet (very 1998). Self-styled: this file carries
// its own CSS so it works on the Board and in the Backpack alike.
(function () {
  "use strict";

  var script = document.currentScript;
  var root = "";
  if (script && script.src) {
    root = script.src.replace(/assets\/retro-computer\.js.*$/, "");
  }
  var NOTES_KEY = "oob-rc-notes-v1";

  var styled = false;
  function ensureStyle() {
    if (styled) { return; }
    styled = true;
    var st = document.createElement("style");
    st.textContent =
      ".rc-window{border:4px solid #1e3f8f;border-radius:14px;overflow:hidden;background:#00807f;" +
      "font-family:'Baloo 2',ui-rounded,system-ui,sans-serif;color:#10243e;text-align:left;" +
      "box-shadow:0 4px 14px rgba(16,36,62,.35);display:flex;flex-direction:column}" +
      ".rc-title{display:flex;align-items:center;gap:8px;background:linear-gradient(90deg,#1e3f8f,#3f8fd2);" +
      "color:#fff;font-weight:800;font-size:15px;padding:6px 10px}" +
      ".rc-title .rc-clock{margin-left:auto;font-size:13.5px;background:rgba(255,255,255,.18);" +
      "border-radius:8px;padding:1px 8px}" +
      ".rc-screen{position:relative;height:216px;background:#00807f}" +
      ".rc-big .rc-screen{height:min(58vh,470px)}" +
      ".rc-view{position:absolute;inset:0;display:none;flex-direction:column}" +
      ".rc-view.on{display:flex}" +
      ".rc-icons{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;padding:12px 10px;align-content:start}" +
      ".rc-icon{background:none;border:none;cursor:pointer;color:#fff;font:inherit;font-weight:800;" +
      "font-size:12.5px;line-height:1.2;padding:6px 2px;border-radius:10px;text-shadow:0 1px 2px rgba(0,0,0,.45)}" +
      ".rc-icon .rc-emoji{display:block;font-size:34px;line-height:1.15;text-shadow:none}" +
      ".rc-icon:active{background:rgba(255,255,255,.25)}" +
      ".rc-appbar{display:flex;align-items:center;gap:8px;background:#c3c7cb;padding:5px 8px;" +
      "font-weight:800;font-size:14.5px;color:#10243e;border-bottom:2px solid #8a8f94}" +
      ".rc-appbar .rc-back{margin-left:auto}" +
      ".rc-btn{font:inherit;font-weight:800;font-size:13.5px;background:#c3c7cb;color:#10243e;" +
      "border:2px solid #1e3f8f;border-radius:8px;padding:3px 10px;cursor:pointer}" +
      ".rc-btn:active{transform:scale(.96)}" +
      ".rc-body2{flex:1;min-height:0;background:#fff;display:flex;flex-direction:column}" +
      ".rc-body2 iframe{flex:1;width:100%;border:none;display:block;min-height:0}" +
      ".rc-body2 textarea{flex:1;width:100%;border:none;resize:none;padding:10px;font:inherit;" +
      "font-size:16px;color:#10243e;box-sizing:border-box;outline:none}" +
      ".rc-body2 canvas{flex:1;width:100%;touch-action:none;display:block;background:#fff;cursor:crosshair}" +
      ".rc-tools{display:flex;gap:6px;align-items:center;background:#e8e4d8;padding:5px 8px;flex-wrap:wrap}" +
      ".rc-swatch{width:26px;height:26px;border-radius:50%;border:2px solid #1e3f8f;cursor:pointer;padding:0}" +
      ".rc-swatch.on{outline:3px solid #ffb020;outline-offset:1px}" +
      ".rc-about{padding:12px 14px;font-size:15.5px;line-height:1.5;overflow-y:auto}" +
      ".rc-about b{color:#1e3f8f}" +
      ".rc-taskbar{display:flex;align-items:center;gap:8px;background:#c3c7cb;padding:5px 8px;" +
      "border-top:2px solid #8a8f94;font-size:13.5px;font-weight:800;color:#10243e}" +
      ".rc-taskbar .rc-where{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}" +
      ".rc-taskbar .rc-time{margin-left:auto;background:#aeb3b8;border-radius:6px;padding:1px 8px}";
    document.head.appendChild(st);
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text != null) { n.textContent = text; }
    return n;
  }
  function p2(n) { return (n < 10 ? "0" : "") + n; }
  function clockText() {
    var d = new Date();
    var h = d.getHours(), ap = h >= 12 ? "PM" : "AM", h12 = h % 12 || 12;
    return h12 + ":" + p2(d.getMinutes()) + " " + ap;
  }

  function mount(container, opts) {
    ensureStyle();
    opts = opts || {};
    container.innerHTML = "";
    var win = el("div", "rc-window" + (opts.big ? " rc-big" : ""));
    var title = el("div", "rc-title");
    title.appendChild(el("span", null, "💾 Retro Computer — BoxOS 98"));
    var tclock = el("span", "rc-clock", clockText());
    title.appendChild(tclock);
    win.appendChild(title);

    var screen = el("div", "rc-screen");
    win.appendChild(screen);

    var views = {};
    function makeView(name) {
      var v = el("div", "rc-view");
      v.setAttribute("data-view", name);
      screen.appendChild(v);
      views[name] = v;
      return v;
    }
    function show(name) {
      Object.keys(views).forEach(function (k) {
        views[k].classList.toggle("on", k === name);
      });
      where.textContent = name === "desktop" ? "Desktop" :
        { box: "Out of the Box", notepad: "Notepad", sketch: "Sketch Pad", about: "About" }[name];
      if (name === "box") { loadBox(); }
      if (name === "sketch") { sizeSketch(); }
    }

    /* --- desktop -------------------------------------------------- */
    var desk = makeView("desktop");
    var icons = el("div", "rc-icons");
    [["🏠", "Out of the Box", "box"], ["📝", "Notepad", "notepad"],
     ["🎨", "Sketch Pad", "sketch"], ["❓", "About", "about"]].forEach(function (it) {
      var b = el("button", "rc-icon");
      b.type = "button";
      var em = el("span", "rc-emoji", it[0]);
      b.appendChild(em);
      b.appendChild(document.createTextNode(it[1]));
      b.addEventListener("click", function () { show(it[2]); });
      icons.appendChild(b);
    });
    desk.appendChild(icons);
    var hint = el("p", null, "Double-click nothing — one tap opens everything. Very modern, for 1998.");
    hint.style.cssText = "color:#eafffd;font-size:13px;text-align:center;margin:2px 12px;";
    desk.appendChild(hint);

    /* --- an app window shell --------------------------------------- */
    function appView(name, titleText) {
      var v = makeView(name);
      var bar = el("div", "rc-appbar");
      bar.appendChild(el("span", null, titleText));
      var back = el("button", "rc-btn rc-back", "⬅ Desktop");
      back.type = "button";
      back.addEventListener("click", function () { show("desktop"); });
      bar.appendChild(back);
      v.appendChild(bar);
      var body = el("div", "rc-body2");
      v.appendChild(body);
      return body;
    }

    /* --- Out of the Box, inside the computer ------------------------ */
    var boxBody = appView("box", "🏠 Out of the Box");
    var boxFrame = null;
    function loadBox() {
      if (boxFrame) { return; }
      boxFrame = document.createElement("iframe");
      boxFrame.title = "Out of the Box, inside the Retro Computer";
      boxFrame.src = root + "index.html";
      boxBody.appendChild(boxFrame);
    }

    /* --- Notepad ----------------------------------------------------- */
    var noteBody = appView("notepad", "📝 Notepad");
    var ta = document.createElement("textarea");
    ta.setAttribute("aria-label", "Notepad");
    ta.placeholder = "Type something worth keeping…";
    try { ta.value = localStorage.getItem(NOTES_KEY) || ""; } catch (e) {}
    ta.addEventListener("input", function () {
      try { localStorage.setItem(NOTES_KEY, ta.value); } catch (e) {}
    });
    noteBody.appendChild(ta);

    /* --- Sketch Pad --------------------------------------------------- */
    var skBody = appView("sketch", "🎨 Sketch Pad");
    var tools = el("div", "rc-tools");
    var skCanvas = document.createElement("canvas");
    var skCtx = skCanvas.getContext("2d");
    var skColor = "#1e3f8f";
    ["#1e3f8f", "#ef5350", "#58b368", "#f59e1b", "#8e44ad"].forEach(function (c, i) {
      var b = el("button", "rc-swatch" + (i === 0 ? " on" : ""));
      b.type = "button";
      b.style.background = c;
      b.setAttribute("aria-label", "Draw in this colour");
      b.addEventListener("click", function () {
        skColor = c;
        tools.querySelectorAll(".rc-swatch").forEach(function (s) { s.classList.remove("on"); });
        b.classList.add("on");
      });
      tools.appendChild(b);
    });
    var skClear = el("button", "rc-btn", "Clear");
    skClear.type = "button";
    skClear.addEventListener("click", function () {
      skCtx.clearRect(0, 0, skCanvas.width, skCanvas.height);
    });
    tools.appendChild(skClear);
    skBody.appendChild(tools);
    skBody.appendChild(skCanvas);
    var skDrawing = false, skLast = null, skSized = false;
    function sizeSketch() {
      if (skSized) { return; }
      var r = skCanvas.getBoundingClientRect();
      if (!r.width) { return; }
      skSized = true;
      skCanvas.width = Math.max(200, Math.round(r.width));
      skCanvas.height = Math.max(140, Math.round(r.height));
      skCtx.lineWidth = 5; skCtx.lineCap = "round"; skCtx.strokeStyle = skColor;
    }
    function skPos(e) {
      var r = skCanvas.getBoundingClientRect();
      return { x: (e.clientX - r.left) * (skCanvas.width / r.width),
               y: (e.clientY - r.top) * (skCanvas.height / r.height) };
    }
    skCanvas.addEventListener("pointerdown", function (e) {
      sizeSketch();
      skDrawing = true; skLast = skPos(e);
      try { skCanvas.setPointerCapture(e.pointerId); } catch (err) {}
    });
    skCanvas.addEventListener("pointermove", function (e) {
      if (!skDrawing) { return; }
      var p = skPos(e);
      skCtx.strokeStyle = skColor;
      skCtx.beginPath(); skCtx.moveTo(skLast.x, skLast.y); skCtx.lineTo(p.x, p.y); skCtx.stroke();
      skLast = p;
    });
    ["pointerup", "pointercancel"].forEach(function (ev) {
      skCanvas.addEventListener(ev, function () { skDrawing = false; });
    });

    /* --- About --------------------------------------------------------- */
    var abBody = appView("about", "❓ About this computer");
    var ab = el("div", "rc-about");
    ab.innerHTML = "<p><b>BoxOS 98</b>, running on the Retro Computer — a prize " +
      "for explorers, unwrapped from <b>gift.exe</b> in the Portal's Computer Room.</p>" +
      "<p>It has no internet, no accounts and no updates, and it never will. " +
      "Just like the box it lives in. Some computers have all the luck.</p>" +
      "<p>Try the <b>Out of the Box</b> icon: the whole box, running inside " +
      "this computer, inside the box. Computers all the way down.</p>";
    abBody.appendChild(ab);

    /* --- taskbar -------------------------------------------------------- */
    var bar = el("div", "rc-taskbar");
    var start = el("button", "rc-btn", "🪟 Start");
    start.type = "button";
    start.addEventListener("click", function () { show("desktop"); });
    bar.appendChild(start);
    var where = el("span", "rc-where", "Desktop");
    bar.appendChild(where);
    var ttime = el("span", "rc-time", clockText());
    bar.appendChild(ttime);
    win.appendChild(bar);

    container.appendChild(win);
    show("desktop");
    var timer = setInterval(function () {
      if (!document.contains(win)) { clearInterval(timer); return; }
      var t = clockText();
      tclock.textContent = t; ttime.textContent = t;
    }, 5000);
    return win;
  }

  window.RetroComputer = { root: root, mount: mount };
})();
