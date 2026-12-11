// More Games service worker: serves added games from IndexedDB under
// more-games-play/<slug>/... so they play offline after Add.
// Anything not stored falls back to the vendored games/<slug>/ path.
"use strict";
var DB = "out-of-the-box-more-games", STORE = "files";
var TYPES = {
  html: "text/html", js: "text/javascript", css: "text/css",
  json: "application/json", png: "image/png", jpg: "image/jpeg",
  jpeg: "image/jpeg", gif: "image/gif", svg: "image/svg+xml",
  webp: "image/webp", mp3: "audio/mpeg", ogg: "audio/ogg",
  wav: "audio/wav", wasm: "application/wasm", txt: "text/plain",
  woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf"
};
self.addEventListener("install", function (e) { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
function idbGet(key) {
  return new Promise(function (res) {
    var r = indexedDB.open(DB, 1);
    r.onsuccess = function () {
      var g = r.result.transaction(STORE, "readonly").objectStore(STORE).get(key);
      g.onsuccess = function () { res(g.result || null); };
      g.onerror = function () { res(null); };
    };
    r.onerror = function () { res(null); };
  });
}
self.addEventListener("fetch", function (e) {
  var url = new URL(e.request.url);
  var m = url.pathname.match(/\/more-games-play\/([^/]+)\/(.+)$/);
  if (!m) return;
  var slug = decodeURIComponent(m[1]), path = decodeURIComponent(m[2]);
  e.respondWith(idbGet(slug + "/" + path).then(function (blob) {
    if (blob) {
      var ext = (path.split(".").pop() || "").toLowerCase();
      return new Response(blob, {
        headers: { "Content-Type": TYPES[ext] || blob.type || "application/octet-stream" }
      });
    }
    var fallback = url.pathname.replace("/more-games-play/", "/games/");
    return fetch(fallback);
  }));
});
