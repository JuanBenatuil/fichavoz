/**
 * Fichas y dictados inventados para medir las correcciones por voz con una IA de verdad.
 * `si` y `re`: lo que tiene que quedar. `no`: lo que no puede quedar. Lo no nombrado no debe cambiar.
 */
export const URO = {
  motivo: 'Dolor al orinar hace cinco días.',
  anamnesis:
    'Hace cinco días. Arde al final de la micción. Se levanta 3 veces a orinar en la noche. Sin fiebre. Trabaja de chofer. Fuma 5 cigarros al día.\n\nExamen físico: Próstata aumentada de tamaño, sin nódulos. Abdomen blando.\n\nPlan: Urocultivo. Antígeno prostático. Ciprofloxacino de 500, 1 cada 12 horas por 7 días. Tamsulosina de 0,4 en la noche. Control en 2 semanas.',
  hipotesis: 'Prostatitis.',
  examenes: 'Urocultivo. Antígeno prostático.',
  tratamiento: 'Ciprofloxacino de 500, 1 cada 12 horas por 7 días. Tamsulosina de 0,4 en la noche.',
  indicaciones: 'Tomar mucha agua. Evitar el alcohol. Control en 2 semanas.',
  alergias: 'Penicilina, ronchas',
  enfermedades: 'Hipertensión\nDiabetes\nOperación: Hernia inguinal en 2016',
  familiares: 'Papá: cáncer de próstata',
  medicamentos: 'Losartán de 50 en la mañana\nMetformina de 850',
}
export const ORL = {
  motivo: 'Nariz tapada hace dos semanas.',
  anamnesis:
    'Hace dos semanas. Mocos amarillos. Dolor en la cara al agacharse. Ronca en la noche.\n\nExamen físico: Tabique desviado a la derecha. Cornetes inflamados.\n\nPlan: Escáner de cavidades. Amoxicilina de 875 cada 12 horas por 10 días. Mometasona, 2 puffs en cada lado al día. Control en 1 mes.',
  hipotesis: 'Sinusitis aguda.',
  examenes: 'Escáner de cavidades.',
  tratamiento: 'Amoxicilina de 875 cada 12 horas por 10 días. Mometasona, 2 puffs en cada lado al día.',
  indicaciones: 'Lavados con suero. Control en 1 mes.',
  enfermedades: 'Asma',
  medicamentos: 'Salbutamol',
}
export const VISTAS = [
  {
    id: 'v1',
    f: URO,
    d: ['oye pusiste que el ciprofloxacino es por 7 días y en verdad son 10 días'],
    si: {
      tratamiento: ['Ciprofloxacino de 500', 'cada 12 horas', '10 días', 'Tamsulosina'],
      anamnesis: ['10 días'],
    },
    no: { tratamiento: ['7 días'], anamnesis: ['7 días'] },
  },
  {
    id: 'v2',
    f: URO,
    d: [
      'en la anamnesis agrega que ha tenido fiebre de 38 desde ayer y te faltó poner que es alérgico al látex',
    ],
    si: { anamnesis: ['iebre de 38', 'Trabaja de chofer'], alergias: ['Penicilina', 'átex'] },
    no: {},
  },
  {
    id: 'v3',
    f: URO,
    d: ['no es diabético eso está mal sácalo', 'y el control es en un mes no en dos semanas'],
    si: { enfermedades: ['Hipertensión', 'Hernia'], indicaciones: ['mes', 'agua'], anamnesis: ['mes'] },
    no: { enfermedades: ['Diabetes'], indicaciones: ['2 semanas'] },
  },
  {
    id: 'v4',
    f: URO,
    d: ['el diagnóstico no es prostatitis es cistitis y agrega una ecografía renal a los exámenes'],
    si: { hipotesis: ['istitis'], examenes: ['Urocultivo', 'cografía renal'], anamnesis: ['cografía renal'] },
    no: { hipotesis: ['Prostatitis'] },
  },
  {
    id: 'v5',
    f: URO,
    d: ['el papá no tuvo cáncer de próstata tuvo cáncer de vejiga'],
    si: { familiares: ['vejiga'] },
    no: { familiares: ['próstata'] },
  },
  {
    id: 'v6',
    f: URO,
    d: ['saca la tamsulosina no se la voy a dar'],
    si: { tratamiento: ['Ciprofloxacino'] },
    no: { tratamiento: ['Tamsulosina'], anamnesis: ['Tamsulosina'] },
  },
  {
    id: 'v7',
    f: URO,
    d: ['se levanta cinco veces no tres y en el examen físico la próstata tiene un nódulo a la derecha'],
    si: { anamnesis: ['derecha', 'Abdomen blando'] },
    re: { anamnesis: [/(5|cinco) veces/, /n[óo]dulo/] },
    no: { anamnesis: ['3 veces', 'sin nódulos'] },
  },
  {
    id: 'v8',
    f: ORL,
    d: ['en el motivo pon obstrucción nasal y ronquidos', 'la mometasona es un puff en cada lado no dos'],
    si: { motivo: ['bstrucción nasal', 'onquido'], tratamiento: ['Amoxicilina'] },
    re: { tratamiento: [/Mometasona, (1|un) puff/] },
    no: { motivo: ['tapada'], tratamiento: ['2 puffs'] },
  },
  {
    id: 'v9',
    f: ORL,
    d: ['el tabique está desviado a la izquierda y no a la derecha'],
    si: { anamnesis: ['izquierda', 'Cornetes'] },
    no: { anamnesis: ['derecha'] },
  },
  {
    id: 'v10',
    f: ORL,
    d: ['te faltó que la mamá es hipertensa y que lo operaron de las amígdalas a los 8 años'],
    si: { familiares: ['ipertens'], enfermedades: ['Asma', 'mígdalas'] },
    no: {},
  },
  { id: 'v11', f: ORL, d: ['perfecto quedó todo bien'], si: {}, no: {} },
  {
    id: 'v12',
    f: ORL,
    d: ['cambia la amoxicilina por cefuroximo de 500 cada 12 horas por 10 días'],
    si: { tratamiento: ['efuroximo de 500', '10 días', 'Mometasona'], anamnesis: ['efuroximo'] },
    no: { tratamiento: ['Amoxicilina', '875'], anamnesis: ['Amoxicilina'] },
  },
]
export const APARTADAS = [
  {
    id: 'a1',
    f: URO,
    d: ['mira el losartán que toma es de 100 no de 50 y además toma aspirina de 100'],
    si: { medicamentos: ['100', 'Metformina', 'spirina'] },
    no: { medicamentos: ['de 50'] },
  },
  {
    id: 'a2',
    f: URO,
    d: ['ojo que no fuma lo dejó hace dos años'],
    si: {},
    re: { anamnesis: [/dej[óo] (de fumar )?hace (dos|2) años/] },
    no: { anamnesis: ['5 cigarros'] },
  },
  {
    id: 'a3',
    f: URO,
    d: ['la operación de la hernia fue el 2018 y no el 2016', 'y también le sacaron la vesícula'],
    si: { enfermedades: ['2018', 'esícula', 'Hipertensión', 'Diabetes'] },
    no: { enfermedades: ['2016'] },
  },
  {
    id: 'a4',
    f: URO,
    d: ['borra lo del alcohol en las indicaciones y agrega que no ande en bicicleta por dos semanas'],
    si: { indicaciones: ['bicicleta', 'Control en 2 semanas', 'agua'] },
    no: { indicaciones: ['alcohol'] },
  },
  {
    id: 'a5',
    f: URO,
    d: ['no tiene ninguna alergia la penicilina la tolera bien'],
    si: {},
    no: { alergias: ['enicilina'] },
  },
  {
    id: 'a6',
    f: URO,
    d: ['el antígeno no lo pedí lo que pedí fue una uroflujometría'],
    si: { examenes: ['Urocultivo', 'roflujometría'] },
    no: { examenes: ['Antígeno'], anamnesis: ['Antígeno'] },
  },
  {
    id: 'a7',
    f: ORL,
    d: ['no son dos semanas son tres semanas las que lleva con la nariz tapada'],
    si: {},
    re: { motivo: [/(tres|3) semanas/], anamnesis: [/tres semanas/] },
    no: { motivo: ['dos semanas'] },
  },
  {
    id: 'a8',
    f: ORL,
    d: ['es una sinusitis crónica no aguda y pídele también una audiometría'],
    si: { hipotesis: ['inusitis crónica'], examenes: ['Escáner', 'udiometría'] },
    no: { hipotesis: ['aguda'] },
  },
  {
    id: 'a9',
    f: ORL,
    d: ['agrega que es alérgico a los ácaros y al polen', 'y que trabaja en una panadería'],
    si: { alergias: ['caros', 'olen'], anamnesis: ['panadería'] },
    no: {},
  },
  {
    id: 'a10',
    f: ORL,
    d: ['no anotaste que tiene hipotiroidismo y toma eutirox de 75'],
    si: { enfermedades: ['Asma', 'ipotiroidismo'], medicamentos: ['utirox', '75', 'Salbutamol'] },
    no: {},
  },
  {
    id: 'a11',
    f: ORL,
    d: ['en vez de control en un mes ponle control en diez días con el escáner'],
    si: { indicaciones: ['Lavados'], examenes: ['Escáner'] },
    re: { indicaciones: [/(10|diez) días/] },
    no: { indicaciones: ['1 mes'] },
  },
  {
    id: 'a12',
    f: ORL,
    d: ['los mocos son verdes no amarillos y tiene además pérdida de olfato'],
    si: { anamnesis: ['verdes', 'olfato'] },
    no: { anamnesis: ['amarillos'] },
  },
]
export const NUEVAS = [
  {
    id: 'n1',
    f: URO,
    d: ['a ver acá en antecedentes pusiste hipertensión y eso es del papá no de él'],
    si: { familiares: ['ipertensión', 'cáncer de próstata'], enfermedades: ['Diabetes'] },
    no: { enfermedades: ['Hipertensión'] },
  },
  {
    id: 'n2',
    f: URO,
    d: ['el dolor es hace cinco semanas no cinco días corrígelo en todas partes'],
    si: { motivo: ['semanas'], anamnesis: ['semanas'] },
    no: { motivo: ['días'], anamnesis: ['cinco días'] },
  },
  {
    id: 'n3',
    f: URO,
    d: ['la tamsulosina va en la mañana', 'agrega paracetamol de un gramo cada ocho horas si tiene dolor'],
    si: { tratamiento: ['Ciprofloxacino', 'mañana', 'aracetamol'] },
    no: { tratamiento: ['noche'] },
  },
  {
    id: 'n4',
    f: URO,
    d: ['al examen agrega que el testículo derecho está aumentado de volumen y es doloroso'],
    si: { anamnesis: ['estículo derecho', 'Próstata aumentada'] },
    no: {},
  },
  {
    id: 'n5',
    f: URO,
    d: ['quita la metformina y la diabetes que eso era de la señora'],
    si: { medicamentos: ['Losartán'], enfermedades: ['Hipertensión'] },
    no: { medicamentos: ['Metformina'], enfermedades: ['Diabetes'] },
  },
  {
    id: 'n6',
    f: ORL,
    d: ['se te pasó que es alérgica al ibuprofeno le da urticaria', 'y que está embarazada de cinco meses'],
    si: { alergias: ['buprofeno'], anamnesis: ['mbarazad'] },
    no: {},
  },
  { id: 'n7', f: ORL, d: ['no tiene asma'], si: {}, no: { enfermedades: ['Asma'] } },
  {
    id: 'n8',
    f: ORL,
    d: ['la amoxicilina es con ácido clavulánico y son siete días'],
    si: { tratamiento: ['clavulánico', '875', 'Mometasona'] },
    re: { tratamiento: [/(7|siete) días/] },
    no: { tratamiento: ['10 días'] },
  },
  {
    id: 'n9',
    f: ORL,
    d: ['agrega en indicaciones dormir con la cabecera levantada y que vuelva antes si tiene fiebre'],
    si: { indicaciones: ['cabecera', 'fiebre', 'Lavados', 'Control en 1 mes'] },
    no: {},
  },
  {
    id: 'n10',
    f: ORL,
    d: ['el diagnóstico déjalo como rinosinusitis aguda bacteriana'],
    si: { hipotesis: ['inosinusitis aguda bacteriana'] },
    no: {},
  },
  {
    id: 'n11',
    f: ORL,
    d: ['no tiene mocos amarillos y no le duele la cara'],
    si: {},
    no: { anamnesis: ['. Mocos amarillos', '. Dolor en la cara'] },
  },
  {
    id: 'n12',
    f: ORL,
    d: ['usa el salbutamol dos puffs cada ocho horas y también montelukast'],
    si: { medicamentos: ['Salbutamol', 'puffs', 'ontelukast'] },
    no: {},
  },
]
export const FINALES1 = [
  {
    id: 'f1',
    f: URO,
    d: ['eh mira la próstata no está aumentada está de tamaño normal'],
    si: { anamnesis: ['ormal', 'Abdomen blando'] },
    no: { anamnesis: ['aumentada'] },
  },
  {
    id: 'f2',
    f: URO,
    d: ['falta el antecedente de la mamá que tuvo cáncer de mama', 'y saca el antígeno'],
    si: { familiares: ['Papá: cáncer de próstata', 'mama'], examenes: ['Urocultivo'] },
    no: { examenes: ['Antígeno'] },
  },
  {
    id: 'f3',
    f: URO,
    d: ['ciprofloxacino no ponle mejor cefixima de 400 una al día por 7 días'],
    si: { tratamiento: ['efixima', '400', 'Tamsulosina'] },
    no: { tratamiento: ['Ciprofloxacino'] },
  },
  {
    id: 'f4',
    f: URO,
    d: ['fuma diez cigarros no cinco y también toma alcohol los fines de semana'],
    si: { anamnesis: ['10', 'lcohol'] },
    no: { anamnesis: ['5 cigarros'] },
  },
  {
    id: 'f5',
    f: URO,
    d: ['cambia el diagnóstico a hiperplasia prostática benigna'],
    si: { hipotesis: ['iperplasia prostática benigna'] },
    no: { hipotesis: ['Prostatitis'] },
  },
]
export const FINALES2 = [
  {
    id: 'f6',
    f: ORL,
    d: ['lo del asma sácalo que no tiene y lo del salbutamol también'],
    si: {},
    no: { enfermedades: ['Asma'], medicamentos: ['Salbutamol'] },
  },
  {
    id: 'f7',
    f: ORL,
    d: ['es alérgico a la aspirina se te olvidó', 'y el escáner es sin contraste'],
    si: { alergias: ['spirina'], examenes: ['cáner', 'sin contraste'] },
    no: {},
  },
  {
    id: 'f8',
    f: ORL,
    d: ['la amoxicilina de 875 es cada 8 horas'],
    si: { tratamiento: ['875', '8 horas', '10 días', 'Mometasona'] },
    no: { tratamiento: ['12 horas'] },
  },
  {
    id: 'f9',
    f: ORL,
    d: [
      'en el examen físico pusiste cornetes inflamados y en verdad estaban pálidos',
      'agrega que tiene un pólipo en la fosa izquierda',
    ],
    si: { anamnesis: ['álidos', 'ólipo', 'Tabique'] },
    no: { anamnesis: ['Cornetes inflamados'] },
  },
  {
    id: 'f10',
    f: ORL,
    d: ['no se te olvide que es deportista y agrega reposo deportivo por una semana en las indicaciones'],
    si: { anamnesis: ['eportista'], indicaciones: ['eposo', 'Lavados', 'Control'] },
    no: {},
  },
]

export const CIEGAS = [
  {
    id: 'c1',
    f: URO,
    d: ['la tamsulosina es de cero coma ocho no de cero coma cuatro'],
    si: { tratamiento: ['Tamsulosina de 0,8', 'noche', 'Ciprofloxacino'] },
    no: { tratamiento: ['0,4'] },
  },
  {
    id: 'c2',
    f: URO,
    d: ['te equivocaste en el papá lo que tuvo fue un infarto', 'y agrega que orina con chorro débil'],
    si: { familiares: ['nfarto'], anamnesis: ['horro débil'] },
    no: { familiares: ['próstata'] },
  },
  {
    id: 'c3',
    f: URO,
    d: ['ya no toma metformina la suspendió hace un mes'],
    si: { medicamentos: ['Losartán'] },
    no: { medicamentos: ['Metformina de 850'] },
  },
  {
    id: 'c4',
    f: URO,
    d: ['agrega un tacto rectal en el examen próstata blanda y sin dolor'],
    si: { anamnesis: ['blanda', 'Abdomen blando'] },
    no: {},
  },
  {
    id: 'c5',
    f: URO,
    d: ['pídele además creatinina y una ecografía de vejiga'],
    si: { examenes: ['Urocultivo', 'reatinina', 'cografía de vejiga'] },
    no: {},
  },
  {
    id: 'c6',
    f: ORL,
    d: ['el control es en dos meses'],
    si: { indicaciones: ['Lavados'] },
    re: { indicaciones: [/(2|dos) meses/] },
    no: { indicaciones: ['1 mes'] },
  },
  {
    id: 'c7',
    f: ORL,
    d: ['le operaron el tabique el 2010 y es alérgica a la dipirona'],
    si: { enfermedades: ['Asma', 'abique', '2010'], alergias: ['ipirona'] },
    no: {},
  },
  {
    id: 'c8',
    f: ORL,
    d: ['la nariz tapada es solo del lado izquierdo', 'y no ronca'],
    si: { motivo: ['izquierd', 'dos semanas'] },
    no: { anamnesis: ['. Ronca en la noche'] },
  },
  {
    id: 'c9',
    f: ORL,
    d: ['quita el escáner por ahora no lo vamos a hacer'],
    si: {},
    no: { examenes: ['Escáner'], anamnesis: ['Escáner'] },
  },
  {
    id: 'c10',
    f: ORL,
    d: ['en el tratamiento agrega desloratadina de cinco una en la noche por quince días'],
    si: { tratamiento: ['esloratadina', 'noche', '15', 'Amoxicilina', 'Mometasona'] },
    no: {},
  },
]

/** Una consulta que escribió el médico, como la lee "Editar hablando" de Philaxmed. */
export const MEDICO = {
  motivo: 'Hematuria',
  anamnesis:
    'Hombre 68 años, hematuria total hace 3 días, sin coágulos. Fumador.\n\nEX FISICO: abdomen blando, próstata grado II lisa\nLABS: creatinina 1,1\n\nPLAN: uroTAC y control',
  hipotesis: 'Hematuria, no especificada',
  examenes: 'Orina completa',
  tratamiento: '',
  indicaciones: 'Toma harta agua. Control en 1 semana.',
  alergias: 'Penicilina',
  enfermedades: 'HTA\nDiabetes mellitus',
  familiares: 'Padre: cáncer de próstata',
  medicamentos: 'LOSARTÁN: 50 mg\nASPIRINA 100',
}
export const EDITAR = [
  {
    id: 'e1',
    f: MEDICO,
    d: ['agrega que tiene fiebre cambia el control a dos semanas y pide un hemograma'],
    si: {
      anamnesis: ['iebre', 'sin coágulos', 'LABS: creatinina 1,1'],
      examenes: ['Orina completa', 'emograma'],
      indicaciones: ['agua'],
    },
    re: { indicaciones: [/(2|dos) semanas/] },
    no: { indicaciones: ['1 semana'] },
  },
  {
    id: 'e2',
    f: MEDICO,
    d: ['la creatinina es uno coma cuatro', 'y también toma tamsulosina'],
    si: {
      anamnesis: ['1,4', 'próstata grado II', 'sin coágulos'],
      medicamentos: ['LOSARTÁN: 50 mg', 'ASPIRINA 100'],
    },
    re: { medicamentos: [/tamsulosina/i] },
    no: { anamnesis: ['1,1'] },
  },
  {
    id: 'e3',
    f: MEDICO,
    d: ['ya no toma aspirina sácala y agrega alergia al yodo'],
    si: { medicamentos: ['LOSARTÁN: 50 mg'], alergias: ['Penicilina', 'odo'] },
    no: { medicamentos: ['ASPIRINA'] },
  },
  {
    id: 'e4',
    f: MEDICO,
    d: ['la próstata es grado tres no grado dos y tiene un nódulo a la derecha'],
    si: { anamnesis: ['ódulo', 'abdomen blando', 'sin coágulos'] },
    re: { anamnesis: [/grado (3|III|tres)/i] },
    no: {},
  },
  {
    id: 'e5',
    f: MEDICO,
    d: ['cámbiame el diagnóstico por tumor vesical y pide una cistoscopía'],
    si: { hipotesis: ['umor vesical'], examenes: ['Orina completa', 'istoscop'] },
    no: { hipotesis: ['Hematuria'] },
  },
  {
    id: 'e6',
    f: MEDICO,
    d: ['receta ciprofloxacino de 500 cada 12 horas por siete días y que evite el alcohol'],
    si: {
      tratamiento: ['iprofloxacino', '500', '12 horas', '7 días'],
      indicaciones: ['alcohol', 'Toma harta agua', 'Control en 1 semana'],
    },
    no: {},
  },
  {
    id: 'e7',
    f: MEDICO,
    d: ['la hematuria es hace cinco días y sí tiene coágulos'],
    si: { anamnesis: ['5 días', 'coágulos', 'Fumador'] },
    no: { anamnesis: ['3 días', 'sin coágulos'] },
  },
  {
    id: 'e8',
    f: MEDICO,
    d: ['la mamá tuvo cáncer de vejiga', 'y lo operaron de apendicitis el 2001'],
    si: {
      familiares: ['Padre: cáncer de próstata', 'vejiga'],
      enfermedades: ['HTA', 'Diabetes mellitus', 'pendicitis', '2001'],
    },
    no: {},
  },
]

/** @returns {string[]} lo que quedó mal, o nada si la corrección salió perfecta */
export function mistakes({ f, si, re = {}, no }, texts) {
  const bad = []
  const each = (rules, check) => {
    for (const [id, list] of Object.entries(rules)) for (const rule of list) check(id, rule, texts[id] ?? '')
  }
  each(si, (id, rule, text) => text.includes(rule) || bad.push(`falta ${id}: ${rule}`))
  each(re, (id, rule, text) => rule.test(text) || bad.push(`falta ${id}: ${rule}`))
  each(no, (id, rule, text) => text.includes(rule) && bad.push(`sobra ${id}: ${rule}`))
  const named = new Set([...Object.keys(si), ...Object.keys(re), ...Object.keys(no)])
  // El plan de la anamnesis sigue a estos campos.
  if (['tratamiento', 'examenes', 'indicaciones'].some((id) => named.has(id))) named.add('anamnesis')
  for (const id of new Set([...Object.keys(f), ...Object.keys(texts)]))
    if (!named.has(id) && (texts[id] ?? '') !== (f[id] ?? '')) bad.push(`tocó ${id}: ${texts[id]}`)
  return bad
}
