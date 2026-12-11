import '@/lib/authLinkRedirect'
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@fontsource-variable/hanken-grotesk'
import '@fontsource-variable/bricolage-grotesque/wdth.css'
import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource-variable/sora'
import '@fontsource-variable/playfair-display'
import '@fontsource-variable/playfair-display/wght-italic.css'
import '@/index.css'
import { registerServiceWorker } from '@/lib/pwa'
import { applyRememberedThemeColour } from '@/lib/themeColour'

// The saved theme colour goes on before anything is drawn, so the page never flashes the old colour.
applyRememberedThemeColour()

ReactDOM.createRoot(document.getElementById('root')).render(
  <App />
)

registerServiceWorker()
