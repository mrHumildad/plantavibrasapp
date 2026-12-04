import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/kode-mono/400.css'
import '@fontsource/kode-mono/500.css'
import '@fontsource/kode-mono/700.css'
import '../../src/styles/tokens.css'
import '../../src/styles/base.css'
import '../../src/components/components.css'
import { DEFAULT_THEME, applyTheme } from '../../src/theme/theme'
import { I18nProvider } from '../../src/i18n/i18n'
import PerformanceApp from './PerformanceApp'

applyTheme(DEFAULT_THEME)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <PerformanceApp />
    </I18nProvider>
  </StrictMode>,
)
