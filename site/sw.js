/* Data comes from the network first, so signals are never older than they need to be. The cache is only for offline use. */
const CACHE = "signals-v103", SHELL = ["./", "style.css?v=103", "live.js?v=103", "crowd.js?v=103", "dominance.js?v=103", "feed.js?v=103", "patterns.js?v=103", "dips.js?v=103", "saved.js?v=103", "rsi.js?v=103", "tools.js?v=103", "draw.js?v=103", "calendar.js?v=103", "monitor.js?v=103", "setup_tests.js?v=103", "tryout.js?v=103", "play_tests.js?v=103", "plays.js?v=103", "range.js?v=103", "rektproof.js?v=103", "emotions.js?v=103", "trades.js?v=103", "setup_look.js?v=103", "coin.js?v=103", "app.js?v=103", "theme.js?v=103", "manifest.webmanifest", "fonts/PublicSans.woff2", "icons/icon-192.png?v=103", "icons/logo.svg?v=103"];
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
