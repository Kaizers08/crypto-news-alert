/* Data comes from the network first, so signals are never older than they need to be. The cache is only for offline use. */
const CACHE = "signals-v111", SHELL = ["./", "style.css?v=111", "live.js?v=111", "crowd.js?v=111", "dominance.js?v=111", "feed.js?v=111", "patterns.js?v=111", "dips.js?v=111", "saved.js?v=111", "rsi.js?v=111", "tools.js?v=111", "draw.js?v=111", "calendar.js?v=111", "monitor.js?v=111", "setup_tests.js?v=111", "tryout.js?v=111", "play_tests.js?v=111", "plays.js?v=111", "range.js?v=111", "rektproof.js?v=111", "emotions.js?v=111", "trades.js?v=111", "setup_look.js?v=111", "coin.js?v=111", "app.js?v=111", "theme.js?v=111", "manifest.webmanifest", "fonts/PublicSans.woff2", "icons/icon-192.png?v=111", "icons/logo.svg?v=111"];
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
