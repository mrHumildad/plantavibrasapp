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
import { DEFAULT_THEME, applyTheme } from './theme/theme.ts'
import App from './App.tsx'
import { I18nProvider } from './i18n/i18n.tsx'

applyTheme(DEFAULT_THEME)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <App />
    </I18nProvider>
  </StrictMode>,
)
