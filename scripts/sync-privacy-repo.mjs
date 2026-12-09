/**
 * Copies the app's bundled privacy page to the standalone public repo folder.
 *
 * `public/privacy.html` is the one source of truth. The Play listing points at
 * `privacy-repo/`, which is published from its own public GitHub repo so the
 * URL survives this repository going private. Run this after editing the
 * policy; `src/privacyPolicy.test.ts` fails if the two copies differ.
 */
import { copyFileSync } from 'node:fs'

const from = new URL('../public/privacy.html', import.meta.url)
const to = new URL('../privacy-repo/index.html', import.meta.url)

copyFileSync(from, to)
console.log(`privacy-repo/index.html ← public/privacy.html`)
