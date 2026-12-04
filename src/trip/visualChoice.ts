/**
 * Which trip visualiser the person prefers: 'planets' (2D canvas, lalluvia's
 * ideas), 'tunnel' (3D route) or 'garden' (a plant grows through the trip). A display preference, not health data, so it
 * may live in localStorage.
 */

export type TripVisual = 'planets' | 'tunnel' | 'garden'

/** The visuals button steps through them in this order. */
export const TRIP_VISUALS: readonly TripVisual[] = ['planets', 'tunnel', 'garden']

export const nextTripVisual = (v: TripVisual): TripVisual => TRIP_VISUALS[(TRIP_VISUALS.indexOf(v) + 1) % TRIP_VISUALS.length]

const KEY = 'pv.tripVisual'

function store(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function loadTripVisual(): TripVisual {
  const saved = store()?.getItem(KEY)
  return (TRIP_VISUALS as readonly (string | null | undefined)[]).includes(saved) ? (saved as TripVisual) : 'planets'
}

export function saveTripVisual(visual: TripVisual) {
  try {
    store()?.setItem(KEY, visual)
  } catch {
    // Private mode or full storage: the choice just isn't remembered.
  }
}
