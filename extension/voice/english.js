/**
 * El modelo entiende muchos idiomas y no deja elegir uno: con el médico lejos del micrófono puede seguir en
 * inglés a media frase. Estas palabras no existen en español, así que oírlas quiere decir que se cambió.
 */
const ENGLISH = new Set(
  `the and with is are of very not in to you for it that have was yes we my this what or from an on at be she
  they there but if his her your by were had does did will can so then when which who how all more also just
  like know okay although well it's i'm that's don't i've you've i one two three any over since pardon days
  weeks minutes because take i'll we're let's now examined blanket vesicle listen`.split(/\s+/),
)
export const isEnglish = (word) => ENGLISH.has(word.toLowerCase())

/** Lo que el modelo escribe cuando solo hay ruido: "Yeah.", "Mm-hmm." */
export const isNoise = (text) => /^[^\p{L}]*((yeah|uh|um|hm+|m+-?hm+|huh)[^\p{L}]*)+$/iu.test(text)

/** Cuántas palabras en inglés tiene un texto. */
export const englishIn = (text) => (text.match(/[\p{L}']+/gu) ?? []).filter(isEnglish).length
