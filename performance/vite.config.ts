import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// The performance web app: its own page in performance/, the app's code and
// public assets (logo, AudioWorklet) shared from the repo root, untouched.
const { version } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as { version: string }

// GitHub Pages serves the site under /<repo>/; PERF_BASE sets it in CI.
const base = process.env.PERF_BASE ?? '/'

/**
 * The app's components point at the logo with a root path ("/logo-mark.svg"),
 * which misses under a sub-path. Rewrite those literals to the base here, so
 * the app's own files stay as they are. (The AudioWorklet already loads
 * relative to the page.)
 */
function publicUnderBase(): Plugin {
  const names = /(["'`])\/(logo-mark\.svg|logo-mark-small\.svg|favicon\.svg|apple-touch-icon\.png)\1/g
  return {
    name: 'perf-public-under-base',
    enforce: 'pre',
    transform(code, id) {
      if (base === '/' || !/\.[jt]sx?$/.test(id) || id.includes('node_modules')) return null
      if (!names.test(code)) return null
      names.lastIndex = 0
      return { code: code.replace(names, (_m, q: string, file: string) => `${q}${base}${file}${q}`), map: null }
    },
  }
}

export default defineConfig({
  base,
  root: new URL('.', import.meta.url).pathname,
  publicDir: new URL('../public', import.meta.url).pathname,
  // VITE_SIGNUP_URL and friends: performance/.env.local here, repository variables in CI.
  envDir: new URL('.', import.meta.url).pathname,
  plugins: [publicUnderBase(), react()],
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  build: {
    outDir: new URL('./dist', import.meta.url).pathname,
    emptyOutDir: true,
  },
})
