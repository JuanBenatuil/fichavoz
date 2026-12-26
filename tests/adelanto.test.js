import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canChange } from '../extension/ai/changes.js'
import { createOrganizer } from '../extension/ai/organizer.js'
import { repairTalk } from '../extension/ai/repair.js'
import { FIELDS } from '../extension/fields.js'

const asks = FIELDS.flatMap(({ questions }) => questions.map(({ ask }) => ask))
const askOf = (start) => asks.find((ask) => ask.startsWith(start))
const ILLNESS = askOf('¿Qué enfermedades tiene el')
const ALLERGY = askOf('¿A qué es alérgico')
const MEDICINES = askOf('¿Qué remedios toma')
const TREATMENT = askOf('¿Qué remedios, gotas')
const SYMPTOMS = askOf('¿Qué contó')

/** Una IA que contesta según lo que leyó: `answers[pregunta](texto de la consulta)`. */
function fakeLesson(answers) {
  const asked = []
  const session = (talk) => ({
    clone: async () => session(talk),
    append: async ([{ content }]) => void (talk = content),
    destroy() {},
    async prompt(ask) {
      asked.push(ask)
      return answers[ask]?.(talk) ?? 'Nada'
    },
  })
  return { lesson: session(''), asked }
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

/** Ordena adelantando con `early`, y también todo al final: la ficha tiene que quedar igual. */
async function compare(early, late, answers) {
  const { lesson, asked } = fakeLesson(answers)
  const organizer = createOrganizer(lesson)
  organizer.hear(early)
  await settle()
  const ahead = asked.length
  const result = await organizer.finish([...early, ...late])
  const whole = await createOrganizer(fakeLesson(answers).lesson).finish([...early, ...late])
  assert.deepEqual(result, whole)
  assert.ok(ahead > 0, 'no adelantó nada')
  return { fields: result.fields, late: asked.slice(ahead) }
}

const START = [
  'Buenas tardes, cuénteme qué le pasa.',
  'Me duele la espalda desde el lunes, sobre todo cuando me agacho.',
  '¿Tiene alguna enfermedad?',
  'Tengo hipertensión hace muchos años.',
  '¿Qué remedios toma?',
  'Tomo losartán de 50 en la mañana.',
  '¿Es alérgico a algo?',
  'Soy alérgico a la penicilina, me salen ronchas en todo el cuerpo.',
]
const has = (word, answer) => (talk) => (talk.includes(word) ? answer : 'Nada')

test('lo que ya se preguntó y no cambió no se vuelve a preguntar al terminar', async () => {
  const { fields, late } = await compare(START, ['Vamos a mirar la espalda.'], {
    [ILLNESS]: has('hipertensión', 'Hipertensión'),
    [ALLERGY]: has('penicilina', 'Penicilina, ronchas'),
  })
  assert.match(fields.enfermedades.text, /Hipertensión/)
  assert.match(fields.alergias.text, /Penicilina/)
  assert.ok(!late.includes(ALLERGY) && !late.includes(ILLNESS))
  assert.ok(late.includes(SYMPTOMS), 'lo de hoy se pregunta de nuevo')
})

test('si el paciente se corrige después de la respuesta adelantada, vale lo último', async () => {
  const day = (talk) => (talk.includes('sábado') ? 'Dolor de espalda desde el sábado' : 'Desde el lunes')
  const { fields } = await compare(START, ['No, desde el sábado.'], { [SYMPTOMS]: day })
  assert.match(fields.anamnesis.text, /sábado/)
  assert.doesNotMatch(fields.anamnesis.text, /lunes/)

  const allergy = (talk) => (talk.includes('mariscos') ? 'Mariscos' : 'Penicilina')
  const changed = await compare(
    START,
    ['¿Algo más que me quiera contar?', 'Ahora que me acuerdo, era a los mariscos.'],
    { [ALLERGY]: allergy },
  )
  assert.ok(changed.late.includes(ALLERGY))
  assert.match(changed.fields.alergias.text, /Mariscos/)
})

test('un remedio que se suspende o cambia al final se pregunta de nuevo', async () => {
  const early = [...START, 'Le voy a dar ketoprofeno de 100 cada 12 horas por 5 días.']
  const { fields, late } = await compare(early, ['Mejor no, le dejo paracetamol de 1 gramo cada 8 horas.'], {
    [TREATMENT]: (talk) =>
      talk.includes('paracetamol') ? 'Paracetamol de 1 gramo cada 8 horas' : 'Ketoprofeno de 100',
  })
  assert.ok(late.includes(TREATMENT) && late.includes(MEDICINES))
  assert.match(fields.tratamiento.text, /Paracetamol/)
})

test('una respuesta corta se entiende con la pregunta que quedó antes', () => {
  const before = { answer: 'Nada', lines: ['Hola, pase.', '¿Alguna alergia?'] }
  assert.ok(canChange({ topic: 'alergias' }, before, [...before.lines, 'Al yodo.']))
  assert.ok(!canChange({ topic: 'familiares' }, before, [...before.lines, 'Al yodo.']))
  assert.ok(!canChange({}, before, [...before.lines, 'Ya.']))
})

test('la despedida no obliga a preguntar de nuevo, el próximo control sí', () => {
  const before = { answer: 'Reposo', lines: ['Haga reposo.'] }
  const later = (line) => canChange({}, before, [...before.lines, line])
  assert.ok(!later('Ya, doctor, muchas gracias, hasta luego.'))
  assert.ok(later('Nos vemos en un mes.'))
  assert.ok(later('No, doctor.'))
})

test('si todavía no se sabía el motivo, se pregunta de nuevo', () => {
  const lines = ['Hola, pase.', 'Siéntese acá, por favor.']
  const later = [...lines, 'Me duele la cadera.']
  assert.ok(canChange({ topic: 'motivo' }, { answer: 'Nada', lines }, later))
  assert.ok(!canChange({ topic: 'motivo' }, { answer: 'Control de próstata', lines }, later))
})

test('lo adelantado de una consulta no pasa a otra', async () => {
  const { lesson } = fakeLesson({ [ALLERGY]: has('penicilina', 'Penicilina, ronchas') })
  const organizer = createOrganizer(lesson)
  organizer.hear(START)
  await settle()
  const { fields } = await organizer.finish(['Buenas.', 'Me duele un oído.'])
  assert.equal(fields.alergias?.text ?? '', '')
})

test('si la voz va atrasada no se adelanta, y si la IA falla se pregunta al terminar', async () => {
  const busy = fakeLesson({})
  createOrganizer(busy.lesson, () => true).hear(START)
  await settle()
  assert.equal(busy.asked.length, 0)

  const { lesson } = fakeLesson({ [ALLERGY]: has('penicilina', 'Penicilina, ronchas') })
  let fails = true
  const clone = lesson.clone
  lesson.clone = async () => {
    if (fails) throw new Error('sin memoria')
    return clone()
  }
  const organizer = createOrganizer(lesson)
  organizer.hear(START)
  await settle()
  fails = false
  assert.match((await organizer.finish(START)).fields.alergias.text, /Penicilina/)
})

test('una alergia o un remedio que se corrige mucho después no queda junto al nuevo', async () => {
  const late = ['¿Algo más?', 'Ahora que me acuerdo, no era a la penicilina, era a los mariscos.']
  const { fields } = await compare(START, late, {
    [ALLERGY]: (talk) => (talk.includes('mariscos') ? 'Mariscos' : 'Penicilina'),
  })
  assert.equal(fields.alergias.text, 'Mariscos')

  const drug = repairTalk(['Tomo losartán de 50.', 'Ya.', 'Perdón, no es losartán, es valsartán.']).lines
  assert.equal(drug[0], 'Tomo valsartán de 50.')
  const ruledOut = ['Mi papá tuvo cáncer.', 'Esto no es cáncer, es una hiperplasia.']
  assert.deepEqual(repairTalk(ruledOut).lines, ruledOut)
})

test('de lo que no se habló no se pregunta', async () => {
  const { lesson, asked } = fakeLesson({ [SYMPTOMS]: () => 'Dolor de espalda' })
  const { fields } = await createOrganizer(lesson).finish(['Me duele la espalda.', 'Haga reposo.'])
  assert.match(fields.anamnesis.text, /espalda/)
  assert.ok(asked.includes(SYMPTOMS) && asked.includes(TREATMENT))
  assert.ok(!asked.includes(askOf('¿Qué enfermedades tienen')))
  assert.ok(!asked.includes(ALLERGY))
})
