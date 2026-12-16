// Out of the Box Panda3DS worker. One thread, no SharedArrayBuffer:
// the core (panda3ds.js/.wasm beside this file) recompiles guest ARM
// to WebAssembly at runtime through its Dynarmic wasm backend, so it
// needs no cross-origin isolation and can start where the threaded
// Azahar core cannot (the box's plain-http address included).
// Protocol (page -> worker):
//   {type:"init", file, name, saves:[{path,data}], clockMs, tz,
//    config (config.toml text, or null for the core default),
//    precision ("fast": vertex full precision, fragment half
//      where safe; "highp": everything full; "off": untouched),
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
var AUDIO_CHUNK = 4096;
var ROM_DIR = "/pa/rom";
var NOT_SAVES = { "SDMC/3ds/dspfirm.cdc": true };

var mod = null, canvas = null, audioPtr = 0, saveDir = "";
var running = false, timer = 0;
// Frame-time accounting for the stats line: where the wall
// time of one emulated frame actually goes (core run vs
// picture hand-off), so one screenshot names the limiter.
var runMsSum = 0, runMsMax = 0, presentMsSum = 0, timedFrames = 0;
var presentWaitSum = 0, presentWaitCount = 0;
// Period accounting: core + present + wait + other = period,
// so one pill screenshot closes the frame-time arithmetic.
// wait is scheduled idle plus task-re-entry gap (tick end to
// next tick start); other is untimed worker work (audio drain,
// stats, saves, input setters).
var periodSum = 0, periodCount = 0, waitSum = 0;
var lastFrameStart = 0, lastTickEnd = 0, scheduledStart = 0;
var presentSeq = 0, presentPostedSeq = 0, presentSyncOnly = false;
var lastRunMs = 0;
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
             frameMs: 0, frameMsMax: 0, presentMs: 0,
             periodMs: 0, waitMs: 0, otherMs: 0,
             presentWaitMs: 0, presentAsync: 0,
             presentDropped: 0, presentFallback: 0,
             firstError: "" };
var glLimits = "";
// Precision modes. "highp" is the Dec 15 proven fix: every
// shader full precision. "fast" keeps the vertex shader full
// precision (that is what fixed the black picture: the game's
// world-space vertex math overflows half float) and lets the
// fragment shader run half precision, which Adreno executes
// at up to twice the rate, with three protections, each one
// a place half precision is known to bite:
//   - texture-coordinate, view and clip varyings stay highp
//     in the fragment shader (half-float texcoords quantize
//     to a visible fraction of a texel and band the mip LOD);
//   - the depth local feeding gl_FragDepth stays highp
//     (half-float depth z-fights against a 24-bit buffer);
//   - the shared FragmentUniforms block is declared at the
//     same precision in both stages (mediump float, highp
//     int), because GLSL ES 3.00 requires uniform-block
//     member precisions to match across stages or the
//     program does not link. Its float members (constant
//     colours, depth scale/offset, clip plane) are small
//     values half float holds exactly enough, and keeping
//     them mediump stops them re-promoting the combiner
//     math to full precision. Int stays highp everywhere:
//     the block packs 32-bit colours into uints.
// The present shader (one texture, UV in [0,1]) stays highp:
// half-float UV there is a visible fraction of a pixel.
function precisionRewrite(src, isVertex, mode) {
  if (mode === "off" || typeof src !== "string" ||
      src.indexOf("precision mediump") < 0) return src;
  var out = src;
  if (isVertex || mode === "highp" ||
      (src.indexOf("u_texture") >= 0 &&
       src.indexOf("FragmentUniforms") < 0)) {
    out = out.replace(/precision\s+mediump\s+(float|int)\s*;/g,
                      "precision highp $1;");
  } else {
    // Fragment, fast mode: float stays mediump, int goes highp.
    out = out.replace(/precision\s+mediump\s+int\s*;/g,
                      "precision highp int;");
    out = out.replace(
      /^(\s*)in\s+(vec[234]|float)\s+(v_texcoord\w*|v_view|v_clipDist)\s*;/gm,
      "$1in highp $2 $3;");
    out = out.replace(/\bfloat\s+(z_over_w|depth)\s*=/g,
                      "highp float $1 =");
  }
  if (mode === "fast") {
    // Match the shared block's member precision across stages.
    // The LightSource struct is defined before the block and
    // its members take the precision in force at the struct
    // definition, so the wrap covers both.
    out = out.replace(
      /(struct\s+LightSource\s*\{[\s\S]*?\};\s*)?(layout\(std140\)\s*uniform\s+FragmentUniforms\s*\{[\s\S]*?\};)/,
      function (whole, structDef, block) {
        return "precision mediump float;\n" +
          (structDef || "") + block +
          "\nprecision " + (isVertex ? "highp" : "mediump") +
          " float;";
      });
  }
  return out;
}
var shimFlush = function () {};
function installGlShim(ctx, mode) {
  // Hot counters live in locals, flushed into diag once a
  // second before stats post: property writes on diag per
  // draw call are measurable at thousands of draws a frame.
  var cDraws = 0, cVerts = 0, cUboBinds = 0, cUboMis = 0,
      cUboPadded = 0, cBigStrides = 0;
  shimFlush = function () {
    diag.draws += cDraws; diag.verts += cVerts;
    diag.uboBinds += cUboBinds; diag.uboMisaligned += cUboMis;
    diag.uboPadded += cUboPadded; diag.bigStrides += cBigStrides;
    cDraws = cVerts = cUboBinds = cUboMis = cUboPadded =
      cBigStrides = 0;
  };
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
    var fixed = precisionRewrite(
      src, shaderTypes.get(sh) === "vertex", mode);
    if (fixed !== src) { diag.rewrites++; src = fixed; }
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
  // Draw wrappers stay as thin as a counter allows: explicit
  // parameters, no arguments object, no apply. They run
  // hundreds to thousands of times a frame.
  if (ctx.drawArrays) {
    var drawArrays = orig("drawArrays");
    ctx.drawArrays = function (m, f, n) {
      cDraws++; cVerts += n || 0;
      return drawArrays(m, f, n);
    };
  }
  if (ctx.drawElements) {
    var drawElements = orig("drawElements");
    ctx.drawElements = function (m, n, t, o) {
      cDraws++; cVerts += n || 0;
      return drawElements(m, n, t, o);
    };
  }
  if (ctx.drawRangeElements) {
    var drawRangeElements = orig("drawRangeElements");
    ctx.drawRangeElements = function (m, s, e, n, t, o) {
      cDraws++; cVerts += n || 0;
      return drawRangeElements(m, s, e, n, t, o);
    };
  }
  var padScratch = null;
  if (ctx.bufferData) {
    var bufferData = orig("bufferData");
    ctx.bufferData = function (target, data, usage,
                               srcOffset, size) {
      // Pad uniform-buffer uploads to a multiple of 16 bytes:
      // the core's 1556-byte vertex-shader uniform upload must
      // physically cover its 1568-byte std140 block. Emscripten
      // calls the WebGL2 five-argument form (target, heap,
      // usage, srcOffset, size); the plain form passes a view.
      // Anything else passes through untouched, arguments and
      // all.
      if (target === ctx.UNIFORM_BUFFER && data &&
          typeof data.byteLength === "number") {
        if (size === undefined) { srcOffset = 0; size = data.byteLength; }
        if (size % 16 !== 0) {
          // One reused scratch buffer, grown only when a
          // bigger upload than any before arrives: padding
          // must not allocate per draw.
          var need = size + (16 - size % 16);
          if (!padScratch || padScratch.length < need) {
            padScratch = new Uint8Array(need);
          }
          var padded = padScratch.subarray(0, need);
          padded.set(new Uint8Array(data.buffer,
            data.byteOffset + srcOffset, size));
          padded.fill(0, size);
          cUboPadded++;
          return bufferData(target, padded, usage);
        }
      }
      return size === undefined
        ? bufferData(target, data, usage)
        : bufferData(target, data, usage, srcOffset, size);
    };
  }
  if (ctx.bindBufferRange) {
    var bindBufferRange = orig("bindBufferRange");
    ctx.bindBufferRange = function (target, index, buffer, offset, size) {
      if (target === ctx.UNIFORM_BUFFER) {
        cUboBinds++;
        if (diag.uboAlign && offset % diag.uboAlign !== 0) {
          cUboMis++;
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
      if (stride > 255) cBigStrides++;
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
  // Pacing, round 4. Battles's Dec 16 video after the async
  // present fix: 33-39 fps, core 18.5-24.1 ms, pres 0.13 ms.
  // Core + present alone allow ~47 fps, so ~7.5 ms a frame was
  // still spent or waited outside both. Code trace clears the
  // deadline grid: on overrun the old loop reset the deadline
  // to now and re-entered immediately, no quantization wait.
  // What it did pay every frame was a task hop: one frame per
  // tick, re-entry through a MessageChannel, with ack, audio
  // and bitmap-resolution messages interleaving, all under
  // screen-recording load on the Fold. So when behind
  // schedule, frames now run back-to-back in this task and
  // the hop is paid once per yield (every 4 frames or 90 ms,
  // so input, ack and stop still interleave). Only a frame
  // that finishes ahead of its 60 Hz slot waits, and only the
  // remainder. Debt is dropped every frame: scheduledStart
  // never accumulates catch-up bursts. The pill now shows
  // wait beside core and present, and period/other ride in
  // the notes, so core + pres + wait + other = period and
  // one screenshot names whatever is left.
  var now = performance.now();
  if (lastTickEnd) waitSum += now - lastTickEnd;
  if (now < scheduledStart - 0.5) {
    lastTickEnd = now;
    timer = setTimeout(tick, scheduledStart - now);
    return;
  }
  var taskStart = now, framesThisTask = 0;
  while (running) {
    var frameStart = performance.now();
    if (lastFrameStart) {
      periodSum += frameStart - lastFrameStart;
      periodCount++;
    }
    lastFrameStart = frameStart;
    scheduledStart =
      Math.max(scheduledStart, frameStart) + FRAME_MS;
    mod._pa_set_keys(keys);
    mod._pa_set_circle(circle[0], circle[1]);
    mod._pa_set_touch(touch[0], touch[1], touch[2]);
    var runStart = performance.now();
    if (mod._pa_run_frame() !== 1) {
      fail("The game stopped."); return;
    }
    lastRunMs = performance.now() - runStart;
    runMsSum += lastRunMs;
    if (lastRunMs > runMsMax) runMsMax = lastRunMs;
    timedFrames++;
    framesThisTask++;
    var presentStart = performance.now();
    presentFrame();
    presentMsSum += performance.now() - presentStart;
    drainAudio();
    if (probes && glCtx) {
      var err = glCtx.getError();
      if (err) { glError = err; glErrorCount++; }
    }
    now = performance.now();
    if (now < scheduledStart - 0.5) break; // ahead: wait rest
    if (framesThisTask >= 4 || now - taskStart >= 90) break;
    // Behind schedule: next frame starts now, no task hop.
  }
  if (timedFrames > 0) {
    diag.frameMs = Math.round(runMsSum / timedFrames * 10) / 10;
    diag.frameMsMax = Math.round(runMsMax * 10) / 10;
    diag.presentMs = Math.round(presentMsSum / timedFrames * 100) / 100;
    if (periodCount > 0) {
      diag.periodMs =
        Math.round(periodSum / periodCount * 10) / 10;
      diag.waitMs =
        Math.round(waitSum / periodCount * 10) / 10;
      diag.otherMs = Math.round((diag.periodMs - diag.frameMs -
        diag.presentMs - diag.waitMs) * 10) / 10;
    }
  }
  if (presentWaitCount > 0) {
    diag.presentWaitMs =
      Math.round(presentWaitSum / presentWaitCount * 10) / 10;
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
    shimFlush();
    post({ type: "stats", frames: mod._pa_frame_count(),
           screenNonzero: nonzero, glNonzero: glNonzero,
           glError: glError, glErrorCount: glErrorCount,
           cpuVertexDraws: mod._pa_cpu_vertex_draws(),
           diag: diag });
    runMsSum = 0; runMsMax = 0; presentMsSum = 0; timedFrames = 0;
    presentWaitSum = 0; presentWaitCount = 0;
    periodSum = 0; periodCount = 0; waitSum = 0;
  }
  if (now - lastSavesAt >= 2000) {
    lastSavesAt = now;
    sendSaves(false);
  }
  var wait = scheduledStart - performance.now();
  lastTickEnd = performance.now();
  if (wait > 0.5) {
    timer = setTimeout(tick, wait);
  } else {
    // Yield after a behind-schedule run so input, ack and
    // stop messages interleave, then re-enter at once. A
    // message channel, not setTimeout(0), whose nested-timer
    // clamp would add up to 4 ms of idle.
    tickChannel.port2.postMessage(0);
  }
}
var tickChannel = new MessageChannel();
tickChannel.port1.onmessage = function () { if (running) tick(); };

function presentFrame() {
  // The picture is handed to the page as an ImageBitmap, acked
  // by the page with at most two frames in flight: the present
  // PlayAgain ships for this core (the page shows bitmaps
  // through a bitmaprenderer). Drawing straight onto a
  // transferred page canvas is the guard's alternate path when
  // bitmaps arrive black.
  //
  // The snapshot is asynchronous: createImageBitmap captures
  // the canvas as it is at call time and resolves when the
  // copy is ready, so the GPU-completion wait overlaps the
  // next frame's core work. The synchronous
  // transferToImageBitmap it replaces blocked this thread
  // until the GPU finished, ~16 ms a frame on Battles's Fold
  // (Dec 16 video: core 18-21 ms, 27-33 fps), which is the
  // whole regression. If the async snapshot is refused, the
  // sync path takes over and diag.presentFallback says so in
  // the page's notes: counted, never silent.
  var nowMs = performance.now();
  lastPresentAt = nowMs;
  if (presentFb) { presentGuestFb(); return; }
  if (presentCanvas) return; // GL draws straight to the page canvas
  var now = performance.now();
  // Drop before paying the transfer, not after.
  if (inFlight >= 2 && now - lastAckAt < 1000) {
    diag.presentDropped++;
    return;
  }
  if (inFlight >= 2) inFlight = 0;
  if (inFlight === 0) lastAckAt = now;
  inFlight++;
  if (presentSyncOnly || typeof createImageBitmap !== "function") {
    presentFrameSync();
    return;
  }
  diag.presentAsync++;
  var seq = ++presentSeq;
  var start = performance.now();
  createImageBitmap(canvas).then(function (bitmap) {
    presentWaitSum += performance.now() - start;
    presentWaitCount++;
    if (!running || seq <= presentPostedSeq) {
      if (bitmap.close) bitmap.close();
      if (inFlight > 0) inFlight--;
      return;
    }
    presentPostedSeq = seq;
    post({ type: "frame", bitmap: bitmap }, [bitmap]);
  }, function () {
    presentSyncOnly = true;
    diag.presentFallback = 1;
    presentFrameSync();
  });
}

function presentFrameSync() {
  var bitmap;
  try { bitmap = canvas.transferToImageBitmap(); }
  catch (e) { if (inFlight > 0) inFlight--; return; }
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
      desynchronized: true,
      powerPreference: "high-performance" });
  } catch (e) { glCtx = null; }
  if (glCtx) installGlShim(glCtx, msg.precision || "fast");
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
  scheduledStart = performance.now();
  lastStatsAt = scheduledStart;
  lastSavesAt = scheduledStart;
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
