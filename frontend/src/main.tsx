import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { i18nReady } from './i18n'   // applies <html lang dir> before first render
import './index.css'
import { startVitals } from './lib/vitals'
import { installPointerFx } from './lib/pointerFx'

// Arabic users wait for their dictionary (a few KB) so the first render is already translated
i18nReady.finally(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  )
})

startVitals()
installPointerFx()
