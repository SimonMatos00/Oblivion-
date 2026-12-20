const version = 'oblivion-62'
const covers = new Set([
  '/lembretes-estrada.jpg', '/lembretes-panorama.webp',
  '/notas-costa.jpg', '/notas-panorama.webp',
  '/agenda-lago.jpg', '/agenda-panorama.webp'
])
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(version)
  const page = await fetch('/')
  const html = await page.clone().text()
  const assets = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map(m => m[1])
  await cache.addAll([...assets, '/eagle-512.png', '/flight.mp4', '/word.png', '/eagle.png'])
  await cache.put('/', page)
  await self.skipWaiting()
})()))
self.addEventListener('activate', event => event.waitUntil((async () => {
  const keys = await caches.keys()
  await Promise.all(keys.filter(key => /^oblivion-\d+$/.test(key) && key !== version)
    .map(key => caches.delete(key)))
  await self.clients.claim()
})()))

self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return
  event.respondWith((async () => {
    const cache = await caches.open(version)
    if (request.mode === 'navigate') {
      try { return await fetch(request, {signal: AbortSignal.timeout(4000)}) }
      catch { return await cache.match('/') || Response.error() }
    }
    const hit = await cache.match(request)
    if (hit) return hit
    const response = await fetch(request)
    if (covers.has(url.pathname) && !url.search && response.status === 200 &&
        response.headers.get('content-type')?.startsWith('image/')) {
      event.waitUntil(cache.put(request, response.clone()).catch(() => {}))
    }
    return response
  })())
})
self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil(self.clients.openWindow('/'))
})






