import Geral from './Geral'
import Calendario from './Calendario'
import { changePush } from './push'
import { checkReminders, duration } from './reminders'
import Configuracoes from './Configuracoes'
import { previous, remember } from './navigation'
import { useState, useEffect, useLayoutEffect, useRef, useMemo } from 'react'


const tabs = ['Configurações', 'Geral', 'Notas', 'Lembretes']
const tabIcons = {
  'Configurações': <>
    <path d="M4 6h3m4 0h9M4 12h10m4 0h2M4 18h5m4 0h7"/>
    <circle cx="9" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="11" cy="18" r="2"/>
  </>,
  Geral: <path d="M3 10 12 3l9 7v9a2 2 0 0 1-2 2h-4v-8H9v8H5a2 2 0 0 1-2-2Z"/>,
  Notas: <path d="M6 3h12a2 2 0 0 1 2 2v10l-6 6H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM14 21v-6h6M8 8h8M8 12h5"/>,
  Lembretes: <path d="M5 10a7 7 0 0 1 14 0c0 4 2 5 2 7H3c0-2 2-3 2-7ZM10 20a2.4 2.4 0 0 0 4 0M12 2v1"/>
}
const intervals = [5, 10, 15, 30, 60, 120, 1440]
const blank = { title: '', body: '', due: '' }

// Registros antigos podiam ter dois campos de texto.
function content(item) {
  return [item.body, item.notes].filter(Boolean).join('\n\n')
}
const permission = () => window.Notification?.permission ?? 'indisponível'

function ReminderBanner({user,busy,toggleDone}) {
  const [queue, setQueue] = useState([])
  const current = queue[0]
  const item = current && user.notas.find(i => i.id === current.item && i.due === current.due && !i.done)
  function dismiss() {
    setQueue(old => old.slice(1))
  }
  useEffect(() => {
    function receive(event) {
      const data = event.type === 'message'
        ? event.data?.type === 'oblivion:aviso' && event.data.data
        : event.detail
      if (document.hidden || data?.id !== user.id) return
      setQueue(old => old.some(n => n.item === data.item && n.due === data.due) ? old : [...old,data])
    }
    navigator.serviceWorker?.addEventListener('message',receive)
    window.addEventListener('oblivion:aviso',receive)
    return () => {
      navigator.serviceWorker?.removeEventListener('message',receive)
      window.removeEventListener('oblivion:aviso',receive)
    }
  }, [user.id])
  useEffect(() => {
    if (!current) return
    const timeout = setTimeout(dismiss,item ? 12000 : 0)
    return () => clearTimeout(timeout)
  }, [current,item])
  if (!item) return null
  return <div className="reminder-banner">
    <img src={user.foto || '/eagle-192.png'} alt=""/>
    <div role="alert">
      <b>{item.title}</b>
      <p>{content(item).trim() || item.due.slice(11,16)}</p>
    </div>
    <button aria-label="Fechar aviso" onClick={dismiss}>×</button>
    <button className="primary" disabled={busy} onClick={() => toggleDone(item)}>Concluir</button>
  </div>
}

export default function App({user, persist, logout, busy, error, configure, clearError, excluir}) {
  const items = user.notas
  const [view] = useState(() => previous?.id === user.id ? previous : {})
  const [hash, setHash] = useState(location.hash)
  const [query, search] = useState(hash === '#lembretes' ? '' : view.query ?? '')
  const [searchOpen, setSearchOpen] = useState(hash !== '#lembretes' && (view.searchOpen ?? Boolean(view.query)))
  const library = hash === '#anotacoes'
  const note = useMemo(() => hash.startsWith('#nota/')
    ? items.find(item => !item.due && hash === '#nota/' + encodeURIComponent(item.id))
    : null, [items, hash])
  const [filter, select] = useState(hash === '#lembretes' ? 'Lembretes' : note || library ? 'Notas' : tabs.includes(view.filter) ? view.filter : view.draft?.due ? 'Lembretes' : 'Notas')
  function openLibrary(withSearch = false, replace = false) {
    if (replace) history.replaceState(null, '', '#anotacoes')
    else {
      history.replaceState({listY:window.scrollY}, '')
      history.pushState({fromEditor:true}, '', '#anotacoes')
    }
    setHash('#anotacoes')
    search('')
    setSearchOpen(withSearch)
    window.scrollTo(0,0)
  }
  function backToLibrary() {
    if (history.state?.notePage) history.back()
    else openLibrary(false, true)
  }
  function closeNote() {
    history.replaceState(null, '', location.pathname + location.search)
    setHash('')
  }
  useEffect(() => {
    function openReminders(event) {
      if (event.data !== 'oblivion:lembretes') return
      closeNote()
      select('Lembretes')
      search('')
      setSearchOpen(false)
      window.scrollTo(0,0)
    }
    if (location.hash === '#lembretes') history.replaceState(null,'',location.pathname + location.search)
    navigator.serviceWorker?.addEventListener('message',openReminders)
    return () => navigator.serviceWorker?.removeEventListener('message',openReminders)
  }, [])
  useEffect(() => {
    function navigate() {
      setHash(location.hash)
      if (location.hash === '#anotacoes') {
        select('Notas')
        requestAnimationFrame(() => window.scrollTo(0, history.state?.listY ?? 0))
      } else if (location.hash.startsWith('#nota/')) {
        select('Notas')
        window.scrollTo(0,0)
      } else {
        requestAnimationFrame(() => window.scrollTo(0, history.state?.listY ?? 0))
      }
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])


  const category = useRef(null)
  const deleteDialog = useRef(null)
  const [pendingDelete, setPendingDelete] = useState(null)
  const direction = useRef(0)
  const swipe = useRef(null)

  useLayoutEffect(() => {
    const mobile = window.matchMedia('(max-width: 1023px)').matches
    const offset = direction.current * (mobile ? Math.min(28, Math.max(0, document.documentElement.clientWidth * 0.05 - 10)) : 28)
    direction.current = 0
    if (!offset || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const targets = mobile
      ? [...category.current.querySelectorAll(':scope > :not(.agenda, .agenda-hero), :scope > .agenda > :not(.agenda-hero)')]
      : [category.current]
    const motions = targets.map(target => target.animate([
      { opacity: 0, transform: 'translateX(' + offset + 'px)' },
      { opacity: 1, transform: 'translateX(0)' }
    ], { duration: 280, easing: 'cubic-bezier(.22,.72,.25,1)' }))
    return () => motions.forEach(motion => motion.cancel())
  }, [filter])

  function switchCategory(next) {
    if (next !== filter) setListOpen(false)
    if (next === filter && !note && !library) return
    direction.current = Math.sign(tabs.indexOf(next) - tabs.indexOf(filter))
    if (note || library) closeNote()
    select(next)
    if (next === 'Geral') choose(null)
    hideSearch()
    clearError()
    window.scrollTo(0,0)
  }

  const [drafts, setDrafts] = useState(() => view.drafts ?? {[view.draft?.due ? 'Lembretes' : 'Notas']:view.draft})
  const [day, choose] = useState(view.day ?? null)
  const canSearch = !note && ['Notas','Lembretes'].includes(filter)
  useLayoutEffect(() => {
    if (!canSearch || (filter === 'Notas' && !library)) return
    const button = document.querySelector('.search-toggle')
    const panel = document.getElementById('search-panel')
    function align() {
      const icon = button.getBoundingClientRect()
      const box = panel.getBoundingClientRect()
      panel.style.setProperty('--origin-x', (icon.left + icon.width / 2 - box.left) + 'px')
      panel.style.setProperty('--origin-y', (icon.top + icon.height / 2 - box.top) + 'px')
    }
    align()
    const observer = new ResizeObserver(align)
    observer.observe(button.closest('header'))
    if (searchOpen) panel.querySelector('input').focus({preventScroll:true})
    return () => observer.disconnect()
  }, [canSearch, searchOpen, filter, library])

  function hideSearch() {
    search('')
    setSearchOpen(false)
  }
  const reminders = filter === 'Lembretes'
  const reminderList = useRef(null)
  const [listOpen, setListOpen] = useState(false)
  function reviewReminders() {
    if (!reminders) switchCategory('Lembretes')
    else hideSearch()
    requestAnimationFrame(() => {
      reminderList.current?.focus({preventScroll:true})
      reminderList.current?.scrollIntoView({block:'start'})
    })
  }
  const storageWarning = user.limite > 0 && user.usado >= user.limite * .9 && (
    <div className="storage-warning" role="status">
      <b>{user.usado >= user.limite ? 'Armazenamento cheio' : 'Pouco espaço disponível'}</b>
      <p>Você usou {Math.min(100, Math.floor(user.usado * 100 / user.limite))}% do espaço da conta.
        {' '}Para continuar salvando, apague uma anotação ou um lembrete que não precisa mais.</p>
      <div>
        {items.some(item => !item.due) && <button onClick={() => {
          if (filter !== 'Notas') switchCategory('Notas')
          openLibrary()
        }}>Revisar notas</button>}
        {items.some(item => item.due) && <button onClick={reviewReminders}>Revisar lembretes</button>}
      </div>
    </div>
  )
  const capa = user.capas?.[reminders ? 'lembretes' : 'notas_capa']
  const original = drafts[filter] ?? blank
  const draft = original.notes ? {...original, body:content(original), notes:''} : original
  const dateTrigger = useRef(null)
  const eventDate = draft.datePart ?? draft.due?.slice(0,10) ?? ''
  const eventTime = draft.timePart ?? draft.due?.slice(11,16) ?? ''
  function schedule(datePart, timePart) {
    setDraft({...draft, datePart, timePart, due: datePart && timePart ? datePart + 'T' + timePart : ''})
  }
  const customLead = draft.customLead || (draft.lead > 0 && !intervals.includes(draft.lead))
  function setDraft(value) {
    setDrafts(old => ({...old, [filter]:value}))
  }

  useLayoutEffect(() => {
    const root = document.documentElement
    const meta = document.querySelector('meta[name="theme-color"]')
    root.dataset.tema = user.tema
    meta.content = user.tema === 'claro' ? '#ffffff' : '#000000'
    return () => {
      delete root.dataset.tema
      meta.content = '#000000'
    }
  }, [user.tema])

  const [status, update] = useState(permission)
  const noticeKey = 'oblivion.notifications.' + user.id
  const [noticeMode, setNoticeMode] = useState(() => localStorage.getItem(noticeKey) || 'on')
  const [panelOpen, setPanelOpen] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [noticeError, setNoticeError] = useState('')
  const panel = useRef(null)
  const active = noticeMode !== 'off' && status === 'granted'
  const background = noticeMode === 'push'
  const registered = useRef(false)

  useEffect(() => {
    if (!background || status !== 'granted' || registered.current) return
    let stopped = false
    changePush(user.id,true,true).catch(() => false).then(ok => {
      if (!stopped) {
        registered.current = ok
        if (!ok) setNoticeMode('on')
      }
    })
    return () => { stopped = true }
  }, [background,status,user.id])

  useEffect(() => {
    function sync(event) {
      if (event.key === noticeKey) {
        registered.current = event.newValue === 'push'
        setNoticeMode(event.newValue || 'on')
      }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [noticeKey])

  useEffect(() => {
    if (!panelOpen) return
    function outside(event) {
      if (!panel.current?.contains(event.target)) setPanelOpen(false)
    }
    function escape(event) {
      if (event.key === 'Escape') {
        setPanelOpen(false)
        panel.current?.querySelector('.bell').focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [panelOpen])

  async function changeNotices(on) {
    setNoticeError('')
    setWaiting(true)
    try {
      let current = permission()
      if (on && current === 'default') current = await Notification.requestPermission()
      update(current)
      if (on && current !== 'granted') {
        if (current === 'default') setNoticeError('Permissão não concedida. Os avisos continuam desligados.')
        return
      }
      const push = await changePush(user.id,on)
      registered.current = push
      const mode = !on ? 'off' : push ? 'push' : 'on'
      localStorage.setItem(noticeKey, mode)
      setNoticeMode(mode)
    } catch {
      if (on && permission() === 'granted') {
        localStorage.setItem(noticeKey, 'on')
        setNoticeMode('on')
        setNoticeError('O envio em segundo plano falhou. Avisos disponíveis com o app aberto.')
      } else setNoticeError('Não foi possível alterar os avisos neste navegador.')
    } finally {
      setWaiting(false)
    }
  }
  const [now, tick] = useState(Date.now)

  useLayoutEffect(() => {
    if (view.y == null) return
    window.scrollTo(0, view.y)
    const frame = requestAnimationFrame(() => window.scrollTo(0, view.y))
    return () => cancelAnimationFrame(frame)
  }, [view])

  useLayoutEffect(() => {
    function snapshot() {
      const input = document.querySelector('textarea:focus, input:focus')
      const focus = input ? {
        index: Array.from(document.querySelectorAll('input, textarea')).indexOf(input),
        start: input.selectionStart, end: input.selectionEnd, top: input.scrollTop
      } : null
      remember({ id: user.id, drafts, query, searchOpen, filter, day, y: window.scrollY, focus })
    }
    const timer = setTimeout(snapshot, 250)
    window.addEventListener('pagehide', snapshot)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('pagehide', snapshot)
    }
  }, [drafts, query, searchOpen, filter, day, user.id])

  useLayoutEffect(() => {
    if (!view.focus || view.filter === 'Configurações') return
    const { index, start, end, top } = view.focus
    const input = document.querySelectorAll('input, textarea')[index]
    if (!input) return
    input.focus({preventScroll:true})
    if (start != null) input.setSelectionRange(start, end)
    input.scrollTop = top
  }, [view])

  async function save(next) {
    if (await persist(next)) setDraft(blank)
  }

  useEffect(() => {
    const refresh = () => update(permission())
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  useLayoutEffect(() => {
    if (!reminders && filter !== 'Geral') return
    let timer
    function refreshTime() {
      clearTimeout(timer)
      const time = Date.now()
      tick(time)
      const next = new Date(time)
      if (reminders) next.setSeconds(60, 0)
      else next.setHours(24, 0, 0, 0)
      timer = setTimeout(refreshTime, next.getTime() - time)
    }
    refreshTime()
    window.addEventListener('focus', refreshTime)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', refreshTime)
    }
  }, [filter, reminders])

  useEffect(() => {
    if (!active || background) return
    const pending = items.filter(item => item.due && !item.done)
    if (!pending.length) return
    let cancelled = false
    const check = () => checkReminders(user.id, pending, () => cancelled)
    check()
    let timer
    function scheduleCheck() {
      const now = Date.now()
      let next = now + 60000
      for (const item of pending) {
        const due = Date.parse(item.due)
        const early = due - (item.lead || 0) * 60000
        if (early > now) next = Math.min(next,early)
        if (due > now) next = Math.min(next,due)
        else if (item.hourly && Number.isFinite(due)) next = Math.min(next,now + 3600000 - (now-due)%3600000)
      }
      timer = setTimeout(() => { check(); scheduleCheck() }, Math.max(1,next-Date.now()))
    }
    scheduleCheck()
    window.addEventListener('online',check)
    window.addEventListener('focus',check)
    return () => {
      cancelled = true
      clearTimeout(timer)
      window.removeEventListener('online',check)
      window.removeEventListener('focus',check)
    }
  }, [items, active, background, user.id])

  async function toggleDone(item) {
    const done = !item.done
    if (!await persist(items.map(row => row.id === item.id ? {...row, done} : row))) return
    if (draft.id === item.id) setDraft({...draft, done})
    if (done) {
      const reg = await navigator.serviceWorker?.getRegistration()
      const notices = await reg?.getNotifications?.({tag:user.id + '-' + item.id})
      notices?.forEach(notice => notice.close())
    }
  }

  async function submit(event) {
    event.preventDefault()
    if (!draft.title.trim()) return
    if (reminders && !eventDate) {
      dateTrigger.current.click()
      return
    }
    const record = {...draft}
    delete record.datePart
    delete record.timePart
    delete record.customLead
    delete record.notes
    await save([{ ...record, done: items.find(row => row.id === draft.id)?.done ?? false, id: draft.id || crypto.randomUUID() }, ...items.filter(i => i.id !== draft.id)])
    search('')
  }

  function field(name) {
    return { value: draft[name] ?? '', onChange: e => setDraft({...draft, [name]: e.target.value}) }
  }

  const results = useMemo(() => {
    if (!canSearch || (!library && !reminders)) return []
    const term = query.toLowerCase()
    return items.filter(i => Boolean(i.due) === reminders &&
      (!term || [i.title, i.body, i.notes].join(' ').toLowerCase().includes(term)))
  }, [items, canSearch, library, reminders, query])

  const stackable = reminders && results.length > 1 && !query
  const stacked = stackable && !listOpen
  const name = user.nome?.trim() || 'usuário'
  const noticeLabel = active ? 'Notificações ligadas' : 'Notificações desligadas'
  const bell = <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M18 9a6 6 0 0 0-12 0c0 5-2.5 6-2.5 8h17C20.5 15 18 14 18 9ZM10 20a2.4 2.4 0 0 0 4 0"/>
    {active ? <circle cx="19" cy="5" r="3.4" fill="currentColor" stroke="var(--bell-bg)"/>
      : status === 'default' ? <path d="M19 2v6m-3-3h6"/> : <path d="M3 3l18 18"/>}
  </svg>

  function startSwipe(event) {
    swipe.current = null
    if (event.touches.length !== 1 || !window.matchMedia('(max-width: 1023px)').matches ||
        panelOpen || pendingDelete || !window.getSelection()?.isCollapsed ||
        event.target.closest('input, textarea, select, label, [contenteditable], dialog, nav, #notice-panel, .reminder-banner')) return
    const {clientX, clientY} = event.touches[0]
    // Preserve os gestos de navegação do sistema nas bordas.
    if (clientX < 20 || clientX > window.innerWidth - 20) return
    swipe.current = {x:clientX, y:clientY, filter}
  }

  function trackSwipe(event) {
    const start = swipe.current
    if (!start) return
    const touch = event.touches[0]
    if (event.touches.length !== 1 ||
        Math.abs(touch.clientY - start.y) > Math.max(12, Math.abs(touch.clientX - start.x))) {
      swipe.current = null
    }
  }

  function endSwipe(event) {
    const start = swipe.current
    swipe.current = null
    if (!start || start.filter !== filter || event.touches.length || !window.getSelection()?.isCollapsed) return
    const {clientX, clientY} = event.changedTouches[0]
    const dx = clientX - start.x
    if (Math.abs(dx) < Math.max(50, window.innerWidth * .14) || Math.abs(dx) < 1.6 * Math.abs(clientY - start.y)) return
    const next = tabs[tabs.indexOf(filter) + (dx < 0 ? 1 : -1)]
    if (next) switchCategory(next)
  }

  return <main className="category-screen" onTouchStart={startSwipe} onTouchMove={trackSwipe}
    onTouchEnd={endSwipe} onTouchCancel={() => { swipe.current = null }}>
    {active && <ReminderBanner {...{user,busy,toggleDone}}/>}
    <header className="profile-bar">
      <div className="profile-name">
        <span className="avatar" aria-hidden="true">{user.foto ? <img src={user.foto} alt=""/> : Array.from(name)[0].toLocaleUpperCase('pt-BR')}</span>
        <span>Olá, {name}</span>
      </div>
      <div className="profile-actions">
        {canSearch && <button className="search-toggle" aria-label={(library || reminders) && searchOpen ? 'Fechar busca' : 'Buscar'}
          aria-expanded={(library || reminders) && searchOpen} aria-controls={library || reminders ? "search-panel" : undefined}
          onClick={() => !library && !reminders ? openLibrary(true) : searchOpen ? hideSearch() : setSearchOpen(true)}>
          <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>
          </svg>
        </button>}
        <div className="notice-control" ref={panel}>
          <button className="bell" title={noticeLabel} aria-label={noticeLabel}
            aria-expanded={panelOpen} aria-controls="notice-panel"
            onClick={() => {update(permission()); setNoticeError(''); setPanelOpen(!panelOpen)}}>
            {bell}
          </button>
          <div id="notice-panel" role="group" aria-label="Notificações" inert={!panelOpen} data-open={panelOpen}>
            <b>Receber notificações?</b>
            <div className="switch">
              <button disabled={waiting || (active && background)} aria-pressed={active} onClick={() => changeNotices(true)}>Ligado</button>
              <button disabled={waiting} aria-pressed={!active} onClick={() => changeNotices(false)}>Desligado</button>
            </div>
            <small role="status">{noticeError || (status === 'denied'
              ? 'Para ligar, permita notificações nas configurações deste site no navegador.'
              : status === 'indisponível' ? 'Este navegador não oferece notificações.'
              : active && background ? 'Avisos ativos mesmo com o app fechado.'
              : active ? 'Avisos com o app aberto. Toque em Ligado para ativar o envio em segundo plano.' : '')}</small>
          </div>
        </div> 
      </div>
    </header>
    {error && <p role="alert">{error}</p>}
    <div className="category-content" ref={category}>
    {note ? <section className="note-detail">
      <button onClick={backToLibrary}>← Voltar às anotações</button>
      <h1>{note.title}</h1>
      {content(note) && <p>{content(note)}</p>}
      <footer>
        <button onClick={() => {
          if ((draft.title || draft.body || draft.notes) && !confirm('Substituir o rascunho atual?')) return
          setDraft(note)
          closeNote()
          window.scrollTo(0,0)
        }}>Editar</button>
        <button disabled={busy} onClick={async () => {
          if (!confirm('Excluir “' + note.title + '”?')) return
          if (await persist(items.filter(row => row.id !== note.id))) {
            if (draft.id === note.id) setDraft(blank)
            backToLibrary()
          }
        }}>Excluir</button>
      </footer>
    </section> : filter === 'Geral' ?
      <Geral capa={user.capas?.geral} {...{items, now, day, choose, busy, toggleDone}}/> : filter === 'Configurações' ?
      <Configuracoes {...{user, configure, busy, logout, clearError, excluir, error, storageWarning}}/> : <>
    {library ? <div className="library-heading">
      <button onClick={() => {
        hideSearch()
        if (history.state?.fromEditor) history.back()
        else closeNote()
      }}>← Voltar às notas</button>
      <h1>Minhas anotações</h1>
    </div> : <div className="agenda-hero notes-hero">
      <picture>
        {!capa && <source media="(min-width: 1024px)" srcSet={reminders ? "/lembretes-panorama.webp" : "/notas-panorama.webp"}/>}
        <img className={capa ? 'custom-cover' : undefined} src={capa || (reminders ? "/lembretes-estrada.jpg" : "/notas-costa.jpg")} alt="" decoding="async"/>
      </picture>
      <div className="agenda-heading"><h1>{filter}</h1></div>
    </div>}
    <div id="search-panel" data-open={searchOpen && (library || reminders)} inert={!searchOpen || (!library && !reminders)}>
      <div className="search-motion"><input className="search" type="search" aria-label="Buscar" placeholder="Buscar…"
        value={query} onChange={e => search(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Escape') {
            e.preventDefault()
            hideSearch()
            document.querySelector('.search-toggle')?.focus()
          }
        }}/></div>
    </div>
    {!library && <section>
      {storageWarning}
      {reminders ? <h2>{draft.id ? 'Editar lembrete' : 'Novo lembrete'}</h2> :
        <h2>{draft.id ? 'Editar nota' : 'Nova nota'}</h2>}
      <form onSubmit={submit}>
        <input placeholder="Título" aria-label="Título" required pattern=".*\S.*" {...field('title')}/>
        <textarea rows={6} placeholder="Texto" aria-label="Texto" {...field('body')}/>
        {reminders && <div className="schedule">
          <Calendario trigger={dateTrigger} valor={eventDate} items={items} escolher={date => schedule(date, eventTime)}/>
          <label>Horário
            <input required type="time" value={eventTime} onChange={event => schedule(eventDate,event.target.value)}/>
          </label>
          <label>Avisar antes
            <select value={customLead ? 'custom' : draft.lead || 0}
              onChange={event => {
                const custom = event.target.value === 'custom'
                setDraft({...draft, customLead:custom, lead:custom ? '' : Number(event.target.value)})
              }}>
              <option value="0">Só no horário do evento</option>
              {intervals.map(minutes => <option key={minutes} value={minutes}>{duration(minutes)} antes</option>)}
              <option value="custom">Personalizar…</option>
            </select>
          </label>
          {customLead && <label>Minutos antes
            <input type="number" required min="1" max="525600" step="1" placeholder="Ex. 45"
              value={draft.lead} onChange={e => setDraft({...draft, customLead:true,
                lead:e.target.value === '' ? '' : Number(e.target.value)})}/>
          </label>}
          {draft.lead > 0 && draft.due && <small>
            {Date.parse(draft.due) <= now ? 'O horário do evento já passou.' :
              Date.parse(draft.due) - draft.lead * 60000 <= now ?
                'O horário do aviso já passou. Se ainda não recebeu o aviso, ele será enviado ao salvar.' :
                'Aviso em ' + new Date(Date.parse(draft.due) - draft.lead * 60000).toLocaleString('pt-BR',{dateStyle:'short', timeStyle:'short'}) + ' e no horário do evento.'}
          </small>}
        </div>}
        {reminders && <label className="hourly">
          <input type="checkbox" checked={!!draft.hourly}
            onChange={event => setDraft({...draft, hourly:event.target.checked})}/>
          Repetir a cada hora até eu concluir
        </label>}
        <footer>
          {draft.id && <button type="button" onClick={() => setDraft(blank)}>Cancelar</button>}
          <button disabled={busy} className="primary">Salvar</button></footer>
      </form>

    </section>}
    {!library && !reminders ? <button className="open-library" onClick={() => openLibrary()}>
      Minhas anotações <span aria-hidden="true">→</span>
    </button> : <>
    <div className={reminders ? 'reminder-deck' : 'grid'} data-stacked={stacked}
      ref={reminders ? reminderList : null} tabIndex={reminders ? -1 : undefined}>
    {stackable && <button className="deck-toggle" aria-expanded={listOpen} aria-controls="saved-reminders"
      onClick={() => setListOpen(open => !open)}>
      <span>{results.length} lembretes</span>
      <span>{listOpen ? 'Recolher' : 'Ver todos'} <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <path d="m3 6 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
      </svg></span>
    </button>}
    <div id={reminders ? 'saved-reminders' : undefined} className={reminders ? 'deck-cards' : 'note-links'}>
    {results.map((i, index) => !i.due ?
      <a className="note-title" key={i.id} href={'#nota/' + encodeURIComponent(i.id)}
        onClick={event => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
          event.preventDefault()
          history.replaceState({...history.state, listY:window.scrollY}, '')
          history.pushState({notePage:true}, '', event.currentTarget.href)
          setHash(location.hash)
          window.scrollTo(0,0)
        }}>{i.title}</a> : <div key={i.id} className="deck-row" inert={stacked && index > 0}
          style={{'--delay': Math.min(index, 5) * 40 + 'ms'}}>
      <div><article>
      <h2>{i.title}</h2>
      {content(i) && <p>{content(i)}</p>}
      <small>{i.due ? (i.done ? 'Concluído · ' : Date.parse(i.due) <= now ? 'Vencido · ' : '') + new Date(i.due).toLocaleString('pt-BR') : 'Nota'}</small>
      {i.lead > 0 && !i.done && <small>Aviso {duration(i.lead)} antes</small>}
      {i.due && i.hourly && !i.done && <small>A cada hora até concluir</small>}
      <div className="deck-actions" inert={stacked}><div><footer>
      {i.due && <button disabled={busy} className={i.done ? '' : 'primary'} onClick={() => toggleDone(i)}>
        {i.done ? 'Reabrir' : 'Concluir'}
      </button>}
      <button onClick={() => {setDraft(i); window.scrollTo(0,0)}}>Editar</button>
      <button disabled={busy} onClick={() => {
        setPendingDelete(i)
        deleteDialog.current.showModal()
      }}>Excluir</button></footer></div></div>
    </article></div></div>)}</div></div>
    {!results.length && <aside>{query ? 'Nenhum resultado.' : reminders ? 'Seus lembretes vão aparecer aqui.' : 'Suas notas vão aparecer aqui.'}</aside>}
    </>}
    </>}
    </div>
    <dialog className="delete-reminder" ref={deleteDialog} aria-labelledby="delete-title"
      aria-describedby="delete-description" onClose={() => setPendingDelete(null)}>
      <h2 id="delete-title">Deseja Excluir?</h2>
      <p id="delete-description">O lembrete “{pendingDelete?.title}” será apagado.</p>
      <footer>
        <button onClick={() => deleteDialog.current.close()}>Cancelar</button>
        <button disabled={busy || !pendingDelete} onClick={async () => {
          const id = pendingDelete.id
          deleteDialog.current.close()
          if (await persist(items.filter(item => item.id !== id)) && draft.id === id) setDraft(blank)
        }}>Excluir</button>
      </footer>
    </dialog>
    <nav className="tab-bar" aria-label="Menu principal">
      <div className="tab-track">
        <span className="tab-indicator" aria-hidden="true"
          style={{transform: 'translateX(' + tabs.indexOf(filter) * 100 + '%)'}}/>
        {tabs.map(f => <button key={f} aria-pressed={filter === f} onClick={() => switchCategory(f)}>
          <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {tabIcons[f]}
          </svg>
          {f}
        </button>)}
      </div>
    </nav>
  </main>
}
