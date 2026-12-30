/**
 * Transcribe un tramo con Cohere Transcribe 2: el codificador lee todo el audio y el decodificador escribe
 * de a un pedazo de palabra. Es la voz que mejor transcribió consultas en español, y la más pesada.
 */
import { isNoise } from './english.js'
import { BANDS, melSpectrogram } from './mel.js'
import { RATE } from './segments.js'

/** Lo que se le pide: en español, con puntuación, y tal como se dijo. */
const PROMPT = ['▁', '<|startofcontext|>', '<|startoftranscript|>', '<|pnc|>', '<|verbatim|>', '<|es|>']
const END = '<|endoftext|>'
/** Nadie habla más rápido que esto: si sigue escribiendo, se quedó repitiendo. */
const PIECES_PER_SECOND = 9
const SPARE_PIECES = 40

/** De bandas por cuadros a cuadros por bandas. */
function turn(data, frames) {
  const turned = new Float32Array(data.length)
  for (let band = 0; band < BANDS; band++)
    for (let frame = 0; frame < frames; frame++) turned[frame * BANDS + band] = data[band * frames + frame]
  return turned
}

/** El más probable para el último lugar. */
function pick({ data, dims }) {
  const from = data.length - dims[2]
  let best = from
  for (let i = from + 1; i < data.length; i++) if (data[i] > data[best]) best = i
  return best - from
}

/** `ort` se recibe para poder probarlo fuera de Chrome. */
export function createCohere({ ort, encoder, decoder, tokens }) {
  const { Tensor } = ort
  const idOf = (token) => {
    const id = tokens.indexOf(token)
    if (id < 0) throw new Error(`Al vocabulario le falta ${token}`)
    return id
  }
  const prompt = PROMPT.map(idOf)
  const end = idOf(END)
  /** Lo que el decodificador recuerda: del audio (`encoder`) y de lo que lleva escrito (`decoder`). */
  const memories = decoder.inputNames.filter((name) => name.startsWith('past_key_values'))
  const isOfSound = (name) => name.includes('.encoder.')
  const empty = (name) => new Tensor('float32', new Float32Array(0), [1, isOfSound(name) ? 8 : 4, 0, 128])

  return async function transcribe(audio) {
    const { data, frames } = melSpectrogram(audio)
    if (!frames) return ''
    const { last_hidden_state: sound } = await encoder.run({
      input_features: new Tensor('float32', turn(data, frames), [1, frames, BANDS]),
    })
    const written = await write(sound, (audio.length / RATE) * PIECES_PER_SECOND + SPARE_PIECES)
    const text = written
      .map((id) => tokens[id])
      .filter((token) => !token.startsWith('<|'))
      .join('')
      .replaceAll('▁', ' ')
      .trim()
    return isNoise(text) ? '' : text
  }

  async function write(sound, most) {
    const written = []
    let past = Object.fromEntries(memories.map((name) => [name, empty(name)]))
    let next = prompt
    while (written.length < most) {
      const result = await decoder.run({
        input_ids: new Tensor('int64', BigInt64Array.from(next, BigInt), [1, next.length]),
        encoder_hidden_states: sound,
        ...past,
      })
      const token = pick(result.logits)
      if (token === end) break
      const isFirst = !written.length
      past = Object.fromEntries(
        memories.map((name) => [
          name,
          // Lo del audio se calcula una vez.
          isOfSound(name) && !isFirst ? past[name] : result[name.replace('past_key_values', 'present')],
        ]),
      )
      written.push(token)
      next = [token]
    }
    return written
  }
}
