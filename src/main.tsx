import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// Surface runtime errors on-page during development instead of a silent blank screen.
const showError = (msg: string) => {
  const el = document.getElementById('err-overlay') ?? document.createElement('pre')
  el.id = 'err-overlay'
  el.style.cssText =
    'position:fixed;inset:auto 0 0 0;background:#b71c1c;color:#fff;padding:12px 16px;font:12px/1.5 monospace;white-space:pre-wrap;z-index:9999;margin:0;max-height:40vh;overflow:auto'
  el.textContent = 'App error:\n' + msg
  document.body.appendChild(el)
}
window.addEventListener('error', e => showError(e.message + '\n' + (e.error?.stack ?? '')))
window.addEventListener('unhandledrejection', e => showError(String(e.reason?.stack ?? e.reason)))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
