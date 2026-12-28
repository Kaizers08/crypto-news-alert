/* Data comes from the network first, so signals are never older than they need to be. The cache is only for offline use. */
const CACHE = "signals-v108", SHELL = ["./", "style.css?v=108", "live.js?v=108", "crowd.js?v=108", "dominance.js?v=108", "feed.js?v=108", "patterns.js?v=108", "dips.js?v=108", "saved.js?v=108", "rsi.js?v=108", "tools.js?v=108", "draw.js?v=108", "calendar.js?v=108", "monitor.js?v=108", "setup_tests.js?v=108", "tryout.js?v=108", "play_tests.js?v=108", "plays.js?v=108", "range.js?v=108", "rektproof.js?v=108", "emotions.js?v=108", "trades.js?v=108", "setup_look.js?v=108", "coin.js?v=108", "app.js?v=108", "theme.js?v=108", "manifest.webmanifest", "fonts/PublicSans.woff2", "icons/icon-192.png?v=108", "icons/logo.svg?v=108"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("signals-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  // Files with a version in their address never change, so the saved copy is always right.
  if (new URL(e.request.url).search.startsWith("?v=")) return e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
  // "no-cache" asks the server every time, so an update is never hidden by a saved copy.
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then((r) => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
    return r;
  }).catch(async () => (await caches.match(e.request)) || Response.error()));
});
