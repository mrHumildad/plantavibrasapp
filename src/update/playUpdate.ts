/**
 * New versions from Google Play, "flexible" type (owner's request, 26 Dec
 * 2026): a small notice on the menu, a download in the background, and a
 * restart only when the person taps it, so a trip is never interrupted.
 *
 * Only copies installed from Play get an answer: on the web, in debug APKs or
 * offline the status stays 'none' and nothing shows.
 *
 * The decisions are pure (tested); the plugin calls are thin wrappers.
 */

import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'

export type UpdateStatus = 'none' | 'available' | 'downloading' | 'ready'

interface PlayUpdatePlugin {
  check(): Promise<unknown>
  start(): Promise<{ accepted: boolean }>
  install(): Promise<void>
  addListener(event: 'change', listener: (s: unknown) => void): Promise<PluginListenerHandle>
}

const PlayUpdate = registerPlugin<PlayUpdatePlugin>('PlayUpdate')

const STATUSES: readonly unknown[] = ['none', 'available', 'downloading', 'ready']

/** The native answer; anything unexpected is 'none' (no notice). */
export function statusFrom(s: unknown): UpdateStatus {
  const status = s && typeof s === 'object' ? (s as Record<string, unknown>).status : undefined
  return STATUSES.includes(status) ? (status as UpdateStatus) : 'none'
}

/** After Play's dialog: a no hides the notice until the next launch; a yes never undoes a download that already finished. */
export const afterAnswer = (now: UpdateStatus, accepted: boolean): UpdateStatus =>
  accepted ? (now === 'ready' ? 'ready' : 'downloading') : 'none'

/** What to show: a "no" silences the offer, never a download under way or ready. */
export const shownStatus = (status: UpdateStatus, declined: boolean): UpdateStatus => (declined && status === 'available' ? 'none' : status)

export async function checkUpdate(): Promise<UpdateStatus> {
  if (!Capacitor.isNativePlatform()) return 'none'
  try {
    return statusFrom(await PlayUpdate.check())
  } catch {
    return 'none'
  }
}

/** Opens Play's dialog. False: declined, or Play could not start it. */
export async function startUpdate(): Promise<boolean> {
  try {
    return (await PlayUpdate.start()).accepted === true
  } catch {
    return false
  }
}

/** Installs the downloaded version: the app closes and opens again. */
export async function installUpdate(): Promise<void> {
  try {
    await PlayUpdate.install()
  } catch {
    // Play installs it later by itself; the notice stays.
  }
}

/** Download progress while the app is open. Returns unsubscribe. */
export function onUpdateChange(listener: (s: UpdateStatus) => void): () => void {
  if (!Capacitor.isNativePlatform()) return () => {}
  let handle: PluginListenerHandle | null = null
  let gone = false
  PlayUpdate.addListener('change', (s) => listener(statusFrom(s)))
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
