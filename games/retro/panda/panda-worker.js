// Out of the Box Panda3DS worker. One thread, no SharedArrayBuffer:
// the core (panda3ds.js/.wasm beside this file) recompiles guest ARM
// to WebAssembly at runtime through its Dynarmic wasm backend, so it
// needs no cross-origin isolation and can start where the threaded
// Azahar core cannot (the box's plain-http address included).
// Protocol (page -> worker):
//   {type:"init", file, name, saves:[{path,data}], clockMs, tz,
//    config (config.toml text, or null for the core default),
//    highp (rewrite shader precision to full, default on),
//    canvas (transferred page canvas, or absent for bitmaps)}
//   {type:"ack"}  (page drew the frame bitmap)
//   {type:"input", keys, circle:[x,y], touch:[x,y,down]}
//   {type:"stop"}
// Worker -> page: ready{titleId,saveDir,bottomRect,audioRate},
//   frame{bitmap} (ImageBitmap of both screens, ack each one),
//   failed{reason}, stats{frames}, audio{rate,samples:Int16Array},
//   saves{files:[{path,data:ArrayBuffer}]}
importScripts("panda3ds.js");

var FRAME_MS = 1000 / 60;
var MAX_CATCHUP = 3;
var AUDIO_CHUNK = 4096;
var ROM_DIR = "/pa/rom";
var NOT_SAVES = { "SDMC/3ds/dspfirm.cdc": true };

var mod = null, canvas = null, audioPtr = 0, saveDir = "";
var running = false, timer = 0, lastTick = 0, acc = 0;
var keys = 0, circle = [0, 0], touch = [0, 0, 0];
var lastStatsAt = 0, lastSavesAt = 0, savesSig = "";
var inFlight = 0, lastAckAt = 0, lastPresentAt = 0;
var presentFb = false;
var presentCanvas = false;
var glCtx = null;
var glError = 0, glErrorCount = 0;
// Picture probes (GL readPixels + guest scan, once a
// second) run only until the page confirms the picture
// is drawing, then it sends probes-off and they never
// run again: readPixels forces a GPU sync, and paying
// it every second forever is a hitch the game does not
// need once the picture is proven.
var probes = true;

// GL shim: full-precision shaders + one-screenshot diagnostics.
//
// Root cause it fixes: Panda3DS's GLES shader generators declare
// "precision mediump float; precision mediump int;" in every
// shader, including the decompiled PICA vertex shader that runs
// the game's own vertex program on the GPU (AccelerateShaders).
// On desktop GPUs and SwiftShader mediump is really 32-bit, so
// it draws there. On Adreno (Battles's Fold 6) mediump float is
// true 16-bit half float: 10 mantissa bits, largest finite value
// 65504. The PICA vertex program does world-space math in those
// registers (modelview translations in the thousands and up), so
// positions quantize, overflow to infinity, and every triangle
// clips away: a black picture at full speed, no GL error. The
// CPU-shader path draws because the CPU computes positions in
// 32-bit and the fixed pass-through vertex shader only ever sees
// small clip-space values. Citra/Azahar's PICA shader generator
// declares highp for exactly this reason.
//
// The shim rewrites the precision declarations to highp as each
// shader is handed to the driver. Vertex and fragment both, so
// the varyings and shared uniform blocks keep matching precision
// (a mismatch is a link error on strict Adreno drivers). The
// picture is 400x480, so full-precision fragment math costs
// nothing that matters. The page can turn the rewrite off per
// ladder attempt (msg.highp false) so the old behaviour stays
// reachable out loud if the rewrite ever breaks a game.
//
// Second mechanism, same shim: the vertex-shader uniform
// block (PICAShaderUniforms: vec4[96] + uvec4 + uint) is 1568
// bytes under std140 layout, but the core uploads and binds
// only 1556 (96*16 + 16 + 4, no tail padding), and its WebGL
// stream buffer resizes the GL buffer to exactly that. Native
// GLES drivers tolerate the undersized block; ANGLE/WebGL
// validation rejects every draw whose bound range is smaller
// than the block's data size once the tail members are active
// (a shader that tests bool uniforms, as commercial games do;
// simple homebrew that never touches them gets a trimmed block
// size and draws, which is why the harness picture worked).
// The shim pads uniform-buffer uploads and bound ranges up to
// a multiple of 16 bytes, so the block the driver validates is
// the block the shader declared.
//
// It also counts what a black picture needs to explain itself:
// shaders compiled/failed, programs linked/failed, the first
// driver error log, draw calls issued, precision rewrites, and
// uniform-buffer binds that miss the driver's alignment. The
// page shows these in its notes, so one screenshot from the
// phone settles which layer failed.
var diag = { shaders: 0, shaderFail: 0, programs: 0, linkFail: 0,
             rewrites: 0, draws: 0, verts: 0, uboBinds: 0,
             uboMisaligned: 0, uboPadded: 0, bigStrides: 0,
             firstError: "" };
var glLimits = "";
function installGlShim(ctx, highp) {
  function orig(name) { return ctx[name].bind(ctx); }
  var createShader = orig("createShader");
  var shaderSource = orig("shaderSource");
  var compileShader = orig("compileShader");
  var getShaderParameter = orig("getShaderParameter");
  var getShaderInfoLog = orig("getShaderInfoLog");
  var linkProgram = orig("linkProgram");
  var getProgramParameter = orig("getProgramParameter");
  var getProgramInfoLog = orig("getProgramInfoLog");
  var shaderTypes = new Map();
  try {
    var align = ctx.getParameter(ctx.UNIFORM_BUFFER_OFFSET_ALIGNMENT);
    glLimits = "attribs " + ctx.getParameter(ctx.MAX_VERTEX_ATTRIBS) +
      ", varyings " + ctx.getParameter(ctx.MAX_VARYING_VECTORS) +
      ", vs uniforms " + ctx.getParameter(ctx.MAX_VERTEX_UNIFORM_VECTORS) +
      ", ubo align " + align;
    diag.uboAlign = align || 0;
  } catch (e) {}
  ctx.createShader = function (type) {
    var sh = createShader(type);
    shaderTypes.set(sh, type === ctx.VERTEX_SHADER ? "vertex" : "fragment");
    return sh;
  };
  ctx.shaderSource = function (sh, src) {
    if (highp && typeof src === "string" &&
        src.indexOf("precision mediump") >= 0) {
      var fixed = src.replace(/precision\s+mediump\s+(float|int)\s*;/g,
                              "precision highp $1;");
      if (fixed !== src) { diag.rewrites++; src = fixed; }
    }
    return shaderSource(sh, src);
  };
  ctx.compileShader = function (sh) {
    compileShader(sh);
    diag.shaders++;
    try {
      if (!getShaderParameter(sh, ctx.COMPILE_STATUS)) {
        diag.shaderFail++;
        if (!diag.firstError) {
          diag.firstError = (shaderTypes.get(sh) || "?") +
            " shader: " + String(getShaderInfoLog(sh) || "")
              .replace(/\s+/g, " ").slice(0, 160);
        }
      }
    } catch (e) {}
  };
  ctx.linkProgram = function (prog) {
    linkProgram(prog);
    diag.programs++;
    try {
      if (!getProgramParameter(prog, ctx.LINK_STATUS)) {
        diag.linkFail++;
        if (!diag.firstError) {
          diag.firstError = "link: " +
            String(getProgramInfoLog(prog) || "")
              .replace(/\s+/g, " ").slice(0, 160);
        }
      }
    } catch (e) {}
  };
  ["drawArrays", "drawElements", "drawRangeElements"].forEach(
    function (name) {
      if (!ctx[name]) return;
      var fn = orig(name);
      ctx[name] = function () {
        diag.draws++;
        // Vertex/index count sits at a different slot per call.
        diag.verts += (name === "drawArrays" ? arguments[2]
          : name === "drawElements" ? arguments[1] : arguments[3]) || 0;
        return fn.apply(null, arguments);
      };
    });
  if (ctx.bufferData) {
    var bufferData = orig("bufferData");
    ctx.bufferData = function (target, data, usage) {
      // Pad uniform-buffer uploads to a multiple of 16 bytes:
      // the core's 1556-byte vertex-shader uniform upload must
      // physically cover its 1568-byte std140 block. Emscripten
      // calls the WebGL2 five-argument form (target, heap,
      // usage, srcOffset, size); the plain form passes a view.
      // Anything else passes through untouched, arguments and
      // all.
      if (target === ctx.UNIFORM_BUFFER && data &&
          typeof data.byteLength === "number") {
        var srcOffset = arguments.length >= 5 ? arguments[3] : 0;
        var size = arguments.length >= 5 ? arguments[4]
                                         : data.byteLength;
        if (size % 16 !== 0) {
          var padded = new Uint8Array(size + (16 - size % 16));
          padded.set(new Uint8Array(data.buffer,
            data.byteOffset + srcOffset, size));
          diag.uboPadded++;
          return bufferData(target, padded, usage);
        }
      }
      return bufferData.apply(null, arguments);
    };
  }
  if (ctx.bindBufferRange) {
    var bindBufferRange = orig("bindBufferRange");
    ctx.bindBufferRange = function (target, index, buffer, offset, size) {
      if (target === ctx.UNIFORM_BUFFER) {
        diag.uboBinds++;
        if (diag.uboAlign && offset % diag.uboAlign !== 0) {
          diag.uboMisaligned++;
        }
        if (size % 16 !== 0) size += 16 - size % 16;
      }
      return bindBufferRange(target, index, buffer, offset, size);
    };
  }
  if (ctx.vertexAttribPointer) {
    var vertexAttribPointer = orig("vertexAttribPointer");
    ctx.vertexAttribPointer = function (index, size, type,
                                        normalized, stride, offset) {
      // WebGL rejects strides over 255 where native GLES does
      // not; count them so a screenshot can name this layer.
      if (stride > 255) diag.bigStrides++;
      return vertexAttribPointer(index, size, type, normalized,
                                 stride, offset);
    };
  }
}

function post(m, transfer) { self.postMessage(m, transfer || []); }
function fail(reason) { running = false; post({ type: "failed", reason: reason }); }
function cString(s) {
  var len = mod.lengthBytesUTF8(s) + 1;
  var ptr = mod._malloc(len);
  mod.stringToUTF8(s, ptr, len);
  return ptr;
}

function listSaveFiles() {
  var out = [];
  if (!saveDir) return out;
  function walk(dir, rel) {
    var entries;
    try { entries = mod.FS.readdir(dir); } catch (e) { return; }
    entries.forEach(function (name) {
      if (name === "." || name === "..") return;
      var path = dir + "/" + name;
      var r = rel ? rel + "/" + name : name;
      var st;
      try { st = mod.FS.stat(path); } catch (e) { return; }
      if (mod.FS.isDir(st.mode)) walk(path, r);
      else if (!NOT_SAVES[r] && st.size <= 16 * 1024 * 1024) {
        out.push({ path: r, size: st.size, mtime: st.mtime ? +st.mtime : 0 });
      }
    });
  }
  walk(saveDir, "");
  return out;
}
function signature(files) {
  return files.map(function (f) { return f.path + ":" + f.size + ":" + f.mtime; }).join("|");
}
function sendSaves(force) {
  var files = listSaveFiles();
  var sig = signature(files);
  if (!force && sig === savesSig) return;
  savesSig = sig;
  var payload = [], transfer = [];
  files.forEach(function (f) {
    try {
      var data = mod.FS.readFile(saveDir + "/" + f.path);
      var buf = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
      payload.push({ path: f.path, data: buf });
      transfer.push(buf);
    } catch (e) { /* file vanished mid-read; next poll catches it */ }
  });
  post({ type: "saves", files: payload }, transfer);
}
function writeSaves(saves) {
  (saves || []).forEach(function (f) {
    if (!f || !f.path || !f.data) return;
    var full = saveDir + "/" + f.path;
    var dir = full.slice(0, full.lastIndexOf("/"));
    try {
      mod.FS.mkdirTree(dir);
      mod.FS.writeFile(full, new Uint8Array(f.data));
    } catch (e) { /* a bad save file must not stop the game */ }
  });
}

function drainAudio() {
  var got = mod._pa_read_audio(audioPtr, AUDIO_CHUNK);
  if (got > 0) {
    var samples = new Int16Array(got * 2);
    samples.set(mod.HEAP16.subarray(audioPtr / 2, audioPtr / 2 + got * 2));
    post({ type: "audio", rate: mod._pa_audio_rate(), samples: samples },
         [samples.buffer]);
  }
}

function tick() {
  if (!running) return;
  var now = performance.now();
  acc += now - lastTick;
  lastTick = now;
  var frames = Math.floor(acc / FRAME_MS);
  if (frames > MAX_CATCHUP) { frames = MAX_CATCHUP; acc = 0; }
  else acc -= frames * FRAME_MS;
  for (var i = 0; i < frames; i++) {
    mod._pa_set_keys(keys);
    mod._pa_set_circle(circle[0], circle[1]);
    mod._pa_set_touch(touch[0], touch[1], touch[2]);
    if (mod._pa_run_frame() !== 1) { fail("The game stopped."); return; }
  }
  if (frames > 0) {
    presentFrame(); drainAudio();
    if (probes && glCtx) {
      var err = glCtx.getError();
      if (err) { glError = err; glErrorCount++; }
    }
  }
  if (now - lastStatsAt >= 1000) {
    lastStatsAt = now;
    // Picture probes for the page's black-picture guard: what
    // the GL renderer actually drew (read back from its own
    // drawing buffer) and what the guest presented on BOTH
    // screens. The old guard sampled only the bottom guest
    // screen, so a game whose bottom framebuffer read back
    // empty never tripped the fallback (Ocarina on the Fold:
    // full speed, sound, black screen, no fallback).
    var nonzero = probes ? 0 : -2;
    if (probes) [[1, 400], [0, 320]].forEach(function (scr) {
      var ptr = mod._pa_screen(scr[0]);
      if (!ptr) return;
      for (var si = 0; si < scr[1] * 240 * 4; si += 64) {
        if (mod.HEAPU8[ptr + si] || mod.HEAPU8[ptr + si + 1] ||
            mod.HEAPU8[ptr + si + 2]) nonzero++;
      }
    });
    var glNonzero = probes ? -1 : -2;
    if (probes && glCtx && !presentFb) {
      try {
        var px = new Uint8Array(400 * 480 * 4);
        glCtx.readPixels(0, 0, 400, 480, glCtx.RGBA,
                         glCtx.UNSIGNED_BYTE, px);
        glNonzero = 0;
        for (var gi = 0; gi < px.length; gi += 256) {
          if (px[gi] || px[gi + 1] || px[gi + 2]) glNonzero++;
        }
      } catch (e) { glNonzero = -1; }
    }
    post({ type: "stats", frames: mod._pa_frame_count(),
           screenNonzero: nonzero, glNonzero: glNonzero,
           glError: glError, glErrorCount: glErrorCount,
           cpuVertexDraws: mod._pa_cpu_vertex_draws(),
           diag: diag });
  }
  if (now - lastSavesAt >= 2000) {
    lastSavesAt = now;
    sendSaves(false);
  }
  timer = setTimeout(tick, Math.max(0, FRAME_MS - acc - 1));
}

function presentFrame() {
  // The picture is handed to the page as an ImageBitmap, acked
  // by the page with at most two frames in flight: the present
  // PlayAgain ships for this core (the page shows bitmaps
  // through a bitmaprenderer). Drawing straight onto a
  // transferred page canvas is the guard's alternate path when
  // bitmaps arrive black.
  var nowMs = performance.now();
  lastPresentAt = nowMs;
  if (presentFb) { presentGuestFb(); return; }
  if (presentCanvas) return; // GL draws straight to the page canvas
  var bitmap;
  try {
    if (glCtx && glCtx.commit) glCtx.commit();
    bitmap = canvas.transferToImageBitmap();
  }
  catch (e) { return; }
  var now = performance.now();
  if (inFlight >= 2 && now - lastAckAt < 1000) { bitmap.close(); return; }
  if (inFlight >= 2) inFlight = 0;
  if (inFlight === 0) lastAckAt = now;
  inFlight++;
  post({ type: "frame", bitmap: bitmap }, [bitmap]);
}

function presentGuestFb() {
  // Fallback picture for games that draw straight into the
  // guest framebuffers (homebrew like Snake): Panda's GL
  // renderer shows black for them, while pa_screen reads what
  // the guest actually presented. The page asks for this only
  // after seeing a black GL picture with a non-empty guest
  // framebuffer, so GPU-rendered games keep the GL path.
  var out = new Uint8ClampedArray(400 * 480 * 4);
  for (var i = 3; i < out.length; i += 4) out[i] = 255;
  function blit(top, dx, dy, w) {
    var ptr = mod._pa_screen(top);
    if (!ptr) return;
    for (var y = 0; y < 240; y++) {
      var src = ptr + y * w * 4;
      var dst = ((dy + y) * 400 + dx) * 4;
      out.set(mod.HEAPU8.subarray(src, src + w * 4), dst);
    }
  }
  blit(1, 0, 0, 400);
  blit(0, 40, 240, 320);
  var now = performance.now();
  if (inFlight >= 2 && now - lastAckAt < 1000) return;
  if (inFlight >= 2) inFlight = 0;
  if (inFlight === 0) lastAckAt = now;
  inFlight++;
  post({ type: "frame-data", buffer: out.buffer }, [out.buffer]);
}

async function init(msg) {
  var width = 400, height = 480; // both screens stacked, native size
  // Bitmap present on the worker's own OffscreenCanvas is the
  // default; a transferred page canvas (msg.canvas) is the
  // guard's alternate screen path. Both showed black for
  // Ocarina on Battles's Fold 6 while the game ran at full
  // speed, which is why the page guard watches the pixels on
  // both sides of the hand-off and walks its ladder out loud.
  presentCanvas = !!msg.canvas;
  canvas = msg.canvas || new OffscreenCanvas(width, height);
  // A config the page chose (the black-picture guard's alternate
  // graphics settings) goes in before pa_init: the shim only
  // writes its default config.toml when none exists yet.
  var pendingConfig = typeof msg.config === "string"
    ? msg.config : null;
  try {
    glCtx = canvas.getContext("webgl2", {
      alpha: false, depth: true, stencil: true,
      antialias: false, preserveDrawingBuffer: false,
      powerPreference: "high-performance" });
  } catch (e) { glCtx = null; }
  if (glCtx) installGlShim(glCtx, msg.highp !== false);
  canvas.addEventListener("webglcontextlost", function (e) {
    e.preventDefault();
    fail("The screen drawing stopped (graphics context lost).");
  });
  mod = await self.createPanda3dsModule({
    locateFile: function (path) { return path; },
    canvas: canvas,
    print: function (line) { post({ type: "log", line: String(line) }); },
    printErr: function (line) { post({ type: "log", line: String(line) }); },
    onAbort: function (what) { fail("The Panda engine stopped: " + what); }
  });
  if (pendingConfig) {
    mod.FS.mkdirTree("/pa/3ds");
    mod.FS.writeFile("/pa/3ds/config.toml", pendingConfig);
  }
  var started = mod._pa_init(width, height, 0);
  if (started === 1) {
    mod._pa_layout(width, height, 0, 0.5);
    if (!glCtx) {
      try { glCtx = canvas.getContext("webgl2"); } catch (e) {}
    }
  }
  if (started !== 1) {
    fail(started === 0
      ? "This browser can't draw the Panda engine (no WebGL2)."
      : "The Panda engine didn't start (" + started + ").");
    return;
  }
  mod._pa_set_clock(msg.clockMs || Date.now(), msg.tz | 0);
  audioPtr = mod._malloc(AUDIO_CHUNK * 4);
  var name = String(msg.name || "game.3ds").replace(/[/\\]/g, "_");
  mod.FS.mkdirTree(ROM_DIR);
  // Mounted, never copied: a big dump is read where the game asks.
  mod.FS.mount(mod.FS.filesystems.WORKERFS,
               { blobs: [{ name: name, data: msg.file }] }, ROM_DIR);
  var pathPtr = cString(ROM_DIR + "/" + name);
  var ok = mod._pa_load(pathPtr);
  mod._free(pathPtr);
  if (ok !== 1) {
    fail("Panda couldn't start this game. It only loads decrypted " +
         "3DS games (.3ds/.cci, .cxi, .3dsx), and it plays far " +
         "fewer games than Azahar. Tap Engine to go back.");
    return;
  }
  saveDir = mod.UTF8ToString(mod._pa_save_dir());
  writeSaves(msg.saves);
  savesSig = signature(listSaveFiles());
  post({
    type: "ready",
    titleId: mod.UTF8ToString(mod._pa_title_id()),
    saveDir: saveDir,
    bottomRect: [0, 1, 2, 3].map(function (i) { return mod._pa_layout_rect(i); }),
    audioRate: mod._pa_audio_rate(),
    limits: glLimits,
    renderer: (function () {
      try {
        var dbg = glCtx &&
          glCtx.getExtension("WEBGL_debug_renderer_info");
        return dbg ? String(glCtx.getParameter(
          dbg.UNMASKED_RENDERER_WEBGL)) : "";
      } catch (e) { return ""; }
    })()
  });
  running = true;
  lastTick = performance.now();
  lastStatsAt = lastTick;
  lastSavesAt = lastTick;
  tick();
}

self.onmessage = function (e) {
  var msg = e.data || {};
  if (msg.type === "init") {
    init(msg).catch(function (err) {
      fail("The Panda engine didn't start: " +
           ((err && err.message) || err));
    });
  } else if (msg.type === "present-fb") {
    presentFb = true;
  } else if (msg.type === "probes-off") {
    probes = false;
  } else if (msg.type === "ack") {
    if (inFlight > 0) inFlight--;
    lastAckAt = performance.now();
  } else if (msg.type === "input") {
    if (typeof msg.keys === "number") keys = msg.keys;
    if (msg.circle) circle = msg.circle;
    if (msg.touch) touch = msg.touch;
  } else if (msg.type === "stop") {
    running = false;
    clearTimeout(timer);
    if (mod) sendSaves(true);
  }
};
