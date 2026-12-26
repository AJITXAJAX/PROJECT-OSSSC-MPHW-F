/* Lightweight App-Shell Service Worker for OSSSC MPHW(F) CBT Portal v3.0 (GitHub Pages) */
const CACHE_NAME = "osssc-cbt-v10";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./admin.html",
  "./styles.css",
  "./m3-tokens.css",
  "./app.js",
  "./admin.js",
  "./speed-gym.js",
  "./config.js",
  "./motion-utils.js",
  "./syllabus-data.js",
  "./data/vocab-manifest.json",
  "./data/vocab/batch-01.json",
  "./manifest.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Strictly network-only for Google Apps Script endpoints (never cached)
  if (
    url.hostname === "script.google.com" ||
    url.hostname === "script.googleusercontent.com" ||
    url.hostname.endsWith(".script.google.com") ||
    url.hostname.endsWith(".script.googleusercontent.com")
  ) {
    event.respondWith(fetch(req));
    return;
  }

  const isDynamic =
    url.origin !== self.location.origin ||
    url.pathname.includes("/tests/") ||
    url.pathname.includes("/data/vocab/") ||
    url.pathname.endsWith("/config.js") ||
    url.search.includes("action=");

  // Network-first for config.js, CDN modules, vocab batches, and dynamic test JSON files
  if (isDynamic) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok && url.origin === self.location.origin) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  // Cache-first for static app shell assets
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return res;
      });
    })
  );
});
