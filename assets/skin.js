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

  function sectionEl(title) {
    var s = document.createElement("h3");
    s.textContent = title;
    panel.appendChild(s);
    var box = document.createElement("div");
    panel.appendChild(box);
    return box;
  }
  var booksBox = sectionEl("📚 Books");
  var widgetsBox = sectionEl("🧩 Widgets");
  var petsHead = document.createElement("h3");
  petsHead.textContent = "🐾 Pets";
  panel.appendChild(petsHead);
  var petsP = document.createElement("p");
  petsP.textContent = "No pets found yet. They hide inside the Portal — keep exploring.";
  panel.appendChild(petsP);
  var snipBox = sectionEl("✂️ Snip");
  var snipHelp = document.createElement("p");
  snipHelp.textContent = "Snip a picture of the page you are on right now, and keep it in My Stuff.";
  snipBox.appendChild(snipHelp);
  var snipBtn = document.createElement("button");
  snipBtn.className = "bp-tool-btn";
  snipBtn.type = "button";
  snipBtn.textContent = "✂️ Snip this page";
  snipBox.appendChild(snipBtn);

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

  function openBp() {
    overlay.classList.add("open");
    renderBooks();
    renderWidgets();
  }
  function closeBp() { overlay.classList.remove("open"); }
  bp.addEventListener("click", openBp);
  close.addEventListener("click", closeBp);
  overlay.addEventListener("click", function (e) { if (e.target === overlay) { closeBp(); } });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") { closeBp(); } });

  /* --- Stage 8: what the Backpack carries -------------------------
     Books checked out of the Library (shared store key
     "backpack:books", at most 5), the earnable widgets (key
     "widgets:v1", via assets/widgets.js), and Snip. The store
     helpers below open the same IndexedDB with the identical
     upgrade as MyStuff, so skin.js stays dependency-free. */
  var bpDbP = null;
  function bpIdb() {
    if (bpDbP) { return bpDbP; }
    bpDbP = new Promise(function (resolve, reject) {
      var req = indexedDB.open("out-of-the-box", 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains("items")) {
          var items = db.createObjectStore("items", { keyPath: "id" });
          items.createIndex("by-created", "created");
        }
        if (!db.objectStoreNames.contains("state")) {
          db.createObjectStore("state", { keyPath: "key" });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return bpDbP;
  }
  function bpStateGet(key) {
    return bpIdb().then(function (db) {
      return new Promise(function (resolve) {
        var req = db.transaction("state", "readonly").objectStore("state").get(key);
        req.onsuccess = function () { resolve(req.result ? req.result.value : undefined); };
        req.onerror = function () { resolve(undefined); };
      });
    }).catch(function () { return undefined; });
  }
  function bpStateSet(key, value) {
    return bpIdb().then(function (db) {
      return new Promise(function (resolve) {
        var t = db.transaction("state", "readwrite");
        t.objectStore("state").put({ key: key, value: value });
        t.oncomplete = resolve; t.onerror = resolve;
      });
    }).catch(function () {});
  }
  function bpItemGet(id) {
    return bpIdb().then(function (db) {
      return new Promise(function (resolve) {
        var req = db.transaction("items", "readonly").objectStore("items").get(id);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { resolve(null); };
      });
    }).catch(function () { return null; });
  }
  function loadScript(rel) {
    return new Promise(function (resolve) {
      var s = document.createElement("script");
      s.src = root + rel;
      s.onload = function () { resolve(true); };
      s.onerror = function () { resolve(false); };
      document.head.appendChild(s);
    });
  }

  /* --- Books in the Backpack + the overlay reader ----------------- */
  var BOOKS_KEY = "backpack:books";
  var catalogCache = null;
  function getCatalog() {
    if (!catalogCache) {
      catalogCache = fetch(root + "books/catalog.json")
        .then(function (r) { return r.json(); })
        .then(function (d) { return d.books || []; })
        .catch(function () { return []; });
    }
    return catalogCache;
  }
  function bpNote(text) {
    var p = document.createElement("p");
    p.textContent = text;
    return p;
  }
  function renderBooks() {
    bpStateGet(BOOKS_KEY).then(function (list) {
      var books = Array.isArray(list) ? list : [];
      booksBox.innerHTML = "";
      if (!books.length) {
        booksBox.appendChild(bpNote("No books checked out yet. Books you check out of the Library will ride along here, and you can read them without leaving the page you are on."));
        return;
      }
      booksBox.appendChild(bpNote(books.length + " of 5 books riding along:"));
      books.forEach(function (entry) { booksBox.appendChild(bookRow(entry)); });
      if (books.length >= 5) {
        booksBox.appendChild(bpNote("Your Backpack is full — five books is a full load! Return one to make room."));
      }
    });
  }
  function bookRow(entry) {
    var row = document.createElement("div");
    row.className = "bp-book";
    var cover = document.createElement("span");
    cover.className = "bp-book-cover";
    cover.textContent = "📖";
    row.appendChild(cover);
    var info = document.createElement("div");
    info.className = "bp-book-info";
    var title = document.createElement("span");
    title.className = "bp-book-title";
    title.textContent = "A library book";
    info.appendChild(title);
    var sub = document.createElement("span");
    sub.className = "bp-book-sub";
    info.appendChild(sub);
    row.appendChild(info);
    var read = document.createElement("button");
    read.className = "bp-act";
    read.type = "button";
    read.textContent = "📖 Read";
    read.addEventListener("click", function () {
      openBpReader(entry, title.textContent);
    });
    row.appendChild(read);
    var ret = document.createElement("button");
    ret.className = "bp-act alt";
    ret.type = "button";
    ret.textContent = "↩ Return";
    ret.addEventListener("click", function () { returnBook(entry); });
    row.appendChild(ret);
    if (entry.kind === "mystuff") {
      bpItemGet(entry.id).then(function (item) {
        if (!item) { return; }
        title.textContent = item.title || "My storybook";
        sub.textContent = "Made on this box";
        if (item.thumb && item.thumb.blob) {
          var img = document.createElement("img");
          img.src = URL.createObjectURL(item.thumb.blob);
          img.alt = "";
          cover.textContent = "";
          cover.appendChild(img);
        }
      });
    } else {
      getCatalog().then(function (books) {
        var book = null;
        books.forEach(function (b) { if (b.id === entry.id) { book = b; } });
        if (!book) { return; }
        title.textContent = book.title;
        sub.textContent = book.author || "";
        var img = document.createElement("img");
        img.src = root + book.cover;
        img.alt = "";
        cover.textContent = "";
        cover.appendChild(img);
      });
    }
    return row;
  }
  function returnBook(entry) {
    return bpStateGet(BOOKS_KEY).then(function (list) {
      var books = (Array.isArray(list) ? list : []).filter(function (e) {
        return !(e.kind === entry.kind && e.id === entry.id);
      });
      return bpStateSet(BOOKS_KEY, books);
    }).then(function () { renderBooks(); });
  }

  var readerOverlay = document.createElement("div");
  readerOverlay.id = "bp-reader";
  readerOverlay.setAttribute("role", "dialog");
  readerOverlay.setAttribute("aria-label", "Read a book from your Backpack");
  var readerHead = document.createElement("div");
  readerHead.className = "bpr-head";
  var readerTitle = document.createElement("span");
  readerTitle.className = "bpr-title";
  readerHead.appendChild(readerTitle);
  var readerReturn = document.createElement("button");
  readerReturn.className = "bp-act alt";
  readerReturn.type = "button";
  readerReturn.textContent = "↩ Return book";
  readerHead.appendChild(readerReturn);
  var readerClose = document.createElement("button");
  readerClose.className = "bp-act";
  readerClose.type = "button";
  readerClose.textContent = "✕ Done reading";
  readerHead.appendChild(readerClose);
  readerOverlay.appendChild(readerHead);
  var readerFrame = document.createElement("iframe");
  readerFrame.title = "Book reader";
  readerOverlay.appendChild(readerFrame);
  document.body.appendChild(readerOverlay);
  var openBookRef = null;
  function openBpReader(entry, titleText) {
    openBookRef = entry;
    readerTitle.textContent = titleText || "Your book";
    readerFrame.src = root + "reader.html?" +
      (entry.kind === "mystuff" ? "mystuff=" : "book=") +
      encodeURIComponent(entry.id) + "&embed=1";
    closeBp();
    readerOverlay.classList.add("open");
  }
  function closeBpReader() {
    readerOverlay.classList.remove("open");
    readerFrame.src = "about:blank";
    openBookRef = null;
  }
  readerClose.addEventListener("click", closeBpReader);
  readerReturn.addEventListener("click", function () {
    var entry = openBookRef;
    closeBpReader();
    if (entry) {
      returnBook(entry).then(function () { openBp(); });
    }
  });
  window.OOBBackpackRefresh = function () { renderBooks(); renderWidgets(); };

  /* --- Widgets in the Backpack ------------------------------------- */
  var stage8P = null;
  function ensureStage8() {
    if (window.BoxWidgets && window.RetroComputer && window.Climber) {
      return Promise.resolve(true);
    }
    if (!stage8P) {
      stage8P = Promise.all([
        loadScript("assets/widgets.js"),
        loadScript("assets/retro-computer.js"),
        loadScript("assets/climber.js")
      ]).then(function () {
        return !!(window.BoxWidgets && window.RetroComputer && window.Climber);
      });
    }
    return stage8P;
  }
  function wandWrecked() {
    try { return localStorage.getItem("oob-wand-wreck") === "1"; } catch (e) { return false; }
  }
  function renderWidgets() {
    ensureStage8().then(function (ok) {
      if (!ok || !window.BoxWidgets) {
        widgetsBox.innerHTML = "";
        widgetsBox.appendChild(bpNote("No widgets yet. Widgets you earn while exploring will live here."));
        return;
      }
      return BoxWidgets.getState().then(function (state) {
        widgetsBox.innerHTML = "";
        if (!state.owned.length) {
          widgetsBox.appendChild(bpNote("No widgets yet. Widgets you earn while exploring will live here — up to 4 can ride along."));
          return;
        }
        widgetsBox.appendChild(bpNote("Your earned widgets ride along (up to 4):"));
        state.owned.slice(0, 4).forEach(function (id) {
          widgetsBox.appendChild(widgetRow(id));
        });
      });
    });
  }
  function widgetRow(id) {
    var def = BoxWidgets.DEFS[id];
    var row = document.createElement("div");
    row.className = "bp-book";
    var em = document.createElement("span");
    em.className = "bp-book-cover";
    em.textContent = def.emoji;
    row.appendChild(em);
    var info = document.createElement("div");
    info.className = "bp-book-info";
    var name = document.createElement("span");
    name.className = "bp-book-title";
    name.textContent = def.name;
    info.appendChild(name);
    row.appendChild(info);
    var act = document.createElement("button");
    act.className = "bp-act";
    act.type = "button";
    if (id === "retro-computer") {
      act.textContent = "Open it";
      act.addEventListener("click", openRC);
    } else if (id === "skyhook") {
      act.textContent = window.Climber.isOut() ? "Call him back" : "Let him climb!";
      act.addEventListener("click", function () {
        closeBp();
        if (window.Climber.isOut()) { window.Climber.recall(); }
        else { window.Climber.release(); }
      });
    } else if (id === "magic-wand") {
      act.textContent = wandWrecked() ? "Tidy up!" : "Make a mess!";
      act.addEventListener("click", function () {
        if (window.OOBWandToggle) {
          closeBp();
          window.OOBWandToggle();
        } else {
          try { sessionStorage.setItem("oob-wand-go", "1"); } catch (e) {}
          location.href = root + "index.html";
        }
      });
    }
    row.appendChild(act);
    return row;
  }
  document.addEventListener("oob-climber", function () {
    if (overlay.classList.contains("open")) { renderWidgets(); }
  });
  window.OOBWidgetsRefresh = renderWidgets;

  /* --- the Retro Computer, opened from the Backpack ----------------- */
  var rcOverlay = document.createElement("div");
  rcOverlay.id = "bp-rc";
  rcOverlay.setAttribute("role", "dialog");
  rcOverlay.setAttribute("aria-label", "Retro Computer");
  var rcMount = document.createElement("div");
  rcMount.className = "bprc-mount";
  rcOverlay.appendChild(rcMount);
  var rcClose = document.createElement("button");
  rcClose.className = "bp-close";
  rcClose.type = "button";
  rcClose.textContent = "Close the computer";
  rcOverlay.appendChild(rcClose);
  document.body.appendChild(rcOverlay);
  function openRC() {
    ensureStage8().then(function () {
      if (!window.RetroComputer) { return; }
      closeBp();
      rcOverlay.classList.add("open");
      window.RetroComputer.mount(rcMount, { big: true });
    });
  }
  rcClose.addEventListener("click", function () { rcOverlay.classList.remove("open"); });
  rcOverlay.addEventListener("click", function (e) {
    if (e.target === rcOverlay) { rcOverlay.classList.remove("open"); }
  });

  /* --- Snip ---------------------------------------------------------- */
  var snipNote = document.createElement("div");
  snipNote.id = "snip-note";
  snipNote.style.display = "none";
  document.body.appendChild(snipNote);
  var snipNoteTimer = null;
  function snipNoteShow(text, sticky) {
    snipNote.textContent = text;
    snipNote.style.display = "block";
    if (snipNoteTimer) { clearTimeout(snipNoteTimer); snipNoteTimer = null; }
    if (!sticky) {
      snipNoteTimer = setTimeout(function () { snipNote.style.display = "none"; }, 6000);
    }
  }
  function snipNoteHide() {
    snipNote.style.display = "none";
    if (snipNoteTimer) { clearTimeout(snipNoteTimer); snipNoteTimer = null; }
  }
  var snipLibsP = null;
  function ensureSnipLibs() {
    if (window.html2canvas && window.MyStuff) { return Promise.resolve(true); }
    if (!snipLibsP) {
      var jobs = [];
      if (!window.html2canvas) { jobs.push(loadScript("assets/vendor/html2canvas.min.js")); }
      if (!window.MyStuff) {
        if (!document.querySelector('link[href*="mystuff.css"]')) {
          var link = document.createElement("link");
          link.rel = "stylesheet";
          link.href = root + "assets/mystuff.css";
          document.head.appendChild(link);
        }
        jobs.push(loadScript("assets/mystuff.js"));
      }
      snipLibsP = Promise.all(jobs).then(function () {
        return !!(window.html2canvas && window.MyStuff);
      });
    }
    return snipLibsP;
  }
  function snipIsBlank(canvas) {
    try {
      var s = document.createElement("canvas");
      s.width = 48; s.height = 48;
      var c = s.getContext("2d");
      c.drawImage(canvas, 0, 0, 48, 48);
      var d = c.getImageData(0, 0, 48, 48).data;
      var counts = {}, top = 0, n = 0;
      for (var i = 0; i < d.length; i += 16) {
        var k = (d[i] >> 4) + "," + (d[i + 1] >> 4) + "," + (d[i + 2] >> 4);
        counts[k] = (counts[k] || 0) + 1;
        if (counts[k] > top) { top = counts[k]; }
        n++;
      }
      return n > 0 && top / n > 0.985;
    } catch (e) { return false; }
  }
  snipBtn.addEventListener("click", function () {
    closeBp();
    snipNoteShow("✂️ Snipping this page — hold still…", true);
    ensureSnipLibs().then(function (ok) {
      if (!ok) { throw new Error("snip libs missing"); }
      snipNoteHide();
      return html2canvas(document.body, {
        x: window.scrollX, y: window.scrollY,
        width: window.innerWidth, height: window.innerHeight,
        logging: false
      });
    }).then(function (canvas) {
      if (!canvas) { return; }
      if (snipIsBlank(canvas)) {
        snipNoteShow("📷 Snip couldn't grab this page — some pages hide from the camera. Nothing was saved.");
        return;
      }
      var pageName = (document.title || "this page")
        .replace(/\s*[—|·].*$/, "").trim().slice(0, 42) || "this page";
      MyStuff.promptAndSave({
        kind: "snip", tool: "snip",
        defaultTitle: "Snip of " + pageName,
        capture: function () {
          return Promise.all([
            MyStuff.canvasBlob(canvas, "image/png"),
            MyStuff.thumbFromCanvas(canvas, 480)
          ]).then(function (r) {
            if (!r[0]) { return null; }
            return {
              thumb: r[1] ? { name: "thumb.png", type: "image/png", blob: r[1] } : null,
              files: [{ name: "snip.png", type: "image/png", blob: r[0] }]
            };
          });
        }
      });
    }).catch(function () {
      snipNoteShow("📷 Snip couldn't grab this page. Nothing was saved.");
    });
  });

  renderBooks();
  renderWidgets();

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

  /* --- Pixel Pets (Stage 7) ---------------------------------------
     Pets found hiding in the Portal follow you around the whole
     interface: this renders them perched at the corner of every
     skinned page, fills the My Board pet strip on the home page,
     and keeps the Backpack's Pets section honest. Found state is
     the shared box store, key "portal:pets" — the same IndexedDB
     My Stuff uses; the open below mirrors MyStuff's upgrade exactly,
     so whichever script opens the database first creates the same
     schema. The pet table is duplicated here on purpose: skin.js
     must stay dependency-free on every page. Keep in step with
     assets/portal.js. */
  var OOB_PETS = {
    "bolt": ["🐕", "Bolt the Robot Dog", "portal/robots.html"],
    "petal": ["🐦", "Petal the Storm Petrel", "portal/eye.html"],
    "hoot": ["🦉", "Hoot the Owl", "portal/birds.html"],
    "sparky": ["🐛", "Sparky the Glow Worm", "portal/big-ideas.html"],
    "cave-bat": ["🦇", "the Cave Bat", "portal/below-ground.html"],
    "rocky": ["🐐", "Rocky the Mountain Goat", "portal/wonders.html"],
    "skipper": ["🦗", "Skipper the Grasshopper", "portal/out-to-play.html"],
    "dot": ["🐞", "Dot the Ladybird", "portal/splatter.html"],
    "sandy": ["🦀", "Sandy the Crab", "portal/sand-music.html"],
    "fixit": ["🐒", "Fixit the Monkey", "portal/how-it-works.html"],
    "echo": ["🐬", "Echo the Dolphin", "portal/whale-songs.html"],
    "pearly": ["🦪", "Pearly the Oyster", "portal/sea-plates.html"],
    "pixel": ["🐭", "Pixel the Mouse", "portal/computer.html"]
  };
  function petStoreGet(key) {
    return new Promise(function (resolve) {
      var req;
      try { req = indexedDB.open("out-of-the-box", 1); } catch (e) { resolve(undefined); return; }
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains("items")) {
          var items = db.createObjectStore("items", { keyPath: "id" });
          items.createIndex("by-created", "created");
        }
        if (!db.objectStoreNames.contains("state")) {
          db.createObjectStore("state", { keyPath: "key" });
        }
      };
      req.onsuccess = function () {
        try {
          var get = req.result.transaction("state", "readonly").objectStore("state").get(key);
          get.onsuccess = function () { resolve(get.result ? get.result.value : undefined); };
          get.onerror = function () { resolve(undefined); };
        } catch (e) { resolve(undefined); }
      };
      req.onerror = function () { resolve(undefined); };
    });
  }
  function renderPets() {
    petStoreGet("portal:pets").then(function (found) {
      if (!Array.isArray(found)) { found = []; }
      var known = found.filter(function (id) { return OOB_PETS[id]; });
      var perch = document.getElementById("pet-perch");
      if (!perch) {
        perch = document.createElement("div");
        perch.id = "pet-perch";
        perch.setAttribute("aria-label", "Pets following you");
        document.body.appendChild(perch);
      }
      perch.innerHTML = "";
      known.forEach(function (id) {
        var a = document.createElement("a");
        a.className = "perch-pet";
        a.href = root + "portal/map.html";
        a.title = OOB_PETS[id][1] + " is following you";
        a.textContent = OOB_PETS[id][0];
        perch.appendChild(a);
      });
      perch.classList.toggle("show", known.length > 0);
      var strip = document.getElementById("pet-strip");
      if (strip) {
        strip.innerHTML = "";
        if (known.length) {
          var h = document.createElement("h3");
          h.textContent = "🐾 Pets following you";
          strip.appendChild(h);
          var row = document.createElement("div");
          row.className = "strip-pets";
          known.forEach(function (id) {
            var a = document.createElement("a");
            a.className = "strip-pet";
            a.href = root + OOB_PETS[id][2];
            a.innerHTML = OOB_PETS[id][0] + "<span>" + OOB_PETS[id][1] + "</span>";
            row.appendChild(a);
          });
          strip.appendChild(row);
          strip.classList.add("show");
        } else {
          strip.classList.remove("show");
        }
      }
      try {
        var heads = panel.querySelectorAll("h3");
        for (var i = 0; i < heads.length; i++) {
          if (heads[i].textContent.indexOf("Pets") !== -1 || heads[i].textContent.indexOf("Pets") !== -1) {
            var p = heads[i].nextElementSibling;
            if (p && known.length) {
              p.textContent = "Following you: " + known.map(function (id) {
                return OOB_PETS[id][0] + " " + OOB_PETS[id][1];
              }).join(", ") + ". They perch at the corner of every page.";
            }
            break;
          }
        }
      } catch (e) {}
    });
  }
  window.OOBPetsRefresh = renderPets;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", renderPets);
  } else { renderPets(); }
})();
