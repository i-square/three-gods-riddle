import '@fontsource-variable/cinzel'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './app/App'
import '@/i18n'
import '@/styles/global.css'
import '@/styles/temple.css'

const root = document.getElementById('root')
if (!root) {
  throw new Error('找不到 #root 挂载点')
}

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
