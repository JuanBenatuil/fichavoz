/** Lo que el paciente dice a su manera llega a la ficha con el término médico. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkAnswers } from '../extension/ai/check.js'
import { finish } from '../extension/ai/organizer.js'
import { formalize, translateSlang } from '../extension/ai/lay.js'

const fill = (id, answer, lines) => finish([{ id, answer }], lines).fields[id]

test('las partes del cuerpo dichas en chileno pasan al nombre médico', () => {
  const cases = [
    ['me duele el compañón derecho', 'me duele el testículo derecho'],
    ['se me hincharon las bolas', 'se me hincharon los testículos'],
    ['tengo una roncha en el pico', 'tengo una roncha en el pene'],
    ['se me hinchó la diuca', 'se me hinchó el pene'],
    ['me pica la tula', 'me pica el pene'],
    ['me duele la guata', 'me duele el abdomen'],
    // Sueltas quieren decir otra cosa.
    ['como huevos al desayuno', 'como huevos al desayuno'],
    ['tengo un pito en el oído', 'tengo un pito en el oído'],
    ['son las dos y pico', 'son las dos y pico'],
    ['las bolas de naftalina', 'las bolas de naftalina'],
  ]
  for (const [said, meant] of cases) assert.equal(translateSlang(said), meant)
})

test('las molestias se escriben con su término, también si se niegan', () => {
  const cases = [
    ['Ardor al orinar hace una semana', 'Disuria hace una semana'],
    ['No le arde al orinar', 'Sin disuria'],
    ['Se levanta tres veces en la noche a orinar', 'Nicturia, tres veces por noche'],
    ['Zumbido en el oído derecho', 'Tinnitus en el oído derecho'],
    ['Dolor de oído derecho', 'Otalgia derecha'],
    ['Papá: presión alta', 'Papá: hipertensión arterial'],
    ['Operación: vesícula', 'Operación: colecistectomía'],
  ]
  for (const [said, written] of cases) assert.equal(formalize(said).toLowerCase(), written.toLowerCase())
})

test('lo dicho en chileno pasa la revisión y queda formal en la ficha', () => {
  const lines = ['Doctor, me duele el compañón izquierdo y me arde al orinar.']
  const field = fill('motivo', 'Dolor en el compañón izquierdo y ardor al orinar', lines)
  assert.equal(field.text, 'Dolor testicular izquierdo y disuria.')
})

test('un remedio dicho a medias se muestra como deducido; bien dicho por el médico, no', () => {
  const asked = ['¿Qué remedios toma?', 'Tomo la dutasterina en la noche.']
  assert.deepEqual(fill('medicamentos', 'Dutasterida', asked).inferred, [
    { drug: 'Dutasterida', heard: 'dutasterina' },
  ])
  const named = fill('medicamentos', 'Dutasterida', [...asked, 'Ya, la dutasterida.'])
  assert.equal(named.inferred, undefined)
  assert.deepEqual(named.doubts, [])
})

test('un remedio sin nombre se pregunta en vez de inventarlo', () => {
  const lines = ['¿Qué remedios toma?', 'Una pastilla para la presión, no me acuerdo cómo se llama.']
  const field = checkAnswers([{ id: 'medicamentos', answer: 'Pastilla para la presión' }], lines).fields
  assert.equal(field.medicamentos.text, '')
  assert.equal(field.medicamentos.doubts[0].text, 'Antihipertensivo (no recuerda el nombre)')
})
