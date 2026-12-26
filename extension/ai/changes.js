/**
 * Decide si una respuesta que se adelantó durante la consulta sigue valiendo, o si hay que preguntar de nuevo.
 * Ante la duda, se pregunta: ahorrar un segundo no vale un dato viejo.
 */
import { isQuestion } from './repair.js'
import { CHRONIC, CONDITIONS } from './vocabulary.js'
import { contentOf, drugsIn, fold, isUnknownDrug, sameWord, words } from './words.js'

/** Lo que se dice al despedirse. "Nos vemos en un mes" no calza entero: queda el mes. */
const FAREWELL =
  /\b(muchas|muchisimas|mil|gracias|de nada|doctor[a]?|hasta luego|chao|adios|nos vemos|(que )?(este|estes|le vaya|te vaya) (muy )?bien|que tenga (un )?buen(a)? (dia|tarde|noche)|buen(os|as)? (dias?|tardes?|noches?)|cuidese|cuidate|igualmente|permiso|perfecto|listo|ya|bueno|ok|okey|de acuerdo|muy amable)\b/g
const saysSomething = (line) => /[\p{L}\d]{2}/u.test(fold(line).replace(FAREWELL, ' '))

/** Alguien se está corrigiendo, y puede ser sobre algo que se dijo mucho antes. */
const CORRECTS =
  /\b(perdon\w*|mentira|miento|en (realidad|verdad)|mejor dicho|mas bien|equivo\w+|confund\w+|al reves|(?<!de )acuerdo|acorde|olvid\w+|corrij\w+|corrige|no (era|eran|es cierto|fue|fueron)|esper[ea]|ya no|al final|antes (le )?dije|le dije)\b/

const CONDITION = new RegExp(`\\b(${CONDITIONS.map(fold).join('|')})\\b`)
const has = (pattern) => (line) => pattern.test(line)
const namesDrug = (line) => drugsIn(line).length > 0 || isUnknownDrug(line)

/**
 * De qué hay que hablar para que cambie lo que se sabe del paciente desde antes. Lo de hoy (síntomas, examen,
 * diagnóstico y plan) no está aquí: eso se pregunta de nuevo siempre que se diga algo más.
 */
const TOPICS = {
  motivo: has(/\b(vengo|vine|viene|traigo|trae|motivo|consulta|preocupa\w*|molest\w+)\b/),
  habitos: has(
    /\b(trabaj\w*|dedic\w*|oficio|jubil\w*|pension\w*|soy|turnos?|fum\w*|cigarr\w*|tabaco|vape\w*|alcohol|tragos?|copas?|vinos?|cervezas?|pisco|bebe|bebo|tomo|toma)\b/,
  ),
  alergias: (line) =>
    namesDrug(line) ||
    /\b(alerg\w*|ronchas?|hinch\w*|brot\w*|reaccion\w*|urticaria|picazon|(cae|caen|hace|hacen) mal|latex|mariscos?|penicilina)\b/.test(
      line,
    ),
  enfermedades: (line) =>
    CONDITION.test(line) ||
    CHRONIC.test(line) ||
    /\b(enferm\w*|sufr\w*|padec\w*|diagnosticar\w*|control\w*|tengo|tiene|tuve|tuvo|cronic\w*)\b/.test(line),
  operaciones: has(
    /\b(oper\w*|cirug\w*|sac\w*|hernias?|cesareas?|pabellon|pusieron|instalaron|marcapasos?|stent|vasectomia|apendic\w*|vesicula|amigdal\w*|hicieron|hice)\b/,
  ),
  familiares: has(
    /\b(famili\w*|mama|papa|madre|padre|padres|papas|herman\w*|abuel\w*|ti[oa]s?|prim[oa]s?|hij[oa]s?|hered\w*)\b/,
  ),
  medicamentos: (line) =>
    namesDrug(line) ||
    /\b(tom\w*|uso|usa|usaba|remedios?|pastillas?|medicament\w*|gotas|inyec\w*|inhalador\w*|crema|dosis|mg|miligramos|suspend\w*)\b/.test(
      line,
    ),
}

/** Si de algo no se habló ni una palabra, preguntarlo solo gasta tiempo. El motivo siempre está. */
export const isMentioned = ({ topic }, lines) =>
  topic === 'motivo' || !TOPICS[topic] || lines.some((line) => TOPICS[topic](fold(line)))

/**
 * Una respuesta se entiende con la pregunta, que pudo quedar antes: "¿Alergias?" "Al látex". La voz de Chrome no
 * pone puntuación, así que ahí la frase anterior siempre puede ser la pregunta.
 */
const contextOf = (lines, index) => {
  const before = lines.slice(0, index).filter(Boolean).slice(-2)
  const isShort = words(lines[index] ?? '').length < 5
  return isShort ? before : before.slice(-1).filter((line) => isQuestion(line) || !/[.!…]$/.test(line))
}

/**
 * @param {{ topic?: string }} question
 * @param {{ answer: string, lines: string[] }} before con qué conversación se contestó
 * @param {string[]} lines la conversación de ahora, frase por frase en los mismos lugares
 */
export function canChange({ topic }, before, lines) {
  const count = Math.max(lines.length, before.lines.length)
  const changed = Array.from({ length: count }, (_, index) => index).filter(
    (index) => (lines[index] ?? '') !== (before.lines[index] ?? ''),
  )
  // Lo que ya no está también cuenta: la respuesta pudo salir de ahí.
  const news = changed.flatMap((index) => [lines[index], before.lines[index]]).filter(Boolean)
  if (!news.some((line) => saysSomething(line))) return false
  // El motivo puede aparecer con cualquier molestia que se cuente más tarde.
  if (topic === 'motivo' && !contentOf(before.answer.replace(/^\W*(nada|ningun[oa]?)\b/i, '')).length)
    return true
  if (!TOPICS[topic] || news.some((line) => CORRECTS.test(fold(line)))) return true

  const around = changed.flatMap((index) => contextOf(lines, index))
  if ([...news, ...around].some((line) => TOPICS[topic](fold(line)))) return true
  const answered = contentOf(before.answer)
  return news.some((line) => contentOf(line).some((word) => answered.some((other) => sameWord(word, other))))
}
