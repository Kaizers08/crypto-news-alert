/* Data comes from the network first, so signals are never older than they need to be. The cache is only for offline use. */
const CACHE = "signals-v74", SHELL = ["./", "style.css?v=74", "live.js?v=74", "crowd.js?v=74", "dominance.js?v=74", "feed.js?v=74", "patterns.js?v=74", "dips.js?v=74", "tools.js?v=74", "draw.js?v=74", "calendar.js?v=74", "monitor.js?v=74", "setup_tests.js?v=74", "trades.js?v=74", "app.js?v=74", "theme.js?v=74", "manifest.webmanifest", "fonts/PublicSans.woff2", "icons/icon-192.png"];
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
