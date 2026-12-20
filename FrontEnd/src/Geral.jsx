import { useLayoutEffect, useRef } from 'react'

const weekdays = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
const waves = Array.from({length:20}, (_,i) =>
  `M-10 ${85+i*5} C100 ${180+i*3} 170 ${-95+i*8} 271 ${48+i*3} S390 ${50+i*6} 420 45`).join(' ')
const format = (date, options) => date.toLocaleDateString('pt-BR', options)
function dateKey(date) {
  const pad = n => String(n).padStart(2, '0')
  return [date.getFullYear(), pad(date.getMonth()+1), pad(date.getDate())].join('-')
}

function shift(date, days) {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

function DayList({list, busy, toggleDone, today}) {
  if (!list.length) return <p className="agenda-empty" role="status">
    {today ? 'Nenhum lembrete para hoje.' : 'Nenhum lembrete para este dia.'}
  </p>
  return <div className="agenda-list">
    {[...list].sort((a,b) => a.due.localeCompare(b.due)).map(item => {
      const text = [item.body, item.notes].filter(Boolean).join('\n\n')
      return <article className="reminder-card" key={item.id} data-done={!!item.done}>
        <svg className="card-waves" viewBox="0 0 360 160" preserveAspectRatio="none" aria-hidden="true">
          <path d={waves}/>
        </svg>
        <h3>{item.title}</h3>
        <time dateTime={item.due}>{item.due.slice(11,16)}</time>
        {text && <p>{text}</p>}
        <span>{item.done ? 'Concluído' : item.hourly ? 'A cada hora' : ''}</span>
        <button disabled={busy} onClick={() => toggleDone(item)}
          aria-label={(item.done ? 'Reabrir ' : 'Concluir ') + item.title}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={item.done ? 'M4 5v6h6M4 11a8 8 0 1 1 2 7' : 'm5 12 4 4L19 6'}/>
          </svg>
        </button>
      </article>
    })}
  </div>
}

export default function Geral({items, now, day, choose, busy, toggleDone, capa}) {
  const today = dateKey(new Date(now))
  const selected = day || today
  const date = new Date(selected + 'T12:00:00')
  const index = (date.getDay()+6)%7
  const first = shift(date, -index)
  const row = useRef(null)
  const start = dateKey(first)
  const previous = useRef(start)
  useLayoutEffect(() => {
    const from = previous.current
    previous.current = start
    if (from === start || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const slide = row.current.animate([
      {transform: start > from ? 'translateX(14%)' : 'translateX(-14%)', opacity: 0.25},
      {transform: 'translateX(0)', opacity: 1}
    ], {duration: 270, easing: 'cubic-bezier(.22,.75,.25,1)'})
    return () => slide.cancel()
  }, [start])
  const week = weekdays.map((label, index) => {
    const current = shift(first, index)
    return {label, current, key:dateKey(current), reminders:[]}
  })
  for (const item of items) {
    if (!item.due) continue
    const entry = week.find(d => d.key === item.due.slice(0,10))
    if (entry) entry.reminders.push(item)
  }
  return <section className="agenda">
    <div className="agenda-hero">
      <picture>
        {!capa && <source media="(min-width: 1024px)" srcSet="/agenda-panorama.webp"/>}
        <img className={capa ? 'custom-cover' : undefined} src={capa || "/agenda-lago.jpg"} alt="" decoding="async"/>
      </picture>
      <div className="agenda-heading">
      <h1>Geral</h1>
      {selected !== today && <button onClick={() => choose(null)}>Voltar para hoje</button>}
    </div>
    </div>
    <div className="agenda-calendar">
    <div className="week-controls">
      <div aria-live="polite">
        <time dateTime={selected}>{format(date,{dateStyle:'long'})}</time>
        <h2>{selected === today ? 'Hoje' : format(date,{weekday:'long'})}</h2>
      </div>
      <button aria-label="Semana anterior" onClick={() => choose(dateKey(shift(date,-7)))}>‹</button>
      <button aria-label="Próxima semana" onClick={() => choose(dateKey(shift(date,7)))}>›</button>
    </div>
    <div className="week-window">
    <div ref={row} className="week-days" role="group" aria-label="Dias da semana">
      <span aria-hidden="true" className="week-highlight" style={{transform: `translateX(${index * 100}%)`}}/>
      {week.map(({label,current,key,reminders}) => <button key={key}
        aria-current={today === key ? 'date' : undefined} aria-pressed={selected === key}
        aria-label={format(current,{dateStyle:'full'}) + ', lembretes: ' + reminders.length}
        onClick={() => choose(key === today ? null : key)}>
        <b>{current.getDate()}</b><span>{label}</span>
        <span className={reminders.length ? 'dot marked' : 'dot'} aria-hidden="true"/>
      </button>)}
    </div>
    </div>
    <DayList today={selected === today} list={week[index].reminders} busy={busy} toggleDone={toggleDone}/>
    </div>
  </section>
}
