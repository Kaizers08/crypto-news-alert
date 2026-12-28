/* Data comes from the network first, so signals are never older than they need to be. The cache is only for offline use. */
const CACHE = "signals-v90", SHELL = ["./", "style.css?v=90", "live.js?v=90", "crowd.js?v=90", "dominance.js?v=90", "feed.js?v=90", "patterns.js?v=90", "dips.js?v=90", "saved.js?v=90", "rsi.js?v=90", "tools.js?v=90", "draw.js?v=90", "calendar.js?v=90", "monitor.js?v=90", "setup_tests.js?v=90", "trades.js?v=90", "setup_look.js?v=90", "coin.js?v=90", "app.js?v=90", "theme.js?v=90", "manifest.webmanifest", "fonts/PublicSans.woff2", "icons/icon-192.png?v=90", "icons/logo.svg?v=90"];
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
