const VERSION = "2.2.8";
const CACHE = `songbook-${VERSION}`;
const PRECACHE = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/tokens.css",
  "./css/base.css",
  "./css/layout.css",
  "./css/components.css",
  "./css/sheet.css",
  "./css/editor.css",
  "./css/print.css",
  "./data/lyrics/eagles-hotel-california.txt",
  "./data/lyrics/metallica-nothing-else-matters.txt",
  "./data/lyrics/the-beatles-let-it-be.txt",
  "./data/lyrics/yaakov-shwekey-ledavid.txt",
  "./data/lyrics/shuli-rand-hamelech-basade.txt",
  "./data/songs.json",
  "./js/config.js",
  "./js/app.js",
  "./js/core/ai-parse.js",
  "./js/core/backup.js",
  "./js/core/chart-text.js",
  "./js/core/columns.js",
  "./js/core/master-prompt.js",
  "./js/core/migrate-v1.js",
  "./js/core/search.js",
  "./js/core/song.js",
  "./js/core/strum.js",
  "./js/core/theory.js",
  "./js/data/repo.js",
  "./js/data/storage.js",
  "./js/ai/providers.js",
  "./js/ui/dialogs.js",
  "./js/ui/ai-run.js",
  "./js/ui/backup-flow.js",
  "./js/ui/html.js",
  "./js/ui/print.js",
  "./js/ui/pulse.js",
  "./js/ui/router.js",
  "./js/ui/shell.js",
  "./js/ui/service-worker.js",
  "./js/ui/shared-actions.js",
  "./js/ui/stage-mode.js",
  "./js/ui/toasts.js",
  "./js/ui/views/ai-add.js",
  "./js/ui/views/editor.js",
  "./js/ui/views/home.js",
  "./js/ui/views/library.js",
  "./js/ui/views/not-found.js",
  "./js/ui/views/setlist.js",
  "./js/ui/views/setlists.js",
  "./js/ui/views/settings.js",
  "./js/ui/views/shared.js",
  "./js/ui/views/song.js",
  "./js/ui/views/song-actions.js",
  "./js/ui/views/trash.js",
  "./assets/icons/icon.svg",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/icons/maskable-512.png",
  "./assets/icons/apple-touch-icon.png",
  "./assets/fonts/inter-latin-500.woff2",
  "./assets/fonts/inter-latin-700.woff2",
  "./assets/fonts/inter-latin-800.woff2",
  "./assets/fonts/jetbrains-mono-latin-500.woff2",
  "./assets/fonts/jetbrains-mono-latin-700.woff2",
  "./assets/fonts/noto-sans-hebrew-hebrew.woff2",
  "./assets/fonts/OFL.txt"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) =>
    Promise.all(keys.filter((key) => key.startsWith("songbook-") && key !== CACHE).map((key) => caches.delete(key)))
  ).then(() => self.clients.claim()));
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  event.respondWith(caches.open(CACHE).then(async (cache) => {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    } catch (error) {
      if (request.mode === "navigate") return (await cache.match("./index.html")) || Response.error();
      throw error;
    }
  }));
});
