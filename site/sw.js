/* Data comes from the network first, so signals are never older than they need to be. The cache is only for offline use. */
const CACHE = "signals-v100", SHELL = ["./", "style.css?v=100", "live.js?v=100", "crowd.js?v=100", "dominance.js?v=100", "feed.js?v=100", "patterns.js?v=100", "dips.js?v=100", "saved.js?v=100", "rsi.js?v=100", "tools.js?v=100", "draw.js?v=100", "calendar.js?v=100", "monitor.js?v=100", "setup_tests.js?v=100", "tryout.js?v=100", "play_tests.js?v=100", "plays.js?v=100", "range.js?v=100", "rektproof.js?v=100", "trades.js?v=100", "setup_look.js?v=100", "coin.js?v=100", "app.js?v=100", "theme.js?v=100", "manifest.webmanifest", "fonts/PublicSans.woff2", "icons/icon-192.png?v=100", "icons/logo.svg?v=100"];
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
