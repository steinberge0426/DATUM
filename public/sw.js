/* DATUM service worker.
 * - App shell + visited pages: network-first, falling back to the last cached copy, then /offline.
 * - Hashed build assets and /vendor/ (the barcode reader's WebAssembly): cache-first (immutable).
 * - API calls: never cached. Workout logging is offline-safe through the client outbox.
 */
const VERSION = "datum-v3";
const SHELL = `${VERSION}-shell`;
const PAGES = `${VERSION}-pages`;
const ASSETS = `${VERSION}-assets`;
const PRECACHE = ["/offline", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  // Sent on sign-in / sign-out so one person's cached pages never show for another.
  if (event.data && event.data.type === "clear-user-cache") {
    event.waitUntil(caches.delete(PAGES));
  }
});

function isCacheablePage(url) {
  return !url.pathname.startsWith("/api/") && !url.pathname.startsWith("/login") && !url.pathname.startsWith("/signup") && !url.pathname.startsWith("/dev/");
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/vendor/")) {
    event.respondWith(
      caches.open(ASSETS).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
    return;
  }

  const isNavigation = req.mode === "navigate";
  const isRsc = req.headers.get("RSC") === "1" || url.searchParams.has("_rsc");
  if (!isNavigation && !isRsc) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(PAGES);
      try {
        const res = await fetch(req);
        if (res.ok && !res.redirected && isCacheablePage(url)) cache.put(req, res.clone());
        return res;
      } catch {
        const hit = await cache.match(req, { ignoreVary: true });
        if (hit) return hit;
        if (isNavigation) {
          const offline = await caches.match("/offline");
          if (offline) return offline;
        }
        return new Response("", { status: 503, statusText: "Offline" });
      }
    })(),
  );
});
