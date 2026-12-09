// My Stuff hook for Fototoon (Sugarizer). The activity's own
// "Save as image" render (toonModel.saveAsImage) draws every box of the
// comic onto one strip canvas; the activity is patched to stash that
// canvas as toonModel.lastExportCanvas and to expose window.toonModel.
// We save the strip PNG plus the comic's own data JSON (toonModel
// .getData()), so the Pi version can reopen the comic for editing.
(function () {
  "use strict";
  function waitReady(cb) {
    if (window.toonModel) return cb();
    var n = 0;
    var t = setInterval(function () {
      n++;
      if (window.toonModel || n > 120) {
        clearInterval(t);
        if (window.toonModel) cb();
      }
    }, 300);
  }
  waitReady(function () {
    MyStuff.mountSaveButton({
      kind: "comic",
      tool: "fototoon",
      label: "📦 Save to My Stuff",
      defaultTitle: "My comic",
      capture: function () {
        var model = window.toonModel;
        if (!model) return Promise.resolve(null);
        var before = model.lastExportCanvas || null;
        try { model.saveAsImage("2"); } catch (e) { return Promise.resolve(null); }
        return new Promise(function (resolve) {
          var n = 0;
          var t = setInterval(function () {
            n++;
            var c = model.lastExportCanvas;
            if ((c && c !== before) || n > 80) {
              clearInterval(t);
              if (!c) return resolve(null);
              Promise.all([
                MyStuff.canvasBlob(c, "image/png"),
                MyStuff.thumbFromCanvas(c, 480)
              ]).then(function (r) {
                if (!r[0]) return resolve(null);
                var files = [{ name: "comic.png", type: "image/png", blob: r[0] }];
                try {
                  var data = model.getData();
                  if (data) {
                    files.push({
                      name: "comic.json",
                      type: "application/json",
                      blob: new Blob([JSON.stringify(data)], { type: "application/json" })
                    });
                  }
                } catch (e) { /* the PNG alone still counts */ }
                resolve({
                  thumb: r[1] ? { name: "thumb.png", type: "image/png", blob: r[1] } : null,
                  files: files
                });
              }).catch(function () { resolve(null); });
            }
          }, 250);
        });
      }
    });
  });
})();
