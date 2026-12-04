const CACHE_NAME = "segnalafacile-v3.2.2-20261204-raccolta-festivi";
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./map-enhancements.css",
  "./map-enhancements.js",
  "./map-live-fix.js",
  "./assistant-text-tools.css",
  "./assistant-text-tools.js",
  "./live-enhancements.css",
  "./live-enhancements.js",
  "./raccolta-integration.css",
  "./raccolta-integration.js",
  "./raccolta-integration.js?v=311",
  "./no-coords-reports.css",
  "./no-coords-reports.js",
  "./required-location.css",
  "./required-location.js",
  "./admin-subscriptions.js"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      Promise.allSettled(STATIC_ASSETS.map(asset => cache.add(asset)))
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(k => k.startsWith("segnalafacile") && k !== CACHE_NAME)
        .map(k => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

async function injectAdminSubscriptions(response, request) {
  try {
    const url = new URL(request.url);
    if (!/\/admin\.html$/i.test(url.pathname)) return response;
    if (!response.ok) return response;

    const type = response.headers.get("content-type") || "";
    if (!type.includes("text/html")) return response;

    let html = await response.text();

    if (!html.includes("admin-subscriptions.js")) {
      html = html.replace(
        /<\/body>/i,
        '  <script src="./admin-subscriptions.js?v=1"></script>\n</body>'
      );
    }

    // FIX ADMIN MOBILE:
    // la finestra Modifica Segnalazione/Luogo deve restare completamente
    // utilizzabile anche su smartphone e con tastiera aperta.
    if (!html.includes('id="sf-admin-modal-scroll-fix"')) {
      const modalFix = `
<style id="sf-admin-modal-scroll-fix">
  /* Modali Admin: altezza sempre dentro la viewport e scroll verticale interno */
  .modal-overlay{
    box-sizing:border-box !important;
    padding:
      max(10px, env(safe-area-inset-top))
      10px
      max(12px, env(safe-area-inset-bottom)) !important;
    overflow:hidden !important;
  }

  .modal-overlay .modal{
    box-sizing:border-box !important;
    max-height:calc(100vh - 24px) !important;
    max-height:calc(100dvh - 24px) !important;
    overflow-y:auto !important;
    overflow-x:hidden !important;
    overscroll-behavior:contain !important;
    -webkit-overflow-scrolling:touch !important;
    touch-action:pan-y !important;
    scrollbar-gutter:stable;
  }

  /* La modale di modifica mantiene i pulsanti sempre raggiungibili */
  #editModalOverlay .modal{
    padding-bottom:0 !important;
    scroll-padding-bottom:92px !important;
  }

  #editModalOverlay .modal > div:last-child{
    position:sticky !important;
    bottom:0 !important;
    z-index:20 !important;
    margin:18px -20px 0 !important;
    padding:
      12px 20px
      max(12px, env(safe-area-inset-bottom)) !important;
    background:
      linear-gradient(
        180deg,
        rgba(22,36,64,.90) 0%,
        #162440 24%,
        #162440 100%
      ) !important;
    border-top:1px solid rgba(255,255,255,.14) !important;
    box-shadow:0 -10px 26px rgba(0,0,0,.26) !important;
  }

  /* Anche la mappa attività resta dentro lo schermo */
  #activityAdminMapOverlay .modal{
    max-height:calc(100vh - 24px) !important;
    max-height:calc(100dvh - 24px) !important;
  }

  @media (max-width:700px){
    .modal-overlay{
      align-items:flex-start !important;
      padding:
        max(6px, env(safe-area-inset-top))
        6px
        max(8px, env(safe-area-inset-bottom)) !important;
    }

    .modal-overlay .modal{
      width:100% !important;
      max-width:100% !important;
      max-height:calc(100vh - 12px) !important;
      max-height:calc(100dvh - 12px) !important;
      margin:0 auto !important;
      padding:14px !important;
      border-radius:14px !important;
    }

    #editModalOverlay .modal{
      padding-bottom:0 !important;
    }

    #editModalOverlay .modal > div:last-child{
      margin:16px -14px 0 !important;
      padding:
        10px 14px
        max(10px, env(safe-area-inset-bottom)) !important;
      gap:8px !important;
      flex-wrap:wrap !important;
    }

    #editModalOverlay .modal > div:last-child button{
      flex:1 1 135px !important;
      min-height:48px !important;
      margin:0 !important;
    }

    #editDescrizione{
      min-height:160px !important;
      max-height:34dvh !important;
      resize:vertical !important;
    }

    #editPhotoPreview{
      grid-template-columns:repeat(2,minmax(0,1fr)) !important;
    }
  }
</style>`;

      html = html.replace(/<\/head>/i, `${modalFix}\n</head>`);
    }

    const headers = new Headers(response.headers);
    headers.delete("content-length");
    headers.set("cache-control", "no-cache");

    return new Response(html, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  } catch {
    return response;
  }
}

async function networkFirst(request) {
  try {
    const raw = await fetch(request, { cache: "no-store" });
    const response = await injectAdminSubscriptions(raw, request);

    if (request.method === "GET" && response.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (e) {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
    throw e;
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request, { ignoreSearch: true });
  const fresh = fetch(request).then(response => {
    if (response.ok) cache.put(request, response.clone()).catch(() => {});
    return response;
  }).catch(() => null);
  return cached || (await fresh) || Response.error();
}

self.addEventListener("push", event => {
  let payload = {};
  try { payload = event.data?.json() || {}; }
  catch { payload = { body: event.data?.text() || "Hai un nuovo promemoria per la raccolta." }; }

  const rawTarget = payload?.data?.url || "./#/raccolta";
  const targetUrl = String(rawTarget).includes("/Cassino-Raccolta/")
    ? "./#/raccolta"
    : rawTarget;

  event.waitUntil(
    self.registration.showNotification(
      payload.title || "Cassino Raccolta • Segnala Facile",
      {
        body: payload.body || "Hai un nuovo promemoria per la raccolta.",
        icon: "./icons/icon-192.png",
        badge: "./icons/icon-192.png",
        tag: payload.tag || "cassino-raccolta-push",
        data: { ...(payload.data || {}), url: targetUrl }
      }
    )
  );
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || "./#/raccolta";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
      for (const client of list) {
        if ("focus" in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      return clients.openWindow ? clients.openWindow(targetUrl) : undefined;
    })
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  if (request.mode === "navigate" || request.destination === "document") {
    event.respondWith(networkFirst(request));
    return;
  }

  const url = new URL(request.url);
  if (
    url.origin === self.location.origin &&
    /\.(?:js|css)$/i.test(url.pathname)
  ) {
    event.respondWith(networkFirst(request));
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith(staleWhileRevalidate(request));
  }
});
