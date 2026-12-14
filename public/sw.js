const V = "iskudan-v66";
const FIREBASE_MODULE_ROOT = "https://www.gstatic.com/firebasejs/10.14.1/";
const FIREBASE_MODULES = [
  "firebase-app.js",
  "firebase-auth.js",
  "firebase-firestore.js",
  "firebase-functions.js",
  "firebase-app-check.js",
];
const SHELL = [
  "./",
  "index.html",
  "offline.html",
  "manifest.webmanifest",
  "assets/css/app.css",
  "assets/icons/icon.svg",
  "assets/icons/icon-180.png",
  "assets/icons/icon-192.png",
  "assets/icons/icon-512.png",
  "assets/icons/icon-maskable-512.png",
  "assets/js/offline.js",
  "assets/js/members.js",
  "assets/js/admin.js",
  "assets/js/lineage-admin.js",
  "assets/js/lineage-core.js",
  "assets/js/open.js",
  "assets/js/auth-ui.js",
  "assets/js/common.js",
  "assets/js/config.js",
  "assets/js/data.js",
  "assets/js/firebase.js",
  "assets/js/reports.js",
  "assets/js/publish.js",
  "assets/js/notify-ui.js",
  "assets/js/qr.js",
  "assets/js/pay-ui.js",
  "assets/js/theme.js",
  "assets/js/i18n.js",
  "xubin/index.html",
  "admin/index.html",
  "dadweyne/index.html",
];

async function cacheFirebaseModules(cache) {
  const pending = FIREBASE_MODULES.map((path) => new URL(path, FIREBASE_MODULE_ROOT));
  const visited = new Set();
  let complete = true;
  while (pending.length && visited.size < 100) {
    const batch = pending.splice(0, 8).filter((url) => {
      if (!url.href.startsWith(FIREBASE_MODULE_ROOT) || visited.has(url.href)) return false;
      visited.add(url.href);
      return true;
    });
    await Promise.all(batch.map(async (url) => {
      const previous = await caches.match(url.href);
      try {
        const response = await fetch(url.href, { mode: "cors" });
        if (!response.ok || response.type === "opaque") {
          if (previous) await cache.put(url.href, previous);
          else complete = false;
          return;
        }
        const source = await response.clone().text();
        await cache.put(url.href, response);
        const imports = /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)["']([^"']+)["']/g;
        for (const match of source.matchAll(imports)) {
          const dependency = new URL(match[1], url);
          if (dependency.href.startsWith(FIREBASE_MODULE_ROOT) && !visited.has(dependency.href)) pending.push(dependency);
        }
      } catch {
        if (previous) await cache.put(url.href, previous);
        else complete = false;
      }
    }));
  }
  const rootsCached = await Promise.all(FIREBASE_MODULES.map((path) => cache.match(new URL(path, FIREBASE_MODULE_ROOT).href)));
  return complete && pending.length === 0 && rootsCached.every(Boolean);
}

async function cachedNavigation(request) {
  const url = new URL(request.url);
  const path = url.pathname.endsWith("/")
    ? `${url.pathname}index.html`
    : ["/xubin", "/admin", "/dadweyne"].includes(url.pathname) ? `${url.pathname}/index.html` : url.pathname;
  return (await caches.match(request, { ignoreSearch: true }))
    || (await caches.match(new URL(path, url.origin).href, { ignoreSearch: true }))
    || (await caches.match(new URL("/offline.html", url.origin).href));
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(V);
    await Promise.all(SHELL.map(async (path) => {
      const url = new URL(path, self.registration.scope);
      const response = await fetch(url.href);
      if (!response.ok) throw new Error(`Failed to cache app file: ${path}`);
      await cache.put(url.href, response);
    }));
    if (!await cacheFirebaseModules(cache)) throw new Error("Firebase SDK could not be cached for offline use.");
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key.startsWith("iskudan-") && key !== V).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const isFirebaseModule = url.href.startsWith(FIREBASE_MODULE_ROOT) && url.pathname.endsWith(".js");
  if (isFirebaseModule) {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok && response.type !== "opaque") {
          event.waitUntil(caches.open(V).then((cache) => cache.put(request, response.clone())));
        }
        return response;
      } catch {
        return cached || new Response("Firebase SDK is unavailable offline.", { status: 503, statusText: "Offline" });
      }
    })());
    return;
  }
  if (url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response.ok) {
        event.waitUntil(caches.open(V).then((cache) => cache.put(request, response.clone())));
      }
      return response;
    } catch {
      const cached = request.mode === "navigate"
        ? await cachedNavigation(request)
        : await caches.match(request, { ignoreSearch: true });
      return cached || new Response("Offline and no saved copy is available.", { status: 503, statusText: "Offline" });
    }
  })());
});
