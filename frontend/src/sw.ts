/// <reference lib="webworker" />

const SHELL_CACHE = "sparkmail-shell-v1";
const SHELL_ASSETS = ["/", "/index.html", "/logo.svg"];

const sw = self as unknown as ServiceWorkerGlobalScope;

sw.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => sw.skipWaiting()),
  );
});

sw.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== SHELL_CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => sw.clients.claim()),
  );
});

// Security invariant: NEVER cache `/api/*`, `/jmap*`, or authenticated mail bodies into CacheStorage.
sw.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/jmap") ||
    url.pathname.startsWith("/ws/")
  ) {
    return;
  }
  event.respondWith(caches.match(req).then((cached) => cached ?? fetch(req)));
});

sw.addEventListener("message", (event) => {
  const payload = event.data as { type?: unknown } | null;
  if (payload?.type === "CLEAR_CACHE") {
    event.waitUntil(
      caches
        .keys()
        .then((keys) => Promise.all(keys.map((k) => caches.delete(k)))),
    );
  }
});
