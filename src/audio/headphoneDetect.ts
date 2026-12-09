/**
 * Native headphone detection (Android app only, owner's decision 9 Dec 2026):
 * when Android reports stereo headphones as the output (wired, USB or
 * Bluetooth), the left/right check (AS-8) is skipped and counts as passed
 * for this session. On the web, or if the plugin fails, detection is
 * 'unknown' and the two-tap check runs as before.
 *
 * Known gap: a single earbud or a mono Bluetooth device reports the same as
 * a pair; "Test anyway" stays one tap away.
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

/** Skip the left/right check: only when binaural was asked for and headphones are detected. */
export const skipCheck = (detection: Detection, speakerOnly: boolean) => !speakerOnly && detection.status === 'connected'

/**
 * Headphones went away (unplugged, Bluetooth off) while binaural is set: stop
 * the sound and go back to the headphone step, so binaural never plays on the
 * phone speaker.
 */
export const mustStopBinaural = (mode: PlaybackMode | null, detection: Detection) => mode === 'binaural' && detection.status === 'none'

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
