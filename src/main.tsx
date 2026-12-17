import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { StudioShell } from '../studio/react'
import './index.css'
import './suite.css'
import './assistant'
import App from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StudioShell app="ea">
      <App />
    </StudioShell>
  </StrictMode>,
)
