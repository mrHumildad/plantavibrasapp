import { describe, expect, it, vi } from 'vitest'
import { isEmail, joinAddress, sendSignup, signupBody } from './signup'

describe('signup', () => {
  it('accepts plain emails and refuses typos', () => {
    expect(isEmail('anna@example.org')).toBe(true)
    expect(isEmail('  anna.b+pv@mail.example.cat ')).toBe(true)
    expect(isEmail('anna@example')).toBe(false)
    expect(isEmail('anna example.org')).toBe(false)
    expect(isEmail('')).toBe(false)
  })

  it('sends only the email and language, trimmed and lower-cased', () => {
    expect(JSON.parse(signupBody({ email: ' Anna@Example.org ', lang: 'ca', key: 'k' }))).toEqual({
      email: 'anna@example.org',
      lang: 'ca',
      key: 'k',
      source: 'plantavibras-performance',
    })
  })

  it('builds the group join address, or none without a group', () => {
    expect(joinAddress('plantavibras')).toBe('plantavibras+subscribe@googlegroups.com')
    expect(joinAddress('')).toBe('')
  })

  it('does nothing without an endpoint, and posts as plain text with one', async () => {
    const f = vi.fn(async () => new Response(null))
    expect(await sendSignup({ email: 'a@b.cd', lang: 'es' }, '', f)).toBe('not-configured')
    expect(f).not.toHaveBeenCalled()
    expect(await sendSignup({ email: 'a@b.cd', lang: 'es' }, 'https://script.example/exec', f)).toBe('sent')
    expect(f).toHaveBeenCalledWith('https://script.example/exec', expect.objectContaining({ method: 'POST', mode: 'no-cors' }))
  })
})
