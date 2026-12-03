import { useEffect, useRef } from 'react'
import { formatCoords, type Coords } from '../place/coords'
import { MET_ATTRIBUTION_URL, type WeatherReading } from '../place/metNorway'
import { useT } from '../i18n/context'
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
  const t = useT()
  const p = t.place

  useEffect(() => {
    if (sent.current === status) return
    if (status.kind === 'ready') onPlace(status.coords, status.weather)
    else if (status.kind === 'offline') onPlace(status.coords, null)
    else return
    sent.current = status
  }, [status, onPlace])

  const retry = (
    <button type="button" className="pv-link" onClick={request}>
      {t.common.tryAgain}
    </button>
  )

  let body
  switch (status.kind) {
    case 'idle':
      body = (
        <>
          <p className="place-text">{p.ask}</p>
          <p className="place-note">{p.privacy}</p>
          <div className="place-actions">
            <button type="button" className="pv-quiet" onClick={request}>
              {p.use}
            </button>
            <button type="button" className="pv-link" onClick={skip}>
              {p.notNow}
            </button>
          </div>
        </>
      )
      break
    case 'locating':
      body = <p className="place-text">{p.locating}</p>
      break
    case 'fetching':
      body = <p className="place-text">{p.fetching(formatCoords(status.coords))}</p>
      break
    case 'ready':
      body = (
        <>
          <p className="place-text">
            <span className="pv-dot today" aria-hidden="true" /> {p.near(formatCoords(status.coords))}
          </p>
          <p className="place-reading">{describeWeather(status.weather, p.reading)}</p>
          <a className="place-note" href={MET_ATTRIBUTION_URL} target="_blank" rel="noreferrer">
            {p.attribution}
          </a>
        </>
      )
      break
    case 'offline':
      body = (
        <>
          <p className="place-text">{p.offline}</p>
          {retry}
        </>
      )
      break
    case 'failed':
      body = (
        <>
          <p className="place-text">
            {p.failure[status.reason]} {p.staysImagined}
          </p>
          {status.detail && <p className="place-note">{p.browserSaid(status.detail)}</p>}
          {retry}
        </>
      )
      break
    case 'skipped':
      body = (
        <button type="button" className="pv-link" onClick={request}>
          {p.useWeather}
        </button>
      )
      break
  }

  return (
    <section className="place-card" aria-live="polite" aria-label={p.card}>
      {body}
    </section>
  )
}
