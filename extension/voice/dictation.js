import { FIELDS } from '../fields.js'

/** Quita tildes y mayúsculas sin cambiar el largo, para poder cortar el texto original por posición. */
export function fold(text) {
  return Array.from(text, (char) => {
    const base = char.normalize('NFD')[0].toLowerCase()
    return base.length === char.length ? base : char
  }).join('')
}

const byLength = (a, b) => b.length - a.length
const fieldByWord = new Map(FIELDS.flatMap((f) => [...f.keywords, ...f.phrases].map((word) => [word, f.id])))
const allWords = [...fieldByWord.keys()].sort(byLength).join('|')
const phrases = FIELDS.flatMap((f) => f.phrases)
  .sort(byLength)
  .join('|')

// Al empezar una frase o tras "campo" vale cualquier palabra clave. En medio de una frase solo
// las inconfundibles: "ha tenido tratamiento con…" no debe saltar a Tratamiento.
const SWITCH = new RegExp(
  `(?:(?<=^\\s*|[.!?;\\n]\\s*)|\\bcampo\\s+(?:de\\s+)?)(${allWords})\\b[\\s:,.]*|\\b(${phrases})\\b[\\s:,.]*`,
  'g',
)

/**
 * Reparte un trozo de dictado entre los campos.
 * @param {string} spoken texto reconocido
 * @param {string} active campo donde se venía dictando
 * @returns {{ parts: { field: string, text: string }[], active: string }}
 */
export function splitDictation(spoken, active) {
  const original = spoken.normalize('NFC')
  const parts = []
  let field = active
  let from = 0
  const push = (to) => {
    const text = original.slice(from, to).trim()
    if (text) parts.push({ field, text })
  }
  for (const match of fold(original).matchAll(SWITCH)) {
    push(match.index)
    field = fieldByWord.get(match[1] ?? match[2])
    from = match.index + match[0].length
  }
  push(original.length)
  return { parts, active: field }
}

/** Agrega lo dictado al final del texto, con mayúscula al empezar una frase y "punto aparte" como salto. */
export function appendDictation(existing, spoken) {
  const addition = spoken
    .replace(/[\s,.]*\bpunto (?:y )?aparte\b[\s,.]*/gi, '.\n')
    .replace(/[\s,.]*\bpunto seguido\b[\s,.]*/gi, '. ')
    .replace(/([.!?]\s+)(\p{Ll})/gu, (_, stop, letter) => stop + letter.toUpperCase())
    .replace(/^[ \t]+|[ \t]+$/g, '')
  if (!addition) return existing
  const base = existing.replace(/[ \t]+$/, '')
  const startsSentence = base === '' || /[.!?\n]$/.test(base)
  const text = startsSentence ? addition[0].toUpperCase() + addition.slice(1) : addition
  const glue = base === '' || base.endsWith('\n') || /^[.,;:]/.test(text) ? '' : ' '
  return base + glue + text
}
