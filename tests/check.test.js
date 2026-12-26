import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkAnswers } from '../extension/ai/check.js'
import { CONSULTAS } from './consultas.js'

const talk = (id) => CONSULTAS.find((consulta) => consulta.id === id).lines
const check = (id, answer, lines, kind, prefix = '') =>
  checkAnswers([{ id, kind, prefix, answer }], lines).fields[id]
const doubts = (field) => field.doubts.map((doubt) => doubt.text)

test('escribe lo que se dijo, con puntos, y guarda de qué frase salió', () => {
  const field = check(
    'anamnesis',
    'nariz tapada hace dos semanas\n- fiebre un día, 38 y medio',
    talk('sinusitis'),
  )
  assert.equal(field.text, 'Nariz tapada hace dos semanas. Fiebre un día, 38 y medio.')
  assert.deepEqual(field.sources, [1, 2, 3])
  assert.deepEqual(field.doubts, [])
})

test('acepta sinónimos y otras terminaciones', () => {
  for (const text of ['Dolor facial al agacharse', 'Congestión nasal', 'Madre diabética', 'Hipertensión'])
    assert.equal(check('x', text, talk('sinusitis')).text, `${text}.`, text)
})

test('no escribe una negación que nadie dijo', () => {
  const field = check('anamnesis', 'Niega alergia a medicamentos', talk('sinusitis'))
  assert.equal(field.text, '')
  assert.deepEqual(doubts(field), ['Niega alergia a medicamentos'])
  assert.equal(check('anamnesis', 'Niega fiebre', talk('ronquidos')).text, '')
  assert.equal(check('anamnesis', 'Sin fiebre', talk('sinusitis')).text, '')
})

test('sí escribe una negación con respaldo', () => {
  assert.equal(check('alergias', 'No tiene alergias', talk('otitis-nino')).text, 'No tiene alergias.')
  assert.equal(check('anamnesis', 'Sin dolor al tragar', talk('disfonia')).text, 'Sin dolor al tragar.')
  assert.equal(check('anamnesis', 'No ha bajado de peso', talk('disfonia')).text, 'No ha bajado de peso.')
})

test('no afirma algo que solo se preguntó y se contestó que no', () => {
  assert.deepEqual(doubts(check('anamnesis', 'Bajado de peso', talk('disfonia'))), ['Bajado de peso'])
})

test('no escribe palabras ni números inventados', () => {
  for (const text of ['Ronquera', 'Vesícula por laparotomía', 'Policlínografía', 'Vesícula en 2016'])
    assert.deepEqual(doubts(check('x', text, talk('ronquidos'))), [text])
})

test('de una lista a medias inventada, salva lo que sí se dijo', () => {
  const field = check('alergias', 'Alergias a la dipirona, a los gatos', talk('ronquidos'))
  assert.equal(field.text, 'A los gatos.')
  assert.deepEqual(doubts(field), ['Alergias a la dipirona'])
})

test('no mezcla exámenes con tratamiento', () => {
  assert.deepEqual(doubts(check('examenes', 'Lavados nasales', talk('sinusitis'), 'exam')), [
    'Lavados nasales',
  ])
  assert.deepEqual(doubts(check('tratamiento', 'Polisomnografía', talk('ronquidos'), 'treatment')), [
    'Polisomnografía',
  ])
})

test('"nada" deja el campo vacío, pero avisa si se habló de alergias', () => {
  assert.deepEqual(check('hipotesis', 'Nada.', talk('sinusitis')), { text: '', sources: [], doubts: [] })
  const field = check('alergias', 'nada', talk('ronquidos'))
  assert.deepEqual(field.doubts[0].sources, [8, 9])
  assert.deepEqual(check('alergias', 'nada', talk('control')).doubts, [])
})

test('junta varias preguntas de un campo y marca las frases que no se usaron', () => {
  const lines = talk('ronquidos')
  const { fields, unused } = checkAnswers(
    [
      { id: 'anamnesis', prefix: '', answer: 'Hace un año' },
      { id: 'anamnesis', prefix: 'Examen físico: ', answer: 'Amígdalas grandes grado 3' },
    ],
    lines,
  )
  assert.equal(fields.anamnesis.text, 'Hace un año.\nExamen físico: Amígdalas grandes grado 3.')
  assert.ok(unused.includes(9) && !unused.includes(16))
})

test('corrige un error de tipeo de la IA con la palabra que se dijo', () => {
  assert.equal(check('hipotesis', 'Sinustitis', talk('sinusitis')).text, 'Sinusitis.')
})

test('no pone como propio lo de un familiar, una alergia o un remedio que dejó', () => {
  const lines = talk('ronquidos')
  assert.equal(check('enfermedades', 'Padre murió de un infarto', lines, 'history').text, '')
  assert.equal(check('enfermedades', 'No tiene alergias', lines, 'history').text, '')
  assert.equal(check('medicamentos', 'Omeprazol', lines, 'current').text, '')
  assert.equal(check('medicamentos', 'Losartán de 50', talk('sinusitis'), 'current').text, 'Losartán de 50.')
})
