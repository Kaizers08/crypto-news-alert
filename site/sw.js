/* Data comes from the network first, so signals are never older than they need to be. The cache is only for offline use. */
const CACHE = "signals-v117", SHELL = ["./", "style.css?v=117", "live.js?v=117", "crowd.js?v=117", "dominance.js?v=117", "feed.js?v=117", "patterns.js?v=117", "dips.js?v=117", "saved.js?v=117", "rsi.js?v=117", "tools.js?v=117", "draw.js?v=117", "calendar.js?v=117", "monitor.js?v=117", "setup_tests.js?v=117", "tryout.js?v=117", "play_tests.js?v=117", "plays.js?v=117", "range.js?v=117", "rektproof.js?v=117", "rekt_guide.js?v=117", "emotions.js?v=117", "trades.js?v=117", "setup_look.js?v=117", "setup_guide.js?v=117", "coin.js?v=117", "app.js?v=117", "theme.js?v=117", "manifest.webmanifest", "fonts/PublicSans.woff2", "icons/icon-192.png?v=117", "icons/logo.svg?v=117"];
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
