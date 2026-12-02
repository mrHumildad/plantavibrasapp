/** Shared synthetic signals for tests. Ground truth with known parameters. */

export function sine(
  sampleRate: number,
  frequency: number,
  seconds: number,
  amplitude = 1,
  phase = 0,
): Float32Array {
  const length = Math.round(sampleRate * seconds)
  const samples = new Float32Array(length)
  for (let i = 0; i < length; i++) {
    samples[i] =
      amplitude * Math.sin(2 * Math.PI * frequency * (i / sampleRate) + phase)
  }
  return samples
}

export function rms(
  samples: Float32Array,
  from = 0,
  to = samples.length,
): number {
  const end = Math.min(to, samples.length)
  let sum = 0
  for (let i = from; i < end; i++) {
    sum += samples[i] * samples[i]
  }
  return Math.sqrt(sum / Math.max(1, end - from))
}
