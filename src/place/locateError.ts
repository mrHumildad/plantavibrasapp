/**
 * Why a position could not be found, from a W3C GeolocationPositionError
 * (codes 1 denied, 2 unavailable, 3 timeout) or a Capacitor plugin error
 * (message only). Pure so it can be tested.
 */
export type LocateFailure = 'insecure' | 'denied' | 'unavailable' | 'timeout'

export function classifyLocateError(err: unknown, secureContext: boolean): LocateFailure {
  if (!secureContext) return 'insecure'
  const e = (err ?? {}) as { code?: unknown; message?: unknown }
  const msg = String(e.message ?? '').toLowerCase()
  // Chrome reports an insecure origin as code 1 with this message.
  if (msg.includes('secure origin')) return 'insecure'
  if (e.code === 1 || msg.includes('denied') || msg.includes('not authorized')) return 'denied'
  if (e.code === 3 || msg.includes('timeout') || msg.includes('timed out')) return 'timeout'
  return 'unavailable'
}

/** One line for the card: what happened and what the person can do. */
export const LOCATE_FAILURE_TEXT: Record<LocateFailure, string> = {
  insecure: 'Location only works on a secure page (https or localhost). Open the app at localhost, then try again.',
  denied: 'Location is blocked for this page. Allow it in the browser’s site settings (the icon left of the address), then try again.',
  unavailable: 'This device could not find a position. On a computer, check that the system’s location services are on.',
  timeout: 'Finding a position took too long.',
}
