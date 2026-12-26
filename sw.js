/* Lightweight App-Shell Service Worker for OSSSC MPHW(F) CBT Portal v3.2 (GitHub Pages) */
const CACHE_NAME = "osssc-cbt-v13";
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

  // Network-First with cache fallback for ALL same-origin HTML/CSS/JS/JSON assets
  // and dynamic routes so GitHub Pages updates appear immediately when online.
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
});
