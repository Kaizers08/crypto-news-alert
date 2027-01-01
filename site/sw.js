/* Data comes from the network first, so signals are never older than they need to be. The cache is only for offline use. */
const CACHE = "signals-v118", SHELL = ["./", "style.css?v=118", "live.js?v=118", "crowd.js?v=118", "dominance.js?v=118", "feed.js?v=118", "patterns.js?v=118", "dips.js?v=118", "saved.js?v=118", "rsi.js?v=118", "tools.js?v=118", "draw.js?v=118", "calendar.js?v=118", "monitor.js?v=118", "setup_tests.js?v=118", "tryout.js?v=118", "play_tests.js?v=118", "plays.js?v=118", "range.js?v=118", "rektproof.js?v=118", "rekt_guide.js?v=118", "emotions.js?v=118", "trades.js?v=118", "setup_look.js?v=118", "setup_guide.js?v=118", "losses.js?v=118", "coin.js?v=118", "app.js?v=118", "theme.js?v=118", "manifest.webmanifest", "fonts/PublicSans.woff2", "icons/icon-192.png?v=118", "icons/logo.svg?v=118"];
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
