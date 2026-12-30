import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createCohere } from '../extension/voice/cohere.js'
import { COHERE, PARAKEET, downloadSize, findModels, keyOf } from '../extension/voice/model.js'
import { shrink } from '../extension/voice/shrink.js'

/** Los números en 16 bits, como vienen en el modelo oficial: la primera mitad del de 32. */
const halves = (values) =>
  Uint16Array.from(values, (value) => new Uint32Array(Float32Array.of(value).buffer)[0] >>> 16).buffer

test('aligera un pedazo del modelo sin cambiar lo que vale cada peso', () => {
  // Dos filas de tres; la segunda es toda ceros.
  const values = [1, -2, 0.5, 0, 0, 0]
  const bytes = shrink(halves(values), {
    size: 64,
    weights: [
      ['copia', 0, 2, 3, 0],
      ['escala', 0, 2, 3, 24],
      ['peso', 0, 2, 3, 32],
    ],
  })
  assert.deepEqual([...new Float32Array(bytes.buffer, 0, 6)], values)
  const scales = new Float32Array(bytes.buffer, 24, 2)
  assert.ok(Math.abs(scales[0] - 2 / 127) < 1e-6)
  // Queda de columnas a filas.
  assert.deepEqual([...new Int8Array(bytes.buffer, 32, 6)], [64, 0, -127, 0, 32, 0])
})

const TOKENS =
  '▁ <|startofcontext|> <|startoftranscript|> <|pnc|> <|verbatim|> <|es|> <|endoftext|> ▁Me ▁duele . Yeah'.split(
    ' ',
  )

/** Un modelo de mentira que escribe `answer`, un pedazo cada vez. */
function fakeCohere(answer) {
  const asked = []
  class Tensor {
    constructor(type, data, dims) {
      Object.assign(this, { type, data, dims })
    }
  }
  const decoder = {
    inputNames: [
      'input_ids',
      'encoder_hidden_states',
      'past_key_values.0.decoder.key',
      'past_key_values.0.encoder.key',
    ],
    async run(inputs) {
      const step = asked.push(inputs) - 1
      const length = inputs.input_ids.data.length
      const data = new Float32Array(length * TOKENS.length)
      data[(length - 1) * TOKENS.length + TOKENS.indexOf(answer[step] ?? answer.at(-1))] = 9
      return {
        logits: new Tensor('float32', data, [1, length, TOKENS.length]),
        'present.0.decoder.key': `escrito ${step}`,
        'present.0.encoder.key': `audio ${step}`,
      }
    },
  }
  const encoder = { run: async () => ({ last_hidden_state: 'sonido' }) }
  return { transcribe: createCohere({ ort: { Tensor }, encoder, decoder, tokens: TOKENS }), asked }
}
const audio = () => new Float32Array(16000).fill(0.1)

test('escribe de a un pedazo hasta que el modelo dice que terminó', async () => {
  const { transcribe, asked } = fakeCohere(['▁Me', '▁duele', '.', '<|endoftext|>'])
  assert.equal(await transcribe(audio()), 'Me duele.')
  assert.deepEqual([...asked[0].input_ids.data], [0n, 1n, 2n, 3n, 4n, 5n])
  assert.deepEqual([...asked[2].input_ids.data], [8n])
  assert.equal(asked[2]['past_key_values.0.decoder.key'], 'escrito 1')
  assert.equal(asked[2]['past_key_values.0.encoder.key'], 'audio 0')
})

test('no se queda repitiendo para siempre, y el ruido no es texto', async () => {
  const { transcribe, asked } = fakeCohere(['▁duele'])
  await transcribe(audio())
  assert.ok(asked.length < 60)
  assert.equal(await fakeCohere(['Yeah', '.', '<|endoftext|>']).transcribe(audio()), '')
})

test('elige la voz según la memoria, y usa la liviana mientras no esté la otra', async (t) => {
  const saved = new Set()
  globalThis.caches = {
    open: async () => ({ keys: async () => [...saved].map((url) => ({ url })) }),
  }
  const withMemory = (deviceMemory) =>
    Object.defineProperty(globalThis, 'navigator', { value: { deviceMemory }, configurable: true })
  t.after(() => delete globalThis.caches)

  withMemory(4)
  assert.deepEqual(await findModels(), { best: undefined, ready: [] })
  withMemory(8)
  assert.equal((await findModels()).best, PARAKEET)
  withMemory(16)
  for (const file of Object.values(PARAKEET.files)) saved.add(keyOf(file))
  assert.deepEqual(await findModels(), { best: COHERE, ready: [PARAKEET] })
  for (const file of Object.values(COHERE.files).slice(1)) saved.add(keyOf(file))
  assert.deepEqual((await findModels()).ready, [PARAKEET], 'le falta un pedazo')
  saved.add(keyOf(COHERE.files[0]))
  assert.deepEqual((await findModels()).ready, [COHERE, PARAKEET])
})

test('los pedazos no se pisan entre ellos y se dice cuánto hay que bajar', () => {
  const files = Object.values(COHERE.files)
  assert.equal(new Set(files.map(keyOf)).size, files.length)
  for (const file of files) {
    assert.match(file.sha256, /^[0-9a-f]{64}$/)
    assert.ok(file.size <= 64 * 2 ** 20)
  }
  assert.equal(downloadSize(PARAKEET), '660 MB')
  assert.equal(downloadSize(COHERE), '4,3 GB')
})
