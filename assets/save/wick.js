// My Stuff hook for Wick Editor. The editor keeps its live project on a
// React component instance (no global handle), so this hook walks the
// React fiber tree from #root to find the editor instance, then uses
// the engine's own Wick.AutoSave.generateAutosaveData(project) — the
// exact serialisation Wick itself autosaves — as the shelf's data file.
// Reopening (from the shelf) stashes that JSON in localStorage; on load
// here, we rebuild the project with Wick.AutoSave
// .generateProjectFromAutosaveData and hand it to the editor's own
// setupNewProject().
(function () {
  "use strict";
  var STASH_KEY = "oob-wick-open";

  function isEditorInstance(obj) {
    return !!obj && typeof obj === "object" &&
      !!obj.project && typeof obj.setupNewProject === "function" &&
      typeof obj.autoSaveProject === "function";
  }

  function findEditor() {
    var rootEl = document.getElementById("root");
    if (!rootEl) return null;
    var fiberRoot = null;
    if (rootEl._reactRootContainer && rootEl._reactRootContainer._internalRoot) {
      fiberRoot = rootEl._reactRootContainer._internalRoot.current;
    } else {
      var keys = Object.keys(rootEl);
      for (var i = 0; i < keys.length; i++) {
        if (keys[i].indexOf("__reactContainer$") === 0) {
          fiberRoot = rootEl[keys[i]].stateNode.current || rootEl[keys[i]];
          break;
        }
        if (keys[i].indexOf("__reactInternalInstance$") === 0) {
          fiberRoot = rootEl[keys[i]];
          break;
        }
      }
    }
    if (!fiberRoot) return null;
    var seen = new Set();
    var queue = [fiberRoot];
    var guard = 0;
    while (queue.length && guard < 20000) {
      guard++;
      var f = queue.shift();
      if (!f || seen.has(f)) continue;
      seen.add(f);
      if (isEditorInstance(f.stateNode)) return f.stateNode;
      if (f.child) queue.push(f.child);
      if (f.sibling) queue.push(f.sibling);
      if (f.alternate) queue.push(f.alternate);
    }
    return null;
  }

  function waitEditor(cb, tries) {
    var ed = findEditor();
    if (ed) return cb(ed);
    if ((tries || 0) > 100) return cb(null);
    setTimeout(function () { waitEditor(cb, (tries || 0) + 1); }, 500);
  }

  /* Thumbnail, first choice: the editor's own stage canvas — it is
     showing the current frame of the kid's project right now. */
  function thumbFromEditorCanvas() {
    try {
      var canvases = document.querySelectorAll("canvas");
      var best = null;
      for (var i = 0; i < canvases.length; i++) {
        var c = canvases[i];
        if (c.width >= 200 && c.height >= 200 &&
            (!best || c.width * c.height > best.width * best.height)) {
          best = c;
        }
      }
      if (!best) return Promise.resolve(null);
      return MyStuff.thumbFromCanvas(best, 480);
    } catch (e) {
      return Promise.resolve(null);
    }
  }

  /* Thumbnail, second choice: render the project through its own
     engine view onto an SVG, then rasterise. */
  function makeThumb(project) {
    return thumbFromEditorCanvas().then(function (blob) {
      if (blob) return blob;
      return makeThumbViaView(project);
    });
  }

  function makeThumbViaView(project) {
    return new Promise(function (resolve) {
      var holder = null;
      try {
        if (!window.Wick || !Wick.View || !Wick.View.Project) return resolve(null);
        var view = new Wick.View.Project(project);
        holder = document.createElement("div");
        holder.style.cssText =
          "position:fixed;left:-10000px;top:0;width:480px;height:360px;overflow:hidden;";
        document.body.appendChild(holder);
        if (typeof view.setup === "function") view.setup(holder);
        if (typeof view.resize === "function") view.resize();
        if (typeof view.render === "function") view.render();
        var svg = view.canvas;
        if (!svg) throw new Error("no view canvas");
        var xml = new XMLSerializer().serializeToString(svg);
        var url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml" }));
        var img = new Image();
        img.onload = function () {
          try {
            var c = document.createElement("canvas");
            c.width = 480; c.height = 360;
            var ctx = c.getContext("2d");
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, 480, 360);
            ctx.drawImage(img, 0, 0, 480, 360);
            URL.revokeObjectURL(url);
            MyStuff.canvasBlob(c, "image/png").then(function (b) {
              if (holder) holder.remove();
              resolve(b);
            });
          } catch (e) {
            if (holder) holder.remove();
            resolve(null);
          }
        };
        img.onerror = function () {
          URL.revokeObjectURL(url);
          if (holder) holder.remove();
          resolve(null);
        };
        img.src = url;
      } catch (e) {
        if (holder) holder.remove();
        resolve(null);
      }
    });
  }

  function capture() {
    return new Promise(function (resolve) {
      waitEditor(function (ed) {
        if (!ed || !window.Wick || !Wick.AutoSave) return resolve(null);
        var data;
        try {
          data = Wick.AutoSave.generateAutosaveData(ed.project);
        } catch (e) { return resolve(null); }
        if (!data) return resolve(null);
        var json = new Blob([JSON.stringify(data)], { type: "application/json" });
        makeThumb(ed.project).then(function (thumbBlob) {
          resolve({
            thumb: thumbBlob
              ? { name: "thumb.png", type: "image/png", blob: thumbBlob } : null,
            files: [{ name: "project.json", type: "application/json", blob: json }]
          });
        });
      });
    });
  }

  function maybeReopen() {
    var stash = null;
    try { stash = localStorage.getItem(STASH_KEY); } catch (e) {}
    if (!stash) return;
    waitEditor(function (ed) {
      if (!ed || !window.Wick || !Wick.AutoSave) return;
      var data;
      try { data = JSON.parse(stash); } catch (e) { return; }
      try { localStorage.removeItem(STASH_KEY); } catch (e) {}
      Wick.AutoSave.generateProjectFromAutosaveData(data, function (project) {
        if (project) {
          try { ed.setupNewProject(project); } catch (e) {}
        }
      });
    });
  }

  function boot() {
    maybeReopen();
    MyStuff.mountSaveButton({
      kind: "wick-project",
      tool: "wick",
      label: "📦 Save to My Stuff",
      defaultTitle: function () {
        var ed = findEditor();
        return (ed && ed.project && ed.project.name) || "My Wick project";
      },
      capture: capture
    });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
