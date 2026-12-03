import { describe, expect, it } from 'vitest'
import { formatCoords, roundCoords } from './coords'
import { classifyLocateError } from './locateError'
import { expiresAt, forecastUrl, metUserAgent, parseForecast } from './metNorway'
import { describeWeather, feedsFromPlace, rainFeed, windFeed } from './placeFeeds'
import { daylightFromElevation, sunElevationDeg } from './sun'

describe('roundCoords', () => {
  it('rounds to 0.1° (~10 km)', () => {
    expect(roundCoords(41.38879, 2.15899)).toEqual({ lat: 41.4, lon: 2.2 })
    expect(roundCoords(-33.86882, 151.20929)).toEqual({ lat: -33.9, lon: 151.2 })
  })
  it('never returns -0', () => {
    const c = roundCoords(-0.01, -0.04)!
    expect(Object.is(c.lat, -0)).toBe(false)
    expect(Object.is(c.lon, -0)).toBe(false)
  })
  it('clamps latitude and wraps longitude', () => {
    expect(roundCoords(95, 190)).toEqual({ lat: 90, lon: -170 })
    expect(roundCoords(-91, -181)).toEqual({ lat: -90, lon: 179 })
  })
  it('rejects non-numbers', () => {
    expect(roundCoords(Number.NaN, 2)).toBeNull()
    expect(roundCoords(1, Infinity)).toBeNull()
  })
  it('formats with hemispheres', () => {
    expect(formatCoords({ lat: 41.4, lon: 2.2 })).toBe('41.4°N 2.2°E')
    expect(formatCoords({ lat: -33.9, lon: -70.7 })).toBe('33.9°S 70.7°W')
  })
})

describe('sun', () => {
  it('is near the zenith at the equator on an equinox noon', () => {
    expect(sunElevationDeg({ lat: 0, lon: 0 }, new Date('2026-03-21T12:00:00Z'))).toBeGreaterThan(88)
  })
  it('is far below the horizon at local midnight', () => {
    expect(sunElevationDeg({ lat: 0, lon: 0 }, new Date('2026-03-21T00:00:00Z'))).toBeLessThan(-80)
  })
  it('matches Barcelona midsummer noon (~72°)', () => {
    const e = sunElevationDeg({ lat: 41.4, lon: 2.2 }, new Date('2026-06-21T12:00:00Z'))
    expect(e).toBeGreaterThan(71)
    expect(e).toBeLessThan(73)
  })
  it('maps elevation to daylight with the prototype curve', () => {
    expect(daylightFromElevation(-30)).toBe(0)
    expect(daylightFromElevation(-10)).toBe(0)
    expect(daylightFromElevation(15)).toBeCloseTo(0.5)
    expect(daylightFromElevation(40)).toBe(1)
    expect(daylightFromElevation(70)).toBe(1)
  })
})

const SAMPLE = {
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [2.2, 41.4, 12] },
  properties: {
    meta: { updated_at: '2026-12-03T09:00:00Z', units: { wind_speed: 'm/s' } },
    timeseries: [
      {
        time: '2026-12-03T09:00:00Z',
        data: {
          instant: { details: { air_temperature: 11.2, cloud_area_fraction: 85.3, wind_speed: 5 } },
          next_1_hours: { summary: { symbol_code: 'lightrain' }, details: { precipitation_amount: 0.4 } },
        },
      },
      {
        time: '2026-12-03T10:00:00Z',
        data: {
          instant: { details: { air_temperature: 12.5, cloud_area_fraction: 40, wind_speed: 7.5 } },
          next_1_hours: { summary: { symbol_code: 'cloudy' }, details: { precipitation_amount: 0 } },
        },
      },
      {
        time: '2026-12-03T11:00:00Z',
        data: { instant: { details: { air_temperature: 13, cloud_area_fraction: 10, wind_speed: 9 } } },
      },
    ],
  },
}

describe('MET Norway', () => {
  it('builds a compact URL with ≤ 4 decimals', () => {
    expect(forecastUrl({ lat: 41.4, lon: 2.2 })).toBe(
      'https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=41.4&lon=2.2',
    )
  })
  it('identifies the app', () => {
    expect(metUserAgent('0.2.0')).toBe('Plantavibras/0.2.0 plantavibras.com')
  })
  it('reads the latest step at or before now', () => {
    const r = parseForecast(SAMPLE, new Date('2026-12-03T10:25:00Z'))!
    expect(r.time).toBe('2026-12-03T10:00:00Z')
    expect(r.windMs).toBe(7.5)
    expect(r.precipMm).toBe(0)
    expect(r.cloudPct).toBe(40)
    expect(r.temperatureC).toBe(12.5)
    expect(r.symbol).toBe('cloudy')
  })
  it('uses the first step when now is before the forecast', () => {
    const r = parseForecast(SAMPLE, new Date('2026-12-03T08:00:00Z'))!
    expect(r.time).toBe('2026-12-03T09:00:00Z')
    expect(r.precipMm).toBe(0.4)
    expect(r.symbol).toBe('lightrain')
  })
  it('treats a missing next hour as dry', () => {
    const r = parseForecast(SAMPLE, new Date('2026-12-03T11:30:00Z'))!
    expect(r.precipMm).toBe(0)
    expect(r.symbol).toBeNull()
  })
  it('rejects bodies that are not forecasts', () => {
    const now = new Date()
    expect(parseForecast(null, now)).toBeNull()
    expect(parseForecast({}, now)).toBeNull()
    expect(parseForecast({ properties: { timeseries: [] } }, now)).toBeNull()
    expect(parseForecast({ properties: { timeseries: [{ time: 'x', data: {} }] } }, now)).toBeNull()
  })
  it('reads Expires, falling back to 30 minutes', () => {
    const now = new Date('2026-12-03T10:00:00Z')
    expect(expiresAt({ Expires: 'Thu, 03 Dec 2026 10:40:00 GMT' }, now)).toBe(Date.parse('2026-12-03T10:40:00Z'))
    expect(expiresAt({ expires: 'Thu, 03 Dec 2026 10:40:00 GMT' }, now)).toBe(Date.parse('2026-12-03T10:40:00Z'))
    expect(expiresAt({}, now)).toBe(now.getTime() + 30 * 60_000)
    expect(expiresAt({ Expires: 'garbage' }, now)).toBe(now.getTime() + 30 * 60_000)
  })
})

describe('place feeds', () => {
  it('maps wind 0–50 km/h onto 0–1', () => {
    expect(windFeed(0)).toBe(0)
    expect(windFeed(50 / 3.6 / 2)).toBeCloseTo(0.5)
    expect(windFeed(30)).toBe(1)
  })
  it('saturates rain', () => {
    expect(rainFeed(0)).toBe(0)
    expect(rainFeed(2)).toBeGreaterThan(0.7)
    expect(rainFeed(50)).toBeLessThanOrEqual(1)
    expect(rainFeed(-1)).toBe(0)
  })
  it('builds feeds in range from a reading', () => {
    const w = parseForecast(SAMPLE, new Date('2026-12-03T09:10:00Z'))!
    const f = feedsFromPlace({ lat: 41.4, lon: 2.2 }, w, 3, new Date('2026-12-03T12:00:00Z'))
    expect(f.tension).toBe(1)
    expect(f.wind).toBeCloseTo(0.36)
    expect(f.rain).toBeGreaterThan(0.2)
    expect(f.daylight).toBeGreaterThan(0.5)
    for (const v of [f.rain, f.wind, f.daylight]) {
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(1)
    }
  })
  it('describes the weather in one line', () => {
    const w = parseForecast(SAMPLE, new Date('2026-12-03T09:10:00Z'))!
    expect(describeWeather(w)).toBe('Wind 18 km/h · rain 0.4 mm · 85 % cloud · 11 °C')
  })
})

describe('classifyLocateError', () => {
  it('flags insecure pages first', () => {
    expect(classifyLocateError({ code: 2 }, false)).toBe('insecure')
    expect(classifyLocateError({ code: 1, message: 'Only secure origins are allowed' }, true)).toBe('insecure')
  })
  it('reads W3C codes', () => {
    expect(classifyLocateError({ code: 1, message: 'User denied Geolocation' }, true)).toBe('denied')
    expect(classifyLocateError({ code: 2, message: 'Network location provider: No response' }, true)).toBe('unavailable')
    expect(classifyLocateError({ code: 3, message: 'Timeout expired' }, true)).toBe('timeout')
  })
  it('reads plugin messages without codes', () => {
    expect(classifyLocateError(new Error('Location permission was denied'), true)).toBe('denied')
    expect(classifyLocateError(new Error('location request timed out'), true)).toBe('timeout')
    expect(classifyLocateError(new Error('Location services are not enabled'), true)).toBe('unavailable')
    expect(classifyLocateError(undefined, true)).toBe('unavailable')
  })
})
