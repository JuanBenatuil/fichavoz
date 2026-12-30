import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkAnswers } from '../extension/ai/check.js'
import { leftoversOf, readLeftovers } from '../extension/ai/leftovers.js'
import { finish } from '../extension/ai/organizer.js'
import { repairTalk } from '../extension/ai/repair.js'

const fill = (answers, lines) =>
  finish(
    Object.entries(answers).map(([id, answer]) => ({ id, answer })),
    lines,
  ).fields
const missingFrom = (answers, spoken) => {
  const { lines } = repairTalk(spoken)
  const { fields, unused } = checkAnswers(
    Object.entries(answers).map(([id, answer]) => ({ id, answer })),
    lines,
  )
  return leftoversOf(lines, unused, fields)
}

test('un remedio que se suspende sin nombrarlo queda con su nombre, y no como si siguiera', () => {
  for (const stop of ['Ese lo vamos a suspender.', 'Suspéndalo.', 'No lo use más.', 'Déjelo.']) {
    const fields = fill({ medicamentos: 'Ibuprofeno de 400 al día', indicaciones: '' }, [
      '¿Qué remedios toma?',
      'Ibuprofeno de 400 al día, me lo compré yo.',
      stop,
    ])
    assert.match(fields.indicaciones.text, /Suspender ibuprofeno/, stop)
    assert.equal(fields.medicamentos.text, '', stop)
    assert.match(fields.anamnesis.text, /Usaba ibuprofeno/, stop)
  }
})

test('no suspende un remedio que no corresponde', () => {
  const stopped = (lines) => fill({ indicaciones: '' }, lines).indicaciones.text
  // Recién recetado: "no los use más" habla de otra cosa.
  assert.doesNotMatch(
    stopped([
      'Le dejo gotas de ciprofloxacino, tres al día.',
      '¿Sigo usando los palitos?',
      'No los use más.',
    ]),
    /ciprofloxacino|gotas/,
  )
  // Con dos remedios no se sabe de cuál habla.
  assert.equal(stopped(['Tomo losartán y omeprazol.', 'Ese lo vamos a suspender.']), '')
  assert.match(stopped(['¿Y la aspirina?', 'No la suspenda.']), /No suspender aspirina/)
})

test('si el médico dice que un remedio sigue, no queda suspendido aunque la IA lo escriba', () => {
  const { indicaciones } = fill({ indicaciones: 'Suspender el enalapril\nSuspender el omeprazol' }, [
    'Tomo omeprazol y enalapril.',
    'Desde mañana suspende el omeprazol.',
    'Y el enalapril.',
    'Lo sigue igual.',
  ])
  assert.match(indicaciones.text, /Suspender el omeprazol/)
  assert.match(indicaciones.text, /Seguir con enalapril/)
  assert.doesNotMatch(indicaciones.text, /Suspender el enalapril/)
})

test('lo que el paciente ya dejó se anota con sus palabras', () => {
  const lines = ['¿Qué toma?', 'Losartán de 50, la otra es la espirolato, ya me la sacaron.']
  const { anamnesis } = fill({ anamnesis: '' }, lines)
  assert.match(anamnesis.text, /me la sacaron/)
  assert.doesNotMatch(anamnesis.text, /no usa losartán/i)
})

test('“deje de fumar” es un consejo, no un antecedente', () => {
  assert.doesNotMatch(fill({ anamnesis: '' }, ['Deje de fumar y camine.']).anamnesis?.text ?? '', /Dejó/)
  assert.match(fill({ anamnesis: '' }, ['¿Fuma?', 'Dejé de fumar hace dos años.']).anamnesis.text, /Dejó/)
})

test('copia los hallazgos normales del examen', () => {
  const { findings } = missingFrom({ anamnesis: 'Me duele la garganta hace dos días' }, [
    'Me duele la garganta hace dos días.',
    'Lo voy a examinar.',
    'Respire hondo.',
    'No hay ganglios.',
    'La izquierda está normal.',
    'Es una faringitis.',
    'No hay apuro.',
  ])
  assert.deepEqual(findings, ['Sin ganglios', 'La izquierda está normal'])
})

test('vuelve a preguntar solo por lo que falta, con su pregunta', () => {
  const { pieces } = missingFrom({ anamnesis: 'Dolor de oído hace tres días' }, [
    'Hola, buenas tardes.',
    'Tengo dolor de oído hace tres días.',
    '¿Usa audífonos?',
    'Sí, para trabajar.',
    'Vamos a mirar.',
    'Es una otitis externa.',
    'No nade en la piscina.',
    'Todavía no sabemos.',
  ])
  assert.deepEqual(pieces, [
    { id: 'anamnesis', text: '¿Usa audífonos? Sí, para trabajar.' },
    { id: 'indicaciones', text: 'No nade en la piscina.' },
  ])
})

test('lo que manda suspender el médico es una indicación, aunque todavía no examine', () => {
  const { pieces } = missingFrom({ anamnesis: 'Picazón hace un mes' }, [
    'Tengo picazón hace un mes.',
    'Suspenda esa pomada de la farmacia.',
    'Lo voy a examinar.',
    'Es una dermatitis.',
  ])
  assert.deepEqual(pieces, [{ id: 'indicaciones', text: 'Suspenda esa pomada de la farmacia.' }])
})

test('si la IA corre la numeración, cada dato va igual donde corresponde', () => {
  const pieces = [
    { id: 'anamnesis', text: 'Qué frío hace.' },
    { id: 'anamnesis', text: '¿Usa audífonos? Sí, para trabajar.' },
    { id: 'indicaciones', text: 'No nade en la piscina.' },
  ]
  const read = readLeftovers('1: Usa audífonos para trabajar\n2: No nadar en la piscina\n3: nada', pieces)
  assert.deepEqual(read.map(({ id, answer }) => [id, answer]).slice(0, 2), [
    ['anamnesis', 'Usa audífonos para trabajar'],
    ['indicaciones', 'No nadar en la piscina'],
  ])
})
