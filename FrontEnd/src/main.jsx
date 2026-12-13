import { entering } from './navigation'
import { intro } from './intro.js'
import { createRoot } from 'react-dom/client'
import App from './Acesso'
import './App.css'

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const register = () => navigator.serviceWorker.register('/sw.js')
      .catch(() => console.warn('Cache offline indisponível'))
    if ('requestIdleCallback' in window) window.requestIdleCallback(register, {timeout:2500})
    else setTimeout(register, 500)
  }, {once:true})
}
createRoot(document.getElementById('root')).render(<App />)

const canvas = document.getElementById('intro')
if (entering) {
  canvas.hidden = false
  intro(canvas)
} else {
  canvas.remove()
}