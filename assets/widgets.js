// Out of the Box — earnable widgets (Stage 8).
// Three widgets are earned by exploring, as in KidNet:
//   retro-computer — click gift.exe in the Portal's Computer Room
//   skyhook        — climb 100 m in the Skyhook game (Player One)
//   magic-wand     — find the sparkly thing in the Planetarium
// Ownership lives in the shared box store (the same IndexedDB "state"
// store My Stuff uses), key "widgets:v1": { owned: [ids...] } — one
// record for the whole box, no profiles. Placement and arrangement
// ride the My Board order from Stage 1 (see index.html), gated on
// ownership: an earnable widget joins the Board only once it is owned.
//
// Include after assets/mystuff.js where that is already loaded; this
// file also works stand-alone (it opens the same database with the
// identical upgrade, like assets/portal.js does).
(function () {
  "use strict";

  var script = document.currentScript;
  var root = "";
  if (script && script.src) {
    root = script.src.replace(/assets\/widgets\.js.*$/, "");
  }

  var DEFS = {
    "retro-computer": {
      id: "retro-computer", emoji: "💾", name: "Retro Computer",
      line: "A whole fake-1998 computer for your Board — and the box itself runs inside it!",
      home: "portal/computer.html"
    },
    "skyhook": {
      id: "skyhook", emoji: "🧗", name: "Skyhook Climber",
      line: "You climbed 100 metres! Now the little climber lives on your Board — and wanders off to climb the furniture.",
      home: "game.html?game=skyhook"
    },
    "magic-wand": {
      id: "magic-wand", emoji: "🪄", name: "Magic Wand",
      line: "Wave it on the home page and everything goes gloriously wonky — wave it again to tidy up.",
      home: "museum/planetarium.html"
    }
  };
  var ORDER = ["retro-computer", "skyhook", "magic-wand"];
  var KEY = "widgets:v1";

  /* --- the shared store: prefer MyStuff, fall back to the same
     IndexedDB schema (identical upgrade) -------------------------- */
  function storeGet(key) {
    if (window.MyStuff && MyStuff.stateGet) { return MyStuff.stateGet(key); }
    return idb().then(function (db) {
      return new Promise(function (resolve) {
        var req = db.transaction("state", "readonly").objectStore("state").get(key);
        req.onsuccess = function () { resolve(req.result ? req.result.value : undefined); };
        req.onerror = function () { resolve(undefined); };
      });
    }).catch(function () { return undefined; });
  }
  function storeSet(key, value) {
    if (window.MyStuff && MyStuff.stateSet) { return MyStuff.stateSet(key, value); }
    return idb().then(function (db) {
      return new Promise(function (resolve) {
        var t = db.transaction("state", "readwrite");
        t.objectStore("state").put({ key: key, value: value });
        t.oncomplete = resolve; t.onerror = resolve;
      });
    }).catch(function () {});
  }
  var dbP = null;
  function idb() {
    if (dbP) { return dbP; }
    dbP = new Promise(function (resolve, reject) {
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
    return dbP;
  }

  function getState() {
    return storeGet(KEY).then(function (v) {
      var owned = (v && Array.isArray(v.owned)) ? v.owned.slice() : [];
      owned = owned.filter(function (id) { return DEFS[id]; });
      return { owned: owned };
    });
  }
  function isOwned(id) {
    return getState().then(function (s) { return s.owned.indexOf(id) !== -1; });
  }

  /* --- the celebration + toast (self-styled: this file must work on
     pages that carry none of the box's stylesheets) ---------------- */
  var styled = false;
  function ensureStyle() {
    if (styled) { return; }
    styled = true;
    var st = document.createElement("style");
    st.textContent =
      "#wdg-party{position:fixed;inset:0;z-index:3200;display:none;align-items:center;justify-content:center;" +
      "background:rgba(16,28,56,.72);padding:18px;font-family:'Baloo 2',ui-rounded,system-ui,sans-serif}" +
      "#wdg-party.open{display:flex}" +
      "#wdg-party .wp-card{background:#fdf1d7;border:5px solid #1e3f8f;border-radius:26px;max-width:420px;" +
      "width:100%;text-align:center;padding:22px 18px 18px;color:#2b2118}" +
      "#wdg-party .wp-emoji{font-size:92px;line-height:1.05;display:block}" +
      "#wdg-party h2{margin:8px 0 4px;font-size:26px;color:#b8860b;font-weight:800}" +
      "#wdg-party p{font-size:17.5px;line-height:1.45;margin:6px 0;color:#5a4a1f}" +
      "#wdg-party button{border:4px solid #1e3f8f;border-radius:18px;background:#58b368;color:#fff;" +
      "font:inherit;font-weight:800;font-size:18px;padding:12px 18px;cursor:pointer;margin-top:10px}" +
      "#wdg-toast{position:fixed;left:50%;bottom:22px;transform:translateX(-50%) translateY(90px);z-index:3200;" +
      "background:#fff;border:4px solid #1e3f8f;border-radius:999px;padding:10px 18px;font-weight:800;" +
      "font-size:16px;transition:transform .3s ease;max-width:92vw;text-align:center;color:#2b2118;" +
      "font-family:'Baloo 2',ui-rounded,system-ui,sans-serif}" +
      "#wdg-toast.show{transform:translateX(-50%) translateY(0)}";
    document.head.appendChild(st);
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text != null) { n.textContent = text; }
    return n;
  }
  function toast(msg) {
    ensureStyle();
    var t = document.getElementById("wdg-toast");
    if (!t) { t = el("div"); t.id = "wdg-toast"; document.body.appendChild(t); }
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove("show"); }, 3400);
  }
  function celebrate(def) {
    ensureStyle();
    var party = document.getElementById("wdg-party");
    if (!party) {
      party = el("div"); party.id = "wdg-party";
      party.setAttribute("role", "dialog");
      var card = el("div", "wp-card");
      card.appendChild(el("span", "wp-emoji"));
      card.appendChild(el("h2"));
      card.appendChild(el("p", "wp-line"));
      var btn = el("button", null, "See it on my Board →");
      btn.type = "button";
      btn.addEventListener("click", function () {
        party.classList.remove("open");
        location.href = root + "index.html";
      });
      card.appendChild(btn);
      var keep = el("button", null, "Keep exploring");
      keep.type = "button";
      keep.style.background = "#fff";
      keep.style.color = "#2b2118";
      keep.style.marginLeft = "8px";
      keep.addEventListener("click", function () { party.classList.remove("open"); });
      card.appendChild(keep);
      party.appendChild(card);
      party.addEventListener("click", function (e) {
        if (e.target === party) { party.classList.remove("open"); }
      });
      document.body.appendChild(party);
    }
    party.querySelector(".wp-emoji").textContent = def.emoji;
    party.querySelector("h2").textContent =
      "YOU EARNED THE " + def.name.toUpperCase() + "!";
    party.querySelector(".wp-line").textContent = def.line +
      " It is waiting on your My Board — and it rides in your Backpack.";
    party.classList.add("open");
  }

  // unlock(id) -> Promise<true if newly earned, false if already owned>
  function unlock(id) {
    var def = DEFS[id];
    if (!def) { return Promise.resolve(false); }
    return getState().then(function (s) {
      if (s.owned.indexOf(id) !== -1) {
        toast(def.emoji + " You already earned the " + def.name +
              " — it is on your Board!");
        return false;
      }
      s.owned.push(id);
      return storeSet(KEY, s).then(function () {
        celebrate(def);
        if (window.OOBWidgetsRefresh) { window.OOBWidgetsRefresh(); }
        return true;
      });
    });
  }

  window.BoxWidgets = {
    root: root,
    DEFS: DEFS,
    ORDER: ORDER,
    KEY: KEY,
    getState: getState,
    isOwned: isOwned,
    unlock: unlock,
    toast: toast,
    celebrate: celebrate
  };
})();
