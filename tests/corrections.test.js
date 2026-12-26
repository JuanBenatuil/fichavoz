import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  applyChanges,
  checkChanges,
  itemsOf,
  readDictation,
  understand,
} from '../extension/ai/corrections.js'

const FICHA = {
  motivo: 'Dolor al orinar hace cinco días.',
  anamnesis:
    'Hace cinco días. Sin fiebre.\n\nExamen físico: Próstata aumentada.\n\nPlan: Urocultivo. Ciprofloxacino de 500, 1 cada 12 horas por 7 días. Control en 2 semanas.',
  examenes: 'Urocultivo.',
  tratamiento: 'Ciprofloxacino de 500, 1 cada 12 horas por 7 días.',
  indicaciones: 'Tomar agua. Control en 2 semanas.',
  alergias: 'Penicilina, ronchas',
  enfermedades: 'Hipertensión\nDiabetes\nOperación: Hernia en 2016',
}
/** Lo que queda en la ficha con lo dictado y lo que respondió la IA. */
function correct(said, answer, texts = FICHA) {
  const result = checkChanges(answer, texts, readDictation([said].flat()))
  return { ...result, texts: applyChanges(texts, result.changes) }
}

test('encuentra cada dato, con decimales y rótulos', () => {
  const items = itemsOf({ ...FICHA, tratamiento: 'Tamsulosina de 0,4 mg. Reposo.' })
  assert.deepEqual(
    items.filter(({ id }) => id === 'tratamiento').map(({ text }) => text),
    ['Tamsulosina de 0,4 mg', 'Reposo'],
  )
  assert.equal(items.find(({ text }) => text === 'Hernia en 2016').prefix, 'Operación: ')
  assert.ok(!items.some(({ prefix }) => prefix === 'Plan: '))
})

test('cambia solo el dato corregido, y el plan lo sigue', () => {
  const { texts, asks } = correct(
    'el ciprofloxacino es por 10 días',
    'cambiar | Tratamiento | Ciprofloxacino de 500, 1 cada 12 horas por 7 días | 10 días',
  )
  assert.equal(texts.tratamiento, 'Ciprofloxacino de 500, 1 cada 12 horas por 10 días.')
  assert.match(texts.anamnesis, /Plan: Urocultivo\. .*por 10 días\. Control en 2 semanas\.$/)
  assert.match(texts.anamnesis, /^Hace cinco días\. Sin fiebre\.\n\nExamen físico: Próstata aumentada\.\n\n/)
  assert.deepEqual(asks, [])
})

test('un plan que el médico cambió a mano no se rehace', () => {
  const texts = { ...FICHA, anamnesis: 'Hace cinco días.\n\nPlan: operar.' }
  const result = correct('saca el urocultivo', 'borrar | Exámenes pedidos | Urocultivo', texts)
  assert.equal(result.texts.examenes, '')
  assert.equal(result.texts.anamnesis, texts.anamnesis)
})

test('no agrega como alergia lo que se dijo que no tiene', () => {
  const { texts } = correct('no es alérgico a la penicilina', 'agregar | Alergias | Penicilina')
  assert.equal(texts.alergias, '')
  const forgot = correct('no anotaste la alergia al látex', 'agregar | Alergias | Látex')
  assert.equal(forgot.texts.alergias, 'Penicilina, ronchas\nLátex')
  const other = correct(
    'no es alérgico a la penicilina, es a la aspirina',
    'cambiar | Alergias | Penicilina, ronchas | Aspirina, ronchas',
  )
  assert.equal(other.texts.alergias, 'Aspirina, ronchas')
})

test('pregunta por un remedio, una cifra o una alergia que no se dictó', () => {
  for (const [said, answer] of [
    ['agrega que ronca', 'agregar | Alergias | Aspirina'],
    ['cambia la dosis', 'cambiar | Tratamiento | Ciprofloxacino de 500, 1 cada 12 horas por 7 días | Ciprofloxacino de 750, 1 cada 12 horas por 7 días'], // prettier-ignore
  ]) {
    const { changes, asks } = correct(said, answer)
    assert.deepEqual(changes, [])
    assert.equal(asks.length, 1)
  }
})

test('lo de un familiar cambia de lista', () => {
  const { texts } = correct(
    'la hipertensión es del papá',
    'cambiar | Enfermedades | Hipertensión | Hipertensión del papá',
  )
  assert.equal(texts.enfermedades, 'Diabetes\nOperación: Hernia en 2016')
  assert.equal(texts.familiares, 'Papá: Hipertensión')
})

test('corregir hace cuánto en el motivo lo corrige también en la anamnesis', () => {
  const { texts, changes } = correct(
    'son cinco semanas no cinco días',
    'cambiar | Motivo | Dolor al orinar hace cinco días | Dolor al orinar hace cinco semanas',
  )
  assert.match(texts.anamnesis, /^Hace cinco semanas\. Sin fiebre/)
  assert.equal(changes.length, 2)
})

test('agrega al examen físico y a las operaciones en su lugar', () => {
  const { texts } = correct(
    'al examen el abdomen está blando y lo operaron de la vesícula',
    'agregar | Examen físico | Abdomen blando\nagregar | Familiares | Operación de la vesícula',
  )
  assert.match(texts.anamnesis, /Examen físico: Próstata aumentada\. Abdomen blando\.\n\nPlan:/)
  assert.match(texts.enfermedades, /\nOperación: Vesícula$/)
})

test('avisa lo que se dictó y no terminó en ningún cambio', () => {
  const { ignored } = correct('agrega que ronca. y pídele una audiometría', 'agregar | Anamnesis | Ronca')
  assert.deepEqual(ignored, ['y pídele una audiometría'])
  assert.deepEqual(correct('quedó todo bien gracias', 'nada').ignored, [])
})

test('deshacer un cambio deja la ficha como estaba', () => {
  const change = { kind: 'remove', id: 'enfermedades', prefix: 'Operación: ', from: 'Hernia en 2016', to: '' }
  const without = applyChanges(FICHA, [change])
  assert.equal(without.enfermedades, 'Hipertensión\nDiabetes')
  const back = applyChanges(without, [{ ...change, kind: 'add', from: '', to: change.from }])
  assert.deepEqual(back, FICHA)
})

test('"saca el urocultivo" lo borra aunque la IA lo agregue o no diga nada', () => {
  for (const answer of ['agregar | Exámenes pedidos | Urocultivo', 'nada'])
    assert.equal(correct('saca el urocultivo', answer).texts.examenes, '')
})

test('el alcohol va en la anamnesis, no en los remedios', () => {
  const { texts } = correct('toma alcohol los fines de semana', 'agregar | Medicamentos que toma | Alcohol los fines de semana') // prettier-ignore
  assert.equal(texts.medicamentos, undefined)
  assert.match(texts.anamnesis, /^Hace cinco días\. Sin fiebre\. Alcohol los fines de semana\./)
})

test('no agrega un familiar que nadie nombró, ni datos del ejemplo de la IA', () => {
  const { texts } = correct(
    'lo operaron de las amígdalas y es alérgico al látex',
    'agregar | Familiares | Papá: operado de las amígdalas\ncambiar | Alergias | Mariscos | Látex, se hincha',
  )
  assert.equal(texts.familiares, undefined)
  assert.match(texts.enfermedades, /\nOperación: Amígdalas$/)
  assert.equal(texts.alergias, 'Penicilina, ronchas\nLátex')
})

test('"no, ponle" cambia un remedio por otro', () => {
  const { texts } = correct(
    'ciprofloxacino no ponle mejor cefixima de 400 una al día por 7 días',
    'cambiar | Tratamiento | Ciprofloxacino de 500, 1 cada 12 horas por 7 días | Cefixima de 400, 1 al día por 7 días',
  )
  assert.equal(texts.tratamiento, 'Cefixima de 400, 1 al día por 7 días.')
})

test('volver a contar un dato con algo distinto lo reemplaza', () => {
  const { texts } = correct(
    'la próstata está aumentada y tiene un nódulo',
    'agregar | Examen físico | Próstata aumentada con un nódulo',
  )
  assert.match(texts.anamnesis, /Examen físico: Próstata aumentada con un nódulo\.\n/)
})

test('entiende cuando la IA borra diciendo de quién era, o que un remedio se tolera', () => {
  const moved = correct('la hipertensión es del papá', 'borrar | Enfermedades | Hipertensión | Papá')
  assert.equal(moved.texts.familiares, 'Papá: Hipertensión')
  assert.equal(moved.texts.enfermedades, 'Diabetes\nOperación: Hernia en 2016')
  const tolerated = correct(
    'la penicilina la tolera bien',
    'cambiar | Alergias | Penicilina, ronchas | Penicilina, tolera bien',
  )
  assert.equal(tolerated.texts.alergias, '')
})

test('una alergia va a la lista de alergias aunque la IA la ponga en otra parte', () => {
  const { texts } = correct('te faltó poner que es alérgico al látex', 'agregar | Anamnesis | Látex')
  assert.equal(texts.alergias, 'Penicilina, ronchas\nLátex')
  assert.equal(texts.anamnesis, FICHA.anamnesis)
  const reworded = correct('es alérgico al látex', 'agregar | Anamnesis | Sensibilidad al látex')
  assert.equal(reworded.texts.alergias, 'Penicilina, ronchas\nSensibilidad al látex')
})

test('un hábito que la IA se salta se avisa, aunque sea una sola palabra', () => {
  const { ignored } = correct(
    'es deportista y el control es en un mes',
    'cambiar | Indicaciones | Control en 2 semanas | Control en un mes',
  )
  assert.equal(ignored.length, 1)
})

test('lo que la IA se saltó se le pregunta de nuevo', async () => {
  const answers = [
    'cambiar | Indicaciones | Control en 2 semanas | Control en un mes',
    'borrar | Medicamentos que toma | Diabetes | nada',
  ]
  const lesson = { clone: async () => ({ prompt: async () => answers.shift(), destroy() {} }) }
  const { texts, ignored } = await understand(lesson, FICHA, [
    'no es diabético eso está mal sácalo',
    'y el control es en un mes no en dos semanas',
  ])
  assert.equal(texts.enfermedades, 'Hipertensión\nOperación: Hernia en 2016')
  assert.equal(texts.indicaciones, 'Tomar agua. Control en un mes.')
  assert.deepEqual(ignored, [])
})

test('al preguntar de nuevo cambia solo el dato que lo saltado nombra', async () => {
  const retry = async (second) => {
    const answers = ['cambiar | Indicaciones | Control en 2 semanas | Control en un mes', second]
    const lesson = { clone: async () => ({ prompt: async () => answers.shift(), destroy() {} }) }
    return understand(lesson, { ...FICHA, anamnesis: 'Fuma 5 cigarros al día.' }, [
      'el control es en un mes',
      'fuma 10 cigarros no cinco',
    ])
  }
  const right = await retry('cambiar | Anamnesis | Fuma 5 cigarros al día | Fuma 10 cigarros al día')
  assert.equal(right.texts.anamnesis, 'Fuma 10 cigarros al día.')
  const wrong = await retry('cambiar | Indicaciones | Tomar agua | Fuma 10 cigarros')
  assert.equal(wrong.texts.indicaciones, 'Tomar agua. Control en un mes.')
})

test('en una consulta que escribió el médico no se agrega un plan que no pidió', () => {
  const add = [{ kind: 'add', id: 'examenes', prefix: '', from: '', to: 'Hemograma' }]
  const texts = { anamnesis: 'Tos.' }
  assert.equal(applyChanges(texts, add, { addsPlan: false }).anamnesis, 'Tos.')
  assert.match(applyChanges(texts, add).anamnesis, /Plan: Hemograma/)
})

test('de una línea con varios datos cambia o borra solo el que se nombra', () => {
  const line = 'EX FISICO: abdomen blando, próstata grado II lisa'
  const texts = {
    anamnesis: `Hematuria hace 3 días, sin coágulos. Fumador.\n${line}`,
    indicaciones: 'Toma harta agua.',
    medicamentos: 'ASPIRINA 100',
  }
  const run = (said, answer) => {
    const { changes, asks } = checkChanges(answer, texts, readDictation([said]))
    return { texts: applyChanges(texts, changes, { addsPlan: false }), asks }
  }
  assert.equal(
    run('la próstata es grado tres', 'cambiar | Anamnesis | próstata grado II lisa | próstata grado 3 lisa')
      .texts.anamnesis,
    'Hematuria hace 3 días, sin coágulos. Fumador.\nEX FISICO: abdomen blando, próstata grado 3 lisa',
  )
  assert.equal(
    run('saca lo de los coágulos', 'borrar | Anamnesis | sin coágulos').texts.anamnesis,
    `Hematuria hace 3 días. Fumador.\n${line}`,
  )
  // La IA se comió el resto de la línea.
  const lost = run('la próstata es grado tres', `cambiar | Anamnesis | ${line} | Próstata grado 3`)
  assert.equal(lost.texts.anamnesis, texts.anamnesis)
  assert.equal(lost.asks.length, 1)
  // "Toma" no nombra "Toma harta agua".
  const { texts: kept } = run(
    'ya no toma aspirina sácala',
    'borrar | Medicamentos | ASPIRINA 100\nborrar | Indicaciones | Toma harta agua',
  )
  assert.equal(kept.indicaciones, texts.indicaciones)
  assert.equal(kept.medicamentos, '')
})

test('lo que ya no toma, o "sácala", se borra entero aunque la IA solo le quite la dosis', () => {
  const texts = { medicamentos: 'LOSARTÁN: 50 mg\nASPIRINA 100' }
  for (const said of ['ya no toma aspirina', 'la aspirina sácala', 'ya no toma aspirina sácala'])
    for (const answer of [
      'cambiar | Medicamentos que toma | ASPIRINA 100 | ASPIRINA',
      'cambiar | Medicamentos que toma | ASPIRINA 100 | Aspirina 100 suspendida',
      'nada',
    ]) {
      const { changes } = checkChanges(answer, texts, readDictation([said]))
      assert.equal(applyChanges(texts, changes).medicamentos, 'LOSARTÁN: 50 mg')
    }
  const dose = checkChanges(
    'cambiar | Medicamentos que toma | ASPIRINA 100 | Aspirina 200',
    texts,
    readDictation(['ya no toma aspirina de 100 toma de 200']),
  )
  assert.match(applyChanges(texts, dose.changes).medicamentos, /Aspirina 200/)
})

test('el nombre de la sección nunca queda pegado al dato', () => {
  const said = 'ponle que su papá tuvo cáncer de próstata'
  for (const part of ['Familiares', 'Antecedentes familiares', 'Antecedente familiar']) {
    const { texts } = correct(
      said,
      `agregar | ${part} | Antecedentes familiares: Papá tuvo cáncer de próstata`,
    )
    assert.equal(texts.familiares, 'Papá tuvo cáncer de próstata', part)
    assert.equal(texts.enfermedades, FICHA.enfermedades, part)
  }
})

test('si el médico nombra la sección, el dato va a esa sección', () => {
  const said = 'ponle en antecedente familiar que tiene perro fallecido'
  for (const part of ['Familiares', 'Enfermedades', 'Antecedente familiar', 'Anamnesis']) {
    const { texts } = correct(said, `agregar | ${part} | Perro fallecido`)
    assert.equal(texts.familiares, 'Perro fallecido', part)
    assert.equal(texts.enfermedades, FICHA.enfermedades, part)
    assert.equal(texts.anamnesis, FICHA.anamnesis, part)
  }
})

test('vale para las otras secciones que se nombran', () => {
  const cases = [
    ['agrega en alergias látex', 'Enfermedades', 'Látex', 'alergias'],
    ['anota en antecedentes mórbidos asma', 'Anamnesis', 'Asma', 'enfermedades'],
    ['en medicamentos agrega losartán', 'Tratamiento', 'Losartán', 'medicamentos'],
    ['pon en indicaciones reposo relativo', 'Anamnesis', 'Reposo relativo', 'indicaciones'],
  ]
  for (const [said, part, data, id] of cases) {
    const { changes } = correct(said, `agregar | ${part} | ${data}`)
    assert.deepEqual(
      changes.map((change) => [change.id, change.to]),
      [[id, data]],
      said,
    )
  }
})

test('lo de una sección que no se llena se pregunta, y lo de al lado no se arrastra', () => {
  const work = correct(
    'en antecedentes laborales pon que es minero',
    'agregar | Antecedentes laborales | Es minero',
  )
  assert.deepEqual(work.changes, [])
  assert.match(work.asks[0].reason, /anotas tú/)

  const both = correct(
    'agrega en alergias látex y que tome harta agua',
    'agregar | Alergias | Látex\nagregar | Indicaciones | Tomar harta agua',
  )
  assert.deepEqual(
    both.changes.map(({ id }) => id),
    ['alergias', 'indicaciones'],
  )
})
