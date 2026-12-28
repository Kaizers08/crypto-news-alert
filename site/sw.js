/* Data comes from the network first, so signals are never older than they need to be. The cache is only for offline use. */
const CACHE = "signals-v109", SHELL = ["./", "style.css?v=109", "live.js?v=109", "crowd.js?v=109", "dominance.js?v=109", "feed.js?v=109", "patterns.js?v=109", "dips.js?v=109", "saved.js?v=109", "rsi.js?v=109", "tools.js?v=109", "draw.js?v=109", "calendar.js?v=109", "monitor.js?v=109", "setup_tests.js?v=109", "tryout.js?v=109", "play_tests.js?v=109", "plays.js?v=109", "range.js?v=109", "rektproof.js?v=109", "emotions.js?v=109", "trades.js?v=109", "setup_look.js?v=109", "coin.js?v=109", "app.js?v=109", "theme.js?v=109", "manifest.webmanifest", "fonts/PublicSans.woff2", "icons/icon-192.png?v=109", "icons/logo.svg?v=109"];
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
