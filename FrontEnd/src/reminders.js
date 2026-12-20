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
  return {nome:user.nome, foto:user.foto, rows}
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
    const today = date.toDateString() === new Date(now).toDateString()
    const greeting = account.nome ? 'Olá, ' + account.nome + '!' : 'Olá!'
    const remaining = Math.ceil((date.getTime() - now) / 60000)
    const prefix = remaining > 0 ? 'Em ' + duration(remaining) + ': ' : slot !== current.due ? 'Ainda pendente: ' : today ? 'Hoje você tem ' : 'Lembrete: '
    const body = prefix + current.title + (today ? '' : ' em ' + date.toLocaleDateString('pt-BR')) + ' às ' + time + '.'
    const options = {
      body, tag:userId + '-' + item.id, renotify:true, icon:account.foto || '/eagle-192.png',
      vibrate:[180,90,180], data:{id:userId,item:current.id,due:current.due}
    }
    const reg = await navigator.serviceWorker?.getRegistration()
    if (cancelled() || localStorage.getItem(flag) === slot) return
    if (reg?.active) await reg.showNotification(greeting, {...options,actions:[{action:'concluir',title:'Concluir'}]})
    else new Notification(greeting, options)
    localStorage.setItem(flag, slot)
  }
  if (navigator.locks) await navigator.locks.request(flag, deliver)
  else await deliver()
}
