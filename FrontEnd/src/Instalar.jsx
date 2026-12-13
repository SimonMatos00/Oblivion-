import { useEffect, useState } from 'react'

// O navegador pode oferecer a instalação antes de o usuário abrir Geral.
let pending
let installed = false
const standalone = window.matchMedia('(display-mode: standalone)')
const isInstalled = () => installed || standalone.matches || navigator.standalone === true

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault()
  pending = event
})
window.addEventListener('appinstalled', () => {
  installed = true
  pending = null
})

function instructions() {
  if (!window.isSecureContext) return 'Abra o Oblivion por HTTPS ou em localhost para instalar.'
  const ua = navigator.userAgent
  if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    return 'No Safari, toque em Compartilhar, escolha Adicionar à Tela de Início e confirme em Adicionar.'
  }
  if (/Android/.test(ua)) return 'No menu do navegador, procure Instalar aplicativo ou Adicionar à tela inicial.'
  if (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome/.test(ua)) return 'No Safari, abra Arquivo e escolha Adicionar ao Dock.'
  return 'Procure o ícone de instalação na barra de endereço ou a opção de instalar no menu do Chrome ou Edge. Se já instalou, abra o Oblivion pelo atalho.'
}

export default function Instalar() {
  const [hidden, setHidden] = useState(isInstalled)
  const [busy, setBusy] = useState(false)
  const [help, setHelp] = useState(false)
  useEffect(() => {
    const sync = () => setHidden(isInstalled())
    window.addEventListener('appinstalled', sync)
    standalone.addEventListener('change', sync)
    return () => {
      window.removeEventListener('appinstalled', sync)
      standalone.removeEventListener('change', sync)
    }
  }, [])

  async function install() {
    if (!pending) return setHelp(value => !value)
    const event = pending
    pending = null
    setHelp(false)
    setBusy(true)
    try {
      await event.prompt()
      const choice = await event.userChoice
      if (choice.outcome === 'accepted') setHidden(true)
    } catch {
      setHelp(true)
    } finally {
      setBusy(false)
    }
  }

  if (hidden) return null
  return <div className="install">
    <button type="button" className="primary" onClick={install} disabled={busy}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>
      </svg>
      Instalar Oblivion
    </button>
    <div role="status">{help && <p>{instructions()}</p>}</div>
  </div>
}
