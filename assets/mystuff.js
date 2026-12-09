// Out of the Box — My Stuff: the shared shelf store (Stage 2).
//
// ONE data shape, designed once, used by the preview now and the Pi later:
//
//   item = {
//     id:      "itm-<time>-<rand>",
//     kind:    "painting" | "pixel-art" | "whiteboard" | "sculpture" |
//              "comic" | "scratch-project" | "wick-project" |
//              "storybook" | "portal-discovery" | ...,
//     tool:    "paint" | "js-paint" | "pixel-art" | "fototoon" |
//              "excalidraw" | "sculptgl" | "scratch" | "wick" | ...,
//     title:   "My cat",
//     created: ISO date string,
//     updated: ISO date string,
//     thumb:   { name: "thumb.png", type: "image/png", blob: Blob } | null,
//     files:   [ { name: "art.png", type: "image/png", blob: Blob }, ... ]
//   }
//
// On the preview (static GitHub Pages) items live in the browser's
// IndexedDB on the device using the box: database "out-of-the-box",
// store "items". On the Pi the same item is a folder per item holding
// manifest.json (this same record, with each blob described as
// { name, type, size }) plus the files themselves — MyStuff.manifestJSON()
// produces exactly that manifest, so the Pi version reads what the
// preview writes. A second store, "state" (key -> JSON value), is the
// shared box state the Portal map (Stage 7), scores (Stage 4) and the
// Backpack (Stage 8) read and write alongside the shelf.
//
// Include on any page:
//   <link rel="stylesheet" href="<prefix>assets/mystuff.css">
//   <script src="<prefix>assets/mystuff.js"></script>
// It works out the box root from its own script address, like skin.js.
(function () {
  "use strict";

  var script = document.currentScript;
  var root = "";
  if (script && script.src) {
    root = script.src.replace(/assets\/mystuff\.js.*$/, "");
  }

  var DB_NAME = "out-of-the-box";
  var DB_VERSION = 1;
  var dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, DB_VERSION);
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
    return dbPromise;
  }

  function tx(storeNames, mode, fn) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction(storeNames, mode);
        var out;
        t.oncomplete = function () { resolve(out); };
        t.onerror = function () { reject(t.error); };
        t.onabort = function () { reject(t.error || new Error("aborted")); };
        out = fn(t);
      });
    });
  }

  function newId() {
    return "itm-" + Date.now().toString(36) + "-" +
      Math.floor(Math.random() * 0xffffff).toString(36);
  }

  /* ---------------- the shelf API ---------------- */

  // add({kind, tool, title, thumb, files}) -> Promise<item>
  function add(partial) {
    var now = new Date().toISOString();
    var item = {
      id: newId(),
      kind: partial.kind || "thing",
      tool: partial.tool || "",
      title: partial.title || "My creation",
      created: partial.created || now,
      updated: now,
      thumb: partial.thumb || null,
      files: partial.files || []
    };
    return tx(["items"], "readwrite", function (t) {
      t.objectStore("items").put(item);
    }).then(function () { return item; });
  }

  function all() {
    return tx(["items"], "readonly", function (t) {
      return new Promise(function (resolve, reject) {
        var req = t.objectStore("items").getAll();
        req.onsuccess = function () {
          var list = req.result || [];
          list.sort(function (a, b) {
            return (b.created || "") < (a.created || "") ? -1 : 1;
          });
          resolve(list);
        };
        req.onerror = function () { reject(req.error); };
      });
    }).then(function (p) { return p; });
  }

  function get(id) {
    return tx(["items"], "readonly", function (t) {
      return new Promise(function (resolve, reject) {
        var req = t.objectStore("items").get(id);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error); };
      });
    }).then(function (p) { return p; });
  }

  function remove(id) {
    return tx(["items"], "readwrite", function (t) {
      t.objectStore("items").delete(id);
    });
  }

  function count() {
    return tx(["items"], "readonly", function (t) {
      return new Promise(function (resolve, reject) {
        var req = t.objectStore("items").count();
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error); };
      });
    }).then(function (p) { return p; });
  }

  /* ------------- shared box state (Stages 4, 7, 8) ------------- */

  function stateGet(key) {
    return tx(["state"], "readonly", function (t) {
      return new Promise(function (resolve, reject) {
        var req = t.objectStore("state").get(key);
        req.onsuccess = function () {
          resolve(req.result ? req.result.value : undefined);
        };
        req.onerror = function () { reject(req.error); };
      });
    }).then(function (p) { return p; });
  }

  function stateSet(key, value) {
    return tx(["state"], "readwrite", function (t) {
      t.objectStore("state").put({ key: key, value: value });
    });
  }

  /* ------------- household high scores (Stage 4) ------------- */
  // One household table for every game, kept in the shared state store
  // under "scores:v1": { "<gameId>": [ {score, label, date}, ... ] },
  // best first, at most 10 entries per game. On the Pi this same record
  // is a scores.json beside the shelf folders — same shape, same caps.

  var SCORES_KEY = "scores:v1";
  var SCORES_PER_GAME = 10;

  function allScores() {
    return stateGet(SCORES_KEY).then(function (v) {
      return (v && typeof v === "object") ? v : {};
    });
  }

  function scoresFor(gameId) {
    return allScores().then(function (map) {
      return Array.isArray(map[gameId]) ? map[gameId] : [];
    });
  }

  // recordScore(gameId, score, label) -> Promise<the game's list>
  function recordScore(gameId, score, label) {
    score = Number(score) || 0;
    return allScores().then(function (map) {
      var list = Array.isArray(map[gameId]) ? map[gameId].slice() : [];
      list.push({
        score: score,
        label: String(label || "").slice(0, 24) || "Somebody",
        date: new Date().toISOString()
      });
      list.sort(function (a, b) { return b.score - a.score; });
      map[gameId] = list.slice(0, SCORES_PER_GAME);
      return stateSet(SCORES_KEY, map).then(function () { return map[gameId]; });
    });
  }

  /* ------------- the Pi shape: manifest.json ------------- */

  function manifestJSON(item) {
    function describe(f) {
      return f ? { name: f.name, type: f.type, size: f.blob ? f.blob.size : 0 } : null;
    }
    return JSON.stringify({
      id: item.id,
      kind: item.kind,
      tool: item.tool,
      title: item.title,
      created: item.created,
      updated: item.updated,
      thumb: describe(item.thumb),
      files: (item.files || []).map(describe)
    }, null, 2);
  }

  /* ------------- canvas helpers ------------- */

  function canvasBlob(canvas, type) {
    return new Promise(function (resolve) {
      if (canvas.toBlob) {
        canvas.toBlob(function (b) { resolve(b); }, type || "image/png");
      } else {
        var url = canvas.toDataURL(type || "image/png");
        resolve(dataURLBlob(url));
      }
    });
  }

  function dataURLBlob(url) {
    var parts = url.split(",");
    var mime = (parts[0].match(/:(.*?);/) || [])[1] || "application/octet-stream";
    var bin = atob(parts[1]);
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  // Scaled-down PNG thumbnail of a canvas (max dimension `max`, white bg
  // so transparent drawings still read on the cream shelf).
  function thumbFromCanvas(canvas, max) {
    max = max || 480;
    var w = canvas.width, h = canvas.height;
    if (!w || !h) return Promise.resolve(null);
    var scale = Math.min(1, max / Math.max(w, h));
    var out = document.createElement("canvas");
    out.width = Math.max(1, Math.round(w * scale));
    out.height = Math.max(1, Math.round(h * scale));
    var ctx = out.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(canvas, 0, 0, out.width, out.height);
    return canvasBlob(out, "image/png");
  }

  function fileText(file) {
    if (file.blob && file.blob.text) return file.blob.text();
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(r.result); };
      r.onerror = function () { reject(r.error); };
      r.readAsText(file.blob);
    });
  }

  function findFile(item, name) {
    var files = item.files || [];
    for (var i = 0; i < files.length; i++) {
      if (files[i].name === name) return files[i];
    }
    return null;
  }

  /* ------------- the Save button + name prompt ------------- */

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // promptAndSave({kind, tool, defaultTitle, capture})
  // capture() -> Promise<{thumb, files} | null>; null means "nothing yet".
  function promptAndSave(opts) {
    return new Promise(function (resolve) {
      var overlay = el("div", "ms-overlay");
      var card = el("div", "ms-card");
      card.appendChild(el("h2", null, "📦 Save to My Stuff"));
      card.appendChild(el("p", "ms-hint", "Give it a name:"));
      var input = el("input", "ms-name");
      input.type = "text";
      input.maxLength = 60;
      input.value = opts.defaultTitle || "My creation";
      card.appendChild(input);
      var row = el("div", "ms-row");
      var cancel = el("button", "ms-btn ms-cancel", "Not now");
      cancel.type = "button";
      var save = el("button", "ms-btn ms-go", "Save it! ✓");
      save.type = "button";
      row.appendChild(cancel);
      row.appendChild(save);
      card.appendChild(row);
      var note = el("p", "ms-hint", "");
      card.appendChild(note);
      overlay.appendChild(card);
      document.body.appendChild(overlay);
      setTimeout(function () { try { input.focus(); input.select(); } catch (e) {} }, 60);

      function close(item) {
        overlay.remove();
        resolve(item);
      }
      cancel.addEventListener("click", function () { close(null); });
      overlay.addEventListener("click", function (e) {
        if (e.target === overlay) close(null);
      });
      save.addEventListener("click", function () {
        save.disabled = true;
        cancel.disabled = true;
        note.textContent = "Saving…";
        Promise.resolve()
          .then(function () { return opts.capture(); })
          .then(function (got) {
            if (!got) {
              note.textContent = "Nothing to save yet — make something first!";
              save.disabled = false;
              cancel.disabled = false;
              return null;
            }
            return add({
              kind: opts.kind,
              tool: opts.tool,
              title: (input.value || "").trim() || opts.defaultTitle || "My creation",
              thumb: got.thumb || null,
              files: got.files || []
            });
          })
          .then(function (item) {
            if (item) {
              toast(item);
              close(item);
            }
          })
          .catch(function (err) {
            note.textContent = "That didn't save. Try again!";
            save.disabled = false;
            cancel.disabled = false;
            if (window.console) console.warn("MyStuff save failed", err);
          });
      });
    });
  }

  function toast(item) {
    var t = el("div", "ms-toast");
    t.appendChild(el("span", null, "Saved to My Stuff! 🎉 "));
    var a = el("a", null, "See your shelf →");
    a.href = root + "mystuff.html";
    t.appendChild(a);
    document.body.appendChild(t);
    setTimeout(function () { t.classList.add("show"); }, 30);
    setTimeout(function () {
      t.classList.remove("show");
      setTimeout(function () { t.remove(); }, 400);
    }, 5000);
  }

  // mountSaveButton({kind, tool, label, defaultTitle, capture})
  // defaultTitle may be a function returning a string.
  function mountSaveButton(opts) {
    var btn = el("button", "ms-save-btn", opts.label || "📦 Save to My Stuff");
    btn.type = "button";
    btn.setAttribute("aria-label", "Save to My Stuff");
    btn.addEventListener("click", function () {
      promptAndSave({
        kind: opts.kind,
        tool: opts.tool,
        defaultTitle: typeof opts.defaultTitle === "function"
          ? opts.defaultTitle() : opts.defaultTitle,
        capture: opts.capture
      });
    });
    document.body.appendChild(btn);
    return btn;
  }

  window.MyStuff = {
    root: root,
    shelfURL: root + "mystuff.html",
    add: add,
    all: all,
    get: get,
    remove: remove,
    count: count,
    stateGet: stateGet,
    stateSet: stateSet,
    allScores: allScores,
    scoresFor: scoresFor,
    recordScore: recordScore,
    manifestJSON: manifestJSON,
    canvasBlob: canvasBlob,
    dataURLBlob: dataURLBlob,
    thumbFromCanvas: thumbFromCanvas,
    fileText: fileText,
    findFile: findFile,
    promptAndSave: promptAndSave,
    mountSaveButton: mountSaveButton,
    toast: toast
  };
})();
