const CACHE = "mfs-v3"
const STATIC = [
  "/ranking",
  "/insights",
  "/news",
  "/recommend",
  "/manifest.json",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-512.png",
]

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    // 다른 화면의 오류와 관계없이 최신 홈을 먼저 확보한다.
    await cache.add(new Request("/", { cache: "reload" }))
    await cache.addAll(STATIC).catch(() => {})
    await self.skipWaiting()
  })())
})

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys()
    const old = keys.filter((key) => /^mfs-v\d+$/.test(key) && key !== CACHE)
    await Promise.all(old.map((key) => caches.delete(key)))
    await self.clients.claim()
  })())
})

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return
  const url = new URL(e.request.url)
  // API, admin 요청은 네트워크 우선
  if (url.pathname.startsWith("/api") || url.pathname.startsWith("/admin")) return
  // 문서 이동은 네트워크 우선, 오프라인이면 캐시된 경로로 대체
  if (e.request.mode === "navigate") {
    const network = fetch(e.request)
    // 온라인에서 홈을 열 때마다 오프라인 소개도 같은 내용으로 갱신한다.
    if (url.origin === self.location.origin && url.pathname === "/" && !url.search) {
      e.waitUntil(network.then((res) => {
        if (!res.ok || res.redirected || !res.headers.get("content-type")?.includes("text/html")) return
        const copy = res.clone()
        return caches.open(CACHE).then((cache) => cache.put("/", copy))
      }).catch(() => {}))
    }
    e.respondWith(network.catch(async () => {
      const cache = await caches.open(CACHE)
      return (await cache.match(e.request)) || (await cache.match("/")) || Response.error()
    }))
    return
  }

  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok && url.origin === self.location.origin && (url.pathname !== "/" || url.search)) {
          const clone = res.clone()
          caches.open(CACHE).then((c) => c.put(e.request, clone))
        }
        return res
      })
      .catch(() => caches.match(e.request, { cacheName: CACHE }))
  )
})
