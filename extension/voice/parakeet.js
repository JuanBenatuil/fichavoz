/**
 * Transcribe un tramo con Parakeet TDT: el codificador lee todo el audio y después se escribe
 * de a un pedazo de palabra, saltándose los cuadros que el propio modelo indica.
 */
import { englishIn, isEnglish, isNoise } from './english.js'
import { BANDS, melSpectrogram } from './mel.js'
import { RATE, cutInTwo } from './segments.js'

const LAYERS = 2
const STATE = 640
/** Pedazos de palabra que pueden salir de un mismo cuadro. */
const MOST_PER_FRAME = 10
/** Cuántas versiones de la frase se siguen a la vez, y cuántos pedazos se prueban para continuar cada una. */
const BEAM = 4
const CHOICES = 4
/**
 * Lo que suma cada pedazo escrito. Sin esto gana casi siempre la versión más corta, y se pierden frases
 * enteras: callarse cuesta menos que escribir. Si aun así sale muy poco, se repite con más.
 */
const PER_PIECE = 0.5
const PER_PIECE_AGAIN = 1
/** Hablando se dicen más de dos palabras por segundo: con menos que esto, algo se perdió. */
const FEWEST_WORDS = 0.8
/** Lo que resta una palabra en inglés. */
const FOREIGN = 5
const FOREIGN_FORCED = 25

const indexOfMax = (values, from, to) => {
  let best = from
  for (let i = from + 1; i < to; i++) if (values[i] > values[best]) best = i
  return best
}

/** Convierte puntajes en logaritmos de probabilidad, solo dentro del tramo pedido. */
function logSoftmax(values, from, to) {
  const top = values[indexOfMax(values, from, to)]
  let sum = 0
  for (let i = from; i < to; i++) sum += Math.exp(values[i] - top)
  const total = top + Math.log(sum)
  return (index) => values[index] - total
}

function bestOf(values, count, end) {
  const best = []
  for (let i = 0; i < end; i++) {
    if (best.length === count && values[i] <= values[best.at(-1)]) continue
    let at = best.length
    while (at && values[best[at - 1]] < values[i]) at--
    best.splice(at, 0, i)
    if (best.length > count) best.pop()
  }
  return best
}

/** @param {string} text una línea por pedazo: "▁dolor 1234" */
export const parseTokens = (text) =>
  text
    .trim()
    .split('\n')
    .map((line) => line.slice(0, line.lastIndexOf(' ')))

const countWords = (text) => text.split(/\s+/).filter(Boolean).length

/** "In" también empieza "inguinal": las cortas se castigan recién cuando la palabra termina. */
const isShortEnglish = (word) => word.length < 3 && isEnglish(word)
const isLongEnglish = (word) => word.length > 2 && isEnglish(word)
/** Lo que se resta al escribir otro pedazo. Si la palabra siguió y ya no es inglés ("and", "andar"), se devuelve. */
const foreignCost = (before, word, isNew, cost) =>
  cost *
  ((isLongEnglish(word) ? 1 : 0) +
    (isNew && isShortEnglish(before) ? 1 : 0) -
    (!isNew && isLongEnglish(before) ? 1 : 0))

/**
 * `ort` se recibe para poder probarlo fuera de Chrome.
 * `booster` (de `boost.js`) inclina hacia el vocabulario médico.
 */
export function createParakeet({ ort, encoder, decoder, tokens, booster }) {
  const blank = tokens.length - 1
  const { Tensor } = ort
  const names = decoder.inputNames
  const outs = decoder.outputNames
  /** Predice lo que sigue en un cuadro; el estado queda listo para cuando se escriba otro pedazo. */
  const predict = async (frame, { last, hidden, cell }) => {
    const result = await decoder.run({
      [names[0]]: frame,
      [names[1]]: new Tensor('int32', [last], [1, 1]),
      [names[2]]: new Tensor('int32', [1], [1]),
      [names[3]]: hidden,
      [names[4]]: cell,
    })
    return { scores: result[outs[0]].data, hidden: result[outs[2]], cell: result[outs[3]] }
  }

  return async function transcribe(audio) {
    const text = await transcribeOnce(audio)
    if (isNoise(text)) return ''
    // Una sola palabra en inglés ya es señal: "pardon, or three" suele ser justo la corrección.
    if (!englishIn(text)) return text
    // Cortado de otra manera, el modelo suele volver al español.
    const halves = []
    for (const half of cutInTwo(audio)) halves.push(await transcribeOnce(half))
    const again = halves.filter(Boolean).join(' ')
    const better =
      englishIn(again) < englishIn(text) && countWords(again) > countWords(text) / 2 ? again : text
    if (!englishIn(better)) return better
    // Si todavía queda inglés, se vuelve a escribir castigándolo mucho más.
    const forced = await transcribeOnce(audio, FOREIGN_FORCED)
    return englishIn(forced) < englishIn(better) && countWords(forced) > countWords(better) / 2
      ? forced
      : better
  }

  async function transcribeOnce(audio, foreign = FOREIGN) {
    const { data, frames } = melSpectrogram(audio)
    if (!frames) return ''
    const encoded = await encoder.run({
      [encoder.inputNames[0]]: new Tensor('float32', data, [1, BANDS, frames]),
      [encoder.inputNames[1]]: new Tensor('int64', [BigInt(frames)], [1]),
    })
    const sound = encoded[encoder.outputNames[0]]
    const text = await write(sound, PER_PIECE, foreign)
    if (countWords(text) >= (audio.length / RATE) * FEWEST_WORDS) return text
    const longer = await write(sound, PER_PIECE_AGAIN, foreign)
    return englishIn(longer) > englishIn(text) ? text : longer
  }

  async function write({ data: features, dims }, perPiece, foreign) {
    const [, size, length] = dims
    const frameAt = (at) =>
      new Tensor(
        'float32',
        Float32Array.from({ length: size }, (_, i) => features[i * length + at]),
        [1, size, 1],
      )

    const empty = () => new Tensor('float32', new Float32Array(LAYERS * STATE), [LAYERS, 1, STATE])
    const start = { last: blank, hidden: empty(), cell: empty() }
    let versions = [
      { at: 0, repeats: 0, written: [], word: '', score: 0, state: start, place: booster?.root },
    ]
    const done = []
    for (let at = 0; at < length; at++) {
      const frame = frameAt(at)
      for (;;) {
        const now = versions.filter((version) => version.at === at)
        if (!now.length) break
        const next = versions.filter((version) => version.at !== at)
        for (const version of now) {
          const { scores, hidden, cell } = await predict(frame, version.state)
          next.push(...continuations(version, scores, { hidden, cell }, perPiece, foreign))
        }
        versions = keepBest(next)
      }
      done.push(...versions.filter((version) => version.at >= length))
      versions = versions.filter((version) => version.at < length)
      if (!versions.length) break
    }
    const total = ({ score, word }) => score - (isShortEnglish(word) ? foreign : 0)
    const best = done.reduce((a, b) => (total(b) > total(a) ? b : a))
    return (
      best.written
        .map((token) => tokens[token])
        .join('')
        .replaceAll('▁', ' ')
        // "¿ Fuma?", "veces , ahora".
        .replace(/ (?=[.,;:?!])|(?<=[¿¡]) /g, '')
        .trim()
    )
  }

  /** Lo que podría venir después: otro pedazo de palabra o nada, y cuántos cuadros saltarse. */
  function continuations(version, scores, state, perPiece, foreign) {
    const chance = logSoftmax(scores, 0, blank + 1)
    const skipChance = logSoftmax(scores, blank + 1, scores.length)
    const bestSkip = indexOfMax(scores, blank + 1, scores.length)
    return bestOf(scores, CHOICES, blank + 1).map((token) => {
      let skip = bestSkip - blank - 1
      let repeats = skip ? 0 : version.repeats + 1
      if (!skip && (token === blank || repeats >= MOST_PER_FRAME)) [skip, repeats] = [1, 0]
      const score = version.score + chance(token) + skipChance(bestSkip)
      const after = { ...version, at: version.at + skip, repeats, score }
      if (token === blank) return after
      const boosted = booster?.step(version.place, token)
      const piece = tokens[token]
      const isNew = piece.startsWith('▁') || !/[\p{L}']/u.test(piece)
      const word = isNew ? piece.replace('▁', '') : version.word + piece
      return {
        ...after,
        written: [...version.written, token],
        word,
        score: score + perPiece + (boosted?.score ?? 0) - foreignCost(version.word, word, isNew, foreign),
        place: boosted?.node,
        state: { ...state, last: token },
      }
    })
  }

  function keepBest(all) {
    // Dos caminos al mismo texto son la misma versión.
    const unique = new Map()
    for (const version of all) {
      const key = `${version.at} ${version.written}`
      if (!(unique.get(key)?.score >= version.score)) unique.set(key, version)
    }
    return [...unique.values()].sort((a, b) => b.score - a.score).slice(0, BEAM)
  }
}
