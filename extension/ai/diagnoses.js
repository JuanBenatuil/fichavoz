/**
 * Los cuadros que se pueden sugerir durante la consulta. La IA elige de aquí y no inventa otros: para sumar uno,
 * basta agregar una línea. No van al vocabulario ni a la ficha.
 *
 * [nombre, cómo se presenta (lo lee la IA), qué más considerar si calza (nombres de esta misma lista)]
 */
const UROLOGY = [
  [
    'cáncer de vejiga',
    'orina con sangre sin dolor, fumador, mayor de 50',
    ['cáncer de riñón', 'cálculo renal', 'cistitis'],
  ],
  [
    'cáncer de próstata',
    'antígeno alto o que sube, tacto duro o con nódulo, dolor de huesos, baja de peso',
    ['hiperplasia benigna de próstata', 'prostatitis'],
  ],
  [
    'cáncer de testículo',
    'bulto duro en el testículo, sin dolor, hombre joven',
    ['hidrocele', 'quiste de epidídimo', 'epididimitis'],
  ],
  [
    'cáncer de riñón',
    'orina con sangre, masa o dolor en el costado, baja de peso',
    ['cáncer de vejiga', 'cálculo renal'],
  ],
  [
    'cáncer de pene',
    'herida o bulto en el pene que no sana en semanas',
    ['infección de transmisión sexual', 'balanitis'],
  ],
  [
    'torsión testicular',
    'dolor de testículo o de abdomen bajo, súbito y fuerte, de pocas horas, niño o joven, vómitos',
    ['epididimitis', 'hernia inguinal'],
  ],
  [
    'epididimitis',
    'testículo hinchado y doloroso de a poco, fiebre, ardor al orinar',
    ['torsión testicular', 'infección de transmisión sexual'],
  ],
  [
    'varicocele',
    'peso en el testículo que se quita acostado, venas como fideos, infertilidad',
    ['hernia inguinal', 'hidrocele'],
  ],
  [
    'hidrocele',
    'testículo aumentado de tamaño, sin dolor, con líquido',
    ['hernia inguinal', 'cáncer de testículo'],
  ],
  [
    'quiste de epidídimo',
    'bolita blanda sobre el testículo, sin dolor',
    ['cáncer de testículo', 'varicocele'],
  ],
  ['hernia inguinal', 'bulto en la ingle que sale al hacer fuerza', ['hidrocele', 'varicocele']],
  ['gangrena de Fournier', 'escroto o genitales muy dolorosos, negros o hediondos, fiebre, diabético', []],
  [
    'hiperplasia benigna de próstata',
    'chorro débil de a poco, se levanta de noche a orinar, hombre mayor',
    ['cáncer de próstata', 'vejiga hiperactiva', 'estrechez uretral'],
  ],
  [
    'estrechez uretral',
    'chorro débil o partido, sonda, golpe o infección antes',
    ['hiperplasia benigna de próstata'],
  ],
  [
    'retención aguda de orina',
    'no puede orinar desde hace horas, vejiga llena',
    ['hiperplasia benigna de próstata', 'estrechez uretral', 'efecto de un remedio'],
  ],
  ['efecto de un remedio', 'la molestia empezó después de tomar un remedio nuevo', []],
  [
    'prostatitis',
    'hombre con fiebre, ardor al orinar, dolor entre las piernas',
    ['cistitis', 'infección de transmisión sexual', 'retención aguda de orina'],
  ],
  [
    'cistitis',
    'ardor al orinar, orina a cada rato, sin fiebre',
    ['pielonefritis', 'infección de transmisión sexual', 'cálculo renal'],
  ],
  [
    'pielonefritis',
    'fiebre alta, tiritones, dolor en el costado, ardor al orinar',
    ['cólico renal infectado', 'cistitis'],
  ],
  [
    'cálculo renal',
    'dolor de costado que va y viene y baja a la ingle, vómitos, orina oscura',
    ['pielonefritis', 'cáncer de riñón'],
  ],
  ['cólico renal infectado', 'dolor de cálculo renal con fiebre', ['pielonefritis']],
  [
    'vejiga hiperactiva',
    'ganas urgentes de orinar que no aguanta, sin ardor',
    ['cistitis', 'diabetes descompensada'],
  ],
  ['diabetes descompensada', 'mucha sed, orina mucho, baja de peso', []],
  [
    'incontinencia de esfuerzo',
    'se le escapa la orina al toser, reír o hacer fuerza',
    ['vejiga hiperactiva', 'cistitis'],
  ],
  [
    'disfunción eréctil',
    'no logra o no mantiene la erección',
    ['enfermedad del corazón o de las arterias', 'testosterona baja', 'efecto de un remedio'],
  ],
  [
    'enfermedad del corazón o de las arterias',
    'disfunción eréctil en fumador, hipertenso o diabético',
    ['disfunción eréctil'],
  ],
  ['testosterona baja', 'poco deseo sexual, cansancio', ['efecto de un remedio']],
  ['enfermedad de Peyronie', 'pene que se dobla o se curva, cordón duro', ['disfunción eréctil']],
  ['priapismo', 'erección dolorosa que no baja en horas', []],
  ['fimosis', 'no puede bajar el prepucio', ['balanitis']],
  ['parafimosis', 'el prepucio quedó atrás y no vuelve, glande hinchado', []],
  [
    'balanitis',
    'glande rojo, pica, secreción blanca',
    ['infección de transmisión sexual', 'diabetes descompensada'],
  ],
  [
    'infección de transmisión sexual',
    'secreción o heridas en el pene, relación sin condón',
    ['cistitis', 'balanitis'],
  ],
  [
    'infertilidad masculina',
    'más de un año buscando hijos sin lograrlo',
    ['varicocele', 'testosterona baja'],
  ],
]

const ENT = [
  [
    'otitis externa',
    'dolor al tocar la oreja, piscina, cotonitos',
    ['otitis media aguda', 'otitis externa maligna'],
  ],
  [
    'otitis externa maligna',
    'dolor de oído muy fuerte en diabético o con defensas bajas, no mejora con gotas',
    ['otitis externa'],
  ],
  [
    'otitis media aguda',
    'dolor de oído con fiebre después de un resfriado, niño',
    ['otitis externa', 'mastoiditis'],
  ],
  [
    'otitis media crónica o colesteatoma',
    'le sale líquido hediondo por el oído hace meses, oye menos',
    ['otitis externa'],
  ],
  ['mastoiditis', 'hinchazón detrás de la oreja, oreja hacia afuera, fiebre, después de una otitis', []],
  [
    'tapón de cerumen',
    'oído tapado sin dolor, cotonitos, después de la ducha',
    ['sordera súbita', 'líquido detrás del tímpano'],
  ],
  [
    'líquido detrás del tímpano',
    'oído tapado después de un resfrío o un vuelo',
    ['tapón de cerumen', 'sordera súbita'],
  ],
  [
    'sordera súbita',
    'dejó de oír por un oído de un momento a otro, en menos de tres días, con pito',
    ['tapón de cerumen', 'enfermedad de Ménière', 'neurinoma del acústico'],
  ],
  [
    'neurinoma del acústico',
    'oye menos o tiene un pito en un solo oído, de a poco',
    ['sordera por la edad o el ruido'],
  ],
  [
    'sordera por la edad o el ruido',
    'oye menos de a poco por los dos oídos, no entiende las conversaciones',
    ['tapón de cerumen'],
  ],
  [
    'vértigo posicional',
    'todo da vueltas unos segundos al girar en la cama',
    ['neuritis vestibular', 'enfermedad de Ménière'],
  ],
  [
    'neuritis vestibular',
    'vértigo fuerte de días, sin sordera',
    ['ataque cerebral', 'enfermedad de Ménière'],
  ],
  [
    'enfermedad de Ménière',
    'crisis de vértigo de horas con sordera, oído tapado y pito',
    ['migraña vestibular', 'neurinoma del acústico'],
  ],
  [
    'migraña vestibular',
    'crisis de vértigo con dolor de cabeza, le molesta la luz',
    ['enfermedad de Ménière'],
  ],
  ['ataque cerebral', 'mareo con visión doble, falta de fuerza o dificultad para hablar o caminar', []],
  [
    'parálisis facial',
    'cara chueca, no puede cerrar un ojo',
    ['ataque cerebral', 'otitis media crónica o colesteatoma'],
  ],
  [
    'amigdalitis bacteriana',
    'dolor de garganta con fiebre, placas de pus, sin tos',
    ['mononucleosis', 'faringitis viral', 'absceso periamigdalino'],
  ],
  [
    'mononucleosis',
    'dolor de garganta con fiebre, mucho cansancio y ganglios en el cuello, joven',
    ['amigdalitis bacteriana'],
  ],
  ['faringitis viral', 'dolor de garganta con tos y mocos', ['amigdalitis bacteriana']],
  [
    'absceso periamigdalino',
    'dolor de garganta de un lado, no puede abrir la boca, voz de papa caliente',
    ['amigdalitis bacteriana'],
  ],
  ['epiglotitis', 'dolor de garganta fuerte, babea, le cuesta respirar', []],
  [
    'cáncer de laringe',
    'ronquera de más de tres semanas, fumador, se atora, dolor de oído, baja de peso',
    ['nódulos de las cuerdas vocales', 'reflujo'],
  ],
  [
    'laringitis',
    'ronquera de pocos días, resfriado o después de gritar',
    ['nódulos de las cuerdas vocales', 'reflujo'],
  ],
  [
    'nódulos de las cuerdas vocales',
    'ronquera de meses en quien usa mucho la voz: profesor, cantante',
    ['reflujo', 'cáncer de laringe'],
  ],
  [
    'reflujo',
    'carraspera, ardor, sensación de algo en la garganta',
    ['cáncer de laringe', 'rinitis alérgica'],
  ],
  [
    'rinitis alérgica',
    'estornudos, picazón de nariz, mocos claros',
    ['sinusitis aguda', 'desviación del tabique'],
  ],
  [
    'sinusitis aguda',
    'mocos espesos y dolor de cara por más de diez días',
    ['rinitis alérgica', 'pólipos nasales'],
  ],
  ['sinusitis complicada', 'sinusitis con ojo hinchado o visión alterada', []],
  [
    'pólipos nasales',
    'nariz tapada por los dos lados y no siente olores',
    ['sinusitis crónica', 'tumor nasal'],
  ],
  ['sinusitis crónica', 'nariz tapada y mocos espesos por más de tres meses', ['pólipos nasales']],
  ['tumor nasal', 'nariz tapada de un solo lado con sangrado', ['pólipos nasales', 'desviación del tabique']],
  ['cuerpo extraño en la nariz', 'niño con moco hediondo por un solo lado', ['sinusitis aguda']],
  ['desviación del tabique', 'nariz tapada desde hace años, golpe', ['rinitis alérgica', 'pólipos nasales']],
  [
    'sangrado de nariz',
    'le sale sangre de la nariz',
    ['tumor nasal', 'presión alta', 'efecto de un remedio'],
  ],
  ['presión alta', 'presión sobre 140', []],
  ['apnea del sueño', 'ronca, deja de respirar dormido, sueño de día', ['desviación del tabique']],
  [
    'tumor de cuello',
    'bulto en el cuello que no se va en semanas',
    ['cáncer de laringe', 'ganglio inflamado', 'nódulo tiroideo'],
  ],
  ['ganglio inflamado', 'bulto doloroso en el cuello con una infección', ['mononucleosis']],
  ['nódulo tiroideo', 'bulto en la parte de adelante del cuello que sube al tragar', []],
]

export const DIAGNOSES = [...UROLOGY, ...ENT].map(([name, signs, also]) => ({ name, signs, also }))
