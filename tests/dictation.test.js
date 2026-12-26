import assert from 'node:assert/strict'
import { test } from 'node:test'
import { appendDictation, fold, splitDictation } from '../extension/voice/dictation.js'

const split = (text, active = 'motivo') => splitDictation(text, active)

test('sin palabra clave, todo va al campo activo', () => {
  assert.deepEqual(split('dolor de garganta', 'anamnesis'), {
    parts: [{ field: 'anamnesis', text: 'dolor de garganta' }],
    active: 'anamnesis',
  })
})

test('una palabra clave al empezar cambia de campo y no queda escrita', () => {
  assert.deepEqual(split('Tratamiento: reposo por tres días', 'motivo'), {
    parts: [{ field: 'tratamiento', text: 'reposo por tres días' }],
    active: 'tratamiento',
  })
})

test('una palabra clave sola deja el campo listo para lo siguiente', () => {
  assert.deepEqual(split('Exámenes', 'motivo'), {
    parts: [],
    active: 'examenes',
  })
})

test('varios campos en un mismo trozo, con o sin puntuación', () => {
  const expected = [
    { field: 'motivo', text: 'dolor de oído' },
    { field: 'anamnesis', text: 'hace tres días con fiebre' },
    { field: 'hipotesis', text: 'otitis media' },
  ]
  assert.deepEqual(
    split(
      'motivo de consulta dolor de oído anamnesis hace tres días con fiebre campo diagnóstico otitis media',
    ).parts,
    expected,
  )
  assert.deepEqual(
    split(
      'Motivo de la consulta, dolor de oído. Anamnesis: hace tres días con fiebre. Diagnóstico, otitis media',
    ).parts.map((p) => ({ ...p, text: p.text.replace(/\.$/, '') })),
    expected,
  )
})

test('una palabra común en medio de la frase no cambia de campo', () => {
  for (const text of [
    'ha tenido tratamiento con corticoides',
    'por ese motivo consulta hoy',
    'trae exámenes de sangre',
    'siguió las indicaciones',
  ]) {
    assert.deepEqual(split(text, 'anamnesis').parts, [{ field: 'anamnesis', text }])
  }
})

test('no confunde palabras que solo empiezan igual', () => {
  assert.equal(split('motivos varios', 'anamnesis').active, 'anamnesis')
})

test('fold conserva el largo para cortar por posición', () => {
  for (const text of ['Hipótesis ñandú', 'İstanbul 👩‍⚕️ exámenes']) assert.equal(fold(text).length, text.length)
})

test('appendDictation une, pone mayúsculas y entiende punto aparte', () => {
  assert.equal(appendDictation('', 'dolor de oído'), 'Dolor de oído')
  assert.equal(appendDictation('Dolor de oído', 'hace tres días'), 'Dolor de oído hace tres días')
  assert.equal(appendDictation('Dolor.', 'sin fiebre'), 'Dolor. Sin fiebre')
  assert.equal(appendDictation('Dolor', ', leve'), 'Dolor, leve')
  assert.equal(
    appendDictation('', 'reposo punto aparte control en una semana'),
    'Reposo.\nControl en una semana',
  )
  assert.equal(appendDictation('Reposo', 'punto aparte'), 'Reposo.\n')
  assert.equal(appendDictation('Reposo.\n', 'control'), 'Reposo.\nControl')
  assert.equal(appendDictation('Reposo', '  '), 'Reposo')
})
