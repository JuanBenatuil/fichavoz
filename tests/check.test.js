import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkAnswers } from '../extension/ai/check.js'
import { finish } from '../extension/ai/organizer.js'
import { formalize, translateSlang } from '../extension/ai/lay.js'
import { repairTalk } from '../extension/ai/repair.js'
import { fixHearing, sameWord } from '../extension/ai/words.js'
import { CONSULTAS } from './consultas.js'

const talk = (id) => CONSULTAS.find((consulta) => consulta.id === id).lines
const check = (id, answer, lines) => checkAnswers([{ id, answer }], lines).fields[id]
const doubts = (field) => field.doubts.map((doubt) => doubt.text)
const accepts = (id, text, lines) => assert.deepEqual(doubts(check(id, text, lines)), [], text)
const rejects = (id, text, lines) => assert.deepEqual(doubts(check(id, text, lines)), [text])

const drops = (id, text, lines) => {
  const field = check(id, text, lines)
  assert.deepEqual([field.text, field.doubts], ['', []], text)
}

test('escribe lo que se dijo, con puntos, y guarda de qué frase salió', () => {
  const field = check(
    'anamnesis',
    'nariz tapada hace dos semanas\n- fiebre un día, 38 y medio',
    talk('sinusitis'),
  )
  assert.equal(field.text, 'Nariz tapada hace dos semanas. Fiebre un día, 38,5.')
  assert.deepEqual(field.sources, [1, 2, 3])
  assert.deepEqual(field.doubts, [])
})

test('corrige términos mal oídos sin tocar palabras parecidas que existen', () => {
  assert.equal(fixHearing('vamos a pedir una nasofiroscopia'), 'vamos a pedir una nasofibroscopía')
  assert.equal(fixHearing('una naso fibroscopia'), 'una nasofibroscopía')
  assert.equal(fixHearing('agua lavéo en dos semanas'), 'agua la veo en dos semanas')
  for (const line of [
    'es alérgica o tiene alergias',
    'soy diabética',
    'prednisona',
    'el nódulo',
    'operaciones',
  ])
    assert.equal(fixHearing(line), line)
})

test('acepta sinónimos, otras terminaciones y palabras mal oídas', () => {
  for (const text of ['Dolor facial al agacharse', 'Congestión nasal'])
    accepts('motivo', text, talk('sinusitis'))
  accepts('familiares', 'Madre: diabetes', talk('sinusitis'))
  accepts('enfermedades', 'Hipertensión', talk('sinusitis'))
  const lines = talk('ronquera-oida')
  accepts('motivo', 'Disfonía hace dos meses', lines)
  for (const text of ['Dos meses de ronquera', 'Dejó de fumar hace cinco años', 'Ex fumadora', 'No fuma'])
    accepts('anamnesis', text, lines)
  accepts('examenes', 'Nasofiroscopia', lines)
  accepts('familiares', 'Papá: cáncer de laringe', lines)
  assert.equal(check('familiares', 'Papá: laringe', lines).text, 'Papá: cáncer de laringe')
  for (const text of ['Reposo vocal', 'Control en dos semanas', 'Tomar harta agua'])
    accepts('indicaciones', text, lines)
})

test('no confunde remedios parecidos ni números', () => {
  assert.ok(!sameWord('prednisona', 'prednisolona'))
  assert.ok(!sameWord('500', '50'))
  assert.ok(!sameWord('hipotiroidismo', 'hipertiroidismo'))
})

test('no escribe una negación que nadie dijo', () => {
  rejects('anamnesis', 'Niega alergia a medicamentos', talk('sinusitis'))
  rejects('anamnesis', 'Niega fiebre', talk('ronquidos'))
  rejects('anamnesis', 'Sin fiebre', talk('sinusitis'))
  rejects('alergias', 'No tiene alergias', talk('ronquera-oida'))
})

test('sí escribe una negación con respaldo', () => {
  accepts('anamnesis', 'Sin dolor al tragar', talk('disfonia'))
  accepts('anamnesis', 'No ha bajado de peso', talk('disfonia'))
})

test('lo que el paciente niega va en la anamnesis y no en la lista', () => {
  const { fields } = checkAnswers(
    [
      { id: 'anamnesis', answer: 'Resfriado hace cinco días' },
      { id: 'anamnesis', prefix: 'Examen físico: ', answer: 'Tímpano izquierdo rojo' },
      { id: 'alergias', answer: 'No tiene alergias' },
    ],
    talk('otitis-nino'),
  )
  assert.equal(
    fields.anamnesis.text,
    'Resfriado hace cinco días. No tiene alergias.\n\nExamen físico: Tímpano izquierdo rojo.',
  )
  assert.equal(fields.alergias.text, '')
  assert.deepEqual(fields.alergias.doubts, [])
})

test('no afirma algo que se contestó que no, ni aconseja lo que había que evitar', () => {
  rejects('anamnesis', 'Bajado de peso', talk('disfonia'))
  rejects('indicaciones', 'Tomar aspirina', talk('epistaxis'))
  accepts('indicaciones', 'Dejar de fumar', talk('disfonia'))
})

test('no escribe remedios, dosis, alergias ni diagnósticos inventados', () => {
  const lines = talk('ronquidos')
  // Nadie la nombró, ni parecido: no se escribe ni se pregunta.
  drops('tratamiento', 'Budesonida en la noche', lines)
  rejects('tratamiento', 'Mometasona 3 puff', lines)
  rejects('alergias', 'Penicilina', lines)
  rejects('enfermedades', 'Vesícula por laparotomía', lines)
  rejects('anamnesis', 'Ronca por sinusitis', lines)
  rejects('anamnesis', 'Ronca hace 5 años', lines)
})

test('de una lista a medias inventada, salva lo que sí se dijo', () => {
  const field = check('alergias', 'Dipirona, los gatos', talk('ronquidos'))
  assert.equal(field.text, 'Los gatos')
  assert.deepEqual(doubts(field), ['Dipirona'])
})

test('no mezcla exámenes con tratamiento, y no molesta si quedó en el campo correcto', () => {
  rejects('examenes', 'Lavados nasales', talk('sinusitis'))
  rejects('tratamiento', 'Polisomnografía', talk('ronquidos'))
  const { fields } = checkAnswers(
    [
      { id: 'examenes', answer: 'Lavados nasales' },
      { id: 'tratamiento', answer: 'Lavados nasales' },
    ],
    talk('sinusitis'),
  )
  assert.deepEqual(fields.examenes.doubts, [])
})

test('"nada" deja el campo vacío, pero avisa si se habló de alergias', () => {
  assert.deepEqual(check('hipotesis', 'Nada.', talk('sinusitis')), { text: '', sources: [], doubts: [] })
  assert.deepEqual(check('alergias', 'nada', talk('ronquidos')).doubts[0].sources, [8, 9])
  assert.deepEqual(check('alergias', 'nada', talk('control')).doubts, [])
})

test('marca las frases que no se usaron, y no muestra las dudas de la segunda vuelta', () => {
  const { fields, unused } = checkAnswers(
    [
      { id: 'anamnesis', answer: 'Hace un año' },
      { id: 'anamnesis', prefix: 'Examen físico: ', answer: 'Amígdalas grandes grado 3' },
      { id: 'anamnesis', answer: 'fumó hasta el 2010', extra: true },
      { id: 'enfermedades', answer: 'diabetes', extra: true },
    ],
    talk('ronquidos'),
  )
  assert.equal(
    fields.anamnesis.text,
    'Hace un año. Fumó hasta el 2010.\n\nExamen físico: Amígdalas grandes grado 3.',
  )
  assert.deepEqual(fields.enfermedades.doubts, [])
  assert.ok(unused.includes(9) && !unused.includes(16))
})

test('no pone como propio lo de un familiar, una alergia o un remedio que dejó', () => {
  const lines = talk('ronquidos')
  rejects('enfermedades', 'Padre murió de un infarto', lines)
  rejects('enfermedades', 'Alergia a los gatos', lines)
  rejects('medicamentos', 'Omeprazol', lines)
  accepts('medicamentos', 'Losartán de 50', talk('sinusitis'))
})

test('si el médico se corrige al hablar, vale lo último', () => {
  assert.equal(fixHearing('una al día por siete no por diez días'), 'una al día por 10 días')
  assert.equal(fixHearing('3 gotas no perdón 4 gotas'), '4 gotas')
  assert.equal(fixHearing('tuve 38 no dos días'), 'tuve 38 no dos días')
})

test('rescata remedios, operaciones, tabaco, familiares y el control que la IA se saltó', () => {
  const texts = (id, answers = []) => {
    const { fields } = finish(answers, talk(id))
    return Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.text]))
  }
  const long = texts('larga')
  assert.equal(long.medicamentos, 'Losartán de 50 en la mañana\nAtorvastatina de 20 en la noche')
  assert.equal(long.familiares, 'Mamá: asmática\nHermano: pólipos en la nariz')
  assert.match(long.tratamiento, /Levofloxacino de 500 una al día por 10 días\./)
  assert.match(long.indicaciones, /^Si le da fiebre alta .* urgencia\. Control en tres semanas\.$/)
  assert.equal(long.alergias, 'Amoxicilina')
  const heard = texts('ronquera-oida')
  assert.equal(
    heard.anamnesis,
    'Dejó de fumar hace cinco años.\n\nPlan: Nasofibroscopía. Control en dos semanas.',
  )
  assert.equal(texts('disfonia').enfermedades, 'Dos cesáreas')
  // Lo que la IA ya puso no se repite, solo se le agrega cuándo se toma.
  const known = [{ id: 'medicamentos', answer: 'Losartán de 50\nAtorvastatina de 20' }]
  assert.equal(texts('larga', known).medicamentos, long.medicamentos)
})

test('descarta lo que la IA dice sobre la transcripción', () => {
  const field = check('medicamentos', 'Esta información no se encontró en la transcripción.', talk('larga'))
  assert.equal(field.text, '')
  assert.deepEqual(field.doubts, [])
})

test('lo que se recetó hoy va en Tratamiento aunque la IA lo ponga entre los remedios de siempre', () => {
  const { fields } = checkAnswers(
    [{ id: 'medicamentos', answer: 'Omeprazol de 20 en ayunas por un mes' }],
    talk('disfonia'),
  )
  assert.equal(fields.medicamentos.text, '')
  assert.equal(fields.tratamiento.text, 'Omeprazol de 20 en ayunas por un mes.')
})

test('si negó alergias y después nombró una, avisa', () => {
  const field = check('alergias', 'Ninguna que yo sepa', talk('ronquidos'))
  assert.deepEqual(
    field.doubts.map(({ reason }) => reason),
    ['Se habló de alergias y no quedó nada anotado'],
  )
})

test('no escribe un hallazgo del examen que nadie nombró', () => {
  const lines = talk('epistaxis')
  const exam = (answer) =>
    checkAnswers([{ id: 'anamnesis', prefix: 'Examen físico: ', answer }], lines).fields.anamnesis
  assert.equal(exam('Vasoconstricción en tabique derecho').text, '')
  assert.match(exam('Vasito sangrando en el tabique derecho').text, /Vasito/)
})

test('lo que se inventó entero ni siquiera se ofrece, salvo remedios y alergias', () => {
  for (const [id, text] of [
    ['hipotesis', 'Rinitis'],
    ['enfermedades', 'Hipertiroidismo'],
  ])
    assert.deepEqual(check(id, text, talk('mareo-oido')), { text: '', sources: [], doubts: [] })
})

test('un remedio mal oído queda en duda con el nombre probable y su condición', () => {
  const lines = talk('mareo-oido')
  for (const heard of [
    'Hidrianato de 50, uno cada ocho horas',
    'Dimenhidrinato de 50, uno cada ocho horas',
  ]) {
    const field = check('tratamiento', heard, lines)
    assert.equal(field.text, '')
    assert.deepEqual(doubts(field), ['Dimenhidrinato de 50, uno cada ocho horas (si vomita mucho)'])
  }
  rejects('tratamiento', 'Zutrazol de 20 cada 8 horas', ['le dejo zutrazol de 20 cada 8 horas'])
  accepts('tratamiento', 'Lavados con suero 3 veces al día', ['lavados con suero 3 veces al día'])
})

test('la conversación real del guion largo queda casi completa incluso sin la IA', () => {
  const { fields } = finish([], talk('mareo-oido'))
  const { anamnesis, enfermedades, familiares, tratamiento, indicaciones } = fields
  for (const part of [/vuelta a la cama/, /vomité/, /segundos/, /pitido/, /Niega caídas/, /No fuma/])
    assert.match(anamnesis.text, part)
  assert.match(enfermedades.text, /Hipotiroidismo[^]*Vesícula del 2019|Vesícula del 2019[^]*Hipotiroidismo/)
  assert.equal(familiares.text, 'Hermana: Ménière')
  assert.equal(tratamiento.text, 'Maniobra de Epley.')
  assert.deepEqual(doubts(tratamiento), [
    'Dimenhidrinato de 50, uno cada ocho horas máximo tres días (si vomita mucho)',
  ])
  assert.match(indicaciones.text, /urgencia\. Control en dos semanas/)
})

test('ordena lo que la IA contesta desprolijo', () => {
  assert.equal(check('motivo', '', ['hola']).text, '')
  const heard = talk('mareo-oido')
  const texts = (id, answer, lines, prefix) => check(id, answer, lines, prefix).text
  assert.equal(texts('enfermedades', 'Tiroides\nHipotiroidismo\nMénière', heard), 'Hipotiroidismo')
  assert.equal(texts('familiares', 'Familiar: Ménière (hermana)', heard), 'Hermana: Ménière')
  assert.equal(texts('indicaciones', 'Si vomita mucho, tomar hidrihenato de 50', heard), '')
  assert.equal(texts('enfermedades', 'Hipertensión', heard), '')
  assert.equal(texts('alergias', 'Ibuprofeno\nPenicilina', heard), 'Ibuprofeno')
  assert.equal(texts('alergias', 'Los gatos', talk('ronquidos')), 'Los gatos')
  assert.equal(texts('indicaciones', 'La ver en dos semanas si se desmaya', heard), 'Control en dos semanas.')
  assert.equal(texts('anamnesis', 'Cuatro meses', talk('psa-elevado')), '')
  assert.equal(texts('tratamiento', 'Evite agacharse brusco', heard) ?? '', '')
  assert.equal(texts('anamnesis', 'Toma alcohol', talk('prostata')), '')
  assert.match(finish([], heard).fields.anamnesis?.text ?? '', /vomité/)
})

test('entiende consultas de urología', () => {
  const psa = finish([{ id: 'anamnesis', answer: 'Молести\nAspirina: no' }], talk('psa-elevado')).fields
  assert.equal(psa.hipotesis.text, 'Descartar cáncer de próstata.')
  assert.deepEqual(doubts(check('anamnesis', 'Ardor al orinar', talk('prostata'))), ['Ardor al orinar'])
  assert.match(
    psa.anamnesis.text,
    /Erecciones: “.+cuesta”[^]*Plan: Resonancia multiparamétrica\. Tadalafilo[^]*Control en tres semanas\.$/,
  )
  assert.deepEqual(doubts(check('anamnesis', 'Fiebre', talk('colico-renal'))), ['Fiebre'])
  const texts = (id) =>
    Object.fromEntries(Object.entries(finish([], talk(id)).fields).map(([key, field]) => [key, field.text]))
  const prostate = texts('prostata')
  assert.match(prostate.examenes, /antígeno[^]*orina[^]*ecografía/i)
  assert.equal(prostate.tratamiento, 'Tamsulosina de 0,4 una en la noche por tres meses.')
  assert.match(prostate.anamnesis, /Niega hematuria y disuria/)
  assert.match(prostate.familiares, /^Papá: cáncer de próstata/)
  const colic = texts('colico-renal')
  assert.equal(colic.familiares, 'Hermano: piedras')
  assert.match(colic.anamnesis, /desde anoche/i)
  assert.match(colic.tratamiento, /Ketorolaco[^]*Tamsulosina/)
  assert.equal(colic.enfermedades, 'Litotricia')
  assert.equal(fixHearing('un pielo tac y el pe ese a'), 'un pieloTAC y el PSA')
  accepts('anamnesis', 'Nicturia', talk('prostata'))
  accepts('examenes', 'PSA', talk('psa-elevado'))
})

test('cuando alguien se corrige, queda lo último, se diga como se diga', () => {
  const cases = [
    ['tomo losartán de 50 más bien de 100 en la mañana', 'tomo losartán de 100 en la mañana'],
    ['me operaron el 2015 en realidad fue el 2016', 'me operaron el 2016'],
    ['me duele el oído izquierdo me equivoqué el derecho', 'me duele el oído derecho'],
    ['mi mamá tuvo cáncer de mama no perdón mi abuela', 'mi abuela tuvo cáncer de mama'],
    ['me pusieron amoxicilina qué digo azitromicina', 'me pusieron azitromicina'],
    ['tome dos litros de agua al día mejor tres', 'tome tres litros de agua al día'],
    ['nos vemos en dos semanas no tres mejor un mes', 'nos vemos en un mes'],
    ['50 no 100 no 75 miligramos', '75 miligramos'],
    ['mi señora toma clonazepam pero yo ni loco', ''],
  ]
  for (const [said, meant] of cases) assert.equal(repairTalk([said]).lines[0], meant)
})

test('no toca lo que no es una corrección', () => {
  for (const line of [
    'tomo losartán no tomo enalapril',
    'a la penicilina no al ibuprofeno tampoco',
    'no tengo diabetes ni hipertensión',
    'mi papá es diabético y mi mamá hipertensa',
    'tiene fiebre no dolor sí',
    'la ecografía no mostró nada',
    'mi señora dice que ronco',
    'lo tuve en marzo o abril',
    'dos o tres veces',
    'cumplí 60 años no fumo',
    'hace dos meses no me duele',
  ])
    assert.equal(repairTalk([line]).lines[0], line)
})

test('no confunde vértigo posicional con postmiccional', () => {
  assert.equal(fixHearing('un vértigo posicional'), 'un vértigo posicional')
  assert.equal(fixHearing('residuo post-inccional'), 'residuo postmiccional')
})

test('junta el remedio que la voz partió, y si quedó lejos lo confirma el médico', () => {
  assert.equal(repairTalk(['tan solo osina de cero coma 4']).lines[0], 'tamsulosina de 0,4')
  const { fields } = finish([], talk('correcciones'))
  assert.match(doubts(fields.medicamentos).join(), /^Desloratadina de 5$/)
  assert.match(fields.tratamiento.text, /^Tamsulosina de 0,4/)
})

test('no deja una indicación con el sentido contrario', () => {
  rejects('indicaciones', 'Más líquido después de las 7', talk('correcciones'))
  rejects('indicaciones', 'Evitar tomar líquido después de las 7', talk('correcciones'))
  rejects('indicaciones', 'Darse líquido después de las 7', talk('correcciones'))
  accepts('indicaciones', 'Menos líquido después de las 7', talk('correcciones'))
})

test('sin la IA, las conversaciones con correcciones no dejan ningún error grave', () => {
  for (const id of ['correcciones', 'medicion', 'infeccion-urinaria', 'dolor-testicular']) {
    const { never } = CONSULTAS.find((consulta) => consulta.id === id)
    const { fields } = finish([], talk(id))
    for (const [name, wrong] of Object.entries(never))
      assert.doesNotMatch(fields[name]?.text ?? '', wrong, id)
  }
})

test('preguntar si es cáncer no lo hace una hipótesis', () => {
  const field = check('hipotesis', 'Hiperplasia prostática benigna; cáncer (posible)', talk('medicion'))
  assert.equal(field.text, 'Hiperplasia prostática benigna.')
  assert.equal(
    check('hipotesis', 'Hiperplasia prostática benigna o cáncer', talk('medicion')).text,
    'Hiperplasia prostática benigna.',
  )
  accepts('hipotesis', 'Descartar cáncer', ['la voy a mandar a biopsia para descartar un cáncer'])
})

test('agrega cuándo se toma un remedio si la IA lo dejó fuera', () => {
  const field = check('medicamentos', 'Losartán de 50\nMetformina de 850', talk('medicion'))
  assert.equal(field.text, 'Losartán de 50 en la mañana\nMetformina de 850')
})

test('lo que el médico recién diagnosticó va en Hipótesis, aunque la IA lo ponga entre las enfermedades', () => {
  const { fields } = finish(
    [{ id: 'enfermedades', answer: 'Hipertenso\nHiperplasia prostática benigna' }],
    talk('medicion'),
  )
  assert.equal(fields.hipotesis.text, 'Hiperplasia prostática benigna.')
  assert.doesNotMatch(fields.enfermedades.text, /hiperplasia/i)
})

test('no anota ardor si contestó "arder no" en la misma frase', () => {
  assert.equal(check('anamnesis', 'Ardor', talk('correcciones')).text, '')
})

test('el diagnóstico queda aunque en la misma frase se descarte otra cosa', () => {
  accepts('hipotesis', 'Hiperplasia prostática benigna', talk('correcciones'))
})

test('completa un examen que la IA dejó a medias', () => {
  const { fields } = finish([{ id: 'examenes', answer: 'Antígeno\nUrocultivo' }], talk('medicion'))
  assert.match(fields.examenes.text, /^Creatinina|Antígeno total y libre/)
  assert.match(fields.examenes.text, /Orina completa con urocultivo/)
  assert.doesNotMatch(fields.examenes.text, /Antígeno\.|(^|\. )Urocultivo/)
})

test('los remedios de siempre no se repiten en Tratamiento', () => {
  const { fields } = finish(
    [
      { id: 'tratamiento', answer: 'Tamsulosina de 0,4 en la noche\nLosartán 50\nMetformina 850' },
      { id: 'medicamentos', answer: 'Losartán 50\nMetformina 850' },
    ],
    talk('medicion'),
  )
  assert.equal(fields.tratamiento.text, 'Tamsulosina de 0,4 en la noche.')
  assert.match(fields.medicamentos.text, /Losartán 50.*\nMetformina 850/)
})

test('limpia la lista de exámenes y de familiares como la escriba la IA', () => {
  const { fields } = checkAnswers(
    [
      {
        id: 'examenes',
        answer: 'Antígeno de próstata (noviembre), creatinina, orina completa con urocultivo, uroflujometría',
      },
      { id: 'familiares', answer: 'cáncer de próstata (papá)\nPapá: cáncer de próstata' },
    ],
    talk('medicion'),
  )
  assert.equal(
    fields.examenes.text,
    'Antígeno total y libre. Creatinina. Orina completa con urocultivo. Uroflujometría.',
  )
  assert.match(fields.familiares.text, /^papá: cáncer de próstata$/i)
})

test('con la voz de verdad, lo que se oyó llega a la ficha', () => {
  const { fields } = finish([], talk('medicion-voz'))
  const { must, never } = CONSULTAS.find(({ id }) => id === 'medicion-voz')
  for (const id of ['anamnesis', 'examenes', 'indicaciones', 'alergias', 'enfermedades', 'familiares'])
    assert.match(fields[id].text, must[id], id)
  for (const [id, wrong] of Object.entries(never)) assert.doesNotMatch(fields[id]?.text ?? '', wrong, id)
  assert.match(fields.tratamiento.text, /^Tamsulosina de 0,4,? en la noche por 30 días\.$/)
  assert.deepEqual(doubts(fields.medicamentos), ['Metformina de 850'])
})

test('un hallazgo suelto o un remedio que dijo no tomar quedan en duda', () => {
  const lines = talk('medicion-voz')
  const exam = checkAnswers([{ id: 'anamnesis', prefix: 'Examen físico: ', answer: 'Nódulos' }], lines)
  assert.equal(exam.fields.anamnesis.text, '')
  assert.deepEqual(doubts(exam.fields.anamnesis), ['Nódulos'])
  rejects('medicamentos', 'Clonazepam', lines)
  drops('tratamiento', 'Tramadol de 0,4 mg por 30 días', lines)
})

test('lo que contestó la IA con la voz de verdad queda completo y sin errores graves', () => {
  const lines = talk('medicion-voz')
  const { must, never } = CONSULTAS.find(({ id }) => id === 'medicion-voz')
  const { fields } = finish(
    [
      { id: 'motivo', answer: 'Mucha orina por la noche' },
      { id: 'anamnesis', answer: 'Levantando con mucha orina en la noche\nManeja un camión' },
      {
        id: 'anamnesis',
        prefix: 'Examen físico: ',
        answer: 'Abdomen blando\nPróstata de unos 40-50 gramos\nNódulos\nFlujo débil',
      },
      { id: 'hipotesis', answer: 'Hiperplasia prostática benigna' },
      { id: 'examenes', answer: 'Antígeno de próstata\nOrina completa con urococultivo\nCistoscopía' },
      { id: 'tratamiento', answer: 'Tramadol de 0,4 mg por 30 días\nTamsulosina de 0 4' },
      { id: 'enfermedades', answer: 'Hipertenso\nPrediabético\nOperación: Hernia inguinal (2016)' },
      { id: 'medicamentos', answer: 'Losartán 50 en la mañana\nDesloratadina de 5\nClonazepam' },
    ],
    lines,
  )
  assert.equal(fields.motivo.text, 'Nicturia.')
  for (const [id, right] of Object.entries(must)) assert.match(fields[id].text, right, id)
  for (const [id, wrong] of Object.entries(never)) assert.doesNotMatch(fields[id]?.text ?? '', wrong, id)
})

test('con puntuación: junta la condición con qué hacer, y no da por dicho lo que solo se preguntó', () => {
  const lines = [
    '¿Fiebre?',
    'Dolor.',
    '¿Enfermedades?',
    'Ninguna.',
    '¿Remedios?',
    'Mi papá sí, toma warfarina por una arritmia.',
    'Tomo poca agua.',
    'Le dejo levofloxacino de quinientos, uno al día por siete días.',
    'Si se le duerme la cara o no puede hablar.',
    'Vaya a urgencia.',
  ]
  const { fields } = finish(
    [
      { id: 'anamnesis', answer: 'Fiebre\nDolor' },
      { id: 'tratamiento', answer: 'DJ levofloxacino de quinientos, uno al día por siete días' },
      { id: 'indicaciones', answer: 'Vaya a urgencia\nTomar poca agua' },
      { id: 'medicamentos', answer: 'Warfarina por una arritmia' },
      { id: 'familiares', answer: 'Papá: arritmia' },
    ],
    lines,
  )
  assert.doesNotMatch(fields.anamnesis?.text ?? '', /^(Fiebre|Dolor)|\. (Fiebre|Dolor)/)
  assert.equal(fields.tratamiento.text, 'Levofloxacino de 500, uno al día por siete días.')
  assert.doesNotMatch(fields.indicaciones.text, /agua/)
  assert.doesNotMatch(fields.medicamentos?.text ?? '', /warfarina/i)
  assert.match(fields.familiares.text, /Papá: arritmia/)
  const { lines: understood } = repairTalk(lines)
  assert.equal(understood[9], 'Si se le duerme la cara o no puede hablar, vaya a urgencia.')
})

test('corrige exámenes y frases médicas mal oídas sin tocar las que se parecen', () => {
  const { lines } = repairTalk([
    'Le pido una ecografía renal y vesico porostática.',
    'Es un códico renal.',
    'No tengo diabetes ni hipertensión.',
    '¿Toma anticoagulantes?',
    'No, piscina no por dos semanas.',
  ])
  assert.deepEqual(lines, [
    'Le pido una ecografía renal y vesicoprostática.',
    'Es un cólico renal.',
    'No tengo diabetes ni hipertensión.',
    '¿Toma anticoagulantes?',
    'No, piscina no por dos semanas.',
  ])
})

test('un examen no se lleva la indicación que viene después', () => {
  const exams = (line, answer = 'nada') =>
    finish([{ id: 'examenes', answer }], ['Me arde al orinar.', line]).fields.examenes.text
  const visit = 'Tienes una cistitis, te voy a pedir urocultivo, toma harta agua y te veo en una semana.'
  for (const answer of ['nada', 'Urocultivo', 'Urocultivo toma harta agua', 'Urocultivo\nToma harta agua'])
    assert.equal(exams(visit, answer), 'Urocultivo.')
  assert.equal(exams('Le voy a pedir un hemograma evite el alcohol y vuelva en un mes'), 'Hemograma.')
  assert.equal(exams('Le pido una ecografía renal, ándate tranquilo a la casa.'), 'Ecografía renal.')
  assert.equal(
    exams('Le pido una ecografía renal, vesical y prostática, y un hemograma.'),
    'Ecografía renal vesicoprostática. Hemograma.',
  )
  assert.equal(exams('Tome un examen de orina y no haga fuerza.', 'Examen de orina'), 'Examen de orina.')
})

test('entiende lo que la voz o el paciente dicen torcido', () => {
  assert.equal(formalize('Azúcar desde joven'), 'Diabetes desde joven')
  assert.match(formalize('Tiene grasa en la sangre'), /dislipidemia/)
  assert.match(translateSlang('Me arde la pirula'), /el pene/)
  const [dose, stopped, order] = repairTalk([
    'Son 5 días. Pardon, or 7 días.',
    'El losartán ya me lo sacaron.',
    'Puje.',
  ]).lines
  assert.match(dose, /7 días/)
  assert.doesNotMatch(stopped, /losart/i)
  assert.equal(order, '')
})

test('de «a la penicilina no, pero al huevo sí» solo el huevo es alergia', () => {
  const lines = ['¿Alergias?', 'A la penicilina no, pero al huevo sí.']
  const { fields } = checkAnswers([{ id: 'alergias', answer: 'Penicilina no, pero al huevo sí' }], lines)
  assert.equal(fields.alergias.text, 'Huevo')
})
