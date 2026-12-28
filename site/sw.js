/* Data comes from the network first, so signals are never older than they need to be. The cache is only for offline use. */
const CACHE = "signals-v112", SHELL = ["./", "style.css?v=112", "live.js?v=112", "crowd.js?v=112", "dominance.js?v=112", "feed.js?v=112", "patterns.js?v=112", "dips.js?v=112", "saved.js?v=112", "rsi.js?v=112", "tools.js?v=112", "draw.js?v=112", "calendar.js?v=112", "monitor.js?v=112", "setup_tests.js?v=112", "tryout.js?v=112", "play_tests.js?v=112", "plays.js?v=112", "range.js?v=112", "rektproof.js?v=112", "emotions.js?v=112", "trades.js?v=112", "setup_look.js?v=112", "coin.js?v=112", "app.js?v=112", "theme.js?v=112", "manifest.webmanifest", "fonts/PublicSans.woff2", "icons/icon-192.png?v=112", "icons/logo.svg?v=112"];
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
