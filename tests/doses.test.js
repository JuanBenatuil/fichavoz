import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dosesIn } from '../extension/ai/doses.js'

const short = (text) =>
  dosesIn(text).map(({ drug, dose, exists }) => `${drug} ${dose}${exists ? '' : ' (?)'}`)

test('destaca las dosis y marca las que el remedio no trae', () => {
  assert.deepEqual(short('Levotiroxina de 65 microgramos\nMetformina de 850'), [
    'Levotiroxina 65 microgramos (?)',
    'Metformina 850',
  ])
  assert.deepEqual(short('Paracetamol de 1 gramo cada 8 horas. Tamsulosina de 0,4 en la noche.'), [
    'Paracetamol 1 gramo',
    'Tamsulosina 0,4',
  ])
})

test('lo que dice cada cuánto o cuánto tiempo no es una dosis', () => {
  assert.deepEqual(short('Cefixima, 400 mg por 3 semanas. Paracetamol cada 8 horas.'), ['Cefixima 400 mg'])
  assert.deepEqual(short('Clotrimazol en crema 2 veces al día por 14 días'), [])
})
