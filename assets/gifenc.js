// Out of the Box — GifEnc (Stage 6).
//
// A tiny dependency-free animated GIF89a writer, so flipbooks can be
// saved to My Stuff as a real moving picture the shelf viewer can show.
// Fixed 256-colour palette (216-colour cube + 40 greys), LZW per the
// GIF spec. Input is raw pixels, no DOM needed:
//
//   GifEnc.encode([{ data: rgbaArray, delay: 12 }, ...], w, h) -> Blob
//   (delay in hundredths of a second; loops forever)
//
// Palette mapping composites alpha over white first — flipbook frames
// sit on white/paper backgrounds, so nothing is lost.
(function () {
  "use strict";

  var STEPS = [0, 51, 102, 153, 204, 255];
  var palette = [];
  var r, g, b, i;
  for (r = 0; r < 6; r++) for (g = 0; g < 6; g++) for (b = 0; b < 6; b++) {
    palette.push(STEPS[r], STEPS[g], STEPS[b]);
  }
  for (i = 0; i < 40; i++) {
    var grey = Math.round(i * 255 / 39);
    palette.push(grey, grey, grey);
  }
  while (palette.length < 256 * 3) palette.push(0, 0, 0);

  function indexOfPixel(pr, pg, pb, pa) {
    if (pa < 128) { pr = 255; pg = 255; pb = 255; }
    else if (pa < 255) {
      pr = Math.round(pr * pa / 255 + 255 * (255 - pa) / 255);
      pg = Math.round(pg * pa / 255 + 255 * (255 - pa) / 255);
      pb = Math.round(pb * pa / 255 + 255 * (255 - pa) / 255);
    }
    var mx = Math.max(pr, pg, pb), mn = Math.min(pr, pg, pb);
    if (mx - mn < 14) {
      return 216 + Math.min(39, Math.round(((pr + pg + pb) / 3) / 255 * 39));
    }
    var r6 = Math.round(pr / 51), g6 = Math.round(pg / 51), b6 = Math.round(pb / 51);
    return r6 * 36 + g6 * 6 + b6;
  }

  function toIndices(data, w, h) {
    var out = new Uint8Array(w * h);
    for (var p = 0, j = 0; p < out.length; p++, j += 4) {
      out[p] = indexOfPixel(data[j], data[j + 1], data[j + 2], data[j + 3]);
    }
    return out;
  }

  // GIF-variant LZW. Returns an array of bytes (unblocked).
  function lzw(indices) {
    var MIN = 8;
    var CLEAR = 1 << MIN;       // 256
    var EOI = CLEAR + 1;        // 257
    var bytes = [];
    var bitBuf = 0, bitCnt = 0;
    var codeSize, nextCode, dict;
    function reset() {
      dict = new Map();
      nextCode = EOI + 1;
      codeSize = MIN + 1;
    }
    function emit(code) {
      bitBuf |= code << bitCnt;
      bitCnt += codeSize;
      while (bitCnt >= 8) {
        bytes.push(bitBuf & 0xff);
        bitBuf >>= 8;
        bitCnt -= 8;
      }
    }
    reset();
    emit(CLEAR);
    var prefix = indices[0];
    for (var i = 1; i < indices.length; i++) {
      var k = indices[i];
      var key = prefix * 256 + k;
      var existing = dict.get(key);
      if (existing !== undefined) {
        prefix = existing;
        continue;
      }
      emit(prefix);
      if (nextCode < 4096) {
        dict.set(key, nextCode);
        nextCode++;
        if (nextCode > (1 << codeSize) && codeSize < 12) codeSize++;
      } else {
        emit(CLEAR);
        reset();
      }
      prefix = k;
    }
    emit(prefix);
    emit(EOI);
    if (bitCnt > 0) bytes.push(bitBuf & 0xff);
    return bytes;
  }

  function encode(frames, w, h) {
    var out = [];
    function push() { for (var i = 0; i < arguments.length; i++) out.push(arguments[i]); }
    function pushStr(s) { for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i)); }
    function u16(v) { push(v & 0xff, (v >> 8) & 0xff); }

    pushStr("GIF89a");
    u16(w); u16(h);
    push(0xf7, 0, 0); // global colour table, 256 entries
    for (var p = 0; p < palette.length; p++) out.push(palette[p]);
    // NETSCAPE2.0 looping extension (loop forever)
    push(0x21, 0xff, 0x0b);
    pushStr("NETSCAPE2.0");
    push(0x03, 0x01, 0x00, 0x00, 0x00);

    frames.forEach(function (fr) {
      var delay = Math.max(2, Math.round(fr.delay || 10));
      push(0x21, 0xf9, 0x04, 0x00, delay & 0xff, (delay >> 8) & 0xff, 0x00, 0x00);
      push(0x2c);
      u16(0); u16(0); u16(w); u16(h);
      push(0x00);
      push(8); // LZW minimum code size
      var data = lzw(toIndices(fr.data, w, h));
      for (var s = 0; s < data.length; s += 255) {
        var chunk = data.slice(s, s + 255);
        out.push(chunk.length);
        for (var c = 0; c < chunk.length; c++) out.push(chunk[c]);
      }
      push(0x00);
    });
    push(0x3b);
    var bytes = new Uint8Array(out);
    if (typeof Blob !== "undefined") return new Blob([bytes], { type: "image/gif" });
    return bytes;
  }

  var api = { encode: encode, _lzw: lzw, _toIndices: toIndices };
  if (typeof window !== "undefined") window.GifEnc = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
