/* Out of the Box — mobile conversion for SculptGL.
 *
 * What this adds on small screens (the desktop app is unchanged):
 *  - a Menus button that opens/closes the top menu bar as an overlay
 *    (the menus themselves only opened on mouse hover upstream);
 *  - a Tools button that opens/closes the settings sidebar as a drawer
 *    over a full-width canvas (upstream the sidebar is a fixed 310px
 *    layout column, leaving an 18px-wide canvas on a phone);
 *  - on-screen camera buttons: a Rotate mode (one finger orbits the
 *    model instead of sculpting), Zoom + / -, and Reset view. Upstream
 *    the camera needs right/middle-mouse drags, arrow keys, or
 *    undocumented multi-finger gestures;
 *  - touch-drag support for the yagui sliders and colour-picker areas,
 *    which only listen to mouse events upstream;
 *  - tap-to-open for the colour picker popup (hover-only upstream).
 *
 * Everything works through the app's own public surface
 * (window.sculptglApp) and DOM events, so the Stage 2 "Save to My
 * Stuff" hook in frame.html (which drives the app's own Files menu)
 * keeps working: the menu bar itself is collapsed with height:0 +
 * overflow:hidden, never display:none or visibility:hidden, because
 * the hook requires menu items to stay rendered. (The tools sidebar
 * is different: no hook reads it, so once it has slid out it also
 * gets display:none so it cannot stretch the page sideways.)
 */
(function () {
  'use strict';

  function isSmall() { return window.innerWidth <= 820; }

  function init() {
    var app = window.sculptglApp;
    if (!app) return;

    var small = isSmall();
    var sidebar = document.querySelector('.gui-sidebar');
    if (small) {
      document.body.classList.add('oob-menus-closed');
      document.body.classList.add('oob-tools-closed');
      // Start fully removed from layout so the off-canvas drawer does
      // not widen the page before it is ever opened.
      if (sidebar) sidebar.style.display = 'none';
    }

    function mkBtn(id, text, parent) {
      var b = document.createElement('button');
      b.type = 'button';
      b.id = id;
      b.className = 'oob-btn';
      b.textContent = text;
      (parent || document.body).appendChild(b);
      return b;
    }

    var menusBtn = mkBtn('oob-menus-btn', '☰ Menus');
    menusBtn.addEventListener('click', function () {
      document.body.classList.toggle('oob-menus-closed');
    });

    var toolsBtn = mkBtn('oob-tools-btn', '🛠 Tools');
    toolsBtn.addEventListener('click', function () {
      var wasClosed = document.body.classList.contains('oob-tools-closed');
      if (wasClosed) {
        // Opening: restore layout while still translated off-canvas,
        // then drop the class a frame later so it slides in.
        toolsBtn.textContent = '✕ Close';
        if (sidebar) sidebar.style.display = '';
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            document.body.classList.remove('oob-tools-closed');
          });
        });
      } else {
        // Closing: slide out first, then remove it from layout.
        toolsBtn.textContent = '🛠 Tools';
        document.body.classList.add('oob-tools-closed');
        if (sidebar) {
          setTimeout(function () {
            if (document.body.classList.contains('oob-tools-closed')) {
              sidebar.style.display = 'none';
            }
          }, 280);
        }
      }
    });

    // ---- camera controls ----
    var cam = document.createElement('div');
    cam.id = 'oob-cam';
    document.body.appendChild(cam);

    var rotateOn = false;
    var rotateBtn = mkBtn('oob-rotate-btn', '🔄', cam);
    rotateBtn.title = 'Rotate view: drag with one finger to spin the model';
    rotateBtn.setAttribute('aria-pressed', 'false');

    // Wrap the app's device-down handler: for touch input (Hammer proxy
    // objects and touch PointerEvents), remap "sculpt" (which=1) to
    // "camera rotate" (which=3) while Rotate mode is on. Mouse input is
    // never remapped.
    var origDown = app.onDeviceDown.bind(app);
    app.onDeviceDown = function (ev) {
      if (rotateOn && ev && ev.which === 1) {
        var isTouch = ev.pointerType ? ev.pointerType === 'touch'
                                     : !(ev instanceof window.MouseEvent);
        if (isTouch) { try { ev.which = 3; } catch (e) { /* frozen event */ } }
      }
      return origDown(ev);
    };
    rotateBtn.addEventListener('click', function () {
      rotateOn = !rotateOn;
      rotateBtn.setAttribute('aria-pressed', String(rotateOn));
    });

    var zoomIn = mkBtn('oob-zoom-in', '＋', cam);
    zoomIn.title = 'Zoom in';
    zoomIn.addEventListener('click', function () { app.onDeviceWheel(1); });
    var zoomOut = mkBtn('oob-zoom-out', '－', cam);
    zoomOut.title = 'Zoom out';
    zoomOut.addEventListener('click', function () { app.onDeviceWheel(-1); });
    var resetBtn = mkBtn('oob-reset-view', '⌂', cam);
    resetBtn.title = 'Reset view';
    resetBtn.addEventListener('click', function () { app.resetCameraMeshes(); });

    if (!small) {
      menusBtn.style.display = 'none';
      toolsBtn.style.display = 'none';
    }

    // Choosing a menu item closes the menu bar again (small screens).
    document.addEventListener('click', function (e) {
      if (!isSmall()) return;
      var t = e.target;
      if (t.closest && t.closest('.gui-topbar ul ul li')) {
        document.body.classList.add('oob-menus-closed');
      }
    });

    // ---- colour picker: tap toggles the popup (hover-only upstream) ----
    document.addEventListener('click', function (e) {
      var w = e.target.closest && e.target.closest('.gui-widget-color');
      document.querySelectorAll('.gui-widget-color.oob-open').forEach(function (el) {
        if (el !== w) el.classList.remove('oob-open');
      });
      if (w && (e.target === w || e.target.tagName === 'INPUT')) {
        w.classList.toggle('oob-open');
      }
    });

    // ---- touch-drag for mouse-only yagui widgets (sliders, colour areas) ----
    var DRAG_SEL = '.gui-slider, .gui-color-saturation, .gui-color-hue, .gui-color-alpha';
    var dragTarget = null;
    function fireMouse(type, target, x, y) {
      var ev = new window.MouseEvent(type, {
        bubbles: true, cancelable: true, view: window,
        clientX: x, clientY: y, screenX: x, screenY: y, button: 0, buttons: type === 'mouseup' ? 0 : 1
      });
      target.dispatchEvent(ev);
    }
    document.addEventListener('touchstart', function (e) {
      var t = e.target.closest && e.target.closest(DRAG_SEL);
      if (!t) return;
      dragTarget = t;
      var touch = e.changedTouches[0];
      e.preventDefault();
      fireMouse('mousedown', t, touch.clientX, touch.clientY);
    }, { passive: false });
    document.addEventListener('touchmove', function (e) {
      if (!dragTarget) return;
      var touch = e.changedTouches[0];
      e.preventDefault();
      fireMouse('mousemove', document, touch.clientX, touch.clientY);
    }, { passive: false });
    document.addEventListener('touchend', function (e) {
      if (!dragTarget) return;
      var touch = e.changedTouches[0];
      fireMouse('mouseup', document, touch.clientX, touch.clientY);
      dragTarget = null;
    });

    // Keep the WebGL buffer matched to the (CSS-forced) viewport size.
    function refit() { try { app.onCanvasResize(); } catch (e) { /* not ready */ } }
    window.addEventListener('resize', refit);
    window.addEventListener('orientationchange', function () { setTimeout(refit, 250); });
    setTimeout(refit, 300);
    setTimeout(refit, 1200);
    // The default scene is framed for a wide desktop viewport; on a
    // portrait phone the model overflows every edge. Reframe once the
    // full-width layout is in place (small screens only).
    if (small) {
      setTimeout(function () {
        refit();
        try { app.resetCameraMeshes(); } catch (e) { /* not ready */ }
      }, 1400);
    }
  }

  var tries = 0;
  var timer = setInterval(function () {
    tries++;
    if (window.sculptglApp) { clearInterval(timer); init(); }
    else if (tries > 100) { clearInterval(timer); }
  }, 100);
})();
