/**
 * Transcribe un tramo con Parakeet TDT: el codificador lee todo el audio y después se escribe
 * de a un pedazo de palabra, saltándose los cuadros que el propio modelo indica.
 */
import { BANDS, melSpectrogram } from './mel.js'

const LAYERS = 2
const STATE = 640
/** Pedazos de palabra que pueden salir de un mismo cuadro. */
const MOST_PER_FRAME = 10
/** Cuántas versiones de la frase se siguen a la vez, y cuántos pedazos se prueban para continuar cada una. */
const BEAM = 4
const CHOICES = 4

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

/**
 * `ort` se recibe para poder probarlo fuera de Chrome.
 * `booster` (de `boost.js`) inclina hacia el vocabulario médico.
 */
export function createParakeet({ ort, encoder, decoder, joiner, tokens, booster }) {
  const blank = tokens.length - 1
  const { Tensor } = ort
  const [stateIn, cellIn] = decoder.inputNames.slice(2)
  const [, , stateOut, cellOut] = decoder.outputNames

  const predict = async (token, { hidden, cell }) => {
    const result = await decoder.run({
      [decoder.inputNames[0]]: new Tensor('int32', [token], [1, 1]),
      [decoder.inputNames[1]]: new Tensor('int32', [1], [1]),
      [stateIn]: hidden,
      [cellIn]: cell,
    })
    return { output: result[decoder.outputNames[0]], hidden: result[stateOut], cell: result[cellOut] }
  }

  return async function transcribe(audio) {
    const { data, frames } = melSpectrogram(audio)
    if (!frames) return ''
    const encoded = await encoder.run({
      [encoder.inputNames[0]]: new Tensor('float32', data, [1, BANDS, frames]),
      [encoder.inputNames[1]]: new Tensor('int64', [BigInt(frames)], [1]),
    })
    const { data: features, dims } = encoded[encoder.outputNames[0]]
    const [, size, length] = dims
    const frameAt = (at) =>
      new Tensor(
        'float32',
        Float32Array.from({ length: size }, (_, i) => features[i * length + at]),
        [1, size, 1],
      )

    const empty = () => new Tensor('float32', new Float32Array(LAYERS * STATE), [LAYERS, 1, STATE])
    const start = await predict(blank, { hidden: empty(), cell: empty() })
    let versions = [{ at: 0, repeats: 0, written: [], score: 0, state: start, place: booster?.root }]
    const done = []
    for (let at = 0; at < length; at++) {
      const frame = frameAt(at)
      for (;;) {
        const now = versions.filter((version) => version.at === at)
        if (!now.length) break
        const next = versions.filter((version) => version.at !== at)
        for (const version of now) {
          const output = await joiner.run({
            [joiner.inputNames[0]]: frame,
            [joiner.inputNames[1]]: version.state.output,
          })
          next.push(...continuations(version, output[joiner.outputNames[0]].data))
        }
        versions = await keepBest(next)
      }
      done.push(...versions.filter((version) => version.at >= length))
      versions = versions.filter((version) => version.at < length)
      if (!versions.length) break
    }
    const best = done.reduce((a, b) => (b.score > a.score ? b : a))
    return best.written
      .map((token) => tokens[token])
      .join('')
      .replaceAll('▁', ' ')
      .trim()
  }

  /** Lo que podría venir después: otro pedazo de palabra o nada, y cuántos cuadros saltarse. */
  function continuations(version, scores) {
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
      return {
        ...after,
        written: [...version.written, token],
        score: score + (boosted?.score ?? 0),
        place: boosted?.node,
        // Se calcula recién si esta versión sigue en carrera.
        pending: token,
      }
    })
  }

  async function keepBest(all) {
    // Dos caminos al mismo texto son la misma versión.
    const unique = new Map()
    for (const version of all) {
      const key = `${version.at} ${version.written}`
      if (!(unique.get(key)?.score >= version.score)) unique.set(key, version)
    }
    const kept = [...unique.values()].sort((a, b) => b.score - a.score).slice(0, BEAM)
    for (const version of kept) {
      if (version.pending === undefined) continue
      version.state = await predict(version.pending, version.state)
      delete version.pending
    }
    return kept
  }
}
