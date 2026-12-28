/* Data comes from the network first, so signals are never older than they need to be. The cache is only for offline use. */
const CACHE = "signals-v96", SHELL = ["./", "style.css?v=96", "live.js?v=96", "crowd.js?v=96", "dominance.js?v=96", "feed.js?v=96", "patterns.js?v=96", "dips.js?v=96", "saved.js?v=96", "rsi.js?v=96", "tools.js?v=96", "draw.js?v=96", "calendar.js?v=96", "monitor.js?v=96", "setup_tests.js?v=96", "tryout.js?v=96", "trades.js?v=96", "setup_look.js?v=96", "coin.js?v=96", "app.js?v=96", "theme.js?v=96", "manifest.webmanifest", "fonts/PublicSans.woff2", "icons/icon-192.png?v=96", "icons/logo.svg?v=96"];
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
