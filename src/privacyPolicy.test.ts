import { describe, expect, it } from 'vitest'
import bundled from '../public/privacy.html?raw'
import standalone from '../privacy-repo/index.html?raw'

/**
 * The Play listing points at the standalone public repo in `privacy-repo/`,
 * so its page must stay identical to the page bundled with the app. Edit
 * `public/privacy.html`, then run `npm run privacy:sync`.
 */
describe('standalone privacy policy repo', () => {
  it('serves the same policy as the app', () => {
    expect(standalone).toBe(bundled)
  })
})
