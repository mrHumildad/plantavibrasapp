/**
 * Which trip visualiser the person prefers: 'planets' (2D canvas, lalluvia's
 * ideas) or 'tunnel' (3D route). A display preference, not health data, so it
 * may live in localStorage.
 */

export type TripVisual = 'planets' | 'tunnel'

const KEY = 'pv.tripVisual'

function store(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function loadTripVisual(): TripVisual {
  return store()?.getItem(KEY) === 'tunnel' ? 'tunnel' : 'planets'
}

export function saveTripVisual(visual: TripVisual) {
  try {
    store()?.setItem(KEY, visual)
  } catch {
    // Private mode or full storage: the choice just isn't remembered.
  }
}
