import { useLayoutEffect, useMemo, useRef, useState } from 'react'

const dias = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const numero = n => String(n).padStart(2, '0')
const chave = d => [d.getFullYear(), numero(d.getMonth()+1), numero(d.getDate())].join('-')

function Mes({valor, items, escolher, fechar}) {
  const dialog = useRef(null)
  const hoje = chave(new Date())
  const [foco, definirFoco] = useState(valor || hoje)
  const data = new Date(foco + 'T12:00:00')
  const ano = data.getFullYear()
  const mes = data.getMonth()
  const inicio = new Date(ano, mes, 1).getDay()
  const total = new Date(ano, mes+1, 0).getDate()
  const semanas = Math.ceil((inicio + total) / 7)
  const marcados = useMemo(() => new Set(items.filter(i => i.due).map(i => i.due.slice(0,10))), [items])

  useLayoutEffect(() => {
    dialog.current.showModal()
  }, [])

  useLayoutEffect(() => {
    dialog.current.querySelector('[tabindex="0"]')?.focus()
  }, [foco])

  function mudarMes(delta) {
    const ultimo = new Date(ano, mes + delta + 1, 0).getDate()
    definirFoco(chave(new Date(ano, mes + delta, Math.min(data.getDate(), ultimo), 12)))
  }

  function navegar(event) {
    const passos = {ArrowLeft:-1, ArrowRight:1, ArrowUp:-7, ArrowDown:7}
    if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault()
      mudarMes(event.key === 'PageUp' ? -1 : 1)
    } else if (passos[event.key]) {
      event.preventDefault()
      definirFoco(chave(new Date(ano, mes, data.getDate() + passos[event.key], 12)))
    }
  }

  function fecharMes() {
    dialog.current.close()
    fechar()
  }

  return <dialog className="month-picker" ref={dialog} aria-labelledby="month-name"
    onCancel={fecharMes} onClick={event => {
      if (event.target === dialog.current) fecharMes()
    }}>
    <div className="month-content">
      <div className="month-title">
        <button type="button" aria-label="Mês anterior" onClick={() => mudarMes(-1)}>‹</button>
        <b id="month-name" aria-live="polite">{data.toLocaleDateString('pt-BR',{month:'long',year:'numeric'})}</b>
        <button type="button" aria-label="Próximo mês" onClick={() => mudarMes(1)}>›</button>
      </div>
      <div className="month-days" onKeyDown={navegar}>
        {dias.map(dia => <span key={dia} aria-hidden="true">{dia}</span>)}
        {Array.from({length:semanas*7}, (_,i) => {
          const dia = new Date(ano, mes, i-inicio+1, 12)
          const key = chave(dia)
          const marcado = marcados.has(key)
          return <button key={key} type="button" tabIndex={key === foco ? 0 : -1}
            data-outside={dia.getMonth() !== mes} data-marked={marcado}
            aria-pressed={key === valor} aria-current={key === hoje ? 'date' : undefined}
            aria-label={dia.toLocaleDateString('pt-BR',{dateStyle:'full'}) + (marcado ? ', com lembretes' : '')}
            onClick={() => { escolher(key); fecharMes() }}>
            {dia.getDate()}
          </button>
        })}
      </div>
    </div>
  </dialog>
}

export default function Calendario({valor, items, escolher, trigger}) {
  const [aberto, abrir] = useState(false)
  return <div className="date-field">
    <span id="date-label">Data do evento</span>
    <button type="button" ref={trigger} aria-haspopup="dialog" aria-expanded={aberto}
      aria-labelledby="date-label date-value" onClick={() => abrir(true)}>
      <span id="date-value">{valor ? valor.split('-').reverse().join('/') : 'Escolher dia'}</span>
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
        <rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/>
      </svg>
    </button>
    {aberto && <Mes {...{valor,items,escolher}} fechar={() => abrir(false)}/>}
  </div>
}
