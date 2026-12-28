/* Data comes from the network first, so signals are never older than they need to be. The cache is only for offline use. */
const CACHE = "signals-v114", SHELL = ["./", "style.css?v=114", "live.js?v=114", "crowd.js?v=114", "dominance.js?v=114", "feed.js?v=114", "patterns.js?v=114", "dips.js?v=114", "saved.js?v=114", "rsi.js?v=114", "tools.js?v=114", "draw.js?v=114", "calendar.js?v=114", "monitor.js?v=114", "setup_tests.js?v=114", "tryout.js?v=114", "play_tests.js?v=114", "plays.js?v=114", "range.js?v=114", "rektproof.js?v=114", "emotions.js?v=114", "trades.js?v=114", "setup_look.js?v=114", "coin.js?v=114", "app.js?v=114", "theme.js?v=114", "manifest.webmanifest", "fonts/PublicSans.woff2", "icons/icon-192.png?v=114", "icons/logo.svg?v=114"];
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
