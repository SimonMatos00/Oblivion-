const version = 'oblivion-65'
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
async function notificationIcon(id) {
  try {
    const cache = await caches.open('oblivion-avatar')
    const response = await cache.match('/notification-avatar')
    const avatar = await response?.json()
    if (avatar && avatar.id === id && avatar.foto?.startsWith('data:image/png;base64,')) return avatar.foto
  } catch {
    // O armazenamento do navegador pode estar indisponível.
  }
  return '/eagle-192.png'
}

async function showReminder(notice) {
  const options = {
    body:notice.body, tag:notice.tag, renotify:true, icon:await notificationIcon(notice.data?.id),
    silent:false, vibrate:[180,90,180], data:notice.data
  }
  if (notice.data?.item) options.actions = [{action:'concluir',title:'Concluir'}]
  await self.registration.showNotification(notice.title || 'Oblivion', options)
  const windows = await self.clients.matchAll({type:'window',includeUncontrolled:true})
  for (const client of windows) {
    if (client.visibilityState === 'visible') client.postMessage({type:'oblivion:aviso',data:notice.data})
  }
}

self.addEventListener('push', event => {
  const notice = event.data?.json()
  if (!notice?.body) return
  event.waitUntil(showReminder(notice))
})

async function completeReminder(data) {
  try {
    const response = await fetch('/api/concluir', {
      method:'POST',credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(10000),
      headers:{'Content-Type':'application/json','X-Oblivion':'1'},
      body:JSON.stringify({id:data.id,item:data.item,due:data.due})
    })
    return response.ok && (await response.json()).ok === true
  } catch {
    return false
  }
}

self.addEventListener('notificationclick', event => {
  const {data} = event.notification
  event.notification.close()
  event.waitUntil((async () => {
    const done = event.action === 'concluir' && data && await completeReminder(data)
    const windows = await self.clients.matchAll({type:'window',includeUncontrolled:true})
    if (done) {
      for (const client of windows) client.postMessage('oblivion.records')
      return
    }
    const app = windows.find(client => new URL(client.url).pathname === '/')
    if (app) {
      await app.focus()
      app.postMessage('oblivion:lembretes')
    } else await self.clients.openWindow('/#lembretes')
  })())
})






