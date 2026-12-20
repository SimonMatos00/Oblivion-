export function duration(minutes) {
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor(minutes % 1440 / 60)
  const rest = minutes % 60
  return [days && days + (days === 1 ? ' dia' : ' dias'),
    hours && hours + (hours === 1 ? ' hora' : ' horas'),
    rest && rest + (rest === 1 ? ' minuto' : ' minutos')].filter(Boolean).join(' e ')
}

export function occurrence(item, now) {
  const due = Date.parse(item.due)
  if (!item.due || item.done || !Number.isFinite(due)) return null
  if (now < due) {
    return item.lead > 0 && now >= due - item.lead * 60000
      ? item.due + '#before-' + item.lead : null
  }
  const slot = item.hourly ? Math.floor((now - due) / 3600000) : 0
  return slot ? item.due + '#' + slot : item.due
}

async function loadReminders(userId) {
  const response = await fetch('/api/sessao', {cache:'no-store', signal:AbortSignal.timeout(8000)})
  if (!response.ok) return
  const {user} = await response.json()
  if (user?.id !== userId) return
  const rows = new Map()
  for (const item of user.notas) {
    if (item.due && !item.done) rows.set(item.id, item)
  }
  return {icon:await portrait(user.foto), rows}
}

export function checkReminders(userId, pending, cancelled) {
  const now = Date.now()
  // Uma única consulta por rodada, apenas se algum aviso precisar ser enviado.
  let session
  for (const item of pending) {
    const slot = occurrence(item, now)
    if (!slot) continue
    const flag = 'oblivion.notice.' + userId + '.' + item.id
    if (localStorage.getItem(flag) === slot) continue
    sendReminder(userId, item, now, slot, flag, cancelled, () => session ??= loadReminders(userId))
      .catch(() => console.warn('Falha ao enviar aviso'))
  }
}

async function sendReminder(userId, item, now, slot, flag, cancelled, getSession) {
  async function deliver() {
    if (cancelled() || localStorage.getItem(flag) === slot) return
    // Confirm that another tab or device hasn't completed the reminder.
    const account = await getSession()
    const current = account?.rows.get(item.id)
    if (!current || occurrence(current, Date.now()) !== slot) return
    const date = new Date(current.due)
    const time = date.toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'})
    const remaining = Math.ceil((date.getTime() - now) / 60000)
    const prefix = remaining > 0 ? 'Em ' + duration(remaining) : slot !== current.due ? 'Ainda pendente' : 'Lembrete'
    const body = [current.body,current.notes].filter(Boolean).join('\n').trim() || prefix + ' · ' + time
    const options = {
      body, tag:userId + '-' + item.id, renotify:true, silent:false, icon:account.icon,
      vibrate:[180,90,180], data:{id:userId,item:current.id,due:current.due}
    }
    const reg = await navigator.serviceWorker?.getRegistration()
    if (cancelled() || localStorage.getItem(flag) === slot) return
    window.dispatchEvent(new CustomEvent('oblivion:aviso',{detail:options.data}))
    if (reg?.active) await reg.showNotification(current.title, {...options,actions:[{action:'concluir',title:'Concluir'}]})
    else new Notification(current.title, options)
    localStorage.setItem(flag, slot)
  }
  if (navigator.locks) await navigator.locks.request(flag, deliver)
  else await deliver()
}
export async function portrait(photo) {
  if (!photo) return '/eagle-192.png'
  try {
    const image = new Image()
    image.src = photo
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const ctx = canvas.getContext('2d')
    ctx.arc(128,128,128,0,Math.PI*2)
    ctx.clip()
    const size = Math.min(image.width,image.height)
    ctx.drawImage(image,(image.width-size)/2,(image.height-size)/2,size,size,0,0,256,256)
    return canvas.toDataURL('image/png')
  } catch {
    return '/eagle-192.png'
  }
}

