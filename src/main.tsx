import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Kode Mono is bundled (not fetched from Google Fonts) so the Android app
// renders the brand face offline and no request leaves the device.
import '@fontsource/kode-mono/400.css'
import '@fontsource/kode-mono/500.css'
import '@fontsource/kode-mono/700.css'
import './styles/tokens.css'
import './styles/base.css'
import './components/components.css'
import { applyTheme, initialTheme } from './theme/theme.ts'
import App from './App.tsx'

applyTheme(initialTheme())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
