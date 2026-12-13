import { useRef, useState } from 'react'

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

export default function Configuracoes({user, configure, busy, logout, clearError}) {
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
  </section>
}