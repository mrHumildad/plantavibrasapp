import { en, type Strings } from '../i18n/en'
import type { Feeds } from '../scape/scape'
import type { Coords } from './coords'
import type { WeatherReading } from './metNorway'
import { daylightFromElevation, sunElevationDeg } from './sun'

const clamp01 = (x: number) => Math.max(0, Math.min(1, x))

/** Wind 0 km/h → 0, 50 km/h or more → 1 (Places doc anchor). */
export function windFeed(windMs: number) {
  return clamp01((windMs * 3.6) / 50)
}

/** Rain saturates: 0.5 mm/h ≈ 0.28, 2 mm/h ≈ 0.74, 5 mm/h ≈ 0.96. */
export function rainFeed(precipMm: number) {
  return clamp01(1 - Math.exp(-Math.max(0, precipMm) / 1.5))
}

/** Real feeds for a place now. Tension still comes from the person. */
export function feedsFromPlace(
  coords: Coords,
  weather: WeatherReading,
  tension: number,
  now: Date,
): Feeds {
  return {
    tension: Math.max(-1, Math.min(1, tension)),
    rain: rainFeed(weather.precipMm),
    wind: windFeed(weather.windMs),
    daylight: daylightFromElevation(sunElevationDeg(coords, now)),
  }
}

/** No weather reading: keep the given rain and wind, but use the real sun. */
export function withRealDaylight(base: Feeds, coords: Coords, now: Date): Feeds {
  return { ...base, daylight: daylightFromElevation(sunElevationDeg(coords, now)) }
}

/** "Wind 18 km/h · rain 0.4 mm · 80 % cloud · 12 °C" */
export function describeWeather(w: WeatherReading, r: Strings['place']['reading'] = en.place.reading): string {
  const parts = [r.wind(Math.round(w.windMs * 3.6))]
  parts.push(w.precipMm > 0 ? r.rain(w.precipMm.toFixed(1)) : r.dry)
  parts.push(r.cloud(Math.round(w.cloudPct)))
  if (w.temperatureC !== null) parts.push(`${Math.round(w.temperatureC)} °C`)
  return parts.join(' · ')
}
