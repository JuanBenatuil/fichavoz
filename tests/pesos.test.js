import assert from 'node:assert/strict'
import { test } from 'node:test'
import { structureOf } from '../extension/voice/weights.js'

const text = (value) => [...new TextEncoder().encode(value)]
const number = (value) => (value < 128 ? [value] : [(value % 128) | 128, ...number(Math.floor(value / 128))])
const field = (id, body) => [...number(id * 8 + 2), ...number(body.length), ...body]

/** Un peso, como lo guarda ONNX: medidas, tipo, nombre, números y dónde están los números (0: aquí mismo). */
const tensor = (name, weights) =>
  field(5, [
    ...field(1, [weights.length % 128]),
    ...[16, 3],
    ...field(8, text(name)),
    ...field(9, weights),
    ...[14 * 8, 0],
  ])

test('saca los pesos del modelo y deja anotado dónde están en el archivo', () => {
  const large = Array.from({ length: 3000 }, (_, i) => i % 251)
  const small = [1, 2, 3]
  const nodes = field(1, text('un nodo'))
  const version = [8, 7]
  const model = Uint8Array.from([
    ...version,
    ...field(7, [...nodes, ...tensor('chico', small), ...tensor('grande', large)]),
  ])
  const structure = structureOf(model, 'pesos')
  assert.ok(structure.length < 200)

  const at = Buffer.from(model).indexOf(Buffer.from(large))
  const entry = (key, value) => field(13, [...field(1, text(key)), ...field(2, text(value))])
  const outside = field(5, [
    ...field(1, [3000 % 128]),
    ...[16, 3],
    ...field(8, text('grande')),
    ...entry('location', 'pesos'),
    ...entry('offset', String(at)),
    ...entry('length', '3000'),
    ...[14 * 8, 1],
  ])
  assert.ok(Buffer.from(structure).includes(Buffer.from(tensor('chico', small))), 'lo chico queda igual')
  assert.ok(Buffer.from(structure).includes(Buffer.from(outside)))
  assert.ok(Buffer.from(structure).includes(Buffer.from([...version, 58])), 'lo demás queda igual')
})
