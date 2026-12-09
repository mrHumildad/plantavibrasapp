/**
 * Native headphone detection decides the playback mode, with no UI (owner's
 * decision, 9 Dec 2026, replacing the AS-8 left/right check): when Android
 * reports stereo headphones as the output (wired, USB or Bluetooth), the trip
 * plays binaural; otherwise the monaural beat. On the web, or if the plugin
 * fails, detection is 'unknown' → monaural, so binaural never reaches a speaker.
 *
 * Known gap: a single earbud or a mono Bluetooth device reports the same as
 * a pair.
 *
 * The decisions are pure (tested); the plugin call is a thin wrapper.
 */

import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import type { PlaybackMode } from './tone'

export type HeadphoneKind = 'wired' | 'usb' | 'bluetooth' | 'none'
export type Detection = { status: 'connected'; kind: Exclude<HeadphoneKind, 'none'> } | { status: 'none' } | { status: 'unknown' }

interface NativeState {
  connected: boolean
  kind: HeadphoneKind
}

interface HeadphoneDetectPlugin {
  isConnected(): Promise<NativeState>
  addListener(event: 'change', listener: (s: NativeState) => void): Promise<PluginListenerHandle>
}

const HeadphoneDetect = registerPlugin<HeadphoneDetectPlugin>('HeadphoneDetect')

/** What the native answer means for the check. Anything unexpected is 'unknown' (the check runs). */
export function detectionFrom(s: unknown): Detection {
  if (!s || typeof s !== 'object') return { status: 'unknown' }
  const r = s as Record<string, unknown>
  if (r.connected === false) return { status: 'none' }
  if (r.connected === true && (r.kind === 'wired' || r.kind === 'usb' || r.kind === 'bluetooth')) return { status: 'connected', kind: r.kind }
  return { status: 'unknown' }
}

/** Headphones detected → binaural; none, or unknown (web, plugin error) → the monaural beat. */
export const modeFor = (detection: Detection): PlaybackMode => (detection.status === 'connected' ? 'binaural' : 'monaural')

export async function detectHeadphones(): Promise<Detection> {
  if (!Capacitor.isNativePlatform()) return { status: 'unknown' }
  try {
    return detectionFrom(await HeadphoneDetect.isConnected())
  } catch {
    return { status: 'unknown' }
  }
}

/** Plugged / unplugged while the screen is open. Returns unsubscribe. */
export function onHeadphonesChange(listener: (d: Detection) => void): () => void {
  if (!Capacitor.isNativePlatform()) return () => {}
  let handle: PluginListenerHandle | null = null
  let gone = false
  HeadphoneDetect.addListener('change', (s) => listener(detectionFrom(s)))
    .then((h) => {
      if (gone) void h.remove()
      else handle = h
    })
    .catch(() => {})
  return () => {
    gone = true
    void handle?.remove()
  }
}
