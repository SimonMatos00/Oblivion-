function bytes(key) {
  return Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')), c => c.charCodeAt(0))
}

async function save(id, data) {
  const response = await fetch('/api/push', {
    method:'POST', headers:{'Content-Type':'application/json','X-Oblivion':'1'},
    signal:AbortSignal.timeout(12000),body:JSON.stringify({id,...data})
  })
  if (!response.ok) throw new Error('Falha ao atualizar inscrição')
}

export async function unsubscribeBrowser() {
  const reg = await navigator.serviceWorker?.getRegistration()
  const sub = await reg?.pushManager?.getSubscription()
  if (sub) await sub.unsubscribe()
  const notices = await reg?.getNotifications?.()
  notices?.forEach(n => n.close())
}

export async function changePush(id, on, restore = false) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false
  const reg = await navigator.serviceWorker.getRegistration()
  if (!reg?.active || !reg.pushManager) return false
  let sub = await reg.pushManager.getSubscription()
  if (!on) {
    if (sub) {
      await save(id,{ativo:false,endpoint:sub.endpoint})
      await unsubscribeBrowser()
    }
    return false
  }
  const response = await fetch('/api/push-chave',{cache:'no-store',signal:AbortSignal.timeout(8000)})
  if (!response.ok) return false
  const {chave} = await response.json()
  if (!chave) return false
  const key = bytes(chave)
  if (sub && new Uint8Array(sub.options.applicationServerKey).toString() !== key.toString()) {
    await sub.unsubscribe()
    sub = null
  }
  if (!sub && restore) return false
  if (!sub) sub = await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key})
  await save(id,{ativo:true,assinatura:sub.toJSON(),chave,fuso:Intl.DateTimeFormat().resolvedOptions().timeZone})
  return true
}
