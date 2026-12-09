// Out of the Box — DrawKit (Stage 6).
//
// One small finger-drawing surface shared by the Stage 6 maker tools
// (Flipbook Studio, Comic Maker backgrounds, Skit Maker puppets,
// Storybook Maker pages). Plain canvas, pointer events, no libraries.
//
//   var kit = DrawKit.attach(canvas, { bg: "#ffffff" });
//   kit.setColor("#ef5350"); kit.setSize(10); kit.setTool("pen");
//   kit.clear(); kit.undo(); kit.stamp("star", x, y, size, color);
//   kit.snapshotCanvas() -> a copy canvas
//   kit.loadCanvas(srcCanvas); kit.isBlank();
//
// Tools: "pen" (round strokes), "eraser" (paints the bg colour, or
// clears to transparent when the canvas has no bg), "fill" (bucket).
// Stamps are simple chunky shapes a kid can plop down: star, heart,
// circle, sun, flower, tree, house. Undo keeps the last 25 steps.
(function () {
  "use strict";

  var PALETTE = [
    "#2b2118", "#ffffff", "#ef5350", "#ff8c1a", "#f7c948", "#58b368",
    "#3f8fd2", "#8e44ad", "#ff6b9d", "#8d5a33", "#9e9e9e", "#00b3a4"
  ];

  function attach(canvas, opts) {
    opts = opts || {};
    var ctx = canvas.getContext("2d");
    var bg = ("bg" in opts) ? opts.bg : "#ffffff"; // null = transparent
    var color = "#2b2118";
    var size = 10;
    var tool = "pen";
    var undoStack = [];
    var drawing = false;
    var last = null;

    if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, canvas.width, canvas.height); }
    canvas.style.touchAction = "none";

    function pos(e) {
      var r = canvas.getBoundingClientRect();
      return {
        x: (e.clientX - r.left) * canvas.width / r.width,
        y: (e.clientY - r.top) * canvas.height / r.height
      };
    }
    function pushUndo() {
      try {
        undoStack.push(canvas.toDataURL("image/png"));
        if (undoStack.length > 25) undoStack.shift();
      } catch (e) { /* canvas too big — skip */ }
    }
    function strokeTo(p) {
      ctx.strokeStyle = (tool === "eraser")
        ? (bg || "rgba(0,0,0,1)") : color;
      ctx.globalCompositeOperation =
        (tool === "eraser" && !bg) ? "destination-out" : "source-over";
      ctx.lineWidth = size;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.globalCompositeOperation = "source-over";
      last = p;
    }
    function dot(p) {
      ctx.fillStyle = (tool === "eraser")
        ? (bg || "rgba(0,0,0,1)") : color;
      ctx.globalCompositeOperation =
        (tool === "eraser" && !bg) ? "destination-out" : "source-over";
      ctx.beginPath();
      ctx.arc(p.x, p.y, size / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = "source-over";
    }
    function floodFill(sx, sy) {
      var w = canvas.width, h = canvas.height;
      sx = Math.max(0, Math.min(w - 1, Math.round(sx)));
      sy = Math.max(0, Math.min(h - 1, Math.round(sy)));
      var img = ctx.getImageData(0, 0, w, h);
      var d = img.data;
      var ti = (sy * w + sx) * 4;
      var tr = d[ti], tg = d[ti + 1], tb = d[ti + 2], ta = d[ti + 3];
      var fc = hexToRgb(color);
      if (tr === fc.r && tg === fc.g && tb === fc.b && ta === 255) return;
      var tol = 32;
      function match(i) {
        return Math.abs(d[i] - tr) <= tol && Math.abs(d[i + 1] - tg) <= tol &&
               Math.abs(d[i + 2] - tb) <= tol && Math.abs(d[i + 3] - ta) <= tol;
      }
      var stack = [[sx, sy]];
      var seen = new Uint8Array(w * h);
      while (stack.length) {
        var pt = stack.pop();
        var x = pt[0], y = pt[1];
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        var idx = y * w + x;
        if (seen[idx]) continue;
        seen[idx] = 1;
        var i = idx * 4;
        if (!match(i)) continue;
        d[i] = fc.r; d[i + 1] = fc.g; d[i + 2] = fc.b; d[i + 3] = 255;
        stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
      }
      ctx.putImageData(img, 0, 0);
    }
    function hexToRgb(hex) {
      var n = parseInt(hex.slice(1), 16);
      return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
    }

    canvas.addEventListener("pointerdown", function (e) {
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      var p = pos(e);
      pushUndo();
      if (tool === "fill") { floodFill(p.x, p.y); return; }
      drawing = true;
      last = p;
      dot(p);
    });
    canvas.addEventListener("pointermove", function (e) {
      if (!drawing) return;
      strokeTo(pos(e));
    });
    function endStroke() { drawing = false; last = null; }
    canvas.addEventListener("pointerup", endStroke);
    canvas.addEventListener("pointercancel", endStroke);

    var STAMPS = {
      star: function (x, y, s, c) {
        ctx.fillStyle = c; ctx.beginPath();
        for (var i = 0; i < 10; i++) {
          var r = (i % 2 === 0) ? s : s * 0.45;
          var a = -Math.PI / 2 + i * Math.PI / 5;
          var px = x + r * Math.cos(a), py = y + r * Math.sin(a);
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath(); ctx.fill();
      },
      heart: function (x, y, s, c) {
        ctx.fillStyle = c; ctx.beginPath();
        ctx.moveTo(x, y + s * 0.85);
        ctx.bezierCurveTo(x - s * 1.2, y + s * 0.1, x - s * 0.7, y - s * 0.9, x, y - s * 0.25);
        ctx.bezierCurveTo(x + s * 0.7, y - s * 0.9, x + s * 1.2, y + s * 0.1, x, y + s * 0.85);
        ctx.fill();
      },
      circle: function (x, y, s, c) {
        ctx.fillStyle = c; ctx.beginPath();
        ctx.arc(x, y, s * 0.8, 0, Math.PI * 2); ctx.fill();
      },
      sun: function (x, y, s, c) {
        ctx.strokeStyle = c; ctx.lineWidth = s * 0.16; ctx.lineCap = "round";
        for (var i = 0; i < 8; i++) {
          var a = i * Math.PI / 4;
          ctx.beginPath();
          ctx.moveTo(x + Math.cos(a) * s * 0.75, y + Math.sin(a) * s * 0.75);
          ctx.lineTo(x + Math.cos(a) * s * 1.1, y + Math.sin(a) * s * 1.1);
          ctx.stroke();
        }
        ctx.fillStyle = c; ctx.beginPath();
        ctx.arc(x, y, s * 0.62, 0, Math.PI * 2); ctx.fill();
      },
      flower: function (x, y, s, c) {
        ctx.fillStyle = c;
        for (var i = 0; i < 6; i++) {
          var a = i * Math.PI / 3;
          ctx.beginPath();
          ctx.arc(x + Math.cos(a) * s * 0.55, y + Math.sin(a) * s * 0.55, s * 0.42, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = "#f7c948"; ctx.beginPath();
        ctx.arc(x, y, s * 0.34, 0, Math.PI * 2); ctx.fill();
      },
      tree: function (x, y, s, c) {
        ctx.fillStyle = "#8d5a33";
        ctx.fillRect(x - s * 0.12, y + s * 0.25, s * 0.24, s * 0.7);
        ctx.fillStyle = c; ctx.beginPath();
        ctx.arc(x, y - s * 0.15, s * 0.72, 0, Math.PI * 2); ctx.fill();
      },
      house: function (x, y, s, c) {
        ctx.fillStyle = c;
        ctx.fillRect(x - s * 0.7, y - s * 0.1, s * 1.4, s * 0.95);
        ctx.fillStyle = "#ef5350"; ctx.beginPath();
        ctx.moveTo(x - s * 0.85, y - s * 0.1);
        ctx.lineTo(x, y - s * 0.85);
        ctx.lineTo(x + s * 0.85, y - s * 0.1);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#5b4632";
        ctx.fillRect(x - s * 0.16, y + s * 0.3, s * 0.32, s * 0.55);
      }
    };

    return {
      canvas: canvas,
      setColor: function (c) { color = c; if (tool === "eraser") tool = "pen"; },
      getColor: function () { return color; },
      setSize: function (s) { size = s; },
      setTool: function (t) { tool = t; },
      getTool: function () { return tool; },
      clear: function () {
        pushUndo();
        ctx.save();
        ctx.globalCompositeOperation = "source-over";
        if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, canvas.width, canvas.height); }
        else ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.restore();
      },
      undo: function () {
        var url = undoStack.pop();
        if (!url) return false;
        var img = new Image();
        img.onload = function () {
          ctx.save();
          ctx.globalCompositeOperation = "source-over";
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0);
          ctx.restore();
        };
        img.src = url;
        return true;
      },
      stamp: function (name, x, y, s, c) {
        if (!STAMPS[name]) return;
        pushUndo();
        STAMPS[name](x, y, s, c || color);
      },
      snapshotCanvas: function () {
        var out = document.createElement("canvas");
        out.width = canvas.width; out.height = canvas.height;
        out.getContext("2d").drawImage(canvas, 0, 0);
        return out;
      },
      loadCanvas: function (src) {
        ctx.save();
        ctx.globalCompositeOperation = "source-over";
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, canvas.width, canvas.height); }
        ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
        ctx.restore();
        undoStack = [];
      },
      loadImage: function (img) {
        ctx.save();
        ctx.globalCompositeOperation = "source-over";
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, canvas.width, canvas.height); }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        ctx.restore();
        undoStack = [];
      },
      isBlank: function () {
        var d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        if (!bg) {
          for (var i = 3; i < d.length; i += 4) if (d[i] !== 0) return false;
          return true;
        }
        var c = hexToRgb(bg);
        for (var j = 0; j < d.length; j += 4) {
          if (d[j] !== c.r || d[j + 1] !== c.g || d[j + 2] !== c.b) return false;
        }
        return true;
      }
    };
  }

  // Builds the standard tool strip (colours, sizes, pen/eraser/fill,
  // undo, clear) into `container` and wires it to a kit.
  function toolbar(container, kit, opts) {
    opts = opts || {};
    container.classList.add("dk-tools");
    function btn(label, cls) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "dk-btn " + (cls || "");
      b.innerHTML = label;
      container.appendChild(b);
      return b;
    }
    var swWrap = document.createElement("div");
    swWrap.className = "dk-swatches";
    PALETTE.forEach(function (c, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "dk-sw" + (i === 0 ? " on" : "");
      b.style.background = c;
      b.setAttribute("aria-label", "Colour " + c);
      b.addEventListener("click", function () {
        kit.setColor(c);
        swWrap.querySelectorAll(".dk-sw").forEach(function (x) { x.classList.remove("on"); });
        b.classList.add("on");
        penBtn.classList.add("on"); eraBtn.classList.remove("on");
      });
      swWrap.appendChild(b);
    });
    container.appendChild(swWrap);
    var sizes = [4, 10, 20, 34];
    var sizeBtns = [];
    sizes.forEach(function (s, i) {
      var b = btn("", "dk-size");
      b.innerHTML = '<span style="width:' + Math.min(30, s) + 'px;height:' +
        Math.min(30, s) + 'px"></span>';
      if (i === 1) b.classList.add("on");
      b.setAttribute("aria-label", "Brush size " + s);
      b.addEventListener("click", function () {
        kit.setSize(s);
        sizeBtns.forEach(function (x) { x.classList.remove("on"); });
        b.classList.add("on");
      });
      sizeBtns.push(b);
    });
    var penBtn = btn("✏️ Pen", "on");
    penBtn.addEventListener("click", function () {
      kit.setTool("pen"); penBtn.classList.add("on");
      eraBtn.classList.remove("on"); fillBtn.classList.remove("on");
    });
    var eraBtn = btn("🧽 Eraser");
    eraBtn.addEventListener("click", function () {
      kit.setTool("eraser"); eraBtn.classList.add("on");
      penBtn.classList.remove("on"); fillBtn.classList.remove("on");
    });
    var fillBtn = null;
    if (opts.fill !== false) {
      fillBtn = btn("🪣 Fill");
      fillBtn.addEventListener("click", function () {
        kit.setTool("fill"); fillBtn.classList.add("on");
        penBtn.classList.remove("on"); eraBtn.classList.remove("on");
      });
    }
    var undoBtn = btn("↩️ Undo");
    undoBtn.addEventListener("click", function () { kit.undo(); });
    var clearBtn = btn("🗑 Clear");
    clearBtn.addEventListener("click", function () { kit.clear(); });
    return { penBtn: penBtn };
  }

  var CSS = [
    ".dk-tools{display:flex;flex-wrap:wrap;gap:7px;justify-content:center;align-items:center;margin:8px 0}",
    ".dk-swatches{display:flex;flex-wrap:wrap;gap:5px;justify-content:center}",
    ".dk-sw{width:34px;height:34px;border-radius:50%;border:3px solid #1e3f8f;cursor:pointer;padding:0}",
    ".dk-sw.on{outline:3px solid #f59e1b;outline-offset:1px}",
    ".dk-btn{font-family:inherit;font-size:15px;font-weight:800;padding:8px 11px;border-radius:999px;border:3px solid #1e3f8f;background:#fff;color:#1e3f8f;cursor:pointer}",
    ".dk-btn.on{background:#3f8fd2;color:#fff}",
    ".dk-size span{display:block;background:#2b2118;border-radius:50%;margin:auto}",
    ".dk-size{display:flex;align-items:center;justify-content:center;width:42px;height:38px}"
  ].join("\n");

  function injectCSS() {
    if (document.getElementById("drawkit-css")) return;
    var st = document.createElement("style");
    st.id = "drawkit-css";
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", injectCSS);
    } else injectCSS();
  }

  window.DrawKit = {
    attach: attach, toolbar: toolbar, PALETTE: PALETTE,
    STAMPS: ["star", "heart", "circle", "sun", "flower", "tree", "house"]
  };
})();
