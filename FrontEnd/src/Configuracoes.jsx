import { useRef, useState } from 'react'
import Instalar from './Instalar'

function FotoPerfil({user, configure, busy, clearError}) {
  const input = useRef(null)
  const [preview, setPreview] = useState('')
  const [processing, setProcessing] = useState(false)
  const [feedback, setFeedback] = useState('')
  const photo = preview || user.foto

  async function choose(event) {
    const file = event.target.files[0]
    if (!file) return
    event.target.value = ''
    clearError()
    setPreview('')
    setFeedback('')
    if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      setFeedback('Escolha uma imagem JPG, PNG ou WebP de até 10 MB.')
      return
    }
    setProcessing(true)
    let bitmap
    try {
      bitmap = await createImageBitmap(file)
      const size = Math.min(bitmap.width, bitmap.height)
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 320
      const ctx = canvas.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      ctx.fillRect(0, 0, 320, 320)
      ctx.drawImage(bitmap, (bitmap.width-size)/2, (bitmap.height-size)/2, size, size, 0, 0, 320, 320)
      setPreview(canvas.toDataURL('image/jpeg', .88))
    } catch {
      setFeedback('Não foi possível abrir a imagem. Escolha outra foto.')
    } finally {
      bitmap?.close()
      setProcessing(false)
    }
  }

  async function apply(foto) {
    setFeedback('')
    if (await configure({foto})) {
      setPreview('')
      setFeedback(foto ? 'Foto salva.' : 'Foto removida.')
    }
  }

  return <>
    <h2>Foto de perfil</h2>
    <div className="photo-settings">
      <span className="avatar">{photo ? <img src={photo} alt={preview ? 'Prévia da foto' : 'Foto atual'}/> :
        Array.from(user.nome?.trim() || 'U')[0].toLocaleUpperCase('pt-BR')}</span>
      <input hidden ref={input} type="file" accept="image/jpeg,image/png,image/webp" onChange={choose}/>
      <button disabled={busy || processing} onClick={() => input.current.click()}>
        {processing ? 'Preparando…' : photo ? 'Trocar foto' : 'Adicionar foto'}
      </button>
      {preview ? <>
        <button className="primary" disabled={busy} onClick={() => apply(preview)}>Salvar foto</button>
        <button disabled={busy} onClick={() => setPreview('')}>Cancelar</button>
      </> : user.foto && <button disabled={busy || processing} onClick={() => apply(null)}>Remover foto</button>}
    </div>
    <small>JPG, PNG ou WebP de até 10 MB. O recorte é centralizado.</small>
    <div role="status">{feedback}</div>
  </>
}

function Capa({campo, titulo, padrao, atual, configure, busy, clearError}) {
  const input = useRef(null)
  const [preview, setPreview] = useState('')
  const [feedback, setFeedback] = useState('')
  const [processing, setProcessing] = useState(false)
  async function escolher(event) {
    const file = event.target.files[0]
    if (!file) return
    event.target.value = ''
    clearError()
    setFeedback('')
    setPreview('')
    if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      setFeedback('Escolha um JPG, PNG ou WebP de até 10 MB.')
      return
    }
    setProcessing(true)
    let imagem
    try {
      imagem = await createImageBitmap(file)
      const canvas = document.createElement('canvas')
      const escala = Math.min(1, 1920 / Math.max(imagem.width, imagem.height))
      canvas.width = Math.max(1, Math.round(imagem.width * escala))
      canvas.height = Math.max(1, Math.round(imagem.height * escala))
      const ctx = canvas.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(imagem, 0, 0, canvas.width, canvas.height)
      for (const qualidade of [.86, .72, .55, .4]) {
        const jpeg = canvas.toDataURL('image/jpeg', qualidade)
        if (jpeg.startsWith('data:image/jpeg;base64,') && jpeg.length <= 1500000) {
          setPreview(jpeg)
          return
        }
      }
      setFeedback('Escolha uma imagem menor.')
    } catch {
      setFeedback('Não foi possível abrir esta imagem.')
    } finally {
      imagem?.close()
      setProcessing(false)
    }
  }
  async function salvar(imagem) {
    setFeedback('')
    if (await configure({capa:campo, imagem})) {
      setPreview('')
      setFeedback(imagem ? 'Capa salva.' : 'Capa padrão restaurada.')
    } else setFeedback('Não foi possível salvar a capa. Confira o aviso no topo.')
  }
  return <div className="cover-choice" role="group" aria-label={titulo}>
    <div className="cover-preview">
      <img src={preview || atual || padrao} loading="lazy" decoding="async" alt=""/>
      <b>{titulo}</b>
    </div>
    <input hidden ref={input} type="file" accept="image/jpeg,image/png,image/webp" onChange={escolher}/>
    <button disabled={busy || processing} onClick={() => input.current.click()}>
      {processing ? 'Preparando…' : 'Trocar imagem'}
    </button>
    {preview ? <>
      <button className="primary" disabled={busy} onClick={() => salvar(preview.split(',')[1])}>Salvar capa</button>
      <button disabled={busy} onClick={() => setPreview('')}>Cancelar</button>
    </> : atual && <button disabled={busy || processing} onClick={() => salvar(null)}>Restaurar padrão</button>}
    <small role="status">{feedback}</small>
  </div>
}

function espaco(bytes) {
  const divisor = bytes >= 1000000 ? 1000000 : bytes >= 1000 ? 1000 : 1
  return (bytes / divisor).toLocaleString('pt-BR', {maximumFractionDigits:2}) +
    (divisor === 1 ? ' B' : divisor === 1000 ? ' KB' : ' MB')
}

export default function Configuracoes({user, configure, busy, logout, clearError, excluir, error, storageWarning}) {
  const [message, setMessage] = useState('')
  async function save(data, success) {
    setMessage('')
    if (await configure(data)) {
      setMessage(success)
      return true
    }
  }
  async function password(event) {
    event.preventDefault()
    const form = event.currentTarget
    const {atual, nova, confirmar} = Object.fromEntries(new FormData(form))
    if (nova !== confirmar) {
      clearError()
      setMessage('A confirmação não corresponde à nova senha.')
      return
    }
    if (await save({atual,nova}, 'Senha alterada.')) form.reset()
  }
  return <section className="settings">
    <h1>Configurações</h1>
    <FotoPerfil {...{user,configure,busy,clearError}}/>
    <h2>Aparência</h2>
    <div className="switch" role="group" aria-label="Tema">
      {['escuro','claro'].map(tema => <button key={tema} disabled={busy}
        aria-pressed={user.tema === tema} onClick={() => save({tema}, 'Tema atualizado.')}>
        {tema === 'escuro' ? 'Escuro' : 'Claro'}</button>)}
    </div>
    <h2>Capas</h2>
    <small>Escolha uma imagem JPG, PNG ou WebP de até 10 MB por capa. O recorte se adapta à tela.</small>
    <div className="cover-grid">
      {[
        ['geral','Geral','/agenda-panorama.webp'],
        ['notas_capa','Notas','/notas-panorama.webp'],
        ['lembretes','Lembretes','/lembretes-panorama.webp']
      ].map(([campo,titulo,padrao]) => <Capa key={campo} atual={user.capas?.[campo]}
        {...{campo,titulo,padrao,configure,busy,clearError}}/>)}
    </div>
    <h2>Armazenamento</h2>
    {user.limite ? <>
      <b>{espaco(Math.max(0,user.limite-user.usado))} disponíveis</b>
      <progress aria-label="Armazenamento usado" value={user.usado} max={user.limite}/>
      <small>{espaco(user.usado)} usados de {espaco(user.limite)} em notas, lembretes, foto e capas.</small>
      {storageWarning}
    </> : <small>Uso indisponível no momento.</small>}
    <Instalar/>
    <h2>Conta</h2>
    <p>{user.email}</p>
    <form onSubmit={event => {
      event.preventDefault()
      save({nome: new FormData(event.currentTarget).get('nome')}, 'Nome atualizado.')
    }}>
      <label>Nome de usuário<input name="nome" autoComplete="nickname" defaultValue={user.nome} maxLength={40} required/></label>
      <button disabled={busy}>Salvar nome</button>
    </form>
    <details>
      <summary>Alterar senha</summary>
      <form onSubmit={password}>
        <input hidden readOnly autoComplete="username" value={user.email}/>
        <label>Senha atual<input name="atual" type="password" autoComplete="current-password" required/></label>
        <label>Nova senha<input name="nova" type="password" autoComplete="new-password" minLength={8} required/></label>
        <label>Confirmar nova senha<input name="confirmar" type="password" autoComplete="new-password" minLength={8} required/></label>
        <button className="primary" disabled={busy}>Salvar senha</button>
      </form>
    </details>
    <p role="status">{message}</p>
    <button onClick={logout} disabled={busy}>Sair da conta</button>
    <details className="delete-account">
      <summary>Excluir conta</summary>
      <p>Isso apagará permanentemente seu perfil, suas notas, seus lembretes e suas capas.</p>
      <form onSubmit={async event => {
        event.preventDefault()
        const form = event.currentTarget
        if (!confirm('Excluir definitivamente a conta ' + user.email + ' e todos os seus dados?')) return
        const senha = new FormData(form).get('senha')
        form.reset()
        await excluir(senha)
      }}>
        <input hidden readOnly autoComplete="username" value={user.email}/>
        <label>Senha atual<input type="password" name="senha" autoComplete="current-password" required/></label>
        {error && <small role="alert">{error}</small>}
        <button disabled={busy}>Excluir minha conta definitivamente</button>
      </form>
    </details>
  </section>
}
