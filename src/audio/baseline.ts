/**
 * Longitudinal Z-score baseline (§3.2).
 *
 * The first five accepted sessions are baseline-only: raw features are stored
 * and no coordinate is produced. Afterwards each feature becomes a bounded
 * deviation from that person's own rolling window (last ten sessions), with the
 * standard deviation floored so a very stable metric cannot divide by zero.
 *
 * Only channels that produced a value take part; weights are renormalised over
 * that set so a session without a sensor stays comparable. Touch coordinates
 * enter unnormalised, as §3.2 specifies, which is why a degraded session still
 * lands somewhere sensible instead of at the origin.
 *
 * Nothing here is a measurement of stress: the output is an input to an
 * aesthetic parameter and the UI must describe it as "how this session compares
 * with your own recent sessions" (§10.2).
 */

export const BASELINE_REQUIRED_SESSIONS = 5
export const BASELINE_WINDOW_SESSIONS = 10

export interface BaselineFeatures {
  medianF0Hz: number
  levelDb: number
  hnrDb: number
  pitchVariation: number
  amplitudeVariation: number
}

export interface BaselineRecord {
  fingerprint: string
  sessions: BaselineFeatures[]
}

export type BaselineKey = keyof BaselineFeatures

export interface BaselineStats {
  fingerprint: string
  count: number
  ready: boolean
  mu: Record<BaselineKey, number>
  sigma: Record<BaselineKey, number>
}

interface Channel {
  key: string
  label: string
  /** Signed weight from §3.2; jitter lowers valence, hence the sign. */
  weight: number
  value?: number
}

const AROUSAL_CHANNELS: Channel[] = [
  { key: 'touchY', label: 'touch arousal', weight: 0.4 },
  { key: 'pitch', label: 'pitch', weight: 0.2 },
  { key: 'tremor', label: 'tremor', weight: 0.3 },
  { key: 'pause', label: 'pause ratio', weight: 0.1 },
]

const VALENCE_CHANNELS: Channel[] = [
  { key: 'touchX', label: 'touch valence', weight: 0.6 },
  { key: 'jitter', label: 'jitter', weight: -0.2 },
  { key: 'hnr', label: 'HNR', weight: 0.2 },
]

const FEATURE_KEYS: BaselineKey[] = [
  'medianF0Hz',
  'levelDb',
  'hnrDb',
  'pitchVariation',
  'amplitudeVariation',
]

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function round(value: number, places = 2) {
  const factor = 10 ** places
  return Math.round(value * factor) / factor
}

function emptyMap(): Record<BaselineKey, number> {
  return {
    medianF0Hz: 0,
    levelDb: 0,
    hnrDb: 0,
    pitchVariation: 0,
    amplitudeVariation: 0,
  }
}

export function createBaseline(fingerprint = ''): BaselineRecord {
  return { fingerprint, sessions: [] }
}

/** A changed device/sensing fingerprint starts a fresh baseline (§7.7). */
export function forFingerprint(
  record: BaselineRecord,
  fingerprint: string,
): BaselineRecord {
  return record.fingerprint === fingerprint
    ? record
    : createBaseline(fingerprint)
}

export function addBaselineSession(
  record: BaselineRecord,
  features: BaselineFeatures,
): BaselineRecord {
  const sessions = [...record.sessions, { ...features }]
  return {
    fingerprint: record.fingerprint,
    sessions: sessions.slice(-BASELINE_WINDOW_SESSIONS),
  }
}

function mean(values: number[]) {
  if (values.length === 0) {
    return 0
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function standardDeviation(values: number[], mu: number) {
  if (values.length < 2) {
    return 0
  }
  const variance =
    values.reduce((sum, value) => sum + (value - mu) ** 2, 0) / values.length
  return Math.sqrt(variance)
}

export function baselineStats(record: BaselineRecord): BaselineStats {
  const mu = emptyMap()
  const sigma = emptyMap()

  for (const key of FEATURE_KEYS) {
    const values = record.sessions.map((session) => session[key])
    const centre = mean(values)
    const spread = standardDeviation(values, centre)
    mu[key] = centre
    // σ ← max(σ, 0.05, 5%|μ|): a very stable metric must not blow up the score.
    sigma[key] = Math.max(spread, 0.05, 0.05 * Math.abs(centre))
  }

  return {
    fingerprint: record.fingerprint,
    count: record.sessions.length,
    ready: record.sessions.length >= BASELINE_REQUIRED_SESSIONS,
    mu,
    sigma,
  }
}

function deviation(value: number, centre: number, spread: number) {
  return clamp((value - centre) / spread, -1, 1)
}

function weightedCoordinate(channels: Channel[]) {
  const available = channels.filter(
    (channel) => channel.value !== undefined && Number.isFinite(channel.value),
  )
  if (available.length === 0) {
    return { value: 0, labels: [] as string[] }
  }

  const weightSum = available.reduce(
    (sum, channel) => sum + Math.abs(channel.weight),
    0,
  )
  const value =
    available.reduce(
      (sum, channel) => sum + channel.weight * (channel.value ?? 0),
      0,
    ) / Math.max(weightSum, 1e-9)

  return {
    value: round(clamp(value, -1, 1)),
    labels: available.map((channel) => channel.label),
  }
}

export type ZCoordinateResult =
  | { status: 'insufficient'; count: number; required: number }
  | {
      status: 'ok'
      coordinates: { valence: number; arousal: number }
      /** Which channels actually contributed, for the UI's honesty line. */
      channels: { arousal: string[]; valence: string[] }
    }

export function zCoordinates(
  features: BaselineFeatures,
  record: BaselineRecord,
  touch?: { valence: number; arousal: number },
): ZCoordinateResult {
  const stats = baselineStats(record)
  if (!stats.ready) {
    return {
      status: 'insufficient',
      count: stats.count,
      required: BASELINE_REQUIRED_SESSIONS,
    }
  }

  const pitch = deviation(
    features.medianF0Hz,
    stats.mu.medianF0Hz,
    stats.sigma.medianF0Hz,
  )
  const jitter = deviation(
    features.pitchVariation,
    stats.mu.pitchVariation,
    stats.sigma.pitchVariation,
  )
  const hnr = deviation(features.hnrDb, stats.mu.hnrDb, stats.sigma.hnrDb)

  const arousalChannels = AROUSAL_CHANNELS.map((channel) => ({
    ...channel,
    value:
      channel.key === 'pitch'
        ? pitch
        : channel.key === 'touchY' && touch
          ? clamp(touch.arousal, -1, 1)
          : undefined,
  }))
  const valenceChannels = VALENCE_CHANNELS.map((channel) => ({
    ...channel,
    value:
      channel.key === 'jitter'
        ? jitter
        : channel.key === 'hnr'
          ? hnr
          : channel.key === 'touchX' && touch
            ? clamp(touch.valence, -1, 1)
            : undefined,
  }))

  const arousal = weightedCoordinate(arousalChannels)
  const valence = weightedCoordinate(valenceChannels)

  return {
    status: 'ok',
    coordinates: { valence: valence.value, arousal: arousal.value },
    channels: { arousal: arousal.labels, valence: valence.labels },
  }
}
