/**
 * Location privacy: a position is rounded to 0.1° (about 11 km of latitude,
 * less of longitude away from the equator) the moment it arrives. The precise
 * fix is never kept, stored or sent.
 */

export interface Coords {
  lat: number
  lon: number
}

/** Decimal places kept. 1 ≈ 10 km, enough for weather and sun. */
export const COORD_DECIMALS = 1

function roundTo(x: number, decimals: number) {
  const f = 10 ** decimals
  // `+ 0` turns -0 into 0 so the URL never says "-0".
  return Math.round(x * f) / f + 0
}

/** Rounds and clamps to valid ranges; longitude wraps into −180…180. */
export function roundCoords(lat: number, lon: number): Coords | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
  const clampedLat = Math.max(-90, Math.min(90, lat))
  const wrappedLon = ((((lon + 180) % 360) + 360) % 360) - 180
  return { lat: roundTo(clampedLat, COORD_DECIMALS), lon: roundTo(wrappedLon, COORD_DECIMALS) }
}

/** "41.4°N 2.2°E" */
export function formatCoords({ lat, lon }: Coords): string {
  const ns = lat < 0 ? 'S' : 'N'
  const ew = lon < 0 ? 'W' : 'E'
  return `${Math.abs(lat).toFixed(COORD_DECIMALS)}°${ns} ${Math.abs(lon).toFixed(COORD_DECIMALS)}°${ew}`
}
