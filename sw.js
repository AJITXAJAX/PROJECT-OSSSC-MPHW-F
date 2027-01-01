/* App-Shell Service Worker — OSSSC MPHW(F) Practice Portal */
const CACHE_NAME = "osssc-portal-v46";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./m3-tokens.css",
  "./styles.css",
  "./config.js",
  "./portal-fx.js",
  "./m3-select.js",
  "./app.js",
  "./revision-lab.js",
  "./skill-lab.js",
  "./podcast-lab.js",
  "./study-coach.js",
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

  // Never cache Google Apps Script API responses
  if (
    url.hostname === "script.google.com" ||
    url.hostname === "script.googleusercontent.com" ||
    url.hostname.endsWith(".script.google.com") ||
    url.hostname.endsWith(".script.googleusercontent.com")
  ) {
    event.respondWith(fetch(req));
    return;
  }

  // Network-first with cache fallback for same-origin app shell assets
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
