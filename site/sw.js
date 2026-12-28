/* Data comes from the network first, so signals are never older than they need to be. The cache is only for offline use. */
const CACHE = "signals-v107", SHELL = ["./", "style.css?v=107", "live.js?v=107", "crowd.js?v=107", "dominance.js?v=107", "feed.js?v=107", "patterns.js?v=107", "dips.js?v=107", "saved.js?v=107", "rsi.js?v=107", "tools.js?v=107", "draw.js?v=107", "calendar.js?v=107", "monitor.js?v=107", "setup_tests.js?v=107", "tryout.js?v=107", "play_tests.js?v=107", "plays.js?v=107", "range.js?v=107", "rektproof.js?v=107", "emotions.js?v=107", "trades.js?v=107", "setup_look.js?v=107", "coin.js?v=107", "app.js?v=107", "theme.js?v=107", "manifest.webmanifest", "fonts/PublicSans.woff2", "icons/icon-192.png?v=107", "icons/logo.svg?v=107"];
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
