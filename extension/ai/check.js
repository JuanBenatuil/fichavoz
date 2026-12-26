/**
 * Revisa lo que respondió la IA contra lo que de verdad se dijo. Todo lo revisa después el médico, así que
 * aquí solo se frena lo peligroso: negaciones que nadie dijo, y remedios, dosis, alergias o diagnósticos
 * inventados. Los sinónimos y las palabras mal oídas pasan.
 *
 * No entiende medicina: compara palabras (`words.js`).
 */
import { FIELDS } from '../fields.js'
import { isPrescription } from './rescue.js'
import { contentOf, drugsIn, fixHearing, fold, isNumber, isSerious, sameWord, words } from './words.js'

const NEGATIVE = /\b(no|sin|niega|niegan|ningun[oa]?|nunca|tampoco|nada|jamas)\b/
/** "Un día no más" quiere decir "solo un día". */
const withoutNoMas = (text) => fold(text).replace(/\bno mas\b/g, '')
const isNegative = (text) => NEGATIVE.test(withoutNoMas(text))
/** "No se preocupe" o "no veo pólipos" no contestan la pregunta anterior: lo dice el médico. */
const DOCTOR_NO = /^\s*no (se preocupe|veo|se ve|hay|tiene|haga|tome|use|coma|deje|le)\b/
const answersNo = (line = '') =>
  !DOCTOR_NO.test(fold(line)) &&
  /^\s*(?:(?:doctora?|mm+|eh+|ah+|a|uy|pucha) )*(no|ningun[oa]?|nunca|tampoco|nada)\b/.test(
    withoutNoMas(line),
  )
const STOPPED = /\b(deje|dejo|dejado|tomaba|usaba|suspendi\w*|ya no (lo |la )?(tomo|uso))\b/
/** Consejos al revés: "evite acostarse de lado" no es "acostarse de lado". */
const AVOID = /^(no|evit\w*|sin|nunca|deje|dejar)$/

const RELATIVES =
  /\b(mama|madre|papa|padre|herman[oa]s?|abuel[oa]s?|tios?|tias?|hij[oa]s?|prim[oa]s?|familiar(es)?)\b/
const EXAMS =
  /radiograf|escaner|\btac\b|resonancia|tomograf|ecograf|audiometr|impedanci|timpanometr|polisomno|poligraf|hemograma|examen|orina|cultivo|biopsia|endoscop|fibroscop|electro|\binr\b|glicemia|prick|\btest\b|perfil|nistagmo|\bvhit\b|potencial/
const ORDERS = /\b(pedir|pido|pidamos|hagase|hacerse|tomese|solicito|solicitar|orden|examen)\b/

const isExam = (text) => EXAMS.test(fold(text)) && !/examen/i.test(text) && contentOf(text).length < 3

/** Listas de la ficha: van con un dato por línea, y ahí no se anota lo que el paciente niega. */
const NONE_KNOWN = /^(no|ningun[oa]?|nada)( que (yo )?(sepa|recuerde))?$/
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

const SAID_BY_DOCTOR = new Set(['hipotesis', 'examenes', 'tratamiento', 'indicaciones'])

const REASONS = {
  invented: 'No encontré esto en la conversación',
  negation: 'Nadie lo negó así en la conversación',
  denied: 'En la conversación la respuesta fue “no”',
  avoid: 'Se dijo que lo evitara',
  exam: 'Parece un examen, no un tratamiento',
  'not-exam': 'No parece un examen',
  relative: 'Parece de un familiar',
  allergy: 'Las alergias van en su campo',
  unsure: 'Se nombró y no quedó en ningún campo',
  stopped: 'Parece que ya no lo toma',
}

const NOTHING =
  /^(nada|ningun[oa]?|no|none|no se (dijo|menciona|indica|encontr).*|no hay .*|no aplica|nada (especificado|mencionado|indicado))$/
/** La IA hablando de la transcripción en vez de responder. */
const ABOUT_TALK = /\b(transcripcion|informacion|importante notar|la consulta no)\b/
const statementsOf = (answer) =>
  answer
    .split(/\n+|(?<=[a-zñáéíóú)]{2})\.\s+/i)
    .map((text) => text.replace(/^[\s\-*•\d]*[.)\-*•]\s+|^[\s\-*•]+/, '').replace(/[\s.]+$/, ''))
    .map((text) => text.replace(/^(enfermedad|diagnóstico|remedio|medicamento|examen|hábito):\s*/i, ''))
    .map((text) => text.replace(/ mejor$/i, '').replace(/^presión( alta)?$/i, 'Hipertensión'))
    .filter((text) => text && !NOTHING.test(fold(text).trim()) && !ABOUT_TALK.test(fold(text)))

const ORGAN =
  /^(\p{L}+: )(?:de |al? |a la )?(laringe|garganta|pulm[oó]n|mamas?|pr[oó]stata|est[oó]mago|colon|tiroides|lengua|h[ií]gado)$/iu
/** "¿Alguien con cáncer?" "Mi papá, de laringe": la enfermedad quedó en la pregunta. */
const withCancer = (text, lines) =>
  ORGAN.test(text) && lines.some((line) => /\bcancer\b/.test(fold(line)))
    ? text.replace(ORGAN, '$1cáncer de $2')
    : text

/** Conversación indexada para buscar rápido dónde se dijo cada cosa. */
function readTalk(rawLines) {
  const lines = rawLines.map(fixHearing)
  const spoken = lines.map(words)
  return {
    lines,
    find: (word) =>
      spoken.flatMap((said, index) => (said.some((other) => sameWord(word, other)) ? [index] : [])),
    /** Se dijo en una frase negativa, en una pregunta que se contestó "no", o como algo que ya dejó. */
    isDenied: (index) =>
      isNegative(lines[index]) || answersNo(lines[index + 1]) || STOPPED.test(fold(lines[index])),
    isOnlyAsked: (index) => !isNegative(lines[index]) && answersNo(lines[index + 1]),
    /** La palabra viene justo después de "no" o "evite". */
    isAvoided: (index, word) => {
      const at = spoken[index].findIndex((other) => sameWord(word, other))
      return spoken[index].slice(Math.max(0, at - 3), at).some((before) => AVOID.test(before))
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

function isInvented(id, text, talk) {
  const content = contentOf(text)
  const missing = content.filter((word) => !talk.find(word).length)
  // Un número vale si se dijo cerca del resto: "3 puff" no se respalda con "grado 3" de otra frase.
  const near = new Set(
    content
      .filter((word) => !isNumber(word))
      .flatMap((word) => talk.find(word).flatMap((at) => [at - 1, at, at + 1])),
  )
  if (near.size && content.some((word) => isNumber(word) && !talk.find(word).some((at) => near.has(at))))
    return true
  if (!missing.length) return false
  if (missing.length === content.length || missing.some((word) => isNumber(word) || isSerious(word)))
    return true
  return STRICT.has(id) && missing.some((word) => word.length > 5)
}

function negationProblem(text, talk) {
  const topics = words(text).filter(
    (word) =>
      word.length > 3 &&
      !isNumber(word) &&
      !NEGATIVE.test(word) &&
      !/^(paciente|tiene|refiere|presenta|desde|hace|anos|meses|semanas|dias|otros?|otras?|problemas?|para|como)$/.test(
        word,
      ),
  )
  return topics.length && topics.every((word) => talk.find(word).some(talk.isDenied)) ? null : 'negation'
}

function problemOf(id, text, talk, sources) {
  const folded = fold(text)
  if (id === 'tratamiento' && EXAMS.test(folded)) return 'exam'
  if (
    id === 'examenes' &&
    !EXAMS.test(folded) &&
    !sources.some((index) => ORDERS.test(fold(talk.lines[index])))
  )
    return 'not-exam'
  if (id === 'enfermedades' && RELATIVES.test(folded)) return 'relative'
  if (id === 'enfermedades' && /alergi/.test(folded)) return 'allergy'
  if (id === 'medicamentos' && sources.some((index) => STOPPED.test(fold(talk.lines[index]))))
    return 'stopped'
  if (isNegative(text)) return negationProblem(text, talk)
  if (isInvented(id, text, talk)) return 'invented'
  const topics = contentOf(text).filter((word) => !isNumber(word))
  // Lo que receta o indica el médico no es una pregunta, aunque después venga un "no".
  if (!SAID_BY_DOCTOR.has(id) && topics.length) {
    const isDenied = /^fuma\b/.test(folded) ? talk.isDenied : talk.isOnlyAsked
    if (topics.every((word) => talk.find(word).every(isDenied))) return 'denied'
  }
  if (id === 'indicaciones' && !/\b(evit|dej|suspend)/.test(folded)) {
    // Manda la última vez que se habló de eso: los consejos van al final.
    if (topics.some((word) => talk.find(word).length && talk.isAvoided(talk.find(word).at(-1), word)))
      return 'avoid'
  }
  return null
}

/**
 * @param {{ id: string, prefix?: string, answer: string, extra?: boolean, unsure?: boolean }[]} answers en orden de escritura.
 *   `extra`: de la segunda vuelta; si queda en duda se descarta, porque la frase igual se ve destacada.
 *   `unsure`: se dijo, pero no está claro que vaya en ese campo.
 * @param {string[]} lines
 * @returns {{ fields: Record<string, { text: string, sources: number[],
 *   doubts: { text: string, reason: string, sources: number[] }[], denied?: boolean }>, unused: number[] }}
 */
export function checkAnswers(answers, lines) {
  const talk = readTalk(lines)
  const fields = {}
  const seen = new Map()
  const merge = (a, b) => [...new Set([...a, ...b])].sort((x, y) => x - y)

  const accepted = []
  const isKnown = (id, text) => {
    const places = id === 'enfermedades' ? [id, 'hipotesis'] : [id]
    const said = accepted.filter((item) => places.includes(item.id)).flatMap((item) => words(item.text))
    const content = contentOf(text).filter((word) => !isNumber(word))
    const known = content.filter((word) => said.some((other) => sameWord(word, other)))
    return content.length > 0 && known.length >= content.length / 2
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
  for (const { id: asked, prefix = '', answer, extra = false, unsure = false } of answers) {
    fields[asked] ??= { text: '', sources: [], doubts: [] }
    // Si parte de una lista es inventada, lo que sí se dijo no se pierde.
    const statements = statementsOf(fixHearing(answer)).flatMap((text) =>
      text.includes(', ') && ((extra && LISTS.has(asked)) || isInvented(asked, text, talk))
        ? text.split(/, +/)
        : [text],
    )
    for (const statement of statements) {
      // Un examen que se pidió junto con los cuidados va en Exámenes.
      const id = asked === 'indicaciones' && isExam(statement) ? 'examenes' : asked
      const field = (fields[id] ??= { text: '', sources: [], doubts: [] })
      const written = id === 'familiares' ? withCancer(statement, lines) : statement
      const text = written[0].toUpperCase() + written.slice(1)
      const key = contentOf(text).join(' ') || fold(text)
      const others = seen.get(key) ?? []
      // Repetido en el mismo campo, o un remedio que además aparece como indicación.
      if (others.includes(id) || (id === 'indicaciones' && others.includes('tratamiento'))) continue
      // Lo de la segunda vuelta que ya está dicho con otras palabras no se repite.
      if (extra && isKnown(id, text)) continue
      if (id === 'indicaciones' && !isNegative(text) && !/^evit/i.test(text) && isPrescribed(text)) continue
      const sources = sourcesOf(text, talk)
      const problem = problemOf(id, text, talk, sources)
      if (problem) {
        if (!extra) field.doubts.push({ text, reason: REASONS[problem], sources })
        continue
      }
      if (unsure) {
        field.doubts.push({ text, reason: REASONS.unsure, sources })
        continue
      }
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
      const denied = LISTS.has(id) && isNegative(text)
      if (denied) field.denied = true
      if (denied && NONE_KNOWN.test(fold(text))) {
        if (id === 'alergias') accepted.push({ id: 'anamnesis', prefix, text: 'No refiere alergias' })
      } else accepted.push({ id: denied ? 'anamnesis' : id, prefix, text })
    }
  }
  if (accepted.some(({ id }) => id === 'anamnesis'))
    fields.anamnesis ??= { text: '', sources: [], doubts: [] }
  for (const [id, field] of Object.entries(fields)) {
    const own = accepted.filter((item) => item.id === id)
    const prefixes = [...new Set(own.map(({ prefix }) => prefix))].sort((a, b) => a.length - b.length)
    field.text = LISTS.has(id)
      ? own.map(({ prefix, text }) => prefix + text).join('\n')
      : prefixes
          .map((prefix) => own.filter((item) => item.prefix === prefix).map(({ text }) => text))
          .map((texts, index) => `${prefixes[index]}${texts.join('. ')}.`)
          .join('\n')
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
  const MISPLACED = new Set(['exam', 'not-exam', 'relative', 'allergy'].map((key) => REASONS[key]))
  for (const [id, field] of Object.entries(fields))
    field.doubts = field.doubts.filter(({ text, reason }) => !MISPLACED.has(reason) || !isElsewhere(id, text))

  if (fields.tratamiento)
    fields.tratamiento.doubts = fields.tratamiento.doubts.filter(({ text }) => !isPrescribed(text))

  // Una alergia que se pierde es lo más grave: si se habló de alergias, tiene que verse algo.
  const allergies = fields.alergias
  if (allergies && !allergies.text && !allergies.doubts.length) {
    const sources = lines.flatMap((line, index) => {
      if (!/alergi/.test(fold(line))) return []
      // "No, ninguna que yo sepa, a los gatos sí": negó y después nombró una.
      const isMixed = /\b(si|pero|salvo|excepto|solo|menos)\b/.test(fold(lines[index + 1] ?? ''))
      return allergies.denied && !isMixed ? [] : [index, index + 1]
    })
    if (sources.length)
      allergies.doubts.push({
        text: '',
        reason: 'Se habló de alergias y no quedó nada anotado',
        sources: merge(sources, []).filter((index) => index < lines.length),
      })
  }

  const used = new Set(
    Object.values(fields).flatMap((f) => [...f.sources, ...f.doubts.flatMap((d) => d.sources)]),
  )
  return { fields, unused: lines.flatMap((_, index) => (used.has(index) ? [] : [index])) }
}
