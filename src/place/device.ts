import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { Geolocation } from '@capacitor/geolocation'
import { roundCoords, type Coords } from './coords'
import { classifyLocateError, type LocateFailure } from './locateError'
import { expiresAt, forecastUrl, metUserAgent, parseForecast, type WeatherReading } from './metNorway'

/**
 * The parts that touch the device and the network. Kept thin; the logic is in
 * the pure modules next to this file.
 */

export type LocateResult =
  | { ok: true; coords: Coords }
  | { ok: false; reason: LocateFailure; detail: string }

const LOCATE_TIMEOUT_MS = 10_000
const FETCH_TIMEOUT_MS = 8_000

/**
 * Approximate position only (coarse permission, no high accuracy), rounded to
 * ~10 km before anything else sees it.
 */
export async function locate(): Promise<LocateResult> {
  const secure = typeof window === 'undefined' || window.isSecureContext
  if (!secure) return { ok: false, reason: 'insecure', detail: 'insecure context' }
  try {
    if (Capacitor.isNativePlatform()) {
      // On the web the browser shows its own prompt inside getCurrentPosition.
      const status = await Geolocation.requestPermissions({ permissions: ['coarseLocation'] })
      if (status.coarseLocation !== 'granted') {
        return { ok: false, reason: 'denied', detail: `permission ${status.coarseLocation}` }
      }
    }
    const pos = await Geolocation.getCurrentPosition({
      enableHighAccuracy: false,
      timeout: LOCATE_TIMEOUT_MS,
      maximumAge: 10 * 60_000,
    })
    const coords = roundCoords(pos.coords.latitude, pos.coords.longitude)
    return coords ? { ok: true, coords } : { ok: false, reason: 'unavailable', detail: 'invalid coordinates' }
  } catch (err) {
    const e = (err ?? {}) as { code?: unknown; message?: unknown }
    const detail = [e.code !== undefined ? `code ${String(e.code)}` : '', String(e.message ?? '')]
      .filter(Boolean)
      .join(': ')
    // Log the browser's own words: they name the real cause (provider, policy).
    console.warn('[place] location failed:', detail || err)
    return { ok: false, reason: classifyLocateError(err, secure), detail }
  }
}

// Session memory only, keyed by the rounded URL, honouring MET's Expires.
const cache = new Map<string, { reading: WeatherReading; body: unknown; expires: number }>()

/** Current weather from MET Norway, or null on any failure. */
export async function fetchWeather(coords: Coords, now = new Date()): Promise<WeatherReading | null> {
  const url = forecastUrl(coords)
  const hit = cache.get(url)
  if (hit && hit.expires > now.getTime()) return parseForecast(hit.body, now) ?? hit.reading

  try {
    let body: unknown
    let headers: Record<string, string>
    if (Capacitor.isNativePlatform()) {
      // Native HTTP can set the identifying User-Agent MET asks for.
      const res = await CapacitorHttp.get({
        url,
        headers: { 'User-Agent': metUserAgent(__APP_VERSION__), Accept: 'application/json' },
        connectTimeout: FETCH_TIMEOUT_MS,
        readTimeout: FETCH_TIMEOUT_MS,
      })
      if (res.status < 200 || res.status >= 300) return null
      body = typeof res.data === 'string' ? JSON.parse(res.data) : res.data
      headers = res.headers
    } else {
      // Browsers cannot set User-Agent; a simple GET (no custom headers, no
      // preflight) is identified by Origin, as MET's terms allow at low volume.
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS)
      try {
        const res = await fetch(url, { signal: ctrl.signal })
        if (!res.ok) return null
        body = await res.json()
        headers = Object.fromEntries(res.headers.entries())
      } finally {
        clearTimeout(timer)
      }
    }
    const reading = parseForecast(body, now)
    if (!reading) return null
    cache.set(url, { reading, body, expires: expiresAt(headers, now) })
    return reading
  } catch {
    return null
  }
}
