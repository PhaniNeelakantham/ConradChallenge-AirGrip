import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './pwa/installPrompt'
import '@fontsource-variable/plus-jakarta-sans'
import './index.css'
import App from './App.jsx'
import TherapistWorkspace from './clinic/TherapistWorkspace.jsx'

// Two apps, one site: patients at /, therapists at /therapist
const Root = window.location.pathname.startsWith('/therapist') ? TherapistWorkspace : App

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
