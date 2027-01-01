/* Data comes from the network first, so signals are never older than they need to be. The cache is only for offline use. */
const CACHE = "signals-v119", SHELL = ["./", "style.css?v=119", "live.js?v=119", "crowd.js?v=119", "dominance.js?v=119", "feed.js?v=119", "patterns.js?v=119", "dips.js?v=119", "saved.js?v=119", "rsi.js?v=119", "tools.js?v=119", "draw.js?v=119", "calendar.js?v=119", "monitor.js?v=119", "setup_tests.js?v=119", "tryout.js?v=119", "play_tests.js?v=119", "plays.js?v=119", "range.js?v=119", "rektproof.js?v=119", "total3.js?v=119", "rekt_guide.js?v=119", "emotions.js?v=119", "trades.js?v=119", "setup_look.js?v=119", "setup_guide.js?v=119", "losses.js?v=119", "coin.js?v=119", "app.js?v=119", "theme.js?v=119", "manifest.webmanifest", "fonts/PublicSans.woff2", "icons/icon-192.png?v=119", "icons/logo.svg?v=119"];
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
