import type { Coords } from './coords'

/**
 * MET Norway Locationforecast 2.0 (compact). Free for commercial use under
 * NLOD 2.0 / CC BY 4.0; credit "Data from MET Norway".
 * Terms (https://api.met.no/doc/TermsOfService): identify with a User-Agent,
 * at most 4 coordinate decimals, cache responses until `Expires`, < 20 req/s
 * across all installs. Low-volume apps may call it directly; a caching proxy
 * is required before the app has many users.
 */

export const MET_ATTRIBUTION = 'Data from MET Norway'
export const MET_ATTRIBUTION_URL = 'https://api.met.no/doc/License'

export function metUserAgent(version: string) {
  return `Plantavibras/${version} plantavibras.com`
}

export function forecastUrl({ lat, lon }: Coords): string {
  // Coords are already rounded to 1 decimal; toFixed keeps the URL stable.
  return `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat.toFixed(1)}&lon=${lon.toFixed(1)}`
}

/** What the trip uses from a forecast, at one time step. */
export interface WeatherReading {
  /** ISO time of the forecast step. */
  time: string
  /** Wind speed at 10 m, m/s. */
  windMs: number
  /** Precipitation over the next hour, mm. 0 when not given. */
  precipMm: number
  /** Cloud cover, 0…100 %. */
  cloudPct: number
  /** Air temperature, °C. */
  temperatureC: number | null
  /** MET symbol, e.g. "lightrain" or "clearsky_day". */
  symbol: string | null
}

function num(x: unknown): number | null {
  return typeof x === 'number' && Number.isFinite(x) ? x : null
}

function rec(x: unknown): Record<string, unknown> | null {
  return x !== null && typeof x === 'object' ? (x as Record<string, unknown>) : null
}

/**
 * Picks the latest step at or before `now` (else the first) and reads it.
 * Returns null when the body is not a usable forecast.
 */
export function parseForecast(body: unknown, now: Date): WeatherReading | null {
  const series = rec(rec(body)?.properties)?.timeseries
  if (!Array.isArray(series) || series.length === 0) return null

  let step = series[0]
  for (const s of series) {
    const t = Date.parse(String(rec(s)?.time))
    if (Number.isFinite(t) && t <= now.getTime()) step = s
    else if (Number.isFinite(t) && t > now.getTime()) break
  }

  const data = rec(rec(step)?.data)
  const details = rec(rec(data?.instant)?.details)
  const wind = num(details?.wind_speed)
  if (!details || wind === null) return null
  const next1 = rec(data?.next_1_hours)
  const symbol = rec(next1?.summary)?.symbol_code

  return {
    time: String(rec(step)?.time),
    windMs: Math.max(0, wind),
    precipMm: Math.max(0, num(rec(next1?.details)?.precipitation_amount) ?? 0),
    cloudPct: Math.max(0, Math.min(100, num(details.cloud_area_fraction) ?? 0)),
    temperatureC: num(details.air_temperature),
    symbol: typeof symbol === 'string' ? symbol : null,
  }
}

/** Reads `Expires` as a timestamp; falls back to `now + 30 min`. */
export function expiresAt(headers: Record<string, string>, now: Date): number {
  const key = Object.keys(headers).find((k) => k.toLowerCase() === 'expires')
  const t = key ? Date.parse(headers[key]) : NaN
  return Number.isFinite(t) && t > now.getTime() ? t : now.getTime() + 30 * 60_000
}
