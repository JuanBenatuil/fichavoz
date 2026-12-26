/** Palabras: cómo se comparan, qué términos se oyen mal y cuáles son delicados. No conoce la ficha. */

export const fold = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Remedios y diagnósticos frecuentes en otorrino. Sirven para corregir lo mal oído y para no aceptar inventos. */
const DRUGS =
  `amoxicilina clavulánico azitromicina claritromicina cefadroxilo cefuroximo ciprofloxacino levofloxacino
  clindamicina penicilina mometasona budesonida fluticasona ciclesonida betametasona dexametasona prednisona
  prednisolona hidrocortisona desloratadina loratadina levocetirizina cetirizina bilastina rupatadina clorfenamina
  montelukast oximetazolina xilometazolina pseudoefedrina ipratropio azelastina betahistina cinarizina
  difenidol omeprazol esomeprazol lansoprazol pantoprazol famotidina domperidona paracetamol ibuprofeno naproxeno
  ketoprofeno diclofenaco ketorolaco dipirona metamizol tramadol aspirina losartán valsartán enalapril amlodipino
  atenolol carvedilol bisoprolol hidroclorotiazida furosemida atorvastatina rosuvastatina metformina glibenclamida
  insulina levotiroxina eutirox warfarina acenocumarol rivaroxabán apixabán clopidogrel salbutamol sertralina
  fluoxetina escitalopram clonazepam zolpidem melatonina gabapentina pregabalina vaselina`.split(/\s+/)
const CONDITIONS =
  `sinusitis rinosinusitis rinitis otitis faringitis laringitis amigdalitis adenoiditis mastoiditis
  epistaxis hipoacusia presbiacusia colesteatoma otosclerosis vértigo tinnitus acúfenos parálisis apnea disfonía
  nódulos pólipos poliposis reflujo hipertensión diabetes hipotiroidismo hipertiroidismo asma alergia cáncer
  carcinoma infarto arritmia anticoagulante epilepsia insuficiencia tuberculosis perforación desviación`.split(
    /\s+/,
  )
const OTHER_TERMS =
  `nasofibroscopía fibroscopía videonistagmografía audiometría impedanciometría timpanometría
  polisomnografía radiografía tomografía ecografía hemograma septoplastía turbinoplastía amigdalectomía
  adenoidectomía timpanoplastía fonoaudiólogo fonoaudióloga kinesiólogo audífonos tímpano tímpanos amígdalas
  adenoides cornetes tabique mucosa conducto laringe faringe`.split(/\s+/)
const TERMS = [...DRUGS, ...CONDITIONS, ...OTHER_TERMS]
const FOLDED_TERMS = new Map(TERMS.map((term) => [fold(term), term]))

/** Cuántas letras hay que cambiar para pasar de una palabra a otra. */
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length]
}

/** Letras de diferencia que se perdonan según el largo: en palabras cortas, un cambio ya es otra palabra. */
const tolerance = (length) => (length >= 11 ? 2 : length >= 7 ? 1 : 0)
const soundsLike = (a, b) => {
  const allowed = tolerance(Math.min(a.length, b.length))
  return allowed > 0 && Math.abs(a.length - b.length) <= allowed && distance(a, b) <= allowed
}

/** Término médico que se quiso decir, o null. */
function termFor(word) {
  const folded = fold(word)
  if (FOLDED_TERMS.has(folded)) return null
  // "alérgica" o "diabética" son palabras de verdad, no "alergia" ni "diabetes" mal oídas.
  if (/(ic[oa]s?|ad[oa]s?|ado|ando|iendo|ar|er|ir)$/.test(folded)) return null
  const singular = (text) => text.replace(/e?s$/, '')
  for (const [term, spelled] of FOLDED_TERMS)
    if (soundsLike(folded, term)) return singular(folded) === singular(term) ? null : spelled
  return null
}

const NUMBER = '(?:\\d+|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|quince|veinte|treinta)'
const UNIT =
  '(?:gotas?|puffs?|d[ií]as?|semanas?|mes(?:es)?|años?|horas?|veces|gramos|miligramos|comprimidos?|pastillas?)'
const SORRY = '(?:perdón|perdone|miento|digo|mejor|mejor dicho|me equivoqué)'
/** "Por siete no por diez días", "3 gotas no perdón 4 gotas": vale lo último. */
const CORRECTIONS = [
  new RegExp(
    `(?<!\\p{L})${NUMBER}(?: ${UNIT})?,? no,?(?: ${SORRY})+,? (?=(?:como )?${NUMBER}(?!\\p{L}))`,
    'giu',
  ),
  new RegExp(`(?<!\\p{L})por ${NUMBER}(?: ${UNIT})? no,? (?=por ${NUMBER}(?!\\p{L}))`, 'giu'),
]

const DRUG_NAMES = new Set(DRUGS.map(fold))
/** Los remedios que se nombran en una frase. */
export const drugsIn = (line) => words(line).filter((word) => DRUG_NAMES.has(word))

/** Corrige lo que el reconocimiento de voz suele oír mal: términos médicos "la veo" en una palabra, y lo que se corrigió al hablar. */
export function fixHearing(line) {
  return CORRECTIONS.reduce((text, pattern) => text.replace(pattern, ''), line)
    .replace(/(?<!\p{L})lav[eé]o(?!\p{L})/giu, 'la veo')
    .replace(/(\p{L}{3,}) (\p{L}{5,})/gu, (pair, a, b) => {
      const joined = fold(a + b)
      if (FOLDED_TERMS.has(joined)) return FOLDED_TERMS.get(joined)
      return joined.length >= 12 && !FOLDED_TERMS.has(fold(b)) ? (termFor(a + b) ?? pair) : pair
    })
    .replace(/\p{L}{7,}/gu, (word) => termFor(word) ?? word)
}

/** Palabras que dicen lo mismo en la ficha y al conversar. */
const SYNONYMS = `
  dolor duele duelen dolia doler adolorido molestia molesta
  nasal nasales nariz
  facial cara
  auditivo auditiva oido oidos oreja orejas escucha escucho oye oigo audicion
  mama madre
  papa padre
  hermano hermana
  esposa senora mujer
  esposo marido
  cirugia cirugias operacion operaciones operado operada operaron sacaron extirpada extirpado extirpacion extirpan
  control controlar controlo volver vuelve vuelva vemos veo trae regresar revision
  medicamento medicamentos remedio remedios farmaco farmacos
  derecho derecha
  izquierdo izquierda
  spray espray aerosol
  tabaco tabaquismo fuma fumo fume fumar fumaba fumador fumadora exfumador exfumadora cigarro cigarros cigarrillos
  hipertension presion hipertensa hipertenso
  diabetes diabetica diabetico
  fallecio murio fallecido
  congestion tapada tapado obstruccion obstruida congestionada
  nocturno nocturna noche noches
  ronca ronco ronquera disfonia disfonica afonia afonica
  ronquido ronquidos ronco roncar roncando roncador ronca
  deje dejo dejado dejar suspendio suspender
  vocal vocales voz
  mareo mareos mareada mareado vertigo vertigos vueltas vuelta
  hinchado hinchada inflamado inflamada inflamacion edema
  rojo roja enrojecido enrojecida eritema eritematoso
  trabaja trabajo trabajadora trabajador profesion
  tomar toma tomo beber harta harto abundante mucha
  mocos moco secrecion mucosidad rinorrea
  sangra sangrado sangrando sangre epistaxis
  ruido ruidos zumbido zumbidos zumban tinnitus acufeno acufenos
  picazon pica prurito picor
  sordera sordo sorda hipoacusia
  cansancio cansado cansada fatiga
  ronchas urticaria
`
  .trim()
  .split('\n')
  .map((group) => new Set(group.trim().split(/\s+/)))

const NUMBERS =
  'cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte'.split(
    ' ',
  )
const numberOf = new Map([
  ...NUMBERS.map((word, value) => [word, String(value)]),
  ...[['treinta', '30'], ['cuarenta', '40'], ['cincuenta', '50'], ['media', '5'], ['medio', '5']], // prettier-ignore
])

/** Palabras de redacción: que no se hayan dicho no significa que el dato sea inventado. */
const FILLER = new Set(
  `antecedente antecedentes aproximadamente cada como con consulta cuando desde despues dias durante ella ello
  entre episodio episodios esta estan este esto fisico examen hace hacia hasta indica leve lado mucho muy niega
  ningun ninguna ninguno nunca paciente padece para pero por porque presenta previa previo posible probable que refiere realizar
  segun siente sobre sufre tambien tiene tuvo una unos unas usar usa uso veces los las del sus debe solo sin mas
  diario diaria diariamente actualmente evolucion lleva semana semanas meses anos horas`.split(/\s+/),
)

export const words = (text) =>
  (fold(text).match(/\d+|[a-zñ]+/g) ?? []).map((word) => numberOf.get(word) ?? word)
export const isNumber = (word) => /^\d+$/.test(word)
/** Lo que hay que encontrar en la conversación: números y palabras con contenido. */
export const contentOf = (text) =>
  words(text).filter((word) => isNumber(word) || (word.length > 3 && !FILLER.has(word)))

/** La misma palabra: igual, sinónimo, con otra terminación o mal oída por poco. */
export function sameWord(a, b) {
  if (a === b) return true
  if (isNumber(a) || isNumber(b)) return false
  if (SYNONYMS.some((group) => group.has(a) && group.has(b))) return true
  // Dos remedios o diagnósticos distintos pueden parecerse mucho: "prednisona" no es "prednisolona".
  if (FOLDED_TERMS.has(a) && FOLDED_TERMS.has(b)) return false
  const shorter = Math.min(a.length, b.length)
  let shared = 0
  while (shared < shorter && a[shared] === b[shared]) shared++
  return (shared >= 4 && shared >= shorter * 0.6) || soundsLike(a, b)
}

const SERIOUS_TERMS = new Set([...DRUGS, ...CONDITIONS].map(fold))
const SERIOUS_SHAPE =
  /(itis|osis|oma|emia|patia|algia|cilina|micina|floxacino|prazol|sartan|statina|tadina|sona|olol|pril)$|^(alerg|asma|cancer|tumor|diabet|hipert|hipot|infart)/
/** Remedio, enfermedad o alergia: inventar una de estas es grave en cualquier campo. */
export const isSerious = (word) => SERIOUS_TERMS.has(word) || SERIOUS_SHAPE.test(word)

export const NEGATIVE = /\b(no|sin|niega|niegan|ningun[oa]?|nunca|tampoco|nada|jamas)\b/
/** "Un día no más" quiere decir "solo un día". */
const withoutNoMas = (text) => fold(text).replace(/\bno mas\b/g, '')
export const isNegative = (text) => NEGATIVE.test(withoutNoMas(text))
/** "No se preocupe" o "no veo pólipos" no contestan la pregunta anterior: lo dice el médico. */
const DOCTOR_NO = /^\s*no (se preocupe|veo|se ve|hay|tiene|haga|tome|use|coma|deje|le)\b/
export const answersNo = (line = '') =>
  !DOCTOR_NO.test(fold(line)) &&
  /^\s*(?:(?:doctora?|mm+|eh+|ah+|a|uy|pucha) )*(no|ningun[oa]?|nunca|tampoco|nada)\b/.test(
    withoutNoMas(line),
  )
