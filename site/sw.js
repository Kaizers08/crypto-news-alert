/* Data comes from the network first, so signals are never older than they need to be. The cache is only for offline use. */
const CACHE = "signals-v98", SHELL = ["./", "style.css?v=98", "live.js?v=98", "crowd.js?v=98", "dominance.js?v=98", "feed.js?v=98", "patterns.js?v=98", "dips.js?v=98", "saved.js?v=98", "rsi.js?v=98", "tools.js?v=98", "draw.js?v=98", "calendar.js?v=98", "monitor.js?v=98", "setup_tests.js?v=98", "tryout.js?v=98", "plays.js?v=98", "range.js?v=98", "rektproof.js?v=98", "trades.js?v=98", "setup_look.js?v=98", "coin.js?v=98", "app.js?v=98", "theme.js?v=98", "manifest.webmanifest", "fonts/PublicSans.woff2", "icons/icon-192.png?v=98", "icons/logo.svg?v=98"];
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
