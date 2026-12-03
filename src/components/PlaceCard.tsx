import { useEffect, useRef } from 'react'
import { formatCoords, type Coords } from '../place/coords'
import { LOCATE_FAILURE_TEXT } from '../place/locateError'
import { MET_ATTRIBUTION, MET_ATTRIBUTION_URL, type WeatherReading } from '../place/metNorway'
import { describeWeather } from '../place/placeFeeds'
import { usePlaceFeeds } from '../place/usePlaceFeeds'

interface PlaceCardProps {
  /** Called once a place is known; weather is null when it could not be read. */
  onPlace: (coords: Coords, weather: WeatherReading | null) => void
}

/**
 * Asks, only on a tap, to shape the sound with the weather where the person
 * is. Without it the scapes keep their imagined weather.
 */
export function PlaceCard({ onPlace }: PlaceCardProps) {
  const { status, request, skip } = usePlaceFeeds()
  const sent = useRef<unknown>(null)

  useEffect(() => {
    if (sent.current === status) return
    if (status.kind === 'ready') onPlace(status.coords, status.weather)
    else if (status.kind === 'offline') onPlace(status.coords, null)
    else return
    sent.current = status
  }, [status, onPlace])

  const retry = (
    <button type="button" className="pv-link" onClick={request}>
      Try again
    </button>
  )

  let body
  switch (status.kind) {
    case 'idle':
      body = (
        <>
          <p className="place-text">Shape the sound with the weather where you are?</p>
          <p className="place-note">Approximate location only (about 10 km). Never stored.</p>
          <div className="place-actions">
            <button type="button" className="pv-quiet" onClick={request}>
              Use my location
            </button>
            <button type="button" className="pv-link" onClick={skip}>
              Not now
            </button>
          </div>
        </>
      )
      break
    case 'locating':
      body = <p className="place-text">Finding where you are…</p>
      break
    case 'fetching':
      body = <p className="place-text">Reading the weather near {formatCoords(status.coords)}…</p>
      break
    case 'ready':
      body = (
        <>
          <p className="place-text">
            <span className="pv-dot today" aria-hidden="true" /> Near {formatCoords(status.coords)}
          </p>
          <p className="place-reading">{describeWeather(status.weather)}</p>
          <a className="place-note" href={MET_ATTRIBUTION_URL} target="_blank" rel="noreferrer">
            {MET_ATTRIBUTION}
          </a>
        </>
      )
      break
    case 'offline':
      body = (
        <>
          <p className="place-text">No weather reading right now. Daylight is real; rain and wind are imagined.</p>
          {retry}
        </>
      )
      break
    case 'failed':
      body = (
        <>
          <p className="place-text">{LOCATE_FAILURE_TEXT[status.reason]} The weather stays imagined.</p>
          {status.detail && <p className="place-note">Browser said: {status.detail}</p>}
          {retry}
        </>
      )
      break
    case 'skipped':
      body = (
        <button type="button" className="pv-link" onClick={request}>
          Use the weather where you are
        </button>
      )
      break
  }

  return (
    <section className="place-card" aria-live="polite" aria-label="Weather where you are">
      {body}
    </section>
  )
}
