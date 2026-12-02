/**
 * On-device acoustic analysis for the affect grid.
 *
 * This is deliberately a small, explainable feature extractor rather than an
 * emotion classifier: it estimates pitch (autocorrelation), harmonic-to-noise
 * ratio, pitch/level variation and the voiced ratio, then maps those acoustic
 * descriptors to valence/arousal in [-1, 1]. It has no longitudinal baseline
 * (§3.2) and is not a diagnosis (§10.4).
 */

export interface VoiceCoordinates {
  valence: number
  arousal: number
}

export interface VoiceFeatures {
  durationSeconds: number
  medianF0Hz: number
  voicedRatio: number
  hnrDb: number
  pitchVariation: number
  amplitudeVariation: number
  levelDb: number
}

export interface VoiceAnalysis {
  usable: boolean
  confidence: number
  coordinates: VoiceCoordinates
  features: VoiceFeatures
}

const ANALYSIS_RATE = 8000
const FRAME_SECONDS = 0.04
const HOP_SECONDS = 0.02
const MIN_F0_HZ = 70
const MAX_F0_HZ = 400
const MIN_CORRELATION = 0.35
const MIN_VOICED_RATIO = 0.15
const SILENCE_RMS = 0.003

interface FrameMeasure {
  f0: number
  correlation: number
  rms: number
  voiced: boolean
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function clamp01(value: number) {
  return clamp(value, 0, 1)
}

function round(value: number, places: number) {
  const factor = 10 ** places
  return Math.round(value * factor) / factor
}

function median(values: number[]) {
  if (values.length === 0) {
    return 0
  }
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle]
}

function mean(values: number[]) {
  if (values.length === 0) {
    return 0
  }
  let total = 0
  for (const value of values) {
    total += value
  }
  return total / values.length
}

function rmsOf(frame: Float32Array) {
  let sum = 0
  for (let i = 0; i < frame.length; i++) {
    sum += frame[i] * frame[i]
  }
  return Math.sqrt(sum / frame.length)
}

/** Box-filter and decimate so pitch search stays cheap on a phone. */
function downsample(samples: Float32Array, sampleRate: number) {
  if (sampleRate <= ANALYSIS_RATE) {
    return { samples, rate: sampleRate }
  }

  const factor = Math.max(1, Math.floor(sampleRate / ANALYSIS_RATE))
  const length = Math.floor(samples.length / factor)
  const output = new Float32Array(length)

  for (let i = 0; i < length; i++) {
    let sum = 0
    const start = i * factor
    for (let j = 0; j < factor; j++) {
      sum += samples[start + j]
    }
    output[i] = sum / factor
  }

  return { samples: output, rate: sampleRate / factor }
}

function correlationAt(frame: Float32Array, lag: number) {
  const length = frame.length - lag
  let cross = 0
  let energyA = 0
  let energyB = 0

  for (let i = 0; i < length; i++) {
    const a = frame[i]
    const b = frame[i + lag]
    cross += a * b
    energyA += a * a
    energyB += b * b
  }

  const denominator = Math.sqrt(energyA * energyB)
  return denominator > 1e-9 ? cross / denominator : 0
}

function differenceAt(frame: Float32Array, lag: number) {
  let sum = 0
  for (let i = 0; i < frame.length - lag; i++) {
    const delta = frame[i] - frame[i + lag]
    sum += delta * delta
  }
  return sum
}

/**
 * YIN-style pitch estimate: cumulative mean normalized difference, first dip
 * below the threshold, then descent to a local minimum and parabolic
 * refinement. Plain argmax autocorrelation locks onto 2x or 3x the period on
 * steady vowels, which reports an octave (or twelfth) below the real pitch.
 */
function estimatePitch(frame: Float32Array, rate: number) {
  const minLag = Math.max(2, Math.floor(rate / MAX_F0_HZ))
  const maxLag = Math.min(frame.length - 2, Math.ceil(rate / MIN_F0_HZ))

  const difference = new Float32Array(maxLag + 1)
  for (let lag = 1; lag <= maxLag; lag++) {
    difference[lag] = differenceAt(frame, lag)
  }

  const normalized = new Float32Array(maxLag + 1)
  let runningSum = 0
  normalized[0] = 1
  for (let lag = 1; lag <= maxLag; lag++) {
    runningSum += difference[lag]
    normalized[lag] =
      runningSum > 0 ? (difference[lag] * lag) / runningSum : 1
  }

  let candidate = -1
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (normalized[lag] < 0.15) {
      candidate = lag
      break
    }
  }

  if (candidate < 0) {
    let bestLag = -1
    let bestValue = Infinity
    for (let lag = minLag; lag <= maxLag; lag++) {
      if (normalized[lag] < bestValue) {
        bestValue = normalized[lag]
        bestLag = lag
      }
    }
    if (bestLag < 0 || bestValue > 0.35) {
      return { f0: 0, correlation: 0 }
    }
    candidate = bestLag
  }

  while (
    candidate + 1 <= maxLag &&
    normalized[candidate + 1] < normalized[candidate]
  ) {
    candidate++
  }

  const left = normalized[candidate - 1]
  const center = normalized[candidate]
  const right = candidate + 1 <= maxLag ? normalized[candidate + 1] : center
  const denominator = left - 2 * center + right
  const offset = Math.abs(denominator) > 1e-6
    ? (0.5 * (left - right)) / denominator
    : 0
  const refinedLag = candidate + clamp(offset, -0.5, 0.5)

  return {
    f0: rate / refinedLag,
    correlation: correlationAt(frame, candidate),
  }
}

function emptyAnalysis(durationSeconds: number): VoiceAnalysis {
  return {
    usable: false,
    confidence: 0,
    coordinates: { valence: 0, arousal: 0 },
    features: {
      durationSeconds: round(durationSeconds, 2),
      medianF0Hz: 0,
      voicedRatio: 0,
      hnrDb: 0,
      pitchVariation: 0,
      amplitudeVariation: 0,
      levelDb: -60,
    },
  }
}

export function analyzeVoice(
  samples: Float32Array,
  sampleRate: number,
): VoiceAnalysis {
  const durationSeconds = sampleRate > 0 ? samples.length / sampleRate : 0
  if (samples.length === 0 || sampleRate <= 0) {
    return emptyAnalysis(durationSeconds)
  }

  const signal = downsample(samples, sampleRate)
  const frameLength = Math.round(signal.rate * FRAME_SECONDS)
  const hop = Math.max(1, Math.round(signal.rate * HOP_SECONDS))

  if (signal.samples.length < frameLength * 3) {
    return emptyAnalysis(durationSeconds)
  }

  const frames: FrameMeasure[] = []
  for (let start = 0; start + frameLength <= signal.samples.length; start += hop) {
    const frame = signal.samples.subarray(start, start + frameLength)
    const pitch = estimatePitch(frame, signal.rate)
    frames.push({
      f0: pitch.f0,
      correlation: pitch.correlation,
      rms: rmsOf(frame),
      voiced: false,
    })
  }

  let peakRms = 0
  for (const frame of frames) {
    peakRms = Math.max(peakRms, frame.rms)
  }
  if (frames.length === 0 || peakRms < SILENCE_RMS) {
    return emptyAnalysis(durationSeconds)
  }

  const gate = Math.max(SILENCE_RMS, peakRms * 0.15)
  const voiced: FrameMeasure[] = []
  for (const frame of frames) {
    frame.voiced =
      frame.rms >= gate &&
      frame.correlation >= MIN_CORRELATION &&
      frame.f0 >= MIN_F0_HZ &&
      frame.f0 <= MAX_F0_HZ
    if (frame.voiced) {
      voiced.push(frame)
    }
  }

  const voicedRatio = voiced.length / frames.length
  if (voiced.length < 3 || voicedRatio < MIN_VOICED_RATIO) {
    return emptyAnalysis(durationSeconds)
  }

  const f0Median = median(voiced.map((frame) => frame.f0))
  const correlationMedian = median(voiced.map((frame) => frame.correlation))
  const meanRms = mean(voiced.map((frame) => frame.rms))
  const levelDb = 20 * Math.log10(Math.max(meanRms, 1e-6))

  const boundedCorrelation = clamp(correlationMedian, 0.01, 0.99)
  const hnrDb = 10 * Math.log10(boundedCorrelation / (1 - boundedCorrelation))

  let pitchDelta = 0
  let amplitudeDelta = 0
  let deltaCount = 0
  for (let i = 1; i < frames.length; i++) {
    if (frames[i].voiced && frames[i - 1].voiced) {
      pitchDelta += Math.abs(frames[i].f0 - frames[i - 1].f0)
      amplitudeDelta += Math.abs(frames[i].rms - frames[i - 1].rms)
      deltaCount++
    }
  }

  const pitchVariation =
    deltaCount > 0 && f0Median > 0 ? pitchDelta / deltaCount / f0Median : 0
  const amplitudeVariation =
    deltaCount > 0 && meanRms > 0 ? amplitudeDelta / deltaCount / meanRms : 0

  const features: VoiceFeatures = {
    durationSeconds: round(durationSeconds, 2),
    medianF0Hz: round(f0Median, 1),
    voicedRatio: round(voicedRatio, 2),
    hnrDb: round(hnrDb, 1),
    pitchVariation: round(pitchVariation, 3),
    amplitudeVariation: round(amplitudeVariation, 3),
    levelDb: round(levelDb, 1),
  }
  const coordinates = mapFeaturesToCoordinates(features)

  const hnrScore = clamp01((hnrDb - 3) / 15)
  const signalScore = clamp01((levelDb + 45) / 30)
  const confidence = round(
    clamp01(0.45 * voicedRatio + 0.3 * hnrScore + 0.25 * signalScore),
    2,
  )
  const usable = confidence >= 0.2 && levelDb > -50

  return {
    usable,
    confidence,
    coordinates,
    features,
  }
}

/**
 * Fixed-range fallback mapping. Like the header says, this is a heuristic, not
 * a measurement: higher/ louder/ less steady voice reads as higher arousal and
 * cleaner harmonic structure reads as more positive valence. Once the §3.2
 * baseline is ready, the app uses zCoordinates() instead of this.
 */
export function mapFeaturesToCoordinates(
  features: VoiceFeatures,
): VoiceCoordinates {
  const pitchNorm = clamp((features.medianF0Hz - 140) / 100, -1, 1)
  const levelNorm = clamp((features.levelDb + 35) / 25, -1, 1)
  const pitchVariationNorm = clamp01(features.pitchVariation / 0.08)
  const amplitudeVariationNorm = clamp01(features.amplitudeVariation / 0.35)
  const instability = (pitchVariationNorm + amplitudeVariationNorm) / 2
  const hnrNorm = clamp((features.hnrDb - 5) / 15, -1, 1)

  const valence = round(clamp(0.7 * hnrNorm - 0.3 * instability, -1, 1), 2)
  const arousal = round(
    clamp(0.5 * pitchNorm + 0.3 * levelNorm + 0.2 * instability, -1, 1),
    2,
  )
  return { valence, arousal }
}

/** §2.2: three trials, median across the trials that produced a usable take. */
export const TRIAL_COUNT = 3

/**
 * Median aggregation across trials. Two usable takes are the minimum: one good
 * trial and two failed ones is not a median, it is a single take.
 */
export function aggregateTrials(
  analyses: VoiceAnalysis[],
): VoiceAnalysis | null {
  const usable = analyses.filter((analysis) => analysis.usable)
  if (usable.length < 2) {
    return null
  }

  const features: VoiceFeatures = {
    durationSeconds: round(
      median(usable.map((analysis) => analysis.features.durationSeconds)),
      2,
    ),
    medianF0Hz: round(
      median(usable.map((analysis) => analysis.features.medianF0Hz)),
      1,
    ),
    voicedRatio: round(
      median(usable.map((analysis) => analysis.features.voicedRatio)),
      2,
    ),
    hnrDb: round(median(usable.map((analysis) => analysis.features.hnrDb)), 1),
    pitchVariation: round(
      median(usable.map((analysis) => analysis.features.pitchVariation)),
      3,
    ),
    amplitudeVariation: round(
      median(usable.map((analysis) => analysis.features.amplitudeVariation)),
      3,
    ),
    levelDb: round(
      median(usable.map((analysis) => analysis.features.levelDb)),
      1,
    ),
  }

  return {
    usable: true,
    confidence: round(
      median(usable.map((analysis) => analysis.confidence)),
      2,
    ),
    coordinates: mapFeaturesToCoordinates(features),
    features,
  }
}
