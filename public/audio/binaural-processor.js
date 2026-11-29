// Runs in AudioWorkletGlobalScope, not on the main thread.
// Binaural mode: left channel = carrier - beat/2, right channel = carrier + beat/2.
// Monaural mode: one centred carrier whose gain is modulated at the beat rate.
// Both modes read one single-cycle sine table with linear interpolation instead
// of calling Math.sin per sample, which is too costly on low-end Android.
const PROCESSOR_NAME = 'binaural-processor'
const TABLE_SIZE = 2048
const TABLE_MASK = TABLE_SIZE - 1
const SINE_TABLE = new Float32Array(TABLE_SIZE)
// 20*log10((1 + m) / (1 - m)) = 1.5 dB peak-to-trough, the §8.5 default cap.
const AM_DEPTH = 0.086

for (let i = 0; i < TABLE_SIZE; i++) {
  SINE_TABLE[i] = Math.sin((2 * Math.PI * i) / TABLE_SIZE)
}

function readSine(phase) {
  const index = Math.floor(phase)
  const fraction = phase - index
  const value = SINE_TABLE[index & TABLE_MASK]
  const next = SINE_TABLE[(index + 1) & TABLE_MASK]
  return value + (next - value) * fraction
}

class BinauralProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      {
        name: 'carrier',
        defaultValue: 200,
        minValue: 20,
        maxValue: 1500,
        automationRate: 'a-rate',
      },
      {
        name: 'beat',
        defaultValue: 10,
        minValue: 0,
        maxValue: 100,
        automationRate: 'a-rate',
      },
    ]
  }

  constructor(options) {
    super()
    const mode = options && options.processorOptions && options.processorOptions.mode
    this.monaural = mode === 'monaural'
    this.phaseLeft = 0
    this.phaseRight = 0
    this.phaseBeat = 0
    this.active = true
    this.port.onmessage = (event) => {
      if (event.data === 'stop') {
        this.active = false
      }
    }
  }

  process(_inputs, outputs, parameters) {
    if (!this.active) {
      this.port.postMessage('stopped')
      return false
    }

    const output = outputs[0]
    const left = output[0]
    const right = output[1]
    const carrier = parameters.carrier
    const beat = parameters.beat
    const rate = sampleRate

    for (let i = 0; i < left.length; i++) {
      const base = carrier.length === 1 ? carrier[0] : carrier[i]
      const delta = beat.length === 1 ? beat[0] : beat[i]

      if (this.monaural) {
        this.phaseLeft += (base * TABLE_SIZE) / rate
        if (this.phaseLeft >= TABLE_SIZE) {
          this.phaseLeft -= TABLE_SIZE
        }
        this.phaseBeat += (delta * TABLE_SIZE) / rate
        if (this.phaseBeat >= TABLE_SIZE) {
          this.phaseBeat -= TABLE_SIZE
        }

        const envelope = 1 + AM_DEPTH * readSine(this.phaseBeat)
        const sample = readSine(this.phaseLeft) * envelope
        left[i] = sample
        if (right) {
          right[i] = sample
        }
        continue
      }

      const offset = delta / 2
      const leftHz = Math.max(0.5, base - offset)
      const rightHz = Math.max(0.5, base + offset)

      this.phaseLeft += (leftHz * TABLE_SIZE) / rate
      if (this.phaseLeft >= TABLE_SIZE) {
        this.phaseLeft -= TABLE_SIZE
      }

      this.phaseRight += (rightHz * TABLE_SIZE) / rate
      if (this.phaseRight >= TABLE_SIZE) {
        this.phaseRight -= TABLE_SIZE
      }

      left[i] = readSine(this.phaseLeft)
      if (right) {
        right[i] = readSine(this.phaseRight)
      }
    }

    return true
  }
}

registerProcessor(PROCESSOR_NAME, BinauralProcessor)
