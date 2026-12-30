/**
 * Lo que se dijo y no quedó en ningún campo. Los hallazgos del examen se copian tal cual; lo demás se le
 * vuelve a preguntar a la IA, pero suelto: si ve otra vez la consulta entera, repite lo que ya anotó.
 */
import { isQuestion } from './repair.js'
import { DIAGNOSED, EXAM_STARTS, FINDING, STOP_IT, isDecision, topicsOf } from './rescue.js'
import { contentOf, drugsIn, fold, isNegative, sameWord, words } from './words.js'

/** Más trozos que esto son conversación, y cada uno alarga la espera. */
const MAX_PIECES = 10
/** Aquí el médico ya dejó de examinar. */
const EXAM_ENDS =
  /\b(es|son|tiene|tienes|parece) (un|una|unos|unas)\b|\b(les?|te) (voy|vamos|pido|dejo|receto|indico|mando)\b|^(vas?|puedes?) a\b|\b(pedir|pido|hagase|tomese)\b/
const BY_PATIENT = /\b(me|mi|yo|tengo|tuve|siento|ando|estoy)\b/
/** Lo que se le pide para examinarlo, o lo que se dice mientras. */
const ASIDE =
  /\b(camilla|quite\w*|vestirse|examin\w+|abr[ae]|respir[ae]|puje|tosa|voy a (ver|mirar)|dejeme|adelante|pase|sientese|asiento)\b/
const GREETING =
  /^(hola|buen[oa]s?|don|senora?|gracias|permiso|ya|listo|ok|mas o menos|bien,? doctora?)\b(?!.*\b(me|tengo|siento)\b)/
const SEEN = /^(no|sin) \w+|\bno (se )?(ven?|veo|hay|palpo?a?n?|sienten?)\b/
const PICTURED = /\b(se (ven?|mueven|palpan?)|hay|esta|estan)\b/

/** Un consejo manda algo; "todavía no, hay que ver el resultado" es conversación. */
const ADVICE =
  /^(y |pero |ademas |mejor |tambien )?((no|nada de|evit\w*|trat[ae]|haga\w*|haz|us[ae]|tom[ae]|com[ae]|dej[ae]|cuid\w+|control[ae]\w*|ve[ae]?|vay[ae]|anda|trai?g?[ae]\w*|guard[ae]\w*|manten\w*|descans[ae]|dorm\w+|duerm[ae]|camin[ae]|lav[ae]\w*|pong[ae]\w*|ponte|aplic\w+|convers[ae]|habl[ae]|consult[ae]|antes de|si)\b|\w{3,}(ese|ate|ete|elo|ela|alo|ala)\b)|\b(tiene|tienes|hay) que\b|\b(debe|debes|que (no )?(vaya|duerma|use|tome|coma))\b/
const TALK =
  /\bverguenza\b|\bno (me acuerdo|se (cual|cuanto|como))$|\bvoy a\b|^(todavia|primero|le habia pasado$|ganas? \w+$|para (la|ese|este|esta))\b/
/** Una respuesta de tiempo no se entiende sin saber de qué: "¿Hace cuánto?" "Unos dos meses." */
const HOW_LONG = /\b(hace cuanto|desde cuando|cuanto tiempo|cuant[oa]s)\b/
/** "Me echo cuatro veces al día": de qué, lo dijo antes. */
const USES_IT = /^(si )?me (l[oa]s? )?(echo|tomo|pongo|aplico)\b/
/** "Que no me acuerdo cómo se llama" hace que la IA descarte el resto. */
const FORGOTTEN = /,? (?:que |pero )?no (?:me acuerdo|sé|recuerdo) (?:de )?(?:cómo|cuál|el nombre)[^,.]*/iu
/** Un remedio del que no sabe el nombre: "una para dormir, chiquitita". */
const NAMELESS = /^(y )?(otra|otro|unas?|unos?|la|el)( \w+)? (para|de) /
/** Un "no" a esto se anota en su lista, o no se anota. */
const LISTED = /alergi|enfermedad|remedios?\b|medicamento|operad|operaci/
const NOT_TOLD = new Set(['indicaciones', 'tratamiento', 'examenes'])

const coverage = (text, written) => {
  const said = words(written)
  const content = contentOf(text)
  return content.length
    ? content.filter((word) => said.some((other) => sameWord(word, other))).length / content.length
    : 1
}
const isCovered = (text, written) => {
  const said = words(written)
  return contentOf(text).every((word) => said.some((other) => sameWord(word, other)))
}

/** Desde y hasta qué frase examina el médico. Sin examen, `from` es donde empieza el diagnóstico. */
function examOf(lines) {
  const folded = lines.map((line) => fold(line).replace(/[.,]+$/, ''))
  const start = folded.findIndex((line) => EXAM_STARTS.test(line))
  const after = Math.max(start, Math.floor(lines.length / 3))
  const end = folded.findIndex(
    (line, index) => index > after && (EXAM_ENDS.test(line) || DIAGNOSED.test(line)) && !line.endsWith('?'),
  )
  const to = end < 0 ? lines.length : end
  return { from: start < 0 ? to : start, to }
}

/**
 * @param {string[]} lines la conversación ya corregida, con su puntuación
 * @param {number[]} unused las frases que no respaldan ningún campo
 * @param {Record<string, { text: string }>} fields lo que ya quedó
 */
export function leftoversOf(lines, unused, fields) {
  const exam = examOf(lines)
  const noted = Object.values(fields)
    .map(({ text }) => text)
    .join('\n')
  const examined = fields.anamnesis?.text.match(/Examen físico: .*/)?.[0] ?? ''

  const findings = lines.slice(exam.from, exam.to).flatMap((line) =>
    isQuestion(line)
      ? []
      : line
          .split(/[.,;:] +/)
          .map((part) => part.replace(/[.,;]+$/, '').trim())
          .filter((part) => {
            const said = fold(part)
            return (
              contentOf(part).length &&
              !BY_PATIENT.test(said) &&
              !ASIDE.test(said) &&
              (FINDING.test(said) || SEEN.test(said) || PICTURED.test(said)) &&
              !isCovered(part, examined)
            )
          })
          .map((part) => part.replace(/^no hay /i, 'Sin ')),
  )

  const told = Object.entries(fields)
    .filter(([id]) => !NOT_TOLD.has(id))
    .map(([, { text }]) => text)
    .join('\n')
  const free = new Set(unused)
  const topics = topicsOf(lines)
  const nameless = []
  const pieces = lines
    .flatMap((line, index) => {
      if (!line || (index >= exam.from && index < exam.to)) return []
      const said = fold(line).replace(/[.,;]+$/, '')
      if (isQuestion(line) || ASIDE.test(said) || GREETING.test(said) || TALK.test(said)) return []
      if (isDecision(lines, index)) return []
      const isPatient = index < exam.from
      if (!isPatient) {
        const isMissing = free.has(index) && contentOf(line).length > 1 && !isCovered(line, noted)
        return isMissing && ADVICE.test(said) ? [{ id: 'indicaciones', text: line }] : []
      }
      const before = lines[index - 1] ?? ''
      const asked = isQuestion(before) ? before : ''
      if (/alergi/.test(fold(asked)) || (LISTED.test(fold(asked)) && isNegative(line))) return []
      if (!asked && contentOf(line).length < 2) return []
      const whole = isNegative(line) && contentOf(line).length < 2 ? `${asked} ${line}` : line
      // Una frase citada en otro campo no basta: el gato que hay que sacar de la pieza no dice desde cuándo está.
      if (free.has(index) ? isCovered(whole, noted) : coverage(whole, told) > 0.34) return []
      if (
        topics[index] === 'taken' &&
        NAMELESS.test(said) &&
        !drugsIn(line).length &&
        words(line).length < 14
      ) {
        nameless.push(line.replace(FORGOTTEN, '').replace(/[.,]+$/, ''))
        return []
      }
      const needs = asked ? HOW_LONG.test(fold(asked)) && 2 : USES_IT.test(said) && 1
      const about = needs && !isQuestion(lines[index - needs] ?? '') ? (lines[index - needs] ?? '') : ''
      // "Suspenda ese espray" lo manda el médico, aunque todavía no examine.
      const isOrder = !asked && STOP_IT.test(said) && !BY_PATIENT.test(said)
      return [
        {
          id: isOrder ? 'indicaciones' : 'anamnesis',
          text: `${about} ${asked} ${line.replace(FORGOTTEN, '')}`.trim(),
        },
      ]
    })
    .slice(0, MAX_PIECES)
  return { findings, nameless, pieces }
}

export const askLeftovers = (pieces) =>
  `Estos trozos son de otra consulta y faltan en la ficha:\n${pieces.map(({ text }, index) => `${index + 1}. ${text}`).join('\n')}\nEscribe el dato de salud de cada trozo en una línea corta, con su número y las mismas palabras. Si un trozo no tiene, pon: nada.`

export const LEFTOVERS_EXAMPLE = [
  {
    role: 'user',
    content: askLeftovers([
      { text: '¿Usa lentes? Sí, desde chico.' },
      { text: 'Uy, qué frío hace hoy.' },
      { text: '¿Se marea? No, nada.' },
      { text: 'Me tomé un té de manzanilla y no me hizo nada.' },
      { text: 'No cargue bolsas pesadas.' },
    ]),
  },
  {
    role: 'assistant',
    content:
      '1: Usa lentes desde chico\n2: nada\n3: Niega mareos\n4: Tomó té de manzanilla sin mejoría\n5: No cargar bolsas pesadas',
  },
]

/** La IA a veces se salta un trozo y corre la numeración: manda de qué trozo son las palabras. */
export const readLeftovers = (answer, pieces) =>
  answer.split('\n').flatMap((line) => {
    const [, number, text] = line.match(/^\s*(\d+)\s*[:.)-]+\s*(.+)$/) ?? []
    // A veces copia también la pregunta.
    const said = text?.replace(/^.*\?\s*/, '')
    if (!said || /^nada\b/i.test(said)) return []
    const [best] = pieces
      .map((piece, index) => ({
        piece,
        score: coverage(said, piece.text) + (index === number - 1 ? 0.1 : 0),
      }))
      .sort((a, b) => b.score - a.score)
    return best?.score >= 0.5 ? [{ id: best.piece.id, answer: said, extra: true, loose: true }] : []
  })
