/**
 * What the browser actually applied to the microphone (§7.7).
 *
 * The app asks for echo cancellation, noise suppression and AGC to be off. A
 * WebView is free to ignore that, and an ignored request changes the acoustic
 * features, so the settings are read back and reported instead of assumed. The
 * same signature keys the §3.2 baseline: a different sensing configuration must
 * not borrow mu and sigma from another one.
 */

type Flag = boolean | string | undefined

export interface MicSettingsLike {
  sampleRate?: number
  channelCount?: number
  echoCancellation?: Flag
  noiseSuppression?: Flag
  autoGainControl?: Flag
}

/** MediaTrackSettings types these as `boolean | string` in some browsers. */
function isOn(flag: Flag) {
  return flag === true || flag === 'true'
}

export interface MicProcessing {
  active: boolean
  details: string[]
}

export function fingerprintFor(settings: MicSettingsLike): string {
  const rate = settings.sampleRate
    ? Math.round(settings.sampleRate / 1000) * 1000
    : 0
  const flags = [
    settings.echoCancellation,
    settings.noiseSuppression,
    settings.autoGainControl,
  ]
    .map((flag) => (isOn(flag) ? 1 : 0))
    .join('')
  return `web|${rate}|${settings.channelCount ?? 1}|${flags}`
}

export function describeProcessing(settings: MicSettingsLike): MicProcessing {
  const details: string[] = []
  if (isOn(settings.echoCancellation)) {
    details.push('echo cancellation')
  }
  if (isOn(settings.noiseSuppression)) {
    details.push('noise suppression')
  }
  if (isOn(settings.autoGainControl)) {
    details.push('automatic gain')
  }
  return { active: details.length > 0, details }
}
