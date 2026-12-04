/**
 * The mail ask: a person who wants news of future sessions leaves their email,
 * and it goes to the Google Apps Script in performance/apps-script/. The group
 * is an ordinary Google Group (no API to add members), so the script emails
 * them a one-tap join link and keeps the address in a sheet. Only the email
 * and the language leave the device: never the test's answers (they are
 * health data and stay on this device).
 */

export interface Signup {
  email: string
  lang: string
  /** VITE_SIGNUP_KEY, matched by the script: stops casual misuse of the endpoint. */
  key?: string
}

/** Enough to catch typos; the group itself is the real check. */
export function isEmail(raw: string): boolean {
  const s = raw.trim()
  return s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)
}

/** The body the Apps Script reads (text/plain keeps the request "simple": no CORS preflight). */
export function signupBody(s: Signup): string {
  return JSON.stringify({ email: s.email.trim().toLowerCase(), lang: s.lang, key: s.key ?? '', source: 'plantavibras-performance' })
}

/** Where signups go: VITE_SIGNUP_URL at build time (the Apps Script web app URL). */
export const SIGNUP_URL: string = import.meta.env?.VITE_SIGNUP_URL ?? ''
export const SIGNUP_KEY: string = import.meta.env?.VITE_SIGNUP_KEY ?? ''
/** The group's name (before @googlegroups.com), to show its join address. */
export const GROUP_NAME: string = import.meta.env?.VITE_GROUP_NAME ?? ''

/** The address that joins the group when someone emails it from their own account. */
export const joinAddress = (group: string) => (group ? `${group}+subscribe@googlegroups.com` : '')

/**
 * Send one signup. Apps Script answers through a redirect the browser hides
 * from no-cors requests, so a resolved fetch means "sent", not "confirmed".
 */
export async function sendSignup(s: Signup, url: string = SIGNUP_URL, doFetch: typeof fetch = fetch): Promise<'sent' | 'not-configured'> {
  if (!url) return 'not-configured'
  await doFetch(url, {
    method: 'POST',
    mode: 'no-cors',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: signupBody({ key: SIGNUP_KEY, ...s }),
  })
  return 'sent'
}
