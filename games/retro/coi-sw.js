// Cross-origin isolation shim for the Nintendo 3DS player ONLY.
//
// The Azahar 3DS core is threaded and needs SharedArrayBuffer,
// which browsers only hand out on cross-origin-isolated pages
// (COOP + COEP response headers). GitHub Pages and the box's own
// plain file serving send no such headers, so this service worker
// adds them — but ONLY to the 3DS player document
// (play.html?...&core=3ds) and to subresources that document asks
// for (recognised by their referrer). Every other request — the
// shelf, every other system, every other game — is left completely
// alone: this worker does not even call respondWith for them, so
// it cannot break or slow down anything else on the box.
//
// The 3DS player opens as its own top-level page (not in the
// shelf's frame) because an iframe cannot be cross-origin
// isolated inside a parent page that is not isolated itself
// (verified in headless Chrome 2026-12-12). First visit: the
// player registers this worker and reloads itself once; from
// then on the navigation comes through here and arrives isolated.
//
// Service workers need a secure context (https or localhost).
// On the box's plain-http address this file simply never runs,
// and the player shows a plain-words message instead.
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) {
  e.waitUntil(self.clients.claim());
});
function is3dsPlayer(url) {
  return /\/play\.html\?/.test(url) && /[?&]core=3ds(&|$)/.test(url);
}
self.addEventListener("fetch", function (e) {
  var req = e.request;
  var mine = is3dsPlayer(req.url) ||
             (req.referrer && is3dsPlayer(req.referrer));
  if (!mine) return; // not the 3DS player: hands off entirely
  e.respondWith(fetch(req).then(function (res) {
    if (res.status === 0) return res; // opaque: cannot rewrite
    var headers = new Headers(res.headers);
    headers.set("Cross-Origin-Opener-Policy", "same-origin");
    headers.set("Cross-Origin-Embedder-Policy", "require-corp");
    headers.set("Cross-Origin-Resource-Policy", "same-origin");
    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers: headers
    });
  }));
});
