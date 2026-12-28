/* Data comes from the network first, so signals are never older than they need to be. The cache is only for offline use. */
const CACHE = "signals-v89", SHELL = ["./", "style.css?v=89", "live.js?v=89", "crowd.js?v=89", "dominance.js?v=89", "feed.js?v=89", "patterns.js?v=89", "dips.js?v=89", "saved.js?v=89", "rsi.js?v=89", "tools.js?v=89", "draw.js?v=89", "calendar.js?v=89", "monitor.js?v=89", "setup_tests.js?v=89", "trades.js?v=89", "setup_look.js?v=89", "coin.js?v=89", "app.js?v=89", "theme.js?v=89", "manifest.webmanifest", "fonts/PublicSans.woff2", "icons/icon-192.png?v=89", "icons/logo.svg?v=89"];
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
