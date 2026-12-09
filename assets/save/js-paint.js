// My Stuff hook for JS Paint. JS Paint exposes its main canvas as
// window.$canvas (a jQuery wrapper); saving stores the full-size PNG,
// and the shelf shows it full-screen.
(function () {
  "use strict";
  function canvas() {
    if (window.$canvas && window.$canvas[0] &&
        window.$canvas[0].width > 10) return window.$canvas[0];
    return null;
  }
  function waitReady(cb) {
    if (canvas()) return cb();
    var n = 0;
    var t = setInterval(function () {
      n++;
      if (canvas() || n > 120) {
        clearInterval(t);
        if (canvas()) cb();
      }
    }, 300);
  }
  waitReady(function () {
    MyStuff.mountSaveButton({
      kind: "painting",
      tool: "js-paint",
      label: "📦 Save to My Stuff",
      defaultTitle: "My painting",
      capture: function () {
        var c = canvas();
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
