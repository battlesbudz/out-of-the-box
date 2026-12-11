// Out of the Box — More Games shelf.
// Sophia taps Add: the game's files are copied from the box itself into
// IndexedDB (permanent library, same pattern as added ROMs), the tile
// flips to Play + Remove, and the game plays offline. On https the
// service worker serves the stored copy; on the Pi (http) Play opens
// the vendored local copy, which is already on the box.
(function () {
  "use strict";
  var GAMES = [
    { slug: "bubbo-bubbo", name: "Bubbo Bubbo", icon: "🫧", color: "#d6f0fc",
      sub: "Aim the cannon, pop the bubbles!" },
    { slug: "puzzling-potions", name: "Puzzling Potions", icon: "🧪", color: "#e7dcfb",
      sub: "Swipe the bottles to match three" },
    { slug: "match3", name: "Rainbow Match", icon: "🦄", color: "#ffe3f1",
      sub: "Swap the pictures, make a row" },
    { slug: "water-sort", name: "Water Sort", icon: "🧴", color: "#d9f0dc",
      sub: "Pour the colours until they match" },
    { slug: "color-me", name: "Colouring Pages", icon: "🖍️", color: "#fdeecb",
      sub: "Tap a part of the picture to colour it" },
    { slug: "sandspiel", name: "Sand and Water", icon: "🏖️", color: "#fff3b0",
      sub: "Paint with sand, water and plants" },
    { slug: "little-explorer", name: "Little Explorer", icon: "🌈", color: "#ffe9d6",
      sub: "Touch everything — it all does something" },
    { slug: "water-pipe", name: "Water Pipes", icon: "🚰", color: "#d6eafc",
      sub: "Turn the pipes so the water flows" }
  ];
  var DB = "out-of-the-box-more-games", STORE = "files", META = "games";
  var manifest = null, added = {};

  function status(msg) { document.getElementById("mg-status").textContent = msg || ""; }
  function fmtSize(n) {
    if (!n) return "";
    return n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
  }
  function openDb() {
    return new Promise(function (res, rej) {
      var r = indexedDB.open(DB, 1);
      r.onupgradeneeded = function () {
        r.result.createObjectStore(STORE);
        r.result.createObjectStore(META);
      };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function tx(db, store, mode, fn) {
    return new Promise(function (res, rej) {
      var t = db.transaction(store, mode), out;
      fn(t.objectStore(store), function (v) { out = v; });
      t.oncomplete = function () { res(out); };
      t.onerror = function () { rej(t.error); };
    });
  }
  function loadAdded(db) {
    return tx(db, META, "readonly", function (s, done) {
      var r = s.getAllKeys();
      r.onsuccess = function () {
        r.result.forEach(function (k) { added[k] = true; });
        done();
      };
    });
  }
  function playUrl(slug) {
    // Stored-copy route when the service worker controls the page
    // (https preview); direct vendored path on the Pi.
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      return "more-games-play/" + slug + "/index.html";
    }
    return "games/" + slug + "/index.html";
  }
  function render() {
    var grid = document.getElementById("mg-grid");
    grid.innerHTML = "";
    GAMES.forEach(function (g) {
      var tile = document.createElement("div");
      tile.className = "mg-tile";
      tile.style.background = g.color;
      tile.dataset.slug = g.slug;
      var size = manifest && manifest[g.slug] ? manifest[g.slug].bytes : 0;
      var html = '<span class="mg-icon">' + g.icon + "</span>" +
        '<span class="mg-name">' + g.name + "</span>" +
        '<span class="mg-sub">' + g.sub + "</span>" +
        '<span class="mg-size">' + fmtSize(size) + "</span>";
      if (added[g.slug]) {
        html += '<span class="mg-added">✓ In your library</span>' +
          '<a class="mg-btn mg-play" href="' + playUrl(g.slug) + '">▶ Play</a>' +
          '<button class="mg-remove" type="button">Remove</button>';
      } else {
        html += '<button class="mg-btn mg-add" type="button">➕ Add</button>';
      }
      tile.innerHTML = html;
      var addBtn = tile.querySelector(".mg-add");
      if (addBtn) addBtn.addEventListener("click", function () { addGame(g, addBtn); });
      var rmBtn = tile.querySelector(".mg-remove");
      if (rmBtn) rmBtn.addEventListener("click", function () { removeGame(g); });
      grid.appendChild(tile);
    });
  }
  function addGame(g, btn) {
    if (!manifest || !manifest[g.slug]) { status("Hmm, that game is not ready yet."); return; }
    btn.disabled = true;
    btn.textContent = "Adding…";
    var files = manifest[g.slug].files, done = 0;
    openDb().then(function (db) {
      var chain = Promise.resolve();
      files.forEach(function (f) {
        chain = chain.then(function () {
          return fetch("games/" + g.slug + "/" + f).then(function (r) {
            if (!r.ok) throw new Error(f + " " + r.status);
            return r.blob();
          }).then(function (blob) {
            return tx(db, STORE, "readwrite", function (s) { s.put(blob, g.slug + "/" + f); });
          }).then(function () {
            done++;
            btn.textContent = "Adding… " + done + "/" + files.length;
          });
        });
      });
      return chain.then(function () {
        return tx(db, META, "readwrite", function (s) {
          s.put({ slug: g.slug, addedAt: Date.now(), files: files.length }, g.slug);
        });
      });
    }).then(function () {
      added[g.slug] = true;
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
      status(g.name + " is in your library! Tap Play 🎉");
      render();
    }).catch(function (e) {
      status("That did not work (" + e.message + "). Try again?");
      btn.disabled = false;
      btn.textContent = "➕ Add";
    });
  }
  function removeGame(g) {
    openDb().then(function (db) {
      var files = (manifest && manifest[g.slug] && manifest[g.slug].files) || [];
      return tx(db, STORE, "readwrite", function (s) {
        files.forEach(function (f) { s.delete(g.slug + "/" + f); });
      }).then(function () {
        return tx(db, META, "readwrite", function (s) { s.delete(g.slug); });
      });
    }).then(function () {
      delete added[g.slug];
      status(g.name + " removed. You can add it again any time.");
      render();
    });
  }
  if ("serviceWorker" in navigator && location.protocol === "https:") {
    navigator.serviceWorker.register("more-games-sw.js").then(function () {
      if (navigator.serviceWorker.controller) render();
      else navigator.serviceWorker.addEventListener("controllerchange", render);
    }).catch(function () { /* direct path still works */ });
  }
  render();
  fetch("assets/more-games-manifest.json").then(function (r) { return r.json(); })
    .then(function (m) { manifest = m; render(); })
    .catch(function () { status("The game list did not load."); });
  openDb().then(loadAdded).then(render).catch(function () {});
})();
