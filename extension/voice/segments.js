/**
 * Corta el audio de la consulta en tramos para un modelo que transcribe de a uno.
 * Solo corta en las pausas y no bota nada de lo que suena: un "no" corto se pierde fácil.
 */

export const RATE = 16000
/** 30 ms: la unidad con que se mide si alguien habla. */
const FRAME = RATE * 0.03
const seconds = (count) => Math.round((count * RATE) / FRAME)

/** Hablado seguido, no se espera más que esto. */
const LONGEST = seconds(25)
/** Mientras más corto el tramo, más larga tiene que ser la pausa: con contexto se transcribe mejor. */
const PAUSES = [
  { from: seconds(8), pause: seconds(0.6) },
  { from: seconds(4), pause: seconds(1.5) },
  { from: 0, pause: seconds(3) },
]
/** Silencio que se deja antes de la primera palabra. */
const LEAD = seconds(0.3)
/** Menos voz que esto en todo el tramo es un golpe o un clic. */
const LEAST = seconds(0.09)
/** De cuánto audio se saca el ruido de fondo. */
const BACKGROUND = seconds(20)
const QUIETEST = 0.002

const loudness = (frame) => Math.sqrt(frame.reduce((sum, value) => sum + value * value, 0) / frame.length)

/** @param {(audio: Float32Array) => void} onSegment */
export function createSegmenter(onSegment) {
  let rest = new Float32Array(0)
  let frames = []
  let recent = []
  /** Cuadros seguidos sin voz, al final del tramo. */
  let quiet = 0
  let voiced = 0

  const emit = (count) => {
    const segment = frames.slice(0, count)
    const spoken = segment.filter((frame) => frame.voiced).length
    if (spoken >= LEAST) {
      const audio = new Float32Array(segment.length * FRAME)
      segment.forEach(({ samples }, i) => audio.set(samples, i * FRAME))
      onSegment(audio)
    }
    frames = frames.slice(count)
    voiced -= spoken
  }

  const add = (samples) => {
    const level = loudness(samples)
    recent.push(level)
    if (recent.length > BACKGROUND) recent.shift()
    const background = recent.toSorted((a, b) => a - b)[Math.floor(recent.length / 10)]
    const isVoice = level > Math.max(QUIETEST, background * 2.5)
    frames.push({ samples, level, voiced: isVoice })
    quiet = isVoice ? 0 : quiet + 1
    if (isVoice) voiced++

    if (!voiced) {
      if (frames.length > LEAD) frames.shift()
      return
    }
    const { pause } = PAUSES.find(({ from }) => frames.length - quiet >= from)
    if (quiet >= pause) emit(frames.length - Math.min(Math.floor(quiet / 2), LEAD))
    else if (frames.length >= LONGEST) emit(quietestCut())
  }

  /** Dónde cortar a alguien que no para de hablar: lo más callado del último tercio. */
  const quietestCut = () => {
    let best = frames.length
    let lowest = Infinity
    for (let i = Math.floor((frames.length * 2) / 3); i < frames.length - 5; i++) {
      const level = frames.slice(i, i + 5).reduce((sum, frame) => sum + frame.level, 0)
      if (level < lowest) [lowest, best] = [level, i + 2]
    }
    return best
  }

  return {
    push(samples) {
      const audio = new Float32Array(rest.length + samples.length)
      audio.set(rest)
      audio.set(samples, rest.length)
      let at = 0
      for (; at + FRAME <= audio.length; at += FRAME) add(audio.slice(at, at + FRAME))
      rest = audio.slice(at)
    },
    /** Entrega lo que queda al terminar. */
    flush() {
      if (rest.length) {
        const last = new Float32Array(FRAME)
        last.set(rest)
        rest = new Float32Array(0)
        add(last)
      }
      if (frames.length) emit(frames.length)
    },
  }
}

/** Parte un tramo en dos donde se habla menos, cerca de la mitad. */
export function cutInTwo(audio) {
  const step = FRAME * 5
  let best = Math.floor(audio.length / 2)
  let lowest = Infinity
  for (let at = Math.floor(audio.length * 0.3); at + step <= audio.length * 0.7; at += FRAME) {
    const level = loudness(audio.subarray(at, at + step))
    if (level < lowest) [lowest, best] = [level, at + Math.floor(step / 2)]
  }
  return [audio.slice(0, best), audio.slice(best)]
}

/** Una frase por línea, como espera el ordenado. "0.4" y "Dr. Soto" no se cortan. */
export const splitSentences = (text) =>
  text
    .trim()
    .split(/(?<=(?<!\b(?:dra?|sra?|srta|mg|ml|etc))[.?!…])\s+(?=[\p{Lu}¿¡\d])/iu)
    .map((sentence) => sentence.trim().replace(/^[¿¡]?\p{Ll}/u, (start) => start.toUpperCase()))
    .filter((sentence) => /[\p{L}\d]/u.test(sentence))
