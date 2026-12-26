/** Convierte el audio en lo que espera Parakeet: 128 bandas mel cada 10 ms, igual que NeMo al entrenarlo. */

const RATE = 16000
const FFT = 512
const WINDOW = 400
const HOP = 160
export const BANDS = 128
const BINS = FFT / 2 + 1

const hann = Float64Array.from(
  { length: WINDOW },
  (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WINDOW - 1)),
)

/** Escala mel de Slaney: lineal hasta 1000 Hz y logarítmica después. */
const LOG_STEP = Math.log(6.4) / 27
const toMel = (hz) => (hz < 1000 ? (hz * 3) / 200 : 15 + Math.log(hz / 1000) / LOG_STEP)
const toHz = (mel) => (mel < 15 ? (mel * 200) / 3 : 1000 * Math.exp(LOG_STEP * (mel - 15)))

const filters = (() => {
  const top = toMel(RATE / 2)
  const edges = Array.from({ length: BANDS + 2 }, (_, i) => toHz((top * i) / (BANDS + 1)))
  return Array.from({ length: BANDS }, (_, band) => {
    const [low, mid, high] = edges.slice(band, band + 3)
    const weights = []
    for (let bin = 0; bin < BINS; bin++) {
      const hz = (bin * RATE) / FFT
      const weight = Math.min((hz - low) / (mid - low), (high - hz) / (high - mid))
      if (weight > 0) weights.push([bin, (weight * 2) / (high - low)])
    }
    return weights
  })
})()

const cos = Float64Array.from({ length: FFT / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / FFT))
const sin = Float64Array.from({ length: FFT / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / FFT))

/** Transformada de Fourier en el lugar (radix 2). */
function fft(re, im) {
  for (let i = 1, j = 0; i < FFT; i++) {
    let bit = FFT >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      ;[re[i], re[j]] = [re[j], re[i]]
      ;[im[i], im[j]] = [im[j], im[i]]
    }
  }
  for (let size = 2; size <= FFT; size *= 2) {
    const half = size / 2
    const step = FFT / size
    for (let start = 0; start < FFT; start += size) {
      for (let k = 0; k < half; k++) {
        const a = start + k
        const b = a + half
        const wr = cos[k * step]
        const wi = sin[k * step]
        const tr = re[b] * wr - im[b] * wi
        const ti = re[b] * wi + im[b] * wr
        re[b] = re[a] - tr
        im[b] = im[a] - ti
        re[a] += tr
        im[a] += ti
      }
    }
  }
}

/** @returns {{ data: Float32Array, frames: number }} bandas por cuadro, en el orden [banda][cuadro] */
export function melSpectrogram(audio) {
  const emphasized = audio.map((value, i) => (i ? value - 0.97 * audio[i - 1] : value))
  const frames = Math.floor(audio.length / HOP)
  const data = new Float32Array(BANDS * frames)
  const power = new Float64Array(BINS)
  for (let frame = 0; frame < frames; frame++) {
    const re = new Float64Array(FFT)
    const im = new Float64Array(FFT)
    const start = frame * HOP - WINDOW / 2
    for (let i = 0; i < WINDOW; i++) re[i + (FFT - WINDOW) / 2] = (emphasized[start + i] ?? 0) * hann[i]
    fft(re, im)
    for (let bin = 0; bin < BINS; bin++) power[bin] = re[bin] ** 2 + im[bin] ** 2
    filters.forEach((weights, band) => {
      const energy = weights.reduce((sum, [bin, weight]) => sum + power[bin] * weight, 0)
      data[band * frames + frame] = Math.log(energy + 2 ** -24)
    })
  }
  for (let band = 0; band < BANDS; band++) normalize(data.subarray(band * frames, (band + 1) * frames))
  return { data, frames }
}

function normalize(row) {
  const mean = row.reduce((sum, value) => sum + value, 0) / row.length
  const variance = row.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(1, row.length - 1)
  const deviation = Math.sqrt(variance) + 1e-5
  row.forEach((value, i) => (row[i] = (value - mean) / deviation))
}
