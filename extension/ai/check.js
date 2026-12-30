/**
 * Revisa lo que respondió la IA contra lo que de verdad se dijo. Todo lo revisa después el médico, así que
 * aquí solo se frena lo peligroso: negaciones que nadie dijo, y remedios, dosis, alergias o diagnósticos
 * inventados. Los sinónimos y las palabras mal oídas pasan.
 *
 * No entiende medicina: compara palabras (`words.js`).
 */
import { NICKNAMES } from './lay.js'
import { FIELDS } from '../fields.js'
import { EXAMS } from './vocabulary.js'
import { repairTalk } from './repair.js'
import {
  EXAM_STARTS,
  FORM,
  NEXT_EXAM,
  decisionsIn,
  doseAfter,
  examIn,
  isDiagnosis,
  isMixed,
  isPrescription,
  isRefused,
  topicsOf,
} from './rescue.js'
import {
  NEGATIVE,
  answersNo,
  contentOf,
  drugsIn,
  inferredFrom,
  fixHearing,
  fold,
  guessDrug,
  isNegative,
  isFamilyAllergy,
  isNumber,
  isSerious,
  isUnknownDrug,
  sameWord,
  similarDrugs,
  words,
} from './words.js'

const STOPPED =
  /\b(deje|(?<!\ble )dejo|dejado|tomaba|usaba|suspendi\w*|ya no (lo |la |los |las )?(tom[oa]|us[oa]|tomamos|usamos))\b/
/** Consejos al revés: "evite acostarse de lado" no es "acostarse de lado". */
const AVOID = /^(no|evit\w*|sin|nunca|deje|dejar)$/

const RELATIVES =
  /\b(mama|madre|papa|padre|herman[oa]s?|abuel[oa]s?|tios?|tias?|hij[oa]s?|prim[oa]s?|familiar(es)?)\b/
/** Revisar al paciente no es tratarlo. */
const EXPLORED =
  /\babdomen\b|globo vesical|nodulos?\b|\bnormal(es)?$|percusion|\btacto\b|palpaci|auscult|otoscop|rinoscop/
const SYMPTOM =
  /^(fiebre|dolor|duele\w*|sangre|sangra\w*|nauseas?|vomit\w+|mareos?|mareado|mareada|ardor|arde\w*|tos|acidez|reflujo)$/
/** Decir que va a examinar no es un tratamiento. */
const LOOKED =
  /^(se |(se )?l[aoe]s? |te )?(voy a |vamos a )?(examin|palp|auscult|explor)\w*\b|^((l[aoe]s?|te) )?(voy a |vamos a |dejeme )?(examin|mir|revis|palp|control|tocar|ver)\w*( al? paciente| (la|el) \w+)?$/
const BY_PATIENT = /\b(bote|tuve|tengo|vi|vomite|me|mi|quedo|siento|salio|era|ando|orino)\b/
const ORDERS = /\b(pedir|pido|pidamos|hagase|hacerse|tomese|solicito|solicitar|orden|examen)\b/

/** Lo que se le pide al paciente para examinarlo no es un cuidado para la casa. */
const EXAM_ORDER =
  /^((recuest|acuest|sient|abr[ae]|respir|saque|pase|quede|sub[ae]|suba|vist[ae])\w*( (a )?(la|el) \w+| aqui| ahi)?|visto|listo)$/

/** Contesta que sí, o contesta contando. */
const AFFIRMED =
  /^((ya|ayer|hoy|anoche|a veces|antes) )?(si|ayer|anoche|claro|bastante|harto|un poco|mucho|poco|a veces|siempre|cuando|solo|desde|hace|como|tengo|tuve|soy|me|a la|al|a los|de|del|mi)\b/

/** Lo cuenta el paciente: no es una pregunta, aunque lo siguiente empiece con "no". */
const TOLD = /\b(yo soy|soy|tengo|tuve|me (brot|hinch|sali|sale|dio|da|duele|arde|cuesta)\w*)\b/

const isExam = (text) => EXAMS.test(fold(text)) && !/examen/i.test(text) && contentOf(text).length < 3

/** "Nariz: aparece" nombra una parte del cuerpo, pero no dice qué se vio. */
const hasFinding = (text) =>
  contentOf(text).some(
    (word) =>
      !/^(nariz|oidos?|boca|garganta|ojos?|abdomen|prostata|testiculos?|pene|cuello|cabeza|aparece|parece|mire|mira|abra|revis\w+)$/.test(
        word,
      ),
  )

/** Listas de la ficha: van con un dato por línea, y ahí no se anota lo que el paciente niega. */
const NONE_KNOWN = /^(no,? )?(a )?(no|ningun[oa]?|nada)(,? nada)?( que (yo )?(sepa|recuerde))?$/
/** Resultados que trajo, que no se ven al examinar. */
const LAB =
  /\b(leucocit|nitrit|proteina c|hemoglobin|creatinin|glicemia|antigeno|psa\b|urocultivo|hematocrit|colesterol|plaquet|hematies)/
const LISTS = new Set(FIELDS.filter((field) => field.list).map((field) => field.id))
/** Campos donde un dato de más es peligroso: tienen que haberse dicho todas las palabras importantes. */
const STRICT = new Set([
  'tratamiento',
  'hipotesis',
  'examenes',
  'alergias',
  'enfermedades',
  'familiares',
  'medicamentos',
])

/** Aquí hasta un invento completo se muestra: puede ser algo que la voz oyó muy mal. */
const RISKY = new Set(['alergias', 'tratamiento', 'medicamentos'])
const SAID_BY_DOCTOR = new Set(['hipotesis', 'examenes', 'tratamiento', 'indicaciones'])

const REASONS = {
  loose: 'Se oyó suelto, sin el resto de la frase. Confirma si lo hay',
  inverted: 'Se dijo al revés',
  invented: 'No encontré esto en la conversación',
  negation: 'Nadie lo negó así en la conversación',
  denied: 'En la conversación la respuesta fue “no”',
  avoid: 'Se dijo que lo evitara',
  exam: 'Parece un examen, no un tratamiento',
  'not-exam': 'No parece un examen',
  relative: 'Parece de un familiar',
  allergy: 'Las alergias van en su campo',
  unsure: 'Se nombró y no quedó en ningún campo',
  stopped: 'Parece que ya no lo toma, o que se suspendió hoy',
}

const NOTHING =
  /^(nada|algo|alguna?|ningun[oa]?( conocid[oa]s?)?|no|none|no se (dijo|menciona|indica|encontr).*|no hay .*|no aplica|nada (especificado|mencionado|indicado))$/
/** "A la penicilina no, pero al huevo sí": en la lista de alergias va solo lo que sí da alergia. */
const onlyAllergen = (text) =>
  /\bno,? pero\b/i.test(text)
    ? text
        .replace(/^.*?\bno,? pero (?:(?:al?|a la|a los|a las) )?/i, '')
        .replace(/ s[ií](?=[.,]|$)/i, '')
        .replace(/^\p{Ll}/u, (letter) => letter.toUpperCase())
    : text

/** La IA hablando de la transcripción en vez de responder. */
const ABOUT_TALK = /^no (lo )?dijo\b|\b(transcripcion|informacion|importante notar|la consulta no)\b/
const statementsOf = (answer) =>
  answer
    .split(/\n+|;\s+|(?<=[a-zñáéíóú)]{2})\.\s+/i)
    .map((text) => text.replace(/^[\s\-*•\d]*[.)\-*•]\s+|^[\s\-*•]+/, '').replace(/[\s.,]+$/, ''))
    .map((text) => text.replace(/^ex[aá]menes(?: \p{L}+)?:\s*/iu, ''))
    .map((text) => text.replace(/^(enfermedad|diagnóstico|remedio|medicamento|examen|hábito):\s*/i, ''))
    .map((text) =>
      text
        .replace(/ mejor$/i, '')
        // "Levántarse": con "se" pegado, el infinitivo no lleva tilde.
        .replace(/\p{L}*[áéóú]\p{L}*[aei]rse(?!\p{L})/giu, (verb) =>
          verb.normalize('NFD').replace(/\u0301/g, ''),
        )
        .replace(/(\d)\.(?=\d)/g, '$1,')
        .replace(/^sí, /i, '')
        .replace(/^presión( alta)?$/i, 'Hipertensión')
        // "Le dejo tamsulosina", mal oído: "DJ tamsulosina".
        .replace(/^\p{L}{1,3} (?=(\p{L}+))/u, (start, next) => (drugsIn(next).length ? '' : start)),
    )
    .filter(
      (text) =>
        text &&
        !/^(?!Tos)\p{Lu}\p{Ll}{1,2}$/u.test(text) &&
        // A veces la IA cambia de alfabeto, o contesta "Aspirina: no".
        !/\p{Script=Cyrillic}|: no$/u.test(text) &&
        !NOTHING.test(fold(text).trim()) &&
        !ABOUT_TALK.test(fold(text)),
    )

/** "Antígeno de próstata" cuando se pidió "antígeno total y libre": vale como lo dijo el médico. */
const asOrdered = (text, talk) => {
  const said = talk.lines.join('\n').match(/ant[ií]geno total(?: y)? libre/i)?.[0]
  return said &&
    /^(ant[ií]geno|psa)( (de (la )?pr[oó]stata|prost[aá]tico))?( espec[ií]fico)?( libre)?$/i.test(text)
    ? said
    : text
}
/** "Mucha orina en la noche" no es lo mismo que levantarse a orinar. */
const asTold = (text, talk) =>
  /^much[ao]s? orinas? .*noche$/i.test(text) && talk.lines.some((line) => /levant.* orin/.test(fold(line)))
    ? 'Se levanta a orinar en la noche'
    : text

/** "Fumo cinco al día": en la ficha se escribe de él o ella. */
const PERSON = {
  vengo: 'viene',
  tuve: 'tuvo',
  uso: 'usa',
  echo: 'echa',
  quedé: 'quedó',
  noté: 'notó',
  puse: 'puso',
  fumo: 'fuma',
  tengo: 'tiene',
  tomo: 'toma',
  siento: 'siente',
  orino: 'orina',
  duermo: 'duerme',
  quedo: 'queda',
  escucho: 'escucha',
  ando: 'anda',
  estoy: 'está',
  voy: 'va',
  vomité: 'vomitó',
  boté: 'botó',
  ronco: 'ronca',
  levanto: 'levanta',
  alcanzo: 'alcanza',
  puedo: 'puede',
  canso: 'cansa',
  mareo: 'marea',
  despierto: 'despierta',
}
/** "Me duele", "me baja la presión": con "se" en vez de "le" cuando es algo que hace, como "me levanto". */
const inThirdPerson = (text) =>
  text
    .replace(/^No (?=(?:dolor|tos|mareos?|fiebre|sangre|v[oó]mitos?|mocos|ardor)(?!\p{L}))/iu, 'Niega ')
    .replace(/(?<!\p{L})(?:me )?(\p{L}+)(?!\p{L})/giu, (all, verb) => {
      const changed = PERSON[verb.toLowerCase()]
      if (!changed) return /^me /i.test(all) ? `${all[0] === 'M' ? 'Le' : 'le'} ${verb}` : all
      const said = /^me /i.test(all) ? `se ${changed}` : changed
      return /^\p{Lu}/u.test(all) ? said[0].toUpperCase() + said.slice(1) : said
    })

const ORGAN =
  /^(\p{L}+: )(?:de |al? |a la )?(laringe|garganta|pulm[oó]n|mamas?|pr[oó]stata|est[oó]mago|colon|tiroides|vejiga|ri[ñn][oó]n|test[ií]culo|lengua|h[ií]gado)$/iu
/** "¿Alguien con cáncer?" "Mi papá, de laringe": la enfermedad quedó en la pregunta. */
const withCancer = (text, lines) =>
  ORGAN.test(text) && lines.some((line) => /\bcancer\b/.test(fold(line)))
    ? text.replace(ORGAN, '$1cáncer de $2')
    : text

/** La IA contesta con la frase entera: "Operaron de la vesícula del 2019", "Familiar: asma (mamá)". */
const tidy = {
  enfermedades: (text) =>
    text.replace(
      /^(?:(?:me|le|la|lo) )?(?:operaron|operad[oa]|operaci[oó]n|cirug[ií]a|sacaron) (?:de )?(?:la |el |las |los |una |un )?/i,
      '',
    ),
  /** "A las sulfas." */
  alergias: (text) => text.replace(/^(?:es al[eé]rgic[oa] )?(?:al|a las?|a los) /i, ''),
  /** "Fumar (5 cigarros al día)." */
  anamnesis: (text) =>
    text
      .replace(/^fumar? \(([^)]+)\)$/i, 'Fuma $1')
      .replace(/^trag[oa]r? (?=los |en |solo )/i, 'Toma alcohol '),
  /** "Hipertensión: Losartán de 50." */
  medicamentos: (text) => (drugsIn(text.split(': ')[0]).length ? text : text.replace(/^[\p{L} ]+: /u, '')),
  familiares: (text) =>
    text
      .replace(
        /^(?:familiar: )?([^:]+) \((mam[aá]|pap[aá]|madre|padre|herman[oa]|abuel[oa]|t[ií][oa]|prim[oa]|hij[oa])\)$/iu,
        '$2: $1',
      )
      .replace(/^famili\p{L}+: (?=.+: )/iu, '')
      .replace(/^antecedentes? familiar(es)?: */i, '')
      // "Hermano operado de varicocele."
      .replace(/^(mam[aá]|pap[aá]|madre|padre|herman[oa]|abuel[oa]|t[ií][oa]|prim[oa]) (?=\p{L})/iu, '$1: '),
}

/** "Nariz: nistagmo": la parte del cuerpo la puso la IA y no se dijo junto al hallazgo. */
function withoutWrongLabel(text, talk) {
  const [, label, finding] = text.match(/^(\p{L}+): (.+)$/u) ?? []
  if (!label) return text
  const near = sourcesOf(finding, talk).flatMap((at) => [at, at + 1])
  const rest = finding.replace(/^(?:a?parece|se ve[ns]?) /i, '')
  return near.length && !talk.find(fold(label)).some((at) => near.includes(at)) ? rest : text
}

/** Conversación indexada para buscar rápido dónde se dijo cada cosa. */
function readTalk(rawLines) {
  const { lines: punctuated, plain: lines, asked, heard } = repairTalk(rawLines)
  /** Cada frase por partes: en "no cene tarde, levante la cabecera" el "no" es solo de lo primero. */
  const clauses = punctuated.map((line) => line.split(/[,;.](?!\d)/).map(words))
  /** La voz puso signos de pregunta: entonces lo que no los lleva no es una pregunta. */
  const marksQuestions = asked.filter(Boolean).length > 2
  const spoken = lines.map(words)
  /** Lo que se dijo después, saltándose las frases vacías. */
  const after = (index) => lines.slice(index + 1).find(Boolean)
  return {
    lines,
    punctuated,
    decisions: decisionsIn(lines, punctuated),
    heard,
    /**
     * Cuántas frases hay entre dos. No cuentan las preguntas ("¿Desde cuándo?" no separa la molestia de su
     * respuesta) ni las que quedaron vacías cuando alguien se corrigió.
     */
    apart: (a, b) =>
      lines
        .slice(Math.min(a, b), Math.max(a, b))
        .filter((line, at) => line && (!at || !punctuated[Math.min(a, b) + at].includes('?'))).length,
    find: (word) =>
      spoken.flatMap((said, index) => (said.some((other) => sameWord(word, other)) ? [index] : [])),
    /** Se dijo en una frase negativa, en una pregunta que se contestó "no", o como algo que ya dejó. */
    isDenied: (index) =>
      isNegative(lines[index]) || answersNo(after(index)) || STOPPED.test(fold(lines[index])),
    isOnlyAsked: (index) =>
      (asked[index] && !AFFIRMED.test(fold(after(index) ?? '')) && !answersNo(after(index))) ||
      ((asked[index] || !marksQuestions || lines[index].split(' ').length < 5) &&
        !isNegative(lines[index]) &&
        !TOLD.test(fold(lines[index])) &&
        answersNo(after(index))),
    /** La palabra viene justo después de "no" o "evite". */
    isAvoided: (index, word) => {
      const clause = clauses[index].find((said) => said.some((other) => sameWord(word, other))) ?? []
      const at = clause.findIndex((other) => sameWord(word, other))
      return clause.slice(Math.max(0, at - 3), at).some((before) => AVOID.test(before))
    },
  }
}

/** Las frases que respaldan un dato, en el orden en que se dijeron. */
function sourcesOf(text, talk) {
  const left = new Set(contentOf(text))
  const sources = []
  while (left.size && sources.length < 3) {
    const score = new Map()
    for (const word of left)
      for (const index of talk.find(word))
        score.set(index, (score.get(index) ?? 0) + (isNumber(word) ? 0.5 : 1))
    const [best] = [...score].sort((a, b) => b[1] - a[1] || a[0] - b[0])
    if (!best) break
    sources.push(best[0])
    for (const word of left) if (talk.find(word).includes(best[0])) left.delete(word)
  }
  return sources.sort((a, b) => a - b)
}

function isInvented(id, text, talk, isFinding = false) {
  // "Operación: hernia": el rótulo lo pone la IA.
  const content = contentOf(text).filter((word) => id !== 'enfermedades' || word !== 'operacion')
  const missing = content.filter((word) => !talk.find(word).length)
  // Un número vale si se dijo cerca del resto: "3 puff" no se respalda con "grado 3" de otra frase.
  // Un año no se confunde con otra cosa y suele venir después de una pausa.
  const places = content.filter((word) => !isNumber(word)).flatMap((word) => talk.find(word))
  const isNear = (word) => {
    const reach = /^(19|20)\d\d$/.test(word) ? 2 : 1
    return talk.find(word).some((at) => places.some((place) => talk.apart(place, at) <= reach))
  }
  if (places.length && content.some((word) => isNumber(word) && !isNear(word))) return true
  // "Cuatro meses" cuando nadie habló de meses.
  if (words(text).some((word) => /^(dias?|semanas?|mes(es)?|anos?)$/.test(word) && !talk.find(word).length))
    return true
  if (!missing.length) return false
  if (missing.length === content.length || missing.some((word) => isNumber(word) || isSerious(word)))
    return true
  return (STRICT.has(id) || isFinding) && missing.some((word) => word.length > 5)
}

const heardAs = (drug, talk) => {
  if (talk.heard.has(drug)) return talk.heard.get(drug)
  for (const line of talk.lines) {
    const guess = drugsIn(line).length ? null : guessDrug(line)
    if (guess && fold(guess.drug) === drug) return guess.heard
  }
  return null
}

/** "Si vomita mucho puede tomar…": sin la condición, el remedio se entiende distinto. */
function withCondition(text, talk) {
  const drug = drugsIn(text)[0]
  if (!drug || /\bsi\b/.test(fold(text))) return text
  const at = talk.lines.findIndex(
    (line) => drugsIn(line).includes(drug) || fold(guessDrug(line)?.drug ?? '') === drug,
  )
  if (at < 0) return text
  const said = `${talk.lines[at - 1] ?? ''} ${talk.lines[at]}`
  const condition = said.match(/(?<!\p{L})(si [^,]{3,40}?) (?:puedes?|tom[ae]|us[ae]|se toma) /iu)?.[1]
  return condition ? `${text} (${condition.toLowerCase()})` : text
}

const MOMENT =
  /^(?: de)?(?: \d+(?:,\d+)?)?(?: (?:mg|miligramos))? ((?:en la (?:mañana|noche|tarde)|en ayunas|al acostarse|cada \S+ horas)(?: y (?:en )?la noche)?)(?!\p{L})/iu
/** "Losartán de 50, en la mañana": la IA a veces deja fuera cuándo se toma. */
function withMoment(text, talk) {
  const [drug] = drugsIn(text)
  if (
    !drug ||
    /\b(comidas?|agua|alimentos|manana|noche|tarde|cada|ayunas|al dia|acostarse|si|sos)\b/.test(fold(text))
  )
    return text
  const [moment] = talk.lines.flatMap((line, index) => {
    if (!drugsIn(line).includes(drug)) return []
    const rest = line.normalize('NFC').slice(fold(line).indexOf(drug) + drug.length)
    return rest.match(MOMENT)?.[1] ?? (doseAfter(drug + rest, talk.lines[index + 1]).slice(2) || [])
  })
  return moment ? `${text} ${moment}` : text
}

const isNickname = (heard, drug) =>
  NICKNAMES.some(([pattern, meant]) => meant === drug && heard.search(pattern) === 0)

/** Lo que se oyó, y los otros remedios con los que también calza. */
const lookalikes = (heard) => (heard.includes(' ') ? [] : similarDrugs(heard))

/** Un remedio mal oído nunca se escribe solo: se propone el nombre probable y lo confirma el médico. */
function drugDoubt(text, talk) {
  const named = drugsIn(text).find((drug) => heardAs(drug, talk))
  const guess = named ? null : guessDrug(text)
  if (!named && !guess) return { text, reason: 'No conozco este remedio. Confírmalo' }
  const heard = named ? heardAs(named, talk) : guess.heard
  // "Tamsu": se sabe cuál es; solo falta que el médico lo confirme.
  if (named && isNickname(heard, named))
    return {
      text: withCondition(withMoment(text, talk), talk),
      reason: `Se oyó “${heard}”. Confirma el remedio`,
    }
  const options = lookalikes(heard)
  if (options.length > 1) {
    const spoken = named ? text.replace(/\p{L}+/gu, (word) => (fold(word) === named ? heard : word)) : text
    return {
      text: withCondition(withMoment(spoken, talk), talk),
      reason: `Se oyó “${heard}”. ¿Será ${options.slice(0, 3).join(' o ')}? Escribe cuál`,
    }
  }
  const drug =
    guess && /^\p{Lu}/u.test(heard) ? guess.drug[0].toUpperCase() + guess.drug.slice(1) : guess?.drug
  const complete = (own) => withCondition(withMoment(own, talk), talk)
  // Las dos lecturas, para que el médico elija: la propuesta y lo que se oyó.
  const other = guess ? text : text.replace(new RegExp(named, 'i'), heard)
  return {
    text: complete(guess ? text.replace(heard, drug) : text),
    ...(other !== text || guess ? { other: complete(other) } : {}),
    reason: `Se oyó “${heard}”. Confirma el remedio`,
  }
}

const CLASSES = [
  [/presion|hipertension/, 'Antihipertensivo'],
  [/azucar|diabetes/, 'Hipoglicemiante'],
  [/colesterol|trigliceridos/, 'Hipolipemiante'],
  [/dormir|sueno/, 'Hipnótico'],
]
const UNNAMED =
  /^(?:(?:toma|tomo|usa|uso) )?(?:(?:un[ao]?|el|la|las|los) )?(?:pastillas?|remedios?|medicamentos?|gotas|comprimidos?|capsulas?) (?:para|de) (?:(?:el|la|los|las) )?(.+?)(?:,? (?:que )?no (?:me )?(?:se|recuerd|acuerd).*)?$/
/** "Pastilla para la próstata": un remedio sin nombre, dicho como se anota. */
function unnamedDrug(text) {
  const [, use] = fold(text).match(UNNAMED) ?? []
  if (!use || /^\d/.test(use)) return null
  const name = CLASSES.find(([pattern]) => pattern.test(use))?.[1]
  const written = text.match(
    new RegExp(`(?:para|de) (?:(?:el|la|los|las) )?(.+?)(?:,? (?:que )?no .*)?$`, 'i'),
  )?.[1]
  return `${name ?? `Medicamento para ${/(a|as|d|ón)$/i.test(written.split(' ')[0]) ? 'la' : 'el'} ${written}`} (no recuerda el nombre)`
}

/** Pares que cambian el sentido: "menos líquido" no puede quedar como "más líquido". */
const OPPOSITES = [
  [/\b(mas|aument\w+|hart[oa]s?|mucho|bastante)\b/, /\b(menos|poc[oa]|disminu\w+|reduc\w+)\b/],
  [/\bderech[oa]s?\b/, /\bizquierd[oa]s?\b/],
  [/\bsub(ir|a|io|ido)\b/, /\bbaj(ar|e|o|ado)\b/],
]
const isInverted = (text, talk, sources) => {
  const plain = (line) => fold(line).replace(/\bmas o menos\b|\bno mas\b/g, '')
  const said = sources.map((index) => plain(talk.lines[index])).join(' ')
  // "Tome menos líquido" no es "tomar líquido" ni "no tomar".
  const less = said.match(/\bmenos (\p{L}{3,})/u)?.[1]
  if (
    less &&
    words(text).some((word) => sameWord(word, less)) &&
    !/\b(menos|poc[oa]s?|reduc\w+|disminu\w+|limit\w+|restring\w+)\b/.test(fold(text))
  )
    return true
  return OPPOSITES.flatMap(([a, b]) => [
    [a, b],
    [b, a],
  ]).some(([own, opposite]) => own.test(plain(text)) && !own.test(said) && opposite.test(said))
}

/** "Diabetes. Mi hermana tiene celiaquía": cada frase habla de alguien; "Diabetes. Mi mamá", no. */
const sentenceOf = (line, text) => {
  const parts = line.split(/(?<=[.?!]) +/)
  const at = parts.findIndex((part) => contentOf(text).some((word) => fold(part).includes(word)))
  if (at < 0) return line
  const next = parts[at + 1] ?? ''
  return next.split(' ').length <= 3 ? `${parts[at]} ${next}` : parts[at]
}
const isAboutFamily = (line) =>
  /\bfamilia\b|\bmi (mam|pap|madre|padre|herman|abuel|ti[oa]|prim)/.test(fold(line))
/** "¿Es cáncer?" "No me parece": preguntarlo no lo hace una hipótesis. */
const isRuledOut = (text, talk) => {
  const places = contentOf(text)
    .filter((word) => !/^(posible|probable|sospecha)$/.test(word))
    .map(talk.find)
  const common = places[0]?.filter((index) => places.every((found) => found.includes(index))) ?? []
  return (
    common.length > 0 &&
    !/descart/.test(fold(text)) &&
    common.every((index) => {
      if (isDiagnosis(talk.lines[index], text)) return false
      const near = fold(talk.lines.slice(index, index + 3).join(' '))
      return /\bno (me )?(parece|creo|pienso)\b/.test(near) || isAboutFamily(talk.lines[index])
    })
  )
}

const saysToKeep = (text) =>
  /\bno (suspend|dej)|\b(?<!no )(segu|continu|manten)/.test(text) ||
  (/\b(suspend|dej|no segu|no tom|no continu)/.test(text) ? false : null)

function negationProblem(id, text, talk) {
  const topics = words(text).filter(
    (word) =>
      word.length > 3 &&
      !isNumber(word) &&
      !NEGATIVE.test(word) &&
      !/^(paciente|tiene|refiere|presenta|desde|hace|anos|meses|semanas|dias|otros?|otras?|problemas?|para|como)$/.test(
        word,
      ),
  )
  // "No andar en bicicleta" por "no ande en bicicleta": basta con lo que sí se encontró.
  const said = id === 'indicaciones' ? topics.filter((word) => talk.find(word).length) : topics
  // "No, nada" a las alergias no trae más palabras que comprobar: basta con que se haya preguntado y negado.
  const deniesAllergies =
    id === 'alergias' &&
    NONE_KNOWN.test(fold(text)) &&
    talk.lines.some((line) => /alergi/.test(fold(line)) && isNegative(line))
  if (deniesAllergies) return null
  return said.length && said.every((word) => talk.find(word).some(talk.isDenied)) ? null : 'negation'
}

/** "Tomo amlodipino, y la aspirina la dejé": solo dejó el que va junto a "dejé". */
function isStopped(text, talk, sources) {
  const [drug] = drugsIn(text)
  return sources.some((index) => {
    const line = fold(talk.lines[index])
    if (!STOPPED.test(line)) return false
    if (!drug || drugsIn(line).length < 2) return true
    const parts = line.split(/ (?:y|pero|ahora) (?=(?:\w+ ){0,3}\w+)/)
    // "…celecoxib de 200, pero lo dejé": lo que no nombra remedio habla del anterior.
    for (let at = parts.length - 1; at > 0; at--)
      if (!drugsIn(parts[at]).length) parts.splice(at - 1, 2, `${parts[at - 1]} ${parts[at]}`)
    const own = parts.filter((part) => drugsIn(part).includes(drug))
    return !own.length || own.some((part) => STOPPED.test(part))
  })
}

function problemOf(id, text, talk, sources, isFinding) {
  const folded = fold(text)
  if (id === 'tratamiento' && EXAMS.test(folded)) return 'exam'
  // Seguir o suspender un remedio al revés de lo que contestó el médico.
  const decision = talk.decisions.find(({ drug }) => drugsIn(text).includes(drug))
  if (decision && id === 'indicaciones' && saysToKeep(folded) === !decision.keeps) return 'inverted'
  if (decision && id === 'medicamentos' && !decision.keeps) return 'stopped'
  if (
    id === 'examenes' &&
    !EXAMS.test(folded) &&
    !sources.some((index) => ORDERS.test(fold(talk.lines[index])))
  )
    return 'not-exam'
  if (id === 'enfermedades' && RELATIVES.test(folded)) return 'relative'
  if (
    id === 'enfermedades' &&
    sources.length &&
    sources.every((index) => {
      const said = fold(sentenceOf(talk.punctuated[index], text))
      const relative = /\bmi (mam|pap|madre|padre|herman|abuel|ti[oa]|prim|marido|senora)/
      // "Resistencia a la insulina, mi hermana es la diabética": lo dicho antes de nombrarla es del paciente.
      const before = relative.test(said) ? words(said.split(relative)[0]) : []
      if (contentOf(text).every((word) => before.some((other) => sameWord(word, other)))) return false
      return relative.test(said) && !/\b(yo(?! no)|soy|tengo|me)\b(?! asust)/.test(said)
    })
  )
    return 'relative'
  if (id === 'alergias') {
    const [allergen] = contentOf(text).filter((word) => !word.startsWith('alergi'))
    const places = allergen ? talk.find(allergen) : []
    if (places.length && places.every((index) => isFamilyAllergy(talk.punctuated[index], allergen)))
      return 'relative'
  }
  if (id === 'enfermedades' && /^(es )?alergi/.test(folded)) return 'allergy'
  if (id === 'medicamentos' && EXAMS.test(folded) && !drugsIn(text).length) return 'exam'
  if (
    id === 'medicamentos' &&
    drugsIn(text).some((drug) => {
      const places = talk.find(drug)
      return places.length && places.every((index) => isRefused(talk.lines[index], drug))
    })
  )
    return 'denied'
  if (id === 'medicamentos' && isStopped(text, talk, sources)) return 'stopped'
  if (
    (['tratamiento', 'medicamentos'].includes(id) && isUnknownDrug(text)) ||
    (id === 'indicaciones' && isUnknownDrug(text) && guessDrug(text))
  )
    return 'drug'
  // La IA reconoció un remedio que la voz oyó a medias.
  // Un apodo conocido ("la amlo") se anota y queda destacado para la repasada; lo que hubo que adivinar se pregunta.
  const isShortened = (drug) => {
    const said = talk.heard.get(drug)
    return said && drug.startsWith(fold(said).replaceAll('b', 'v'))
  }
  if (
    drugsIn(text).some(
      (drug) =>
        (talk.heard.has(drug) && !isShortened(drug)) || (!talk.find(drug).length && heardAs(drug, talk)),
    ) &&
    !drugsIn(text).every(isShortened)
  )
    return 'drug'
  if (id === 'hipotesis' && isRuledOut(text, talk)) return 'denied'
  if (isInverted(text, talk, sources)) return 'inverted'
  // "Nódulos", y nada más: la voz se pudo comer el "sin".
  if (
    isFinding &&
    words(text).length === 1 &&
    sources.length &&
    sources.every((index) => words(talk.lines[index]).length < 3)
  )
    return 'loose'
  if (isNegative(text)) return negationProblem(id, text, talk)
  if (isInvented(id, text, talk, isFinding)) return 'invented'
  const topics = contentOf(text).filter((word) => !isNumber(word))
  // Lo que receta o indica el médico no es una pregunta, aunque después venga un "no".
  const isSeen = isFinding && !topics.some((word) => SYMPTOM.test(word))
  if (!SAID_BY_DOCTOR.has(id) && !isSeen && topics.length) {
    const isDenied = /^fuma\b/.test(folded) ? talk.isDenied : talk.isOnlyAsked
    // "¿Fiebre?" "¿Enfermedades?": la voz perdió la pregunta y la respuesta; no se sabe si la tuvo.
    const isBare = (index) =>
      words(talk.lines[index]).length < 4 &&
      !AFFIRMED.test(fold(talk.lines[index])) &&
      !AFFIRMED.test(fold(talk.lines[index + 1] ?? ''))
    if (
      id === 'anamnesis' &&
      topics.some((word) => SYMPTOM.test(word)) &&
      words(text).length < 4 &&
      sources.every((index) => isBare(index) && !answersNo(talk.lines[index + 1]))
    )
      return 'loose'
    // "Si le da fiebre, vaya a urgencia" no es que tenga fiebre.
    const isAdvice = (index) => /\bsi (le|se|no|hay|tiene|aparece|presenta)\b/.test(fold(talk.lines[index]))
    const placesOf = (word) => {
      const places = talk.find(word)
      const told = places.filter((index) => !isAdvice(index))
      return told.length ? told : places
    }
    // "Fiebre no", "no he tenido fiebre".
    const isDeniedAt = (word) => (index) =>
      isDenied(index) ||
      // "Hace años dolor de cabeza." "No, nada.": preguntaron al final de la frase.
      (fold(talk.lines[index]).endsWith(folded) && !TOLD.test(folded) && answersNo(talk.lines[index + 1])) ||
      // "Al ibuprofeno sí, a la penicilina no".
      ((id === 'alergias' || SYMPTOM.test(word)) &&
        new RegExp(
          `\\b${word.startsWith('ard') ? 'ard\\w+' : word} (no|nada)\\b(?! (mucho|tanto|se|mas))`,
        ).test(fold(talk.lines[index]))) ||
      (SYMPTOM.test(word) &&
        new RegExp(`\\b(no|sin|ni) (\\w+ ){0,2}${word}\\b`).test(fold(talk.lines[index])))
    const isDeniedWord = (word) => placesOf(word).every(isDeniedAt(word))
    if (topics.every(isDeniedWord) || topics.some((word) => SYMPTOM.test(word) && isDeniedWord(word)))
      return 'denied'
  }
  // "Evite el alcohol" no es que tome.
  const isAdvised = (word) => talk.find(word).every((index) => /\bevit/.test(fold(talk.lines[index])))
  if (id === 'anamnesis' && /^(toma|bebe) alcohol$/.test(folded) && isAdvised('alcohol')) return 'invented'
  if (id === 'indicaciones' && !/\b(evit|dej|suspend)/.test(folded)) {
    // Manda la última vez que se habló de eso: los consejos van al final.
    if (
      topics.some(
        (word) =>
          !/^(puede|pueda|debe|vaya|urgencias?)$/.test(word) &&
          talk.find(word).length &&
          talk.isAvoided(talk.find(word).at(-1), word),
      )
    )
      return 'avoid'
  }
  return null
}

/**
 * @param {{ id: string, prefix?: string, answer: string, extra?: boolean, unsure?: boolean }[]} answers en orden de escritura.
 *   `extra`: de la segunda vuelta; si queda en duda se descarta, porque la frase igual se ve destacada.
 *   `loose`: salió de una frase que no estaba en la ficha, así que solo se descarta si casi todo ya está.
 *   `unsure`: se dijo, pero no está claro que vaya en ese campo.
 * @param {string[]} lines
 * @returns {{ fields: Record<string, { text: string, sources: number[],
 *   doubts: { text: string, other?: string, reason: string, sources: number[] }[], denied?: boolean }>, unused: number[] }}
 */
export function checkAnswers(answers, lines) {
  const talk = readTalk(lines)
  const fields = {}
  const seen = new Map()
  const merge = (a, b) => [...new Set([...a, ...b])].sort((x, y) => x - y)

  const accepted = []
  const topics = topicsOf(talk.lines)
  const isKnown = (id, text, share = 0.5) => {
    const places = { enfermedades: [id, 'hipotesis'], anamnesis: [id, 'motivo'] }[id] ?? [id]
    const said = accepted.filter((item) => places.includes(item.id)).flatMap((item) => words(item.text))
    const content = contentOf(text).filter((word) => !isNumber(word))
    const known = content.filter((word) => said.some((other) => sameWord(word, other)))
    return content.length > 0 && known.length >= content.length * share
  }
  /** "No siento los olores" cuando ya está "No siente los olores". */
  const isRepeated = (id, text) => {
    const own = accepted.filter((item) => item.id === id)
    const written = own.flatMap((item) => words(item.text))
    return (
      own.some((item) => isNegative(item.text)) &&
      contentOf(text).every((word) => written.some((other) => sameWord(word, other)))
    )
  }
  /** El remedio ya está en Tratamiento, quizás con otra dosis si el médico se corrigió. */
  const isPrescribed = (text) =>
    drugsIn(text).some((drug) =>
      accepted.some((item) => item.id === 'tratamiento' && drugsIn(item.text).includes(drug)),
    )
  /** La IA lo puso entre los remedios de siempre, pero solo se nombró al recetarlo. */
  const onlyPrescribed = (text) => {
    const places = drugsIn(text).flatMap(talk.find)
    return places.length > 0 && places.every((index) => isPrescription(talk.lines[index]))
  }
  /** Quedó recetado y nadie dijo que lo tomara de antes: "para el dolor, ketoprofeno…", ya casi al final. */
  const isNewToday = (text) => {
    const places = drugsIn(text).flatMap(talk.find)
    return (
      isPrescribed(text) &&
      places.length > 0 &&
      places.every(
        (index) =>
          index >= talk.lines.length / 2 &&
          topics[index] !== 'taken' &&
          !/\b(tomo|tomaba|uso|usaba|sigo|dejo)\b/.test(fold(talk.lines[index])),
      )
    )
  }
  /** La IA repite en el diagnóstico lo que el médico vio al examinar. */
  const isFinding = (text) =>
    accepted.some((item) => /^examen/i.test(item.prefix) && fold(item.text) === fold(text)) &&
    !sourcesOf(text, talk).some((index) => isDiagnosis(talk.lines[index], text))
  /** "Tomo poca agua" lo cuenta el paciente: anotarlo como consejo es decirle lo contrario. */
  const isHabit = (text) => {
    const places = sourcesOf(text, talk)
    return (
      places.length > 0 &&
      !talk.decisions.some(({ drug }) => drugsIn(text).includes(drug)) &&
      places.every(
        (index) =>
          /\b(tomo|fumo|trabajo|soy|tengo|paso|uso|ando|siento|orino|duermo|como)\b/.test(
            fold(talk.lines[index]),
          ) && !ORDERS.test(fold(talk.lines[index])),
      )
    )
  }
  /** La IA cuenta como tratamiento lo que el médico fue diciendo al examinar. */
  const isExamined = (text) => {
    const content = contentOf(text).filter((word) => !/^(mir|examin|revis)/.test(word))
    const seenThere = accepted
      .filter((item) => /^examen/i.test(item.prefix))
      .flatMap((item) => words(item.text))
    const known = content.filter((word) => seenThere.some((other) => sameWord(word, other)))
    return content.length > 1 && !drugsIn(text).length && known.length >= content.length * 0.8
  }
  /** La IA puso entre las enfermedades de antes lo que el médico recién diagnosticó. */
  const isNewDiagnosis = (text) => {
    const places = sourcesOf(text, talk)
    return places.length > 0 && places.every((index) => isDiagnosis(talk.lines[index], text))
  }
  /** "Suspender las gotitas": si se sabe cuáles, va el nombre. */
  const withDrugName = (text) => {
    const known = talk.decisions.find(({ drug, unnamed }) => unnamed && drugsIn(drug).length)
    const isBare = /^(no )?suspend\w* (?:l[oa]s? )?\p{L}+$/iu.test(text) && FORM.test(fold(text))
    return known && isBare ? known.text : text
  }
  const examStart = talk.lines.findIndex((line) => EXAM_STARTS.test(fold(line)))
  /** Bajo qué rótulo va algo que la IA dio como hallazgo del examen. */
  const labelOf = (text, prefix) => {
    if (!/^examen/i.test(prefix)) return prefix
    if (LAB.test(fold(text))) return 'Resultados: '
    const places = sourcesOf(text, talk)
    return examStart > 0 && places.length && places.every((index) => index < examStart) ? '' : prefix
  }
  for (const {
    id: asked,
    prefix: label = '',
    answer,
    extra = false,
    unsure = false,
    longer = false,
    loose = false,
  } of answers) {
    fields[asked] ??= { text: '', sources: [], doubts: [] }
    // Si parte de una lista es inventada, lo que sí se dijo no se pierde.
    // "PCR", "en orina", "para clamidia": son un solo examen.
    const joined =
      asked === 'examenes' ? answer.replace(/[\n,]+[\s\-*•]*(?=(?:en|para|con|de) )/gi, ' ') : answer
    const separated = statementsOf(fixHearing(joined)).flatMap((text) => {
      if (asked === 'examenes') return text.replace(NEXT_EXAM, ', ')
      if (asked === 'familiares') return text.split(/, *(?=\p{L}+: )/u)
      // "Hiperplasia o cáncer": una de las dos se descartó.
      const options = asked === 'hipotesis' ? text.split(/ o (?=\p{L}{4,})/iu) : [text]
      return options.some((option) => isRuledOut(option, talk)) ? options : [text]
    })
    const statements = separated.flatMap((text) =>
      text.includes(', ') &&
      (asked === 'examenes' ||
        (extra && LISTS.has(asked)) ||
        new Set(text.split(', ').map((part) => labelOf(part, label))).size > 1 ||
        isInvented(asked, text, talk))
        ? text.split(/, +(?!(?:una?o?|dos|tres|cada|\d+) )/)
        : [text],
    )
    for (const statement of statements) {
      const prefix = labelOf(statement, label)
      // "La pastilla para la presión": se anota qué es, y el médico pone el nombre si lo sabe.
      if (asked === 'medicamentos' && !drugsIn(statement).length) {
        const generic = unnamedDrug(statement)
        if (generic) {
          fields[asked].doubts.push({
            text: generic,
            reason: 'No se dijo el nombre del remedio. Si lo sabes, edítalo',
            sources: sourcesOf(statement, talk),
          })
          continue
        }
      }
      // Un examen que se pidió junto con los cuidados va en Exámenes.
      const id =
        asked === 'indicaciones' && isExam(statement)
          ? 'examenes'
          : asked === 'tratamiento' && /^evit/i.test(statement)
            ? 'indicaciones'
            : asked === 'enfermedades' && isNewDiagnosis(statement)
              ? 'hipotesis'
              : asked
      const field = (fields[id] ??= { text: '', sources: [], doubts: [] })
      const written =
        // Un resultado que trajo el paciente no es parte del examen que se pide.
        id === 'examenes'
          ? examIn(statement)
              // "Vuelva en un mes con la poligrafía", "la veo con los exámenes": es el control.
              .replace(
                /^(?:[lt][aoe] veo|nos vemos|vuelva|volver|venga|control)(?!\p{L}).*? con (?:los? |las? |el )?/iu,
                '',
              )
              .replace(/^ex[aá]menes(?: en .*)?$/i, '')
              .replace(
                /\s*\((?:[^)]*\d[^)]*|por [^)]*|[^)]*(?:pasado|anterior|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre))\)/g,
                '',
              )
              .replace(
                / (?:de|en) (?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)$/i,
                '',
              )
          : id === 'familiares'
            ? withCancer(tidy.familiares(statement), lines)
            : id === 'hipotesis'
              ? statement
                  .replace(/^\p{L}+: +/u, '')
                  .replace(/^sinónimo de /i, '')
                  .replace(/,? (?:y |pero )?no (?:es|son|parece) .*$/i, '')
              : /^examen/i.test(prefix)
                ? withoutWrongLabel(statement, talk)
                : id === 'indicaciones'
                  ? withDrugName(statement).replace(/^l[ao] ve[ro] en (.+?)(?: si .*)?$/i, 'Control en $1')
                  : id === 'enfermedades'
                    ? tidy.enfermedades(statement)
                    : tidy[id]
                      ? tidy[id](statement)
                      : statement
      if (
        !written ||
        /^algo$/i.test(written) ||
        (id === 'anamnesis' && /^(ya )?(no|sí|si|eso|nada)$/i.test(written))
      )
        continue
      const told =
        id === 'examenes' ? asOrdered(written, talk) : id === 'motivo' ? asTold(written, talk) : written
      const text = told[0].toUpperCase() + told.slice(1).replace(/(?<!\p{L})(\p{L}{4,}) \1(?!\p{L})/giu, '$1')
      if (/^examen/i.test(prefix) && !hasFinding(text)) continue
      if (
        id === 'tratamiento' &&
        (EXPLORED.test(fold(text)) ||
          SYMPTOM.test(words(text)[0]) ||
          LOOKED.test(fold(text)) ||
          EXAM_ORDER.test(fold(text)) ||
          isExamined(text))
      )
        continue
      // Un hallazgo del examen no es un diagnóstico, y un resultado que trajo no es un examen que se pide.
      if (
        id === 'hipotesis' &&
        (EXPLORED.test(fold(text)) || /\bse (palpan?|ven?|mueven?)\b/.test(fold(text)) || isFinding(text))
      )
        continue
      if (id === 'enfermedades' && LAB.test(fold(text)) && /\d/.test(text)) continue
      if (id === 'examenes' && /\b(salio|salido|dio|estaba en)\b/.test(fold(text))) continue
      const key = contentOf(text).join(' ') || fold(text)
      const others = seen.get(key) ?? []
      // Repetido en el mismo campo, o un remedio que además aparece como indicación.
      if (others.includes(id) || (id === 'indicaciones' && others.includes('tratamiento'))) continue
      // Lo de la segunda vuelta que ya está dicho con otras palabras no se repite.
      if (
        extra &&
        !longer &&
        id !== 'familiares' &&
        !isNegative(text) &&
        isKnown(id, text, loose ? 0.8 : 0.5)
      )
        continue
      if (extra && isNegative(text) && isRepeated(id, text)) continue
      if (id === 'indicaciones' && (EXAM_ORDER.test(fold(text)) || isHabit(text))) continue
      if (
        id === 'indicaciones' &&
        !isNegative(text) &&
        !/^(evit|suspend|seguir con)/i.test(text) &&
        isPrescribed(text)
      )
        continue
      // Lo que ya tomaba y hoy se suspende o sigue igual no es algo recetado hoy.
      if (
        id === 'tratamiento' &&
        talk.decisions.some(({ drug }) => drugsIn(text).includes(drug)) &&
        !drugsIn(text)
          .flatMap(talk.find)
          .some((index) => isPrescription(talk.lines[index]))
      )
        continue
      const sources = sourcesOf(text, talk)
      const problem = problemOf(id, text, talk, sources, /^examen/i.test(prefix))
      // Lo que el médico suspende hoy sale de sus remedios, pero cómo lo usaba es parte de la historia.
      const [stopped] = problem === 'stopped' ? drugsIn(text) : []
      if (talk.decisions.some(({ drug, text: told }) => drug === stopped && told.startsWith('Suspender'))) {
        field.sources = merge(field.sources, sources)
        accepted.push({ id: 'anamnesis', prefix: '', text: `Usaba ${text[0].toLowerCase()}${text.slice(1)}` })
        continue
      }
      if (problem === 'drug') {
        // Un remedio entre los cuidados también es del tratamiento, y basta con preguntarlo una vez.
        const place =
          id === 'indicaciones' ? (fields.tratamiento ??= { text: '', sources: [], doubts: [] }) : field
        const doubt = drugDoubt(text, talk)
        const [drug] = drugsIn(doubt.text)
        const isAsked = (other) => (drug ? drugsIn(other.text).includes(drug) : other.text === doubt.text)
        if (!place.doubts.some(isAsked)) place.doubts.push({ ...doubt, sources })
        continue
      }
      if (problem) {
        // Si no se dijo ni una palabra de esto, no hay nada que confirmar.
        const isBaseless = contentOf(text).every((word) => isNumber(word) || !talk.find(word).length)
        const isShown = RISKY.has(id) && (id === 'alergias' || /\d/.test(text) || drugsIn(text).length)
        // Un remedio que nadie nombró, ni parecido: no hay qué confirmar.
        if (
          problem === 'invented' &&
          id !== 'alergias' &&
          drugsIn(text).some((drug) => !talk.find(drug).length)
        )
          continue
        if (problem === 'invented' && (isBaseless || text === 'Toma alcohol') && !isShown) continue
        if (!extra) field.doubts.push({ text, reason: REASONS[problem], sources })
        continue
      }
      // La IA puso como hallazgo del médico algo que contó el paciente.
      const isTold =
        /^examen/i.test(prefix) &&
        sources.length > 0 &&
        sources.every((index) => BY_PATIENT.test(fold(talk.lines[index])))
      if (isTold && isKnown(id, text)) continue
      if (unsure) {
        field.doubts.push({ text, reason: REASONS.unsure, sources })
        continue
      }
      // "Pase a la camilla y quítese la ropa" es para examinar, no un tratamiento.
      if (
        id === 'tratamiento' &&
        /\b(camilla|quitese|subase)\b|^((la|el) )?(vesicula|prostata|vesical)\W*$/.test(fold(text))
      )
        continue
      // "Para adelgazar la sangre" no es un remedio llamado sangre.
      if (id === 'medicamentos' && /^(la )?sangre$|\bpresion en\b/.test(fold(text))) continue
      if (id === 'medicamentos' && isNewToday(text)) continue
      if (id === 'medicamentos' && onlyPrescribed(text)) {
        if (isPrescribed(text)) continue
        const treatment = (fields.tratamiento ??= { text: '', sources: [], doubts: [] })
        treatment.sources = merge(treatment.sources, sources)
        accepted.push({ id: 'tratamiento', prefix: '', text })
        continue
      }
      seen.set(key, [...others, id])
      field.sources = merge(field.sources, sources)
      // "No tiene alergias" no es un ítem de la lista de alergias: se cuenta en la anamnesis.
      const denied = LISTS.has(id) && /^(a nada|no|niega|sin|nunca|ningun[oa]?|nada)\b/.test(fold(text))
      if (denied) field.denied = true
      if (denied && NONE_KNOWN.test(fold(text))) {
        if (id === 'alergias' && !accepted.some((item) => item.text === 'No refiere alergias'))
          accepted.push({ id: 'anamnesis', prefix, text: 'No refiere alergias' })
      } else
        accepted.push({
          id: denied ? 'anamnesis' : id,
          prefix: denied || isTold ? '' : prefix,
          text:
            id === 'tratamiento'
              ? withCondition(withMoment(text, talk), talk)
              : id === 'medicamentos'
                ? withMoment(text, talk)
                : /^(anamnesis|motivo|alergias)$/.test(id) && !/[“"]/.test(text)
                  ? inThirdPerson(id === 'alergias' ? onlyAllergen(text) : text)
                  : text,
        })
    }
  }
  if (accepted.some(({ id }) => id === 'anamnesis'))
    fields.anamnesis ??= { text: '', sources: [], doubts: [] }
  /** "¿Qué remedios toma?" "Losartán": si nadie lo recetó hoy, no es del tratamiento. */
  const isUsual = ({ id, text }) =>
    id === 'tratamiento' &&
    drugsIn(text).some((drug) => {
      const places = talk.find(drug)
      return (
        (topics[places[0]] === 'taken' || places[0] < talk.lines.length * 0.6) &&
        !places.some((index) => isPrescription(talk.lines[index])) &&
        accepted.some((other) => other.id === 'medicamentos' && drugsIn(other.text).includes(drug))
      )
    })
  /** "Vaya a urgencia si se le duerme la cara", y otra vez al revés: queda la que dice más. */
  const isSaidTwice = (item) => {
    const wordsOf = (text) =>
      contentOf(text).filter(
        (word) =>
          !/^(ir|vaya|va|haga\w*|hacer\w*|lave\w*|lavar\w*|seque\w*|secar\w*|met(as?|an|erse|erte))$/.test(
            word,
          ),
      )
    const own = wordsOf(item.text)
    // La frase entera sobra si sus partes ya están por separado.
    const parts = accepted
      .filter((other) => other !== item && other.id === item.id)
      .map((other) => wordsOf(other.text))
      .filter(
        (theirs) =>
          theirs.length < own.length &&
          theirs.some((word) => !/\d/.test(word)) &&
          theirs.every((word) => own.some((w) => sameWord(word, w))),
      )
    if (
      item.id === 'indicaciones' &&
      parts.length > 1 &&
      own.every((word) => parts.flat().some((w) => sameWord(word, w)))
    )
      return true
    return (
      item.id === 'indicaciones' &&
      own.length > 0 &&
      accepted.some((other) => {
        if (other === item || other.id !== item.id || isNegative(other.text) !== isNegative(item.text))
          return false
        const theirs = wordsOf(other.text)
        if (!own.every((word) => theirs.some((w) => sameWord(word, w)))) return false
        return theirs.length > own.length || accepted.indexOf(other) < accepted.indexOf(item)
      })
    )
  }
  /** "Tiroides" sobra si ya está "Hipotiroidismo", y "Si no puede orinar" si está la frase completa. */
  const isPartOfOther = ({ id, text }) => {
    // "Se levanta mucho" sobra si ya está cuántas veces.
    if (id === 'anamnesis' && /^levant\p{L}+ .*orin/iu.test(text) && !/\d|veces/.test(text))
      return accepted.some((other) => /^Se levanta \S+ veces a orinar/.test(other.text))
    // "Familiar: cáncer" sobra si ya está "Papá: cáncer de próstata".
    if (/^famili\p{L}+: /iu.test(text)) {
      const disease = contentOf(text).filter((word) => !word.startsWith('famili'))
      return accepted.some(
        (other) =>
          other.id === id &&
          other.text !== text &&
          !/^famili/i.test(other.text) &&
          disease.every((word) => words(other.text).some((w) => sameWord(word, w))),
      )
    }
    // "Papá: cáncer de vejiga" y "Papá: murió de cáncer de vejiga".
    const [relative, disease] = fold(text).split(': ')
    if (id === 'familiares' && disease)
      return accepted.some(
        (other) =>
          other.id === id &&
          other.text.length > text.length &&
          fold(other.text).startsWith(`${relative}: `) &&
          contentOf(disease).every((word) => words(other.text).includes(word)),
      )
    const plain = (other) => fold(other).replace(/[,“”"]/g, '')
    const part = plain(text)
    const stem = contentOf(text).length === 1 && LISTS.has(id) ? part.slice(0, 6) : part
    return accepted.some(
      (other) =>
        other.id === id &&
        other.text.length > text.length &&
        stem.length > 5 &&
        plain(other.text).includes(stem),
    )
  }
  for (const [id, field] of Object.entries(fields)) {
    const own = accepted.filter(
      (item, index) =>
        item.id === id &&
        accepted.findIndex((other) => other.id === id && other.text === item.text) === index &&
        !isPartOfOther(item) &&
        !isSaidTwice(item) &&
        !isUsual(item),
    )
    const prefixes = [...new Set(own.map(({ prefix }) => prefix))].sort((a, b) => a.length - b.length)
    field.text = LISTS.has(id)
      ? own.map(({ prefix, text }) => prefix + text).join('\n')
      : prefixes
          .map((prefix) => own.filter((item) => item.prefix === prefix).map(({ text }) => text))
          .map((texts, index) => `${prefixes[index]}${texts.join('. ')}.`)
          .join('\n\n')
    // "Si le da fiebre. O sale sangre": es una sola frase.
    field.text = field.text.replace(/\. O (?=\p{Ll})/gu, ' o ')
  }

  // Un dato puesto en el campo equivocado no es una duda si además quedó en el correcto.
  const isElsewhere = (id, text) =>
    Object.entries(fields).some(([other, field]) => {
      const content = contentOf(text)
      return (
        other !== id &&
        content.length &&
        content.every((word) => words(field.text).some((w) => sameWord(word, w)))
      )
    })
  /** Lo mismo ya quedó escrito, con otro número: el médico se corrigió. */
  const isFixed = (field, text) => {
    const content = contentOf(text).filter((word) => !isNumber(word))
    return content.length && content.every((word) => words(field.text).some((w) => sameWord(word, w)))
  }
  const MISPLACED = new Set(['exam', 'not-exam', 'relative', 'allergy'].map((key) => REASONS[key]))
  for (const [id, field] of Object.entries(fields))
    field.doubts = field.doubts.filter(
      ({ text, reason }) =>
        (!MISPLACED.has(reason) || !isElsewhere(id, text)) &&
        !(reason === REASONS.invented && isFixed(field, text)) &&
        // "No suspender losartán" ya quedó.
        !(/suspend/i.test(text) && /no suspend/i.test(field.text)) &&
        // "Suspender oximetazolina" ya quedó escrito: preguntarlo de nuevo es ruido.
        !(
          reason === REASONS.stopped &&
          talk.decisions.some(
            ({ drug, text: told }) =>
              drugsIn(text).includes(drug) &&
              Object.values(fields).some((other) => other.text.includes(told)),
          )
        ) &&
        // El aviso de urgencia ya quedó, con otras palabras.
        !(id === 'indicaciones' && /^si .*urgencia/i.test(text) && /(^|\. )si .*urgencia/i.test(field.text)),
    )

  if (fields.tratamiento)
    fields.tratamiento.doubts = fields.tratamiento.doubts.filter(({ text }) => !isPrescribed(text))

  // Una alergia que se pierde es lo más grave: si se habló de alergias, tiene que verse algo.
  const allergies = fields.alergias
  if (allergies && !allergies.text && !allergies.doubts.length) {
    const sources = lines.flatMap((line, index) => {
      if (!/alergi/.test(fold(line))) return []
      // "No, ninguna que yo sepa, a los gatos sí": negó y después nombró una.
      return allergies.denied && !isMixed(fold(lines[index + 1] ?? '')) ? [] : [index, index + 1]
    })
    if (sources.length)
      allergies.doubts.push({
        text: '',
        reason: 'Se habló de alergias y no quedó nada anotado',
        sources: merge(sources, []).filter((index) => index < lines.length),
      })
  }

  // "Una ecografía y una…": pidió algo más y no se oyó.
  const cut = talk.lines.findIndex((line) => EXAMS.test(fold(line)) && / y una?$/i.test(line))
  if (cut >= 0)
    (fields.examenes ??= { text: '', sources: [], doubts: [] }).doubts.push({
      text: '',
      reason: 'Parece que se pidió otro examen y no se oyó cuál',
      sources: [cut],
    })

  // Lo que se escribió con un nombre que nadie pronunció se muestra como deducido.
  for (const id of ['medicamentos', 'tratamiento', 'alergias']) {
    const field = fields[id]
    if (!field?.text) continue
    const inferred = drugsIn(field.text).flatMap((drug) => {
      const heard = inferredFrom(drug, lines)
      const name = field.text.match(/\p{L}+/gu).find((word) => fold(word) === drug)
      return heard ? [{ drug: name, heard }] : []
    })
    if (inferred.length) field.inferred = inferred
  }

  const used = new Set(
    Object.values(fields).flatMap((f) => [...f.sources, ...f.doubts.flatMap((d) => d.sources)]),
  )
  return { fields, unused: lines.flatMap((_, index) => (used.has(index) ? [] : [index])) }
}
