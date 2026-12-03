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

// The card's wording for each failure lives in src/i18n (place.failure).
