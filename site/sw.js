/* Data comes from the network first, so signals are never older than they need to be. The cache is only for offline use. */
const CACHE = "signals-v115", SHELL = ["./", "style.css?v=115", "live.js?v=115", "crowd.js?v=115", "dominance.js?v=115", "feed.js?v=115", "patterns.js?v=115", "dips.js?v=115", "saved.js?v=115", "rsi.js?v=115", "tools.js?v=115", "draw.js?v=115", "calendar.js?v=115", "monitor.js?v=115", "setup_tests.js?v=115", "tryout.js?v=115", "play_tests.js?v=115", "plays.js?v=115", "range.js?v=115", "rektproof.js?v=115", "emotions.js?v=115", "trades.js?v=115", "setup_look.js?v=115", "coin.js?v=115", "app.js?v=115", "theme.js?v=115", "manifest.webmanifest", "fonts/PublicSans.woff2", "icons/icon-192.png?v=115", "icons/logo.svg?v=115"];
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
