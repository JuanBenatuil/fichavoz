/** Fallas de la primera prueba entre dos personas (0.7.0), con otras frases: lo que importa es la forma, no el caso. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkAnswers } from '../extension/ai/check.js'
import { finish } from '../extension/ai/organizer.js'
import { repairTalk } from '../extension/ai/repair.js'
import { fixHearing } from '../extension/ai/words.js'
import { cutInTwo } from '../extension/voice/segments.js'
import { englishIn, isNoise } from '../extension/voice/english.js'

const fill = (answers, lines) =>
  finish(
    Object.entries(answers).map(([id, answer]) => ({ id, answer })),
    lines,
  ).fields
const textOf = (fields, id) => fields[id]?.text ?? ''

test('una palabra bien oída no pierde su comienzo', () => {
  for (const word of ['ecotomografía', 'angiotomografía', 'uretrocistografía', 'videolaringoscopía'])
    assert.equal(repairTalk([`le pido una ${word} renal`]).lines[0], `le pido una ${word} renal`)
  assert.equal(fixHearing('una naso fibroscopia'), 'una nasofibroscopía')
})

test('seguir o suspender un remedio depende de cómo se preguntó', () => {
  const cases = [
    ['¿Y el losartán lo sigo?', 'No, no lo sigas.', 'Suspender losartán'],
    ['¿Y el losartán lo sigo?', 'Sí, síguelo igual.', 'Seguir con losartán'],
    ['¿Y la metformina la dejo?', 'No, siga igual.', 'No suspender metformina'],
    ['¿Y la metformina la dejo?', 'Sí, suspéndala.', 'Suspender metformina'],
    ['¿La aspirina la suspendo?', 'No la suspenda.', 'No suspender aspirina'],
    ['¿Y la aspirina la sigo tomando?', 'No, déjela una semana antes.', 'Suspender aspirina'],
  ]
  for (const [question, reply, expected] of cases)
    assert.equal(textOf(fill({ indicaciones: '' }, [question, reply]), 'indicaciones'), `${expected}.`)
})

test('si la IA escribe al revés lo que se decidió, no pasa', () => {
  const lines = ['Tomo omeprazol en la mañana.', '¿Y el omeprazol lo sigo?', 'No, no lo sigas.']
  const fields = fill({ indicaciones: 'No suspender omeprazol' }, lines)
  assert.doesNotMatch(fields.indicaciones.text, /no suspender/i)
  assert.equal(
    fill({ indicaciones: 'Seguir con omeprazol' }, lines).indicaciones.text,
    'Suspender omeprazol.',
  )
})

test('un examen que se descarta no queda pedido', () => {
  for (const line of [
    'La resonancia no hace falta.',
    'El escáner no es necesario.',
    'No hace falta una radiografía.',
    'La biopsia no la vamos a hacer.',
    'No necesitas un escáner.',
  ]) {
    const { lines } = repairTalk(['Te voy a pedir una ecografía renal.', line])
    assert.match(lines[0], /ecografía/)
    assert.doesNotMatch(lines[1], /resonancia|escáner|radiografía|biopsia/, line)
  }
})

test('reconoce exámenes de sangre y de contagio, y los separa', () => {
  const lines = ['Te voy a pedir urocultivo, PCR en orina para clamidia, VIH, VDRL y TSH.']
  const { examenes } = fill({ examenes: 'Urocultivo\nPCR en orina para clamidia\nVIH\nVDRL\nTSH' }, lines)
  assert.equal(examenes.text, 'Urocultivo. PCR en orina para clamidia. VIH. VDRL. TSH.')
  assert.deepEqual(examenes.doubts, [])
})

test('lo recién recetado no es un remedio que ya tome, aunque los días vengan en otra frase', () => {
  const lines = [
    '¿Qué remedios tomas?',
    'Omeprazol de 20.',
    'Es una prostatitis.',
    'Nada, ahora el tratamiento.',
    'Para el dolor, ketoprofeno de 100 cada ocho horas.',
    'No, mejor cada doce.',
    'Por cinco días.',
    'Siempre con comida.',
  ]
  const fields = fill(
    {
      tratamiento: 'Ketoprofeno, 100 mg cada 12 horas por 5 días',
      medicamentos: 'Omeprazol de 20\nKetoprofeno 100 cada 12 horas',
    },
    lines,
  )
  assert.equal(fields.medicamentos.text, 'Omeprazol de 20')
  assert.match(fields.tratamiento.text, /Ketoprofeno, 100 mg cada 12 horas por 5 días/)
  assert.match(fields.tratamiento.text, /con comida/)
  assert.equal(repairTalk(lines).lines[4], 'Para el dolor, ketoprofeno de 100 cada 12 horas.')
})

test('si lo oído calza con dos remedios, no elige por el médico', () => {
  const { tratamiento } = checkAnswers(
    [{ id: 'tratamiento', answer: 'Amoxicilina, 100 mg cada 12 horas por 10 días' }],
    ['Después de oxiclina de 100 cada 12 horas por 10 días.'],
  ).fields
  assert.equal(tratamiento.text, '')
  assert.equal(tratamiento.doubts.length, 1)
  assert.doesNotMatch(tratamiento.doubts[0].text, /amoxicilina/i)
  assert.match(tratamiento.doubts[0].reason, /doxiciclina/)
  assert.match(tratamiento.doubts[0].reason, /amoxicilina/)
})

test('entiende al médico que trata de tú', () => {
  const lines = [
    '¿Fumas?',
    'Como cinco al día.',
    'Te voy a dar levofloxacino de 500 por siete días.',
    'Te quiero ver en una semana.',
  ]
  const fields = fill({ medicamentos: 'Levofloxacino de 500' }, lines)
  assert.equal(textOf(fields, 'medicamentos'), '')
  assert.match(textOf(fields, 'tratamiento'), /Levofloxacino/i)
  assert.match(textOf(fields, 'indicaciones'), /Control en una semana/)
  assert.match(textOf(fields, 'anamnesis'), /Fuma como cinco al día/i)
})

test('los resultados y lo que contó el paciente no son hallazgos del examen', () => {
  const lines = [
    '¿Te hicieron exámenes?',
    'Salió con leucocitos, como 50 por campo, y los nitritos negativos.',
    'Y la proteína C reactiva salió en 68.',
    'Una secreción amarilla en la mañana.',
    'Súbete a la camilla y te examino.',
    'Próstata sensible.',
  ]
  const { fields } = finish(
    [
      {
        id: 'anamnesis',
        prefix: 'Examen físico: ',
        answer: 'Próstata sensible\nSecreción (amarilla), leucocitos (50), proteína C reactiva (68)',
      },
    ],
    lines,
  )
  const [exam] = fields.anamnesis.text.match(/Examen físico:.*/)
  assert.equal(exam, 'Examen físico: Próstata sensible.')
  assert.match(fields.anamnesis.text, /Resultados:.*68/)
  assert.match(fields.anamnesis.text, /nitritos negativos/i)
  assert.match(fields.anamnesis.text, /secreción/i)
})

test('no se pierden la pareja, el preservativo ni el alcohol', () => {
  const fields = fill({ anamnesis: 'Fuma 5 cigarros al día' }, [
    '¿Tienes pareja? ¿Usas preservativo?',
    'Estoy con alguien hace tres meses, preservativo casi nunca.',
    '¿Tomas?',
    'Trago los fines de semana nomás.',
    'Nada de relaciones hasta terminar el tratamiento, y tu pareja también tiene que tratarse.',
  ])
  assert.match(fields.anamnesis.text, /preservativo casi nunca/)
  assert.match(fields.anamnesis.text, /fines de semana/)
  assert.match(fields.indicaciones.text, /pareja también tiene que tratarse/i)
})

test('lo que se le pide para examinarlo no es tratamiento ni indicación', () => {
  const fields = fill({ tratamiento: 'Examina testicular', indicaciones: 'Visto\nVístete\nReposo' }, [
    'Ya, súbete a la camilla y te examino.',
    'Listo, vístete.',
    'Reposo por tres días.',
  ])
  assert.equal(textOf(fields, 'tratamiento'), '')
  assert.equal(textOf(fields, 'indicaciones'), 'Reposo.')
})

test('la alergia se escribe con su nombre', () => {
  const lines = ['¿Eres alérgico a algún medicamento?', 'A las ulfas me salen ronchas.']
  assert.match(textOf(fill({ alergias: 'A las ulfa' }, lines), 'alergias'), /^Sulfas?$/)
  assert.match(textOf(fill({ alergias: '' }, lines), 'alergias'), /^Sulfas?$/i)
})

test('nota cuando la voz se pasa al inglés y sabe dónde partir el tramo', () => {
  assert.ok(englishIn('testicular normal, with a epididimus and very sensible, in the colon') > 3)
  assert.equal(englishIn('No, me dio fiebre y a la noche se me pasó. Son dos, he tomado té.'), 0)
  const audio = new Float32Array(16000 * 6).fill(0.2)
  audio.fill(0, 16000 * 2.5, 16000 * 3)
  const [first, second] = cutInTwo(audio)
  assert.equal(first.length + second.length, audio.length)
  assert.ok(first.length > 16000 * 2.5 && first.length < 16000 * 3)
})

test('cómo tomarlo se anota con el remedio que corresponde', () => {
  const lines = [
    'Te vamos a poner ceftriaxona de 500, una sola dosis.',
    'Después oxiclina de 100 cada 12 horas por 10 días.',
    'Tómala con harta agua.',
  ]
  const fields = fill({ tratamiento: 'Ceftriaxona de 500, una sola dosis' }, lines)
  assert.doesNotMatch(fields.tratamiento.text, /agua/)
  assert.match(fields.indicaciones.text, /harta agua/)
  assert.equal(repairTalk(['Reflejo cremasteriano presente.']).lines[0], 'Reflejo cremasteriano presente.')
})

test('consejos seguidos: el "no" vale solo hasta la coma, y no se repiten', () => {
  const lines = ['No cene tarde, levante la cabecera de la cama y evite el café.']
  const { indicaciones } = fill(
    { indicaciones: 'No cenar tarde\nLevantar la cabecera de la cama\nEvitar el café' },
    lines,
  )
  assert.equal(indicaciones.text, 'No cenar tarde. Levantar la cabecera de la cama. Evitar el café.')
  assert.deepEqual(indicaciones.doubts, [])
})

test('no anota como de siempre el remedio que dejó, aunque nombre otro en la misma frase', () => {
  const lines = [
    '¿Qué remedios toma?',
    'Levotiroxina de 75 en ayunas. Y para la rodilla celecoxib de 200, pero lo dejé porque me caía mal.',
  ]
  const { medicamentos } = fill({ medicamentos: 'Levotiroxina de 75 en ayunas\nCelecoxib de 200' }, lines)
  assert.equal(medicamentos.text, 'Levotiroxina de 75 en ayunas')
  assert.equal(
    repairTalk(['Este jarabe después de las comidas, no, mejor solo en la noche.']).lines[0],
    'Este jarabe solo en la noche.',
  )
})

test('lo que se suspendió antes o se quiere descartar no queda como actual', () => {
  const lines = [
    '¿Remedios?',
    'Aspirina de 100. El clopidogrel me lo sacaron el año pasado.',
    'Hay que descartar un tumor de vejiga.',
    '¿Me tengo que dejar la aspirina?',
    'No, no la deje.',
  ]
  const fields = fill(
    {
      medicamentos: 'Aspirina de 100',
      tratamiento: 'Clopidogrel',
      hipotesis: 'Descartar tumor de vejiga',
      enfermedades: 'Tumor de vejiga',
      familiares: '',
    },
    lines,
  )
  assert.equal(textOf(fields, 'tratamiento'), '')
  assert.equal(textOf(fields, 'enfermedades'), '')
  assert.equal(fields.medicamentos.text, 'Aspirina de 100')
  assert.match(textOf(fields, 'indicaciones'), /No suspender aspirina/)
})

test('se corrige el lugar, y lo del examen no pasa a tratamiento', () => {
  const lines = [
    'Mi hermano lo operaron de baricoceli.',
    'Epidídimo engrosado y muy sensible, en la cabeza, no, en la cola.',
  ]
  const { lines: understood } = repairTalk(lines)
  assert.match(understood[0], /varicocele/)
  assert.equal(understood[1], 'Epidídimo engrosado y muy sensible, en la cola.')
  assert.match(repairTalk(['Duele en la cabeza, no en la cola.']).lines[0], /cabeza, no en la cola/)
  const { fields } = finish(
    [
      { id: 'anamnesis', prefix: 'Examen físico: ', answer: 'Epidídimo engrosado y muy sensible en la cola' },
      { id: 'tratamiento', answer: 'Epidídimo engrosado y muy sensible, en la cola' },
      { id: 'enfermedades', answer: 'Hermano operado de varicocele' },
      { id: 'familiares', answer: 'Hermano: varicocele\nHermano operado de varicocele' },
    ],
    lines,
  )
  assert.equal(textOf(fields, 'tratamiento'), '')
  assert.equal(fields.familiares.text, 'Hermano: operado de varicocele')
})

test('una pregunta mal oída no se vuelve una negación', () => {
  const lines = ['Fiebre, no seas...', 'Anoche tuve 30 y 8 y medio.']
  const fields = fill({ anamnesis: 'Tuvo 38,5 anoche' }, lines)
  assert.doesNotMatch(fields.anamnesis.text, /niega fiebre/i)
  assert.match(fields.anamnesis.text, /38,5/)
})

test('la alergia de un familiar no es del paciente, y su enfermedad no es del familiar', () => {
  const lines = [
    '¿Tienes alguna enfermedad?',
    'Hipertensión, desde el 2015. Mi abuela tiene glaucoma.',
    '¿Eres alérgico a algo?',
    'A la dipirona. Mi mamá es alérgica a la aspirina, pero yo no.',
  ]
  for (const alergias of ['Dipirona', 'Dipirona\nAspirina']) {
    const fields = fill({ enfermedades: 'Hipertensión desde el 2015', alergias }, lines)
    assert.equal(fields.alergias.text, 'Dipirona')
    assert.match(fields.enfermedades.text, /Hipertensión/)
  }
  const own = fill({}, ['Mi papá es alérgico al látex y yo soy alérgica a la penicilina.'])
  assert.match(own.alergias.text, /penicilina/i)
})

test('el médico suspende o mantiene un remedio sin que le pregunten', () => {
  const cases = [
    ['La aspirina suspéndala hasta el control.', 'Suspender aspirina hasta el control'],
    ['Suspenda el naproxeno.', 'Suspender naproxeno'],
    ['La losartán sigue igual.', 'Seguir con losartán'],
    ['La metformina no la suspenda.', 'No suspender metformina'],
  ]
  for (const [line, expected] of cases)
    assert.equal(textOf(fill({ indicaciones: '' }, [line]), 'indicaciones'), `${expected}.`)
  const both = fill({}, ['La aspirina suspéndala hasta el control. La losartán sigue igual.'])
  assert.match(both.indicaciones.text, /Suspender aspirina hasta el control/)
  assert.match(both.indicaciones.text, /Seguir con losartán/)
  const past = fill({}, ['Yo tomaba enalapril, pero me lo suspendieron.', 'La aspirina la dejé en marzo.'])
  assert.doesNotMatch(textOf(past, 'indicaciones'), /suspender|seguir/i)
})

test('una enfermedad que se niega al final no se anota, y el día corregido es el último', () => {
  const lines = ['¿Qué enfermedades tiene?', 'Artrosis y asma. Diabetes no tengo.']
  const { enfermedades } = fill({ enfermedades: 'Artrosis\nAsma' }, lines)
  assert.doesNotMatch(enfermedades.text, /diabetes/i)
  assert.equal(
    repairTalk(['Me duele desde el martes, no, desde el jueves.']).lines[0],
    'Me duele desde el jueves.',
  )
})

test('dos indicaciones distintas no se tapan entre sí', () => {
  const lines = ['No te metas a la piscina por dos semanas.', 'Te quiero ver en dos semanas.']
  const answer = 'No te metas a la piscina por dos semanas\nTe veo en dos semanas'
  assert.match(fill({ indicaciones: answer }, lines).indicaciones.text, /piscina/)
})

test('el ruido no se escribe como si alguien hablara', () => {
  for (const text of ['Yeah.', 'Mm-hmm.', 'Mm-hmm. Yeah.']) assert.ok(isNoise(text), text)
  for (const text of ['Sí.', 'No.', 'Mmm, sí.', '']) assert.ok(!isNoise(text), text)
})
