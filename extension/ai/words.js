/** Palabras: cómo se comparan, qué términos se oyen mal y cuáles son delicados. No conoce la ficha. */

import { translateSlang } from './lay.js'
import { writeNumbers } from './numbers.js'
import { CONDITIONS, DRUGS, MISHEARD, OTHER_TERMS, PHRASES } from './vocabulary.js'

export const fold = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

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

/** Se parecen a un término, pero existen: el reflejo cremasteriano no es reflujo. */
const REAL_WORDS = new Set(['reflejo', 'reflejos'])

/** Término médico que se quiso decir, o null. */
function termFor(word) {
  const folded = fold(word)
  if (FOLDED_TERMS.has(folded) || REAL_WORDS.has(folded)) return null
  // "alérgica" o "diabética" son palabras de verdad, no "alergia" ni "diabetes" mal oídas.
  if (/(ic[oa]s?|ad[oa]s?|ado|ando|iendo|ar|er|ir)$/.test(folded)) return null
  const singular = (text) => text.replace(/e?s$/, '')
  for (const [term, spelled] of FOLDED_TERMS)
    if (soundsLike(folded, term)) return singular(folded) === singular(term) ? null : spelled
  return null
}

const NUMBER =
  '(?:\\d+|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|quince|veinte|treinta)(?: (?:a?parece|creo))?'
const UNIT =
  '(?:gotas?|puffs?|d[ií]as?|semanas?|mes(?:es)?|años?|horas?|veces|gramos|miligramos|comprimidos?|pastillas?)'
const SORRY = '(?:perdón|perdone|miento|digo|mejor|mejor dicho|me equivoqué|me acuerdo|parece|espere)'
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

/** "Clopidalgo" solo puede ser clopidogrel: ningún otro remedio empieza así. */
export function drugFromStart(heard) {
  const start = fold(heard).slice(0, 5)
  const options = start.length < 5 ? [] : DRUGS.filter((drug) => fold(drug).startsWith(start))
  return options.length === 1 ? fold(options[0]) : null
}

const CARE =
  /lavado|suero|agua|vapor|maniobra|aseo|curacion|ejercicio|terapia|fono|kine|sesion|audifono|reposo|antibiotic|corticoide|antihistam|inhalador|vitamina|fierro|calcio|(gotas?|e?spray|jarabe|crema)(?! de [a-z])/
/** Tiene dosis de remedio, pero ningún nombre conocido. */
export const isUnknownDrug = (text) =>
  /\b(\d+|un[ao]?|dos|tres)\b/.test(fold(text)) &&
  /\b(cada|al dia|veces|mg|de \d+|gotas?|comprimid\w+|puffs?)\b/.test(fold(text)) &&
  !drugsIn(text).length &&
  !CARE.test(fold(text))

const distanceToEnd = (word, drug) =>
  Math.min(...[-2, -1, 0, 1, 2].map((extra) => distance(word, fold(drug).slice(-(word.length + extra)))))
/** Todos los remedios que calzan casi igual con lo que se oyó: "oxiclina" puede ser doxiciclina o amoxicilina. */
export function similarDrugs(heard) {
  const word = fold(heard)
  const away = DRUGS.map((drug) => [drug, distanceToEnd(word, drug)])
  const least = Math.min(...away.map(([, count]) => count))
  if (least > 2) return []
  const [best] = away.find(([, count]) => count === least)
  const others = away.filter(
    ([drug, count]) => drug !== best && count <= 2 && fold(drug).includes(word.slice(0, 3)),
  )
  return [best, ...others.sort((a, b) => a[1] - b[1]).map(([drug]) => drug)]
}

/** Remedio que se quiso decir cuando solo se oyó el final o casi: "hidrienato" es "dimenhidrinato". */
export function guessDrug(text) {
  let best = null
  for (const heard of text.match(/\p{L}{8,}/gu) ?? []) {
    const word = fold(heard)
    for (const drug of DRUGS)
      for (const extra of [-2, -1, 0, 1]) {
        const away = distance(word, fold(drug).slice(-(word.length + extra)))
        if (away <= 2 && away < (best?.away ?? 3)) best = { heard, drug, away }
      }
  }
  return best
}

/** "Anticoagulantes" y "kinesióloga" están bien dichas: solo cambian de género o de número. */
const isSameStem = (word, term) =>
  /[aeo]s?$/.test(fold(word)) && fold(word).replace(/[aeo]?s?$/, '') === fold(term).replace(/[aeo]?s?$/, '')

/** "Mi papá es alérgico a la penicilina, pero yo no". "Mi hijo" no entra: puede ser el paciente. */
export const isFamilyAllergy = (line, allergen) =>
  new RegExp(
    `\\b(mama|madre|papa|padre|herman[oa]|abuel[oa]|ti[oa]|prim[oa])\\b((?!\\b(yo|soy|me)\\b)[^.?!])*\\balergi((?!\\b(yo|soy|me)\\b)[^.?!])*\\b${fold(allergen)}`,
  ).test(fold(line))

/** "30 y 8" es treinta y ocho. */
const joinTens = (line) => line.replace(/(?<![\d,.])([3-9])0 y ([1-9])(?![\d,.]\d|\d)/g, '$1$2')

/** La voz precisa a veces salta al inglés justo al corregirse: "Dos semanas. Pardon, or tres". */
const HEARD_IN_ENGLISH = [
  [/(?<!\p{L})pardon,? (?:or )?(?=\d)/giu, 'perdón, '],
  [/(?<!\p{L})pardon(?!\p{L})/giu, 'perdón'],
  [/(?<=\d )grams?(?!\p{L})/giu, 'gramo'],
  [/(?<!\p{L})a cada (?=\d+ horas)/giu, 'cada '],
  [/(?<!\p{L})prostate(?!\p{L})/giu, 'próstata'],
  [/(?<!\p{L})altacto(?!\p{L})/giu, 'al tacto'],
  [/(?<=abdomen )blanco(?!\p{L})/giu, 'blando'],
  [/(?<!\p{L})pression(?!\p{L})/giu, 'presión'],
  // Suenan igual y cambian la indicación.
  [/^¿?dejó (?=(?:la|el) [^?]*\?)/iu, '¿Dejo '],
  [/(?<!\p{L})no (la|lo) dejé(?= por su cuenta)/giu, 'no $1 deje'],
  [/^la ve(?= con (?:agua|suero))/iu, 'Lave'],
  [/(?<=testículos y el )amo(?!\p{L})/giu, 'ano'],
  [/(?<=por )three days(?!\p{L})/giu, 'tres días'],
  // "Me salen ronchas" sin la ene.
  [/(?<=(?:sale|salen|salieron|salió) )rochas(?!\p{L})/giu, 'ronchas'],
]

/** Corrige lo que el reconocimiento de voz suele oír mal: términos médicos "la veo" en una palabra, y lo que se corrigió al hablar. */
export function fixHearing(line) {
  const meant = [...MISHEARD, ...HEARD_IN_ENGLISH].reduce(
    (text, [pattern, word]) => text.replace(pattern, word),
    translateSlang(writeNumbers(joinTens(line))),
  )
  return (
    CORRECTIONS.reduce((text, pattern) => text.replace(pattern, ''), meant)
      // "Cero coma 4" es una dosis.
      .replace(/(?<!\p{L})(cero|uno?|\d+) (?:coma|punto) (\d+|\p{L}+)(?!\p{L})/giu, (all, whole, part) => {
        const [a, b] = [whole, part].map((word) => numberOf.get(fold(word)) ?? word)
        return /^\d+$/.test(a + b) ? `${a},${b}` : all
      })
      // "0 4": la voz se comió la coma.
      .replace(/(?<![\p{L}\d,])(?:0|cero) (\d)(?!\d)/giu, '0,$1')
      .replace(/ {2,}/g, ' ')
      .trim()
      .replace(/(\p{L}{3,}) (\p{L}{5,})/gu, (pair, a, b) => {
        const joined = fold(a + b)
        if (FOLDED_TERMS.has(joined)) return FOLDED_TERMS.get(joined)
        return joined.length >= 12 && !FOLDED_TERMS.has(fold(b)) ? (termFor(a + b) ?? pair) : pair
      })
      .replace(/\p{L}{7,}/gu, (word) => {
        const term = termFor(word)
        return term && !isSameStem(word, term) ? term : word
      })
  )
}

/**
 * El remedio se escribió con un nombre que nadie dijo tal cual: qué se oyó en su lugar, o null.
 * Lo que solo cambia en la ortografía ("omeprasol") no cuenta.
 * @param {string} drug
 * @param {string[]} spoken la transcripción sin corregir
 */
export function inferredFrom(drug, spoken) {
  const target = soundOf(drug)
  if (spoken.some((line) => words(line).includes(fold(drug)))) return null
  let best = null
  for (const line of spoken) {
    const parts = line.match(/\p{L}+/gu) ?? []
    for (let start = 0; start < parts.length; start++)
      for (let end = start + 1; end <= Math.min(parts.length, start + 3); end++) {
        const heard = parts.slice(start, end).join(' ')
        const away = distance(soundOf(heard), target)
        if (away < (best?.away ?? 4)) best = { heard, away }
      }
  }
  return best && best.away > 0 ? best.heard : null
}

/** Como suena: la voz parte y confunde letras parecidas ("tan solo osina" es "tamsulosina"). */
const soundOf = (text) =>
  fold(text)
    .replace(/[^a-zñ\d]+/g, '')
    .replace(/h/g, '')
    .replace(/m(?=[bcdfgklnpqrstvz]|$)/g, 'n')
    .replace(/v/g, 'b')
    .replace(/z|c(?=[ei])/g, 's')
    .replace(/qu|k/g, 'c')
    .replace(/y|ll/g, 'i')
    .replace(/u/g, 'o')
    .replace(/(.)\1+/g, '$1')
const DRUG_SOUNDS = DRUGS.filter((drug) => drug.length > 6).map((drug) => [drug, soundOf(drug)])

/** Exámenes, diagnósticos y frases hechas: se corrigen sin preguntar. */
const TERM_SOUNDS = [...CONDITIONS, ...OTHER_TERMS, ...PHRASES]
  .filter((term) => term.length > 9)
  .map((term) => [term, soundOf(term)])

const LITTLE =
  /^(el|la|los|las|un|una|unos|unas|de|del|al|a|y|e|o|ni|en|por|para|con|sin|que|si|no|es|se|le|lo|su|mi)$/

/** Sin la última vocal, que se oye poco: "baricoceli". */
const endOf = (sound) => sound.slice(-5).replace(/[eio]$/, '')

/** También en plural: "anticoagulantes". */
export const isTerm = (word) =>
  [/$/, /s$/, /es$/].some((ending) => FOLDED_TERMS.has(word.replace(ending, '')))

/** "Vesico porostática", "acidoscopia", "códico renal". */
export function repairTerms(line) {
  const parts = line.split(' ')
  let best = null
  for (let start = 0; start < parts.length; start++)
    for (let end = start + 1; end <= Math.min(parts.length, start + 3); end++) {
      const said = parts.slice(start, end).join(' ')
      const sound = soundOf(said)
      if (sound.length < 9 || /[,.;:?!] /.test(said) || drugsIn(said).length) continue
      const heard = words(said)
      if (end - start === 1 && isTerm(heard[0])) continue
      if (LITTLE.test(heard[0]) || LITTLE.test(heard.at(-1))) continue
      // "El tabique está desviado" no es una frase mal oída.
      if (heard.some((word) => /^(esta|estan|muy|no|sin|parece)$/.test(word))) continue
      const known = heard.filter(isTerm)
      for (const [term, target] of TERM_SOUNDS) {
        const count = term.split(' ').length
        const allowed = sound.slice(-7) === target.slice(-7) ? 3 : target.length >= 11 ? 2 : 1
        if (Math.abs(sound.length - target.length) > allowed) continue
        // Partida en más o menos palabras, o con el comienzo cambiado: el final tiene que calzar.
        if (endOf(sound) !== endOf(target)) continue
        // "Ecotomografía" no es "tomografía" mal oída: el comienzo también dice algo.
        if (heard.length === count && sound.endsWith(target) && sound.length - target.length > 2) continue
        // Lo que ya se oyó bien no se pierde.
        if (known.length && (count === 1 || !known.every((word) => words(term).includes(word)))) continue
        const away = distance(sound, target)
        if (!away && end - start === count) continue
        if (away <= allowed && away < (best?.away ?? 9)) best = { start, end, term, away }
      }
    }
  if (!best) return line
  const [closing] = parts[best.end - 1].match(/[.,;:?!]*$/)
  return repairTerms([...parts.slice(0, best.start), best.term + closing, ...parts.slice(best.end)].join(' '))
}

/** "Por mina de 850": solo se oyó el final de "metformina". Con la dosis al lado, se puede preguntar. */
function drugEnding(parts) {
  for (let start = 0; start < parts.length; start++)
    for (let end = start + 1; end <= start + 2; end++) {
      const said = parts.slice(start, end).join(' ')
      const sound = soundOf(said)
      if (sound.length < 6 || drugsIn(said).length || FOLDED_TERMS.has(fold(said))) continue
      if (!/^(de )?\d/.test(parts.slice(end, end + 2).join(' '))) continue
      const matches = DRUG_SOUNDS.filter(
        ([, target]) => target.length > sound.length && distance(sound, target.slice(-sound.length)) <= 1,
      )
      if (matches.length === 1) return { start, end, said, drug: matches[0][0], away: 9 }
    }
  return null
}

/** Cuántos sonidos pueden cambiar, según el largo del remedio y en cuántas palabras se oyó. */
const tolerated = (length, count) => (length >= 12 ? 3 : length >= 9 ? 2 : length >= 8 && count > 1 ? 1 : 0)

/**
 * Junta los remedios que la voz partió en varias palabras. Los que quedan lejos se anotan en `heard`:
 * sirven para entender la frase, pero los confirma el médico.
 */
export function repairDrugs(line, heard) {
  const parts = line.split(' ')
  let best = null
  for (let start = 0; start < parts.length; start++)
    for (let end = start + 1; end <= Math.min(parts.length, start + 4); end++) {
      const said = parts.slice(start, end).join(' ')
      const sound = soundOf(said)
      if (
        /[,.;:?!] /.test(said) ||
        sound.length < 7 ||
        drugsIn(said).length ||
        (end === start + 1 && FOLDED_TERMS.has(fold(said)))
      )
        continue
      for (const [drug, target] of DRUG_SOUNDS) {
        const allowed = tolerated(target.length, end - start)
        if (Math.abs(sound.length - target.length) > allowed) continue
        // Con el final distinto suele ser otro remedio, o ninguno.
        if (sound.slice(-3) !== target.slice(-3)) continue
        const away = distance(sound, target)
        const score = away / target.length ** 2
        if (away <= allowed && score < (best?.score ?? 1)) best = { start, end, said, drug, away, score }
      }
    }
  best ??= drugEnding(parts)
  if (!best) return line
  // Casi igual y con su dosis al lado: se entiende.
  const isClear =
    best.away <= 1 ||
    (best.away / best.drug.length < 0.2 && /^de \d/.test(parts.slice(best.end, best.end + 2).join(' ')))
  if (!isClear) heard.set(fold(best.drug), best.said)
  const [closing] = parts[best.end - 1].match(/[.,;:?!]*$/)
  const fixed = [...parts.slice(0, best.start), best.drug + closing, ...parts.slice(best.end)].join(' ')
  return repairDrugs(fixed, heard)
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
  orinar orina orino orinando mear meo miccion miccional pipi
  arde ardor ardia disuria quema quemazon
  piedra piedras calculo calculos litiasis arenilla
  prostata prostatico prostatica
  testiculo testiculos testicular
  sangre hematuria
  infeccion infecciones infectado infectada
  ereccion erecciones erectil
  levanto levanta nicturia
`
  .trim()
  .split('\n')
  .map((group) => new Set(group.trim().split(/\s+/)))

const NUMBERS =
  'cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte'.split(
    ' ',
  )
export const numberOf = new Map([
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

/** Siglas que sí dicen algo. */
const SHORT = new Set(['psa', 'tac', 'rtu', 'inr', 'pcr', 'vih', 'tsh'])

export const words = (text) =>
  (fold(text).match(/\d+|[a-zñ]+/g) ?? []).map((word) => numberOf.get(word) ?? word)
export const isNumber = (word) => /^\d+$/.test(word)
/** Lo que hay que encontrar en la conversación: números y palabras con contenido. */
export const contentOf = (text) =>
  words(text).filter((word) => isNumber(word) || SHORT.has(word) || (word.length > 3 && !FILLER.has(word)))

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
/** "Una beta no sé cuánto" no niega nada. */
const UNSURE = /\bno (se (cual|cuanto|como|que)|me acuerdo|recuerdo)\b/g
export const isNegative = (text) => NEGATIVE.test(fold(withoutNoMas(text)).replace(UNSURE, ''))
/** "No se preocupe" o "no veo pólipos" no contestan la pregunta anterior: lo dice el médico. */
const DOCTOR_NO =
  /^\s*nada de \w+( \w+)? (hasta|por|durante|en)\b|^\s*no (se preocupe|veo|se ve|hay|tiene|haga|tome|use|coma|deje|le)\b/
export const answersNo = (line = '') =>
  !DOCTOR_NO.test(fold(line)) &&
  /^\s*(?:(?:doctora?|mm+|eh+|ah+|a|uy|pucha) )*(no|ningun[oa]?|nunca|tampoco|nada)\b/.test(
    withoutNoMas(line),
  )
