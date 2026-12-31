import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DIAGNOSES } from '../extension/ai/diagnoses.js'
import { createHinter, hintsFrom } from '../extension/ai/hints.js'

const names = (answer, ...lines) => hintsFrom(answer, lines).map(({ name }) => name)

test('las alternativas de cada diagnóstico están en la misma lista', () => {
  const known = new Set(DIAGNOSES.map(({ name }) => name))
  assert.equal(known.size, DIAGNOSES.length)
  assert.deepEqual(
    DIAGNOSES.flatMap(({ also }) => also).filter((name) => !known.has(name)),
    [],
  )
})

test('da varias alternativas y solo de la lista', () => {
  const said = ['Me arde al orinar y voy a cada rato al baño.', '¿Fiebre?', 'No.']
  assert.deepEqual(
    names('cistitis | arde al orinar, a cada rato\ncáncer de páncreas | arde al orinar', ...said),
    ['cistitis', 'pielonefritis', 'infección de transmisión sexual', 'cálculo renal'],
  )
})

test('no sugiere lo que se apoya en algo que nadie dijo', () => {
  assert.deepEqual(
    names('tapón de cerumen | cotonitos, ducha', 'Vengo a que me revise la garganta, doctor.'),
    [],
  )
})

test('lo grave aparece aunque la IA elija otra cosa', () => {
  const child = [
    'Le empezó un dolor fuerte hace dos horas.',
    '¿Dónde?',
    'Aquí, en el testículo.',
    'Y vomitó.',
  ]
  assert.ok(names('cálculo renal | dolor fuerte, vomitó', ...child).includes('torsión testicular'))
  assert.ok(names('nada', 'Ando con la voz ronca hace tres meses.').includes('cáncer de laringe'))
  assert.ok(names('nada', 'No puedo orinar desde anoche.').includes('retención aguda de orina'))
})

test('lo negado, lo condicional y lo del médico no cuentan', () => {
  assert.deepEqual(names('', 'Me duele el costado.', '¿Fiebre?', 'No.', 'Me arde al orinar.'), [])
  assert.deepEqual(names('', 'Tengo un cálculo en el riñón.', 'Si tiene fiebre, vaya a urgencia.'), [])
})

test('un antígeno normal o que bajó no sugiere cáncer', () => {
  const answer = 'cáncer de próstata | antígeno alto'
  const low = names(answer, 'El antígeno salió dos coma uno.', 'El año pasado era cuatro coma tres.')
  assert.ok(!low.includes('cáncer de próstata'))
  assert.ok(names('', 'El antígeno salió nueve coma seis.').includes('cáncer de próstata'))
})

test('si el paciente está bien no sugiere nada', () => {
  const well = [
    'Vengo con el examen.',
    '¿Alguna molestia?',
    'No.',
    '¿Dolor, hinchazón?',
    'No, todo perfecto.',
  ]
  assert.deepEqual(names('hidrocele | testículo, hinchazón, examen', ...well), [])
})

test('cada sugerencia muestra la frase del paciente, no lo que escribió la IA', () => {
  const lines = ['Hola.', 'Todo me da vueltas al girar en la cama.', 'Unos segundos.']
  const [first] = hintsFrom('vértigo posicional | gira en la cama, segundos, náuseas', lines)
  assert.deepEqual(first, { name: 'vértigo posicional', quote: lines[1] })
})

test('pregunta cada cierto rato, nunca si la voz va atrasada, y al cerrar no muestra nada más', async () => {
  let asked = 0
  let busy = true
  const shown = []
  const session = {
    destroy() {},
    clone: async () => ({ destroy() {}, prompt: async () => (asked++, 'cistitis | arde al orinar') }),
  }
  const hinter = createHinter(async () => session, {
    isBusy: () => busy,
    onHints: (hints) => shown.push(hints),
  })
  const line =
    'Doctor, me arde mucho al orinar desde ayer y voy a cada rato al baño, ya no aguanto más así, me tiene muy mal.'
  hinter.hear([line])
  assert.equal(asked, 0)
  busy = false
  hinter.hear([line])
  await hinter.finish([line])
  assert.equal(asked, 1)
  hinter.hear([line, 'Ya veo.'])
  assert.equal(asked, 1)
  await hinter.finish([line, 'Ya veo.'])
  assert.equal(asked, 2)
  assert.equal(shown.length, 2)
  await hinter.close()
  await hinter.finish([line, 'Ya veo.', 'Otra cosa.'])
  assert.equal(shown.length, 2)
})
