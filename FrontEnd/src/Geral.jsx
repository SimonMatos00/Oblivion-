import Instalar from './Instalar'

const weekdays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const format = (date, options) => date.toLocaleDateString('pt-BR', options)
const shortDate = date => format(date, {day:'numeric', month:'short'})
function dateKey(date) {
  const pad = n => String(n).padStart(2, '0')
  return [date.getFullYear(), pad(date.getMonth()+1), pad(date.getDate())].join('-')
}

function shift(date, days) {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

function DayList({date, list, busy, toggleDone, today = false}) {
  return <>
    <h2 aria-live="polite">{today && 'Hoje · '}{format(date,{weekday:'long',day:'numeric',month:'long'})}</h2>
    {list.length ? [...list].sort((a,b) => a.due.localeCompare(b.due)).map(item => <article key={item.id}>
      <time dateTime={item.due}>{item.due.slice(11,16)}</time>
      <b>{item.title}</b>
      <button disabled={busy} onClick={() => toggleDone(item)}>Concluir</button>
    </article>) : <aside>{today ? 'Nenhum lembrete pendente para hoje.' : 'Nenhum lembrete pendente para este dia.'}</aside>}
  </>
}

export default function Geral({items, now, day, choose, busy, toggleDone, capa}) {
  const today = dateKey(new Date(now))
  const selected = day || today
  const date = new Date(selected + 'T12:00:00')
  const first = shift(date, -date.getDay())
  const week = weekdays.map((label, index) => {
    const current = shift(first, index)
    return {label, current, key:dateKey(current), pending:[]}
  })
  for (const item of items) {
    if (!item.due || item.done) continue
    const entry = week.find(d => d.key === item.due.slice(0,10))
    if (entry) entry.pending.push(item)
  }
  const todaysItems = items.filter(item => !item.done && item.due?.slice(0,10) === today)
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
    <div className="day-panel">
      <DayList today date={new Date(now)} list={todaysItems} busy={busy} toggleDone={toggleDone}/>
    </div>
    <div className="week-panel">
    <div className="week-controls">
      <button aria-label="Semana anterior" onClick={() => choose(dateKey(shift(date,-7)))}>‹</button>
      <span>{shortDate(first)} – {shortDate(week[6].current)} · {date.getFullYear()}</span>
      <button aria-label="Próxima semana" onClick={() => choose(dateKey(shift(date,7)))}>›</button>
    </div>
    <div className="week-days" role="group" aria-label="Dias da semana">
      {week.map(({label,current,key,pending}) => <button key={key}
        aria-current={today === key ? 'date' : undefined} aria-pressed={selected === key}
        aria-label={format(current,{dateStyle:'full'}) + ', lembretes pendentes: ' + pending.length}
        onClick={() => choose(key)}>
        <span>{label}</span><b>{current.getDate()}</b>
        <span className={pending.length ? 'dot marked' : 'dot'} aria-hidden="true"/>
      </button>)}
    </div>
    {selected !== today && <DayList date={date} list={week[date.getDay()].pending} busy={busy} toggleDone={toggleDone}/>}
    </div>
    <Instalar/>
  </section>
}
