/**
 * Offline measurement helpers for the master chain (AS-1, AS-2, AS-3).
 *
 * These run in Node/Vitest on rendered buffers. They do not touch the live
 * graph: the browser build uses Web Audio nodes, and these functions are how we
 * prove the numbers the nodes are configured for. The algorithms follow
 * ITU-R BS.1770-4 (K-weighting plus gating) and a windowed-sinc true-peak
 * estimate, so a render can be checked without a commercial meter.
 */

export function dbToGain(db: number) {
  return 10 ** (db / 20)
}

/**
 * Gain for a unity-peak sine that lands at `lufs` when the same signal feeds
 * both output channels. With identical channels the BS.1770 sum is g², and
 * K-weighting is unity at the 1 kHz reference (its shelf gain and the −0.691
 * offset cancel there), so the gain is simply 10^(LUFS/20). Used to set the
 * programme level from the −20 LUFS target (AS-1) instead of a hand-tuned
 * constant; the value is asserted by loudness.test.ts.
 */
export function programmeGainFor(lufs: number) {
  return 10 ** (lufs / 20)
}

export function gainToDb(gain: number) {
  return gain > 0 ? 20 * Math.log10(gain) : -Infinity
}

export interface BiquadCoefficients {
  b0: number
  b1: number
  b2: number
  a1: number
  a2: number
}

/** RBJ high-pass, the shape used for the 20 Hz DC-blocking stage (AS-3). */
export function designHighpass(
  sampleRate: number,
  frequency: number,
  q = Math.SQRT1_2,
): BiquadCoefficients {
  const w0 = (2 * Math.PI * frequency) / sampleRate
  const cos = Math.cos(w0)
  const alpha = Math.sin(w0) / (2 * q)
  const a0 = 1 + alpha
  return {
    b0: (1 + cos) / 2 / a0,
    b1: -(1 + cos) / a0,
    b2: (1 + cos) / 2 / a0,
    a1: (-2 * cos) / a0,
    a2: (1 - alpha) / a0,
  }
}

/** RBJ low-pass, used to model the 16 kHz band limit of AS-3. */
export function designLowpass(
  sampleRate: number,
  frequency: number,
  q = Math.SQRT1_2,
): BiquadCoefficients {
  const w0 = (2 * Math.PI * frequency) / sampleRate
  const cos = Math.cos(w0)
  const alpha = Math.sin(w0) / (2 * q)
  const a0 = 1 + alpha
  return {
    b0: (1 - cos) / 2 / a0,
    b1: (1 - cos) / a0,
    b2: (1 - cos) / 2 / a0,
    a1: (-2 * cos) / a0,
    a2: (1 - alpha) / a0,
  }
}

/** Direct-form-I biquad. Returns a new buffer. */
export function filterSamples(
  samples: Float32Array,
  coefficients: BiquadCoefficients,
): Float32Array {
  const { b0, b1, b2, a1, a2 } = coefficients
  const output = new Float32Array(samples.length)
  let x1 = 0
  let x2 = 0
  let y1 = 0
  let y2 = 0

  for (let i = 0; i < samples.length; i++) {
    const x0 = samples[i]
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
    output[i] = y0
    x2 = x1
    x1 = x0
    y2 = y1
    y1 = y0
  }

  return output
}

/** BS.1770 stage 1: high-shelf (+4 dB above ~1.7 kHz). */
function designKWeightingShelf(sampleRate: number): BiquadCoefficients {
  const f0 = 1681.974450955533
  const gainDb = 3.999843853973347
  const q = 0.7071752369554196
  const k = Math.tan((Math.PI * f0) / sampleRate)
  const vh = 10 ** (gainDb / 20)
  const vb = vh ** 0.4996667741545416
  const a0 = 1 + k / q + k * k
  return {
    b0: (vh + (vb * k) / q + k * k) / a0,
    b1: (2 * (k * k - vh)) / a0,
    b2: (vh - (vb * k) / q + k * k) / a0,
    a1: (2 * (k * k - 1)) / a0,
    a2: (1 - k / q + k * k) / a0,
  }
}

/** BS.1770 stage 2: high-pass (38 Hz). */
function designKWeightingHighpass(sampleRate: number): BiquadCoefficients {
  const f0 = 38.13547087602444
  const q = 0.5003270373238773
  const k = Math.tan((Math.PI * f0) / sampleRate)
  const a0 = 1 + k / q + k * k
  return {
    b0: 1,
    b1: -2,
    b2: 1,
    a1: (2 * (k * k - 1)) / a0,
    a2: (1 - k / q + k * k) / a0,
  }
}

function kWeight(samples: Float32Array, sampleRate: number) {
  const shelf = filterSamples(samples, designKWeightingShelf(sampleRate))
  return filterSamples(shelf, designKWeightingHighpass(sampleRate))
}

/** Mean-square power of one 400 ms block, summed across channels. */
function blockPower(
  channels: Float32Array[],
  start: number,
  length: number,
): number {
  let total = 0
  for (const channel of channels) {
    let sum = 0
    const end = Math.min(start + length, channel.length)
    for (let i = start; i < end; i++) {
      sum += channel[i] * channel[i]
    }
    total += sum / Math.max(1, end - start)
  }
  return total
}

export const ABSOLUTE_GATE_LUFS = -70
export const RELATIVE_GATE_LU = -10

/**
 * Integrated loudness in LUFS (ITU-R BS.1770-4), stereo weighting 1.0 per
 * channel. Returns -Infinity for silence or a signal shorter than one block.
 */
export function integratedLoudnessLufs(
  channels: Float32Array[],
  sampleRate: number,
): number {
  if (channels.length === 0 || sampleRate <= 0) {
    return -Infinity
  }

  const weighted = channels.map((channel) => kWeight(channel, sampleRate))
  const blockLength = Math.round(0.4 * sampleRate)
  const step = Math.round(0.1 * sampleRate)
  const shortest = Math.min(...weighted.map((channel) => channel.length))

  if (shortest < blockLength) {
    return -Infinity
  }

  const powers: number[] = []
  for (let start = 0; start + blockLength <= shortest; start += step) {
    powers.push(blockPower(weighted, start, blockLength))
  }

  const loudnessOf = (power: number) =>
    power > 0 ? -0.691 + 10 * Math.log10(power) : -Infinity

  const gatedAbsolute = powers.filter(
    (power) => loudnessOf(power) > ABSOLUTE_GATE_LUFS,
  )
  if (gatedAbsolute.length === 0) {
    return -Infinity
  }

  const absoluteMean =
    gatedAbsolute.reduce((sum, power) => sum + power, 0) / gatedAbsolute.length
  const relativeThreshold = loudnessOf(absoluteMean) + RELATIVE_GATE_LU
  const gatedRelative = gatedAbsolute.filter(
    (power) => loudnessOf(power) > relativeThreshold,
  )
  if (gatedRelative.length === 0) {
    return -Infinity
  }

  const mean =
    gatedRelative.reduce((sum, power) => sum + power, 0) / gatedRelative.length
  return loudnessOf(mean)
}

/** Peak of the sample values, in dBFS. */
export function samplePeakDb(samples: Float32Array): number {
  let peak = 0
  for (let i = 0; i < samples.length; i++) {
    const value = Math.abs(samples[i])
    if (value > peak) {
      peak = value
    }
  }
  return gainToDb(peak)
}

const TRUE_PEAK_TAPS = 16

function sinc(x: number) {
  if (x === 0) {
    return 1
  }
  return Math.sin(Math.PI * x) / (Math.PI * x)
}

function blackman(x: number, halfWidth: number) {
  if (Math.abs(x) > halfWidth) {
    return 0
  }
  return (
    0.42 +
    0.5 * Math.cos((Math.PI * x) / halfWidth) +
    0.08 * Math.cos((2 * Math.PI * x) / halfWidth)
  )
}

/**
 * Band-limited interpolation at a fractional sample position. A 16-tap
 * Blackman-windowed sinc is accurate to a few hundredths of a dB well below
 * Nyquist, which is enough to catch the inter-sample overs a −1 dBTP ceiling
 * exists to prevent.
 */
function interpolateAt(samples: Float32Array, position: number) {
  const centre = Math.floor(position)
  let sum = 0
  let weightSum = 0

  for (let offset = 1 - TRUE_PEAK_TAPS; offset <= TRUE_PEAK_TAPS; offset++) {
    const index = centre + offset
    if (index < 0 || index >= samples.length) {
      continue
    }
    const x = position - index
    const weight = sinc(x) * blackman(x, TRUE_PEAK_TAPS)
    sum += samples[index] * weight
    weightSum += weight
  }

  return weightSum === 0 ? 0 : sum / weightSum
}

/**
 * True peak in dBTP at `oversample` times the sample rate (4× default), which
 * is what AS-2's −1 dBTP ceiling refers to. Approximate by design: it is a
 * measurement aid, not a certified meter.
 */
export function truePeakDb(samples: Float32Array, oversample = 4): number {
  if (samples.length === 0) {
    return -Infinity
  }

  let peak = 0
  for (let i = 0; i < samples.length; i++) {
    peak = Math.max(peak, Math.abs(samples[i]))
  }

  const steps = Math.max(1, Math.floor(oversample))
  for (let i = 0; i < samples.length - 1; i++) {
    for (let step = 1; step < steps; step++) {
      const value = Math.abs(interpolateAt(samples, i + step / steps))
      if (value > peak) {
        peak = value
      }
    }
  }

  return gainToDb(peak)
}
