import { useEffect, useState } from 'react'
import { previous, remember } from './navigation'
import App from './App'
import { unsubscribeBrowser } from './push'
import { portrait } from './reminders'

async function api(path, data) {
  const response = await fetch('/api/' + path, {
    method: data ? (['notas','conta'].includes(path) ? 'PUT' : 'POST') : 'GET',
    headers: { 'Content-Type': 'application/json', 'X-Oblivion': '1' },
    signal: AbortSignal.timeout(10000), cache: 'no-store', body: JSON.stringify(data)
  }).catch(error => {
    throw new Error(error.name === 'TimeoutError'
      ? 'O servidor demorou para responder. Recarregue para verificar os dados.'
      : 'Sem conexão com o servidor. Tente novamente.')
  })
  const result = await response.json().catch(() => {
    throw new Error('Resposta incompleta do servidor. Recarregue para verificar os dados.')
  })
  if (!response.ok) throw Object.assign(new Error(result.error || 'Servidor indisponível.'), {status: response.status})
  return result.user
}

export default function Acesso() {
  const [user, setUser] = useState(null)
  const [welcome, setWelcome] = useState(false)

  useEffect(() => {
    if (!welcome) return
    const timer = welcome === 'loading'
      ? setTimeout(() => setWelcome('greeting'), 1200)
      : setTimeout(() => setWelcome(false), 1800)
    return () => clearTimeout(timer)
  }, [welcome])

  const [novo, setNovo] = useState(previous?.novo ?? false)
  const [busy, setBusy] = useState(true)
  const [checking, setChecking] = useState(true)
  // A foto não cabe na carga Web Push. Guarde só a da conta atual no aparelho.
  useEffect(() => {
    if (checking || !('caches' in window)) return
    let cancelled = false
    caches.open('oblivion-avatar').then(async cache => {
      const foto = await portrait(user?.foto)
      if (cancelled) return
      if (!user?.foto || !foto.startsWith('data:')) return cache.delete('/notification-avatar')
      return cache.put('/notification-avatar', new Response(JSON.stringify({id:user.id,foto})))
    }).catch(() => {})
    return () => { cancelled = true }
  }, [checking,user?.id,user?.foto])
  const [error, setError] = useState('')

  useEffect(() => {
    function sync(event) {
      if (event.key === 'oblivion.records' || event.data === 'oblivion.records') {
        api('sessao').then(next => {
          if (active) setUser(old => old && next?.id === old.id && next.versao > old.versao ? next : old)
        }).catch(() => {})
      }
      if (event.key === 'oblivion.sessionChange') location.reload()
    }
    window.addEventListener('storage', sync)
    navigator.serviceWorker?.addEventListener('message', sync)
    let active = true
    api('sessao').then(value => { if (active) setUser(value) })
      .catch(e => setError(e.message)).finally(() => { setBusy(false); setChecking(false) })
    return () => {
      active = false
      window.removeEventListener('storage', sync)
      navigator.serviceWorker?.removeEventListener('message', sync)
    }
  }, [])

  async function change(path, data) {
    setBusy(true)
    setError('')
    try {
      const account = await api(path, data)
      if (path === 'sair' || path === 'excluir' || (path === 'conta' && data.nova)) {
        if (user) {
          const key = 'oblivion.notifications.' + user.id
          localStorage.setItem(key, 'off')
          window.dispatchEvent(new StorageEvent('storage',{key,newValue:'off'}))
        }
        await unsubscribeBrowser().catch(() => {})
      }
      setUser(account || null)
      if (path === 'excluir') {
        localStorage.removeItem('oblivion.notifications.' + data.id)
        for (const key of Object.keys(localStorage)) {
          if (key.startsWith('oblivion.notice.' + data.id + '.')) localStorage.removeItem(key)
        }
      }
      if (account && (path === 'login' || path === 'cadastro')) setWelcome('loading')
      if (path === 'notas') localStorage.setItem('oblivion.records', crypto.randomUUID())
      setNovo(false)
      if (!['notas','conta'].includes(path)) {
        remember(null)
        localStorage.setItem('oblivion.sessionChange', crypto.randomUUID())
      }
      return true
    } catch (e) {
      if (e.status === 401) setUser(null)
      setError(e.message)
      return false
    } finally {
      setBusy(false)
    }
  }

  function submit(event) {
    event.preventDefault()
    const {email, senha, confirmar, nome, lembrar} = Object.fromEntries(new FormData(event.currentTarget))
    if (novo && senha !== confirmar) return setError('As senhas precisam ser iguais.')
    change(novo ? 'cadastro' : 'login', {email, senha, nome, lembrar: lembrar === 'on'})
  }

  if (checking || (user && welcome)) return <main className="welcome" data-theme={user?.tema}>
    <div role="status">
      {checking || welcome === 'loading' ?
      <div className={checking ? 'welcome-loader checking' : 'welcome-loader'} role="img" aria-label="Carregando">
        {Array.from({length:12}, (_, i) => <i key={i} style={{transform:'rotate(' + (i*30) + 'deg) translateY(-11px)', opacity:(i+1)/12}}/>)}
      </div> :
      <h1>Bem-vindo, {user.nome?.trim() || 'usuário'}!</h1>}
    </div>
  </main>
  if (user) return <App key={user.id} user={user} busy={busy} error={error}
    configure={data => change('conta', {...data, id:user.id})} clearError={() => setError('')}
    excluir={senha => change('excluir', {senha, id:user.id})}
    logout={() => change('sair', {})}
    persist={notas => change('notas', {notas, id:user.id, versao:user.versao})}/>
  return <main className="access">
    <div className="identity"><img src="/eagle-512.png" alt=""/><span>OBLIVION</span></div>
    <section>
      <div className="switch" role="group" aria-label="Acesso">
        {[false,true].map(tab => <button key={String(tab)} aria-pressed={tab===novo}
          disabled={busy} onClick={() => {remember({novo:tab});setNovo(tab);setError('')}}>{tab?'Criar conta':'Entrar'}</button>)}
      </div>
      <form key={String(novo)} onSubmit={submit}>
        {novo && <label>Nome de usuário<input name="nome" autoComplete="nickname" maxLength={40} required/></label>}
        <label>E-mail<input type="email" name="email" autoComplete="username" required maxLength={254}/></label>
        <label>Senha<input type="password" name="senha" autoComplete={novo?'new-password':'current-password'} required minLength={8}/></label>
        {novo && <><small>Use pelo menos 8 caracteres.</small>
          <label>Confirmar senha<input type="password" name="confirmar" autoComplete="new-password" required minLength={8}/></label></>}
        <label className="remember-device">
          <input type="checkbox" name="lembrar" disabled={busy}/>
          <span>Lembrar de mim<small>Por 30 dias neste dispositivo</small></span>
        </label>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} className="primary">{busy?'Aguarde…':novo?'Criar conta':'Entrar'}</button>
      </form>
    </section>
  </main>
}
