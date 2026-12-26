/**
 * Revisa lo que respondió la IA contra lo que de verdad se dijo. La IA puede inventar, así que cada dato
 * se escribe solo si sus palabras están en la conversación; lo demás se muestra como duda.
 *
 * No entiende medicina: compara palabras. Por eso el médico siempre revisa.
 */

export const fold = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Palabras que dicen lo mismo en la ficha y al conversar. */
const SYNONYMS = [
  'dolor duele duelen dolia doler adolorido',
  'nasal nasales nariz',
  'facial cara',
  'auditivo auditiva oido oidos oreja escucha escucho oye oigo',
  'mama madre',
  'papa padre',
  'esposa senora mujer',
  'esposo marido',
  'cirugia cirugias operacion operaciones operado operada operaron sacaron extirpada extirpado extirpacion extirpan',
  'control controlar controlo volver vuelve vuelva vemos veo trae',
  'medicamento medicamentos remedio remedios',
  'derecho derecha',
  'izquierdo izquierda',
  'spray espray',
  'tabaco tabaquismo fuma fumo fume fumar fumaba',
  'hipertension presion hipertensa hipertenso',
  'fallecio murio',
  'congestion tapada tapado',
  'nocturno nocturna noche',
].map((group) => group.split(' '))
const canonical = new Map(SYNONYMS.flatMap((group) => group.map((word) => [word, group[0]])))

const NUMBERS =
  'cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte'
    .split(' ')
    .map((word, value) => [word, String(value)])
const numberOf = new Map([...NUMBERS, ['treinta', '30'], ['media', '5'], ['medio', '5']])

/** Palabras de redacción: que no se hayan dicho no significa que el dato sea inventado. */
const FILLER = new Set(
  `alergia alergias alergico alergica antecedente antecedentes aproximadamente cada como con consulta cuando
  desde despues dias durante ella ello entre episodio episodios esta estan este esto fisico examen hace hacia
  hasta indica leve lado mucho mucha muy niega ningun ninguna ninguno ninguna nunca paciente padece para pero
  por porque presenta previa previo que refiere realizar segun siente sobre sufre tambien tiene toma tomar
  tuvo una unos unas usar usa uso veces los las del sus debe solo sin mas`.split(/\s+/),
)

const words = (text) => fold(text).match(/\d+|[a-zñ]+/g) ?? []
const keyOf = (word) => numberOf.get(word) ?? canonical.get(word) ?? word
/** Lo que hay que encontrar en la conversación: números, y palabras con contenido. */
const contentOf = (text) =>
  words(text)
    .filter((word) => /\d/.test(word) || numberOf.has(word) || (word.length > 3 && !FILLER.has(word)))
    .map(keyOf)

/** Misma palabra aunque cambie la terminación: "roncando" y "ronca", pero no "ronquera". */
function sameWord(a, b) {
  if (a === b) return true
  if (/\d/.test(a) || /\d/.test(b)) return false
  const shorter = Math.min(a.length, b.length)
  let shared = 0
  while (shared < shorter && a[shared] === b[shared]) shared++
  return shared >= 4 && shared >= shorter * 0.65
}

const NEGATIVE = /\b(no|sin|niega|niegan|ningun[oa]?|nunca|tampoco|nada)\b/
const isNegative = (text) => NEGATIVE.test(fold(text).replace(/\bno mas\b/g, ''))
const STARTS_NEGATIVE = /^\s*(?:doctora? )?(no|ningun[oa]?|nunca|tampoco|nada)\b(?! mas\b)/
const answersNo = (line = '') => STARTS_NEGATIVE.test(fold(line))

const EXAMS =
  /radiograf|escaner|\btac\b|resonancia|tomograf|ecograf|audiometr|impedanci|timpanometr|polisomno|poligraf|hemograma|sangre|orina|cultivo|biopsia|endoscop|fibroscop|electro|\binr\b|glicemia|prick|test|examen|perfil|vectonisto|\bvhit\b|potencial/

const NOTHING = /^(nada|ningun[oa]?|no|no se (dijo|menciona|indica).*|no hay .*|no aplica)$/
const statementsOf = (answer) =>
  answer
    .split(/\n+|(?<=[a-zñáéíóú)]{2})\.\s+/i)
    .map((text) => text.replace(/^[\s\-*•\d]*[.)\-*•]\s+|^[\s\-*•]+/, '').replace(/[\s.]+$/, ''))
    .filter((text) => text && !NOTHING.test(fold(text).trim()))

/** Si parte de una lista es inventada, lo que sí se dijo no se pierde. */
const splitDoubtful = (text, isInvented) =>
  isInvented(text) && text.includes(', ') ? text.split(/, +/) : [text]

const REASONS = {
  invented: 'No encontré estas palabras en la conversación',
  negation: 'Nadie lo negó así en la conversación',
  denied: 'En la conversación la respuesta fue “no”',
  exam: 'Parece un examen, no un tratamiento',
  'not-exam': 'No parece un examen',
  relative: 'Parece de un familiar',
  allergy: 'Las alergias van en su campo',
  stopped: 'Parece que ya no lo toma',
}

const RELATIVES =
  /\b(mama|madre|papa|padre|herman[oa]s?|abuel[oa]s?|tios?|tias?|hij[oa]s?|prim[oa]s?|familiar(es)?)\b/
const STOPPED = /\b(deje|dejo|tomaba|usaba|suspendi\w*|ya no (lo |la )?(tomo|uso))\b/

/** Una letra de diferencia en una palabra larga: la IA escribió mal algo que sí se dijo. */
function isTypo(a, b) {
  if (Math.min(a.length, b.length) < 7 || Math.abs(a.length - b.length) > 1) return false
  let start = 0
  while (start < a.length && a[start] === b[start]) start++
  let end = 0
  while (end < Math.min(a.length, b.length) - start && a.at(-1 - end) === b.at(-1 - end)) end++
  return Math.max(a.length, b.length) - start - end === 1
}

/** Corrige los errores de tipeo de la IA con la palabra tal como se dijo. */
function fixTypos(text, lines) {
  const spoken = lines.flatMap((line) => line.match(/\p{L}{7,}/gu) ?? [])
  return text.replace(/\p{L}{7,}/gu, (word) => {
    if (spoken.some((other) => sameWord(fold(word), fold(other)))) return word
    return spoken.find((other) => isTypo(fold(word), fold(other))) ?? word
  })
}

/** Conversación indexada para buscar rápido dónde se dijo cada cosa. */
function readLines(lines) {
  const spoken = lines.map((line) => words(line).map(keyOf))
  const says = (index, word) => spoken[index]?.some((other) => sameWord(word, other)) ?? false
  return {
    find: (word) => spoken.flatMap((_, index) => (says(index, word) ? [index] : [])),
    /** Se dijo en una frase negativa, o en una pregunta que se contestó "no". */
    isDenied: (index) => isNegative(lines[index]) || answersNo(lines[index + 1]),
    isOnlyAsked: (index) => !isNegative(lines[index]) && answersNo(lines[index + 1]),
  }
}

/** Las frases que respaldan un dato, de la que más palabras comparte a la que menos. */
function sourcesOf(content, talk) {
  const left = new Set(content)
  const sources = []
  while (left.size && sources.length < 3) {
    const score = new Map()
    for (const word of left)
      for (const index of talk.find(word)) score.set(index, (score.get(index) ?? 0) + 1)
    const [best] = [...score].sort((a, b) => b[1] - a[1] || a[0] - b[0])
    if (!best) break
    sources.push(best[0])
    for (const word of left) if (talk.find(word).includes(best[0])) left.delete(word)
  }
  return sources.sort((a, b) => a - b)
}

function problemOf(text, kind, talk, lines, sources) {
  const content = contentOf(text)
  const folded = fold(text)
  if (kind === 'treatment' && EXAMS.test(folded)) return 'exam'
  if (kind === 'exam' && !EXAMS.test(folded)) return 'not-exam'
  if (kind === 'history' && RELATIVES.test(folded)) return 'relative'
  if (kind === 'history' && /alergi/.test(folded)) return 'allergy'
  if (kind === 'current' && sources.some((index) => STOPPED.test(fold(lines[index])))) return 'stopped'
  if (isNegative(text)) {
    // Las palabras de relleno aquí importan: "niega alergia" tiene que apoyarse en que se negó una alergia.
    const topics = words(text)
      .filter(
        (word) =>
          word.length > 3 &&
          !NEGATIVE.test(word) &&
          !['niega', 'paciente', 'tiene', 'refiere', 'presenta'].includes(word),
      )
      .map(keyOf)
    const denied = (word) => talk.find(word).some(talk.isDenied)
    return topics.length && topics.every(denied) ? null : 'negation'
  }
  if (content.some((word) => !talk.find(word).length)) return 'invented'
  const topics = content.filter((word) => !/\d/.test(word))
  if (topics.length && topics.every((word) => talk.find(word).every(talk.isOnlyAsked))) return 'denied'
  return null
}

/**
 * @param {{ id: string, kind?: string, prefix: string, answer: string }[]} answers
 * @param {string[]} lines
 * @returns {{ fields: Record<string, { text: string, sources: number[],
 *   doubts: { text: string, reason: string, sources: number[] }[] }>, unused: number[] }}
 */
export function checkAnswers(answers, lines) {
  const talk = readLines(lines)
  const fields = {}
  for (const { id, kind, prefix, answer } of answers) {
    const field = (fields[id] ??= { text: '', sources: [], doubts: [] })
    const accepted = []
    const isInvented = (text) => contentOf(fixTypos(text, lines)).some((word) => !talk.find(word).length)
    for (const statement of statementsOf(answer).flatMap((text) => splitDoubtful(text, isInvented))) {
      const raw = fixTypos(statement, lines)
      const text = raw[0].toUpperCase() + raw.slice(1)
      const sources = sourcesOf(contentOf(text), talk)
      const problem = problemOf(text, kind, talk, lines, sources)
      if (problem) field.doubts.push({ text, reason: REASONS[problem], sources })
      else if (!accepted.includes(text) && !field.text.includes(text)) {
        accepted.push(text)
        field.sources = [...new Set([...field.sources, ...sources])].sort((a, b) => a - b)
      }
    }
    if (accepted.length)
      field.text = [field.text, `${prefix}${accepted.join('. ')}.`].filter(Boolean).join('\n')
  }

  // Una alergia que se pierde es lo más grave: si se habló de alergias, tiene que verse algo.
  const allergies = fields.alergias
  if (allergies && !allergies.text && !allergies.doubts.length) {
    const sources = lines.flatMap((line, index) => (/alergi/.test(fold(line)) ? [index, index + 1] : []))
    if (sources.length)
      allergies.doubts.push({
        text: '',
        reason: 'Se habló de alergias y no quedó nada anotado',
        sources: [...new Set(sources)].filter((index) => index < lines.length),
      })
  }

  const used = new Set(
    Object.values(fields).flatMap((f) => [...f.sources, ...f.doubts.flatMap((d) => d.sources)]),
  )
  return { fields, unused: lines.flatMap((_, index) => (used.has(index) ? [] : [index])) }
}
