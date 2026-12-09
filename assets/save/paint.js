// My Stuff hook for Paint & Stamps (Sugarizer Paint activity).
// The drawing lives on <canvas id="paint-canvas">; saving stores the
// full-size PNG, and the shelf shows it full-screen.
(function () {
  "use strict";
  function ready() {
    var c = document.getElementById("paint-canvas");
    return c && c.width > 10 && c.height > 10;
  }
  function waitReady(cb) {
    if (ready()) return cb();
    var n = 0;
    var t = setInterval(function () {
      n++;
      if (ready() || n > 100) {
        clearInterval(t);
        if (ready()) cb();
      }
    }, 300);
  }
  waitReady(function () {
    MyStuff.mountSaveButton({
      kind: "painting",
      tool: "paint",
      label: "📦 Save to My Stuff",
      defaultTitle: "My painting",
      capture: function () {
        var c = document.getElementById("paint-canvas");
        if (!c) return Promise.resolve(null);
        return Promise.all([
          MyStuff.canvasBlob(c, "image/png"),
          MyStuff.thumbFromCanvas(c, 480)
        ]).then(function (r) {
          if (!r[0]) return null;
          return {
            thumb: r[1] ? { name: "thumb.png", type: "image/png", blob: r[1] } : null,
            files: [{ name: "painting.png", type: "image/png", blob: r[0] }]
          };
        });
      }
    });
  });
})();
