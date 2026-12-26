/** "Dos mil dieciséis" es 2016 y "siete coma dos" es 7,2: así se comparan y se escriben igual las dosis y las fechas. */

const fold = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const pairs = (from, text) => text.split(' ').map((word, index) => [word, from + index])
const UNITS = new Map(pairs(1, 'un dos tres cuatro cinco seis siete ocho nueve'))
UNITS.set('uno', 1).set('una', 1)
const TEENS = new Map([
  ...pairs(10, 'diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte'),
  ...pairs(21, 'veintiuno veintidos veintitres veinticuatro veinticinco veintiseis veintisiete veintiocho'),
  ['veintinueve', 29],
  ['veintiun', 21],
])
const TENS = new Map(
  'treinta cuarenta cincuenta sesenta setenta ochenta noventa'
    .split(' ')
    .map((word, i) => [word, 30 + i * 10]),
)
const HUNDREDS = new Map([
  ['cien', 100],
  ['ciento', 100],
  ['quinientos', 500],
  ['setecientos', 700],
  ['novecientos', 900],
  ...['dos', 'tres', 'cuatro', 'seis', 'ocho'].map((word) => [`${word}cientos`, UNITS.get(word) * 100]),
])

/** Número menor que mil que empieza en `at`: cuánto vale y dónde termina. */
function readSmall(words, at) {
  let value = 0
  let end = at
  if (HUNDREDS.has(words[end])) value += HUNDREDS.get(words[end++])
  if (TEENS.has(words[end])) return { value: value + TEENS.get(words[end]), end: end + 1 }
  if (TENS.has(words[end])) {
    value += TENS.get(words[end++])
    if (words[end] === 'y' && UNITS.has(words[end + 1])) {
      value += UNITS.get(words[end + 1])
      end += 2
    }
    return { value, end }
  }
  if (UNITS.has(words[end]) && (value || words[end] !== 'una')) value += UNITS.get(words[end++])
  return end > at ? { value, end } : null
}

function readNumber(words, at) {
  const first = words[at] === 'mil' ? { value: 1, end: at } : readSmall(words, at)
  if (!first || words[first.end] !== 'mil') return first
  const rest = readSmall(words, first.end + 1)
  return { value: first.value * 1000 + (rest?.value ?? 0), end: rest?.end ?? first.end + 1 }
}

/** Los números de una sola cifra se dejan en palabras, salvo que lleven decimales. */
export const writeNumbers = (text) => text.split('\n').map(writeLine).join('\n')

function writeLine(line) {
  // "Cuatro comocho": la voz pegó la coma.
  const parts = line
    .replace(
      /(?<=\p{L} )com[ao]?(?=(?:cero|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)(?!\p{L}))/giu,
      'coma ',
    )
    .split(/(\s+)/)
  const tokens = parts.filter((_, index) => index % 2 === 0)
  const bare = tokens.map((token) => fold(token).replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, ''))
  const isClosed = (index) => /[.,;:?!]$/.test(tokens[index])
  const out = []
  for (let at = 0; at < tokens.length;) {
    // "De quinientos, uno al día" son dos números: no se juntan a través de una coma escrita.
    const closing = tokens.findIndex((_, index) => index >= at && isClosed(index))
    const spoken = readNumber(closing < 0 ? bare : bare.slice(0, closing + 1), at)
    const whole = spoken ?? (/^\d+$/.test(bare[at]) ? { value: bare[at], end: at + 1 } : null)
    const zero = bare[at] === 'cero' ? { value: 0, end: at + 1 } : null
    const number = whole ?? zero
    if (!number) {
      out.push(tokens[at++])
      continue
    }
    let { value, end } = number
    let written = null
    if (/^com?a?$|^punto$/.test(bare[end] ?? '') && !isClosed(end - 1)) {
      const part = /^\d+$/.test(bare[end + 1])
        ? { value: bare[end + 1], end: end + 2 }
        : readSmall(bare, end + 1)
      if (part) [written, end] = [`${value},${part.value}`, part.end]
    }
    if (!written && bare[end] === 'y' && /^medi[oa]$/.test(bare[end + 1] ?? '') && value > 30)
      [written, end] = [`${value},5`, end + 2]
    // "Mil gracias" no es una cantidad; "de mil" sí.
    const isSaying = bare[at] === 'mil' && end === at + 1 && bare[at - 1] !== 'de'
    if (!written && (value < 10 || !spoken || isSaying)) {
      out.push(...tokens.slice(at, end))
    } else {
      const tail = tokens[end - 1].match(/[^\p{L}\d]+$/u)?.[0] ?? ''
      const lead = tokens[at].match(/^[^\p{L}\d]+/u)?.[0] ?? ''
      out.push(lead + (written ?? value) + tail)
    }
    at = end
  }
  return out.join(' ').replace(/(?<=\d)\.(?=\d{1,2}(?!\d))/g, ',')
}
