import { useCallback, useEffect, useRef, useState } from 'react'
import type { Coords } from './coords'
import { fetchWeather, locate } from './device'
import type { LocateFailure } from './locateError'
import type { WeatherReading } from './metNorway'

export type PlaceStatus =
  | { kind: 'idle' }
  | { kind: 'locating' }
  | { kind: 'fetching'; coords: Coords }
  | { kind: 'ready'; coords: Coords; weather: WeatherReading }
  | { kind: 'failed'; reason: LocateFailure; detail: string }
  | { kind: 'offline'; coords: Coords }
  | { kind: 'skipped' }

/**
 * Progressive consent (§6.1): nothing happens until `request()` is called
 * from a tap. The state lives in this component only; nothing is stored.
 */
export function usePlaceFeeds() {
  const [status, setStatus] = useState<PlaceStatus>({ kind: 'idle' })
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const request = useCallback(async () => {
    setStatus({ kind: 'locating' })
    const loc = await locate()
    if (!alive.current) return
    if (!loc.ok) {
      setStatus({ kind: 'failed', reason: loc.reason, detail: loc.detail })
      return
    }
    setStatus({ kind: 'fetching', coords: loc.coords })
    const weather = await fetchWeather(loc.coords)
    if (!alive.current) return
    setStatus(weather ? { kind: 'ready', coords: loc.coords, weather } : { kind: 'offline', coords: loc.coords })
  }, [])

  const skip = useCallback(() => setStatus({ kind: 'skipped' }), [])

  return { status, request, skip }
}
