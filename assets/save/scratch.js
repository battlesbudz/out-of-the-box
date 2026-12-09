// My Stuff hook for Scratch (the Sugarizer build). This build already
// has a bridge: its File menu carries "Save to Sugarizer" / "Load from
// Sugarizer" items. Saving serialises the project with the editor's own
// saveProjectSb3() and drops a data: URL of the .sb3 into
// #myBlocks.value. This hook drives that bridge, stores the .sb3 on the
// shelf, and pulls a costume image out of the .sb3 zip as the thumbnail.
// Reopening (from the shelf) stashes the data URL in localStorage; on
// load here, we feed it back through "Load from Sugarizer".
(function () {
  "use strict";
  var STASH_KEY = "oob-scratch-open";

  function findSpan(text) {
    var spans = document.getElementsByTagName("span");
    for (var i = 0; i < spans.length; i++) {
      if (spans[i].textContent === text) return spans[i];
    }
    return null;
  }

  function openFileMenu() {
    // The menu bar's "File" item: a div whose whole text is "File".
    var divs = document.querySelectorAll("div, li, button");
    for (var i = 0; i < divs.length; i++) {
      var d = divs[i];
      if (d.children.length <= 2 && d.textContent.trim() === "File" &&
          d.offsetParent !== null) {
        d.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
        d.click();
        return true;
      }
    }
    return false;
  }

  function withMenuItem(text, cb) {
    var span = findSpan(text);
    if (span) return cb(span);
    openFileMenu();
    var n = 0;
    var t = setInterval(function () {
      n++;
      span = findSpan(text);
      if (span || n > 30) {
        clearInterval(t);
        cb(span || null);
      }
    }, 200);
  }

  function blocksEl() { return document.getElementById("myBlocks"); }

  /* ------- tiny read-only ZIP reader (for the thumbnail) ------- */
  function unzipEntry(buf, wanted) {
    var dv = new DataView(buf);
    var bytes = new Uint8Array(buf);
    // End of central directory record (search from the end).
    var eocd = -1;
    for (var i = buf.byteLength - 22; i >= 0 && i >= buf.byteLength - 22 - 65536; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) return Promise.reject(new Error("no eocd"));
    var count = dv.getUint16(eocd + 10, true);
    var off = dv.getUint32(eocd + 16, true);
    var entries = {};
    for (var n = 0; n < count; n++) {
      if (dv.getUint32(off, true) !== 0x02014b50) break;
      var method = dv.getUint16(off + 10, true);
      var csize = dv.getUint32(off + 20, true);
      var size = dv.getUint32(off + 24, true);
      var nameLen = dv.getUint16(off + 28, true);
      var extraLen = dv.getUint16(off + 30, true);
      var commentLen = dv.getUint16(off + 32, true);
      var localOff = dv.getUint32(off + 42, true);
      var name = new TextDecoder().decode(bytes.subarray(off + 46, off + 46 + nameLen));
      entries[name] = { method: method, size: size, csize: csize, localOff: localOff };
      off += 46 + nameLen + extraLen + commentLen;
    }
    var e = entries[wanted];
    if (!e) return Promise.resolve(null);
    var lo = e.localOff;
    if (dv.getUint32(lo, true) !== 0x04034b50) return Promise.reject(new Error("bad local"));
    var lnLen = dv.getUint16(lo + 26, true);
    var lxLen = dv.getUint16(lo + 28, true);
    var start = lo + 30 + lnLen + lxLen;
    if (e.method === 0) {
      return Promise.resolve(new Uint8Array(
        bytes.subarray(start, start + e.size)).buffer);
    }
    if (e.method === 8) {
      var stream = new Blob([bytes.subarray(start, start + e.csize)]).stream()
        .pipeThrough(new DecompressionStream("deflate-raw"));
      return new Response(stream).arrayBuffer();
    }
    return Promise.reject(new Error("zip method " + e.method));
  }

  function costumeEntry(cur) {
    if (cur.md5ext) return cur.md5ext;
    if (cur.assetId && cur.dataFormat) return cur.assetId + "." + cur.dataFormat;
    return null;
  }

  function thumbFromSb3(buf) {
    return unzipEntry(buf, "project.json").then(function (jsonBuf) {
      if (!jsonBuf) return null;
      var proj = JSON.parse(new TextDecoder().decode(jsonBuf));
      var targets = proj.targets || [];
      // Prefer a sprite's current costume (the cat!) over the stage's
      // backdrop — the backdrop is usually plain white.
      var ordered = targets.filter(function (t) { return !t.isStage; })
        .concat(targets.filter(function (t) { return t.isStage; }));
      var chain = Promise.resolve(null);
      ordered.forEach(function (t) {
        chain = chain.then(function (found) {
          if (found) return found;
          var costumes = t.costumes || [];
          var cur = costumes[t.currentCostume || 0] || costumes[0];
          if (!cur || !cur.dataFormat ||
              !/^(png|jpg|jpeg|svg)$/i.test(cur.dataFormat)) return null;
          var entry = costumeEntry(cur);
          if (!entry) return null;
          return unzipEntry(buf, entry).then(function (imgBuf) {
            if (!imgBuf) return null;
            var mime = cur.dataFormat.toLowerCase() === "svg"
              ? "image/svg+xml"
              : (cur.dataFormat.toLowerCase() === "png" ? "image/png" : "image/jpeg");
            return new Blob([imgBuf], { type: mime });
          }).catch(function () { return null; });
        });
      });
      return chain;
    }).catch(function () { return null; });
  }

  /* ---------------- save ---------------- */
  function capture() {
    return new Promise(function (resolve) {
      withMenuItem("Save to Sugarizer", function (span) {
        if (!span) return resolve(null);
        var mb = blocksEl();
        if (!mb) return resolve(null);
        mb.value = "";
        span.click();
        var n = 0;
        var t = setInterval(function () {
          n++;
          var v = mb.value || "";
          if (v.indexOf("data:") === 0 || n > 90) {
            clearInterval(t);
            if (v.indexOf("data:") !== 0) return resolve(null);
            var blob = MyStuff.dataURLBlob(v);
            blob.arrayBuffer().then(function (buf) {
              return thumbFromSb3(buf);
            }).then(function (thumbBlob) {
              resolve({
                thumb: thumbBlob
                  ? { name: "thumb." + (thumbBlob.type === "image/svg+xml" ? "svg" : "png"),
                      type: thumbBlob.type, blob: thumbBlob }
                  : null,
                files: [{ name: "project.sb3", type: "application/octet-stream", blob: blob }]
              });
            }).catch(function () {
              resolve({
                thumb: null,
                files: [{ name: "project.sb3", type: "application/octet-stream", blob: blob }]
              });
            });
          }
        }, 250);
      });
    });
  }

  /* ---------------- reopen (stashed by the shelf) ---------------- */
  function maybeReopen() {
    var stash = null;
    try { stash = localStorage.getItem(STASH_KEY); } catch (e) {}
    if (!stash) return;
    var n = 0;
    var t = setInterval(function () {
      n++;
      var mb = blocksEl();
      if ((mb && findSpan("Load from Sugarizer")) || n > 40) {
        // Menu item only exists while the File menu is open; open it.
        withMenuItem("Load from Sugarizer", function (span) {
          clearInterval(t);
          if (!span || !mb) return;
          try { localStorage.removeItem(STASH_KEY); } catch (e) {}
          mb.value = stash;
          span.click();
        });
      }
      if (n > 100) clearInterval(t);
    }, 500);
  }

  function boot() {
    maybeReopen();
    MyStuff.mountSaveButton({
      kind: "scratch-project",
      tool: "scratch",
      label: "📦 Save to My Stuff",
      defaultTitle: "My Scratch project",
      capture: capture
    });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
