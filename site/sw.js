/* Data comes from the network first, so signals are never older than they need to be. The cache is only for offline use. */
const CACHE = "signals-v116", SHELL = ["./", "style.css?v=116", "live.js?v=116", "crowd.js?v=116", "dominance.js?v=116", "feed.js?v=116", "patterns.js?v=116", "dips.js?v=116", "saved.js?v=116", "rsi.js?v=116", "tools.js?v=116", "draw.js?v=116", "calendar.js?v=116", "monitor.js?v=116", "setup_tests.js?v=116", "tryout.js?v=116", "play_tests.js?v=116", "plays.js?v=116", "range.js?v=116", "rektproof.js?v=116", "rekt_guide.js?v=116", "emotions.js?v=116", "trades.js?v=116", "setup_look.js?v=116", "coin.js?v=116", "app.js?v=116", "theme.js?v=116", "manifest.webmanifest", "fonts/PublicSans.woff2", "icons/icon-192.png?v=116", "icons/logo.svg?v=116"];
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
