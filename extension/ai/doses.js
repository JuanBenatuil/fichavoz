/**
 * Las dosis que quedaron escritas, para destacarlas en la repasada: la voz puede oír "65" donde se dijo
 * "75". No cambia nada ni pregunta; solo dice cuáles mirar y cuáles no vienen así.
 */
import { drugsIn, fold } from './words.js'

/** Presentaciones habituales, en mg (la levotiroxina, en microgramos). Sin un remedio aquí, no se opina. */
const STRENGTHS = {
  levotiroxina: [25, 50, 75, 88, 100, 112, 125, 137, 150, 175, 200],
  metformina: [500, 750, 850, 1000],
  losartan: [25, 50, 100],
  enalapril: [2.5, 5, 10, 20],
  amlodipino: [2.5, 5, 10],
  atorvastatina: [10, 20, 40, 80],
  rosuvastatina: [5, 10, 20, 40],
  aspirina: [80, 81, 100, 325, 500],
  clopidogrel: [75, 300],
  empagliflozina: [10, 25],
  dapagliflozina: [5, 10],
  omeprazol: [10, 20, 40],
  paracetamol: [80, 160, 500, 650, 1000],
  ibuprofeno: [200, 400, 600, 800],
  ketorolaco: [10, 30],
  ketoprofeno: [50, 100, 150, 200],
  metamizol: [300, 500, 575, 1000],
  tamsulosina: [0.4],
  silodosina: [4, 8],
  alfuzosina: [10],
  finasterida: [1, 5],
  dutasterida: [0.5],
  solifenacina: [5, 10],
  mirabegron: [25, 50],
  tadalafilo: [2.5, 5, 10, 20],
  sildenafil: [25, 50, 100],
  cefixima: [200, 400],
  cefadroxilo: [500, 1000],
  ciprofloxacino: [250, 500, 750],
  levofloxacino: [250, 500, 750],
  nitrofurantoina: [50, 100],
  amoxicilina: [250, 500, 750, 875, 1000],
  azitromicina: [500],
  claritromicina: [250, 500],
  fluconazol: [50, 150, 200],
  loratadina: [10],
  cetirizina: [10],
  desloratadina: [5],
  prednisona: [1, 5, 20, 50],
}

/** Un número seguido de esto dice cada cuánto o cuánto tiempo, no la dosis. */
const NOT_A_DOSE =
  /^ ?(veces|vez|horas?|hrs?|dias?|semanas?|mes(es)?|anos?|gotas?|puff|al dia|comprimidos?|capsulas?|sobres?|%)\b/
const AMOUNT = /(\d+(?:,\d+)?) ?(microgramos?|mcg|miligramos?|mg|gramos?|grs?|g)?(?![\d\p{L}])/gu

/**
 * @param {string} text lo que quedó en un campo de remedios
 * @returns {{ drug: string, dose: string, exists: boolean, sentence: string }[]} `exists` es falso solo si ese
 *   remedio no viene así
 */
export function dosesIn(text = '') {
  const found = []
  for (const sentence of text.split(/\n+|\.(?:\s+|$)|;/)) {
    const folded = fold(sentence)
    const names = drugsIn(sentence)
      .map((drug) => ({ drug, at: folded.indexOf(drug) }))
      .sort((a, b) => a.at - b.at)
    for (const [index, { drug, at }] of names.entries()) {
      const rest = folded.slice(at + drug.length, names[index + 1]?.at)
      const amount = [...rest.matchAll(AMOUNT)].find(
        (match) => match[2] || !NOT_A_DOSE.test(rest.slice(match.index + match[0].length)),
      )
      if (!amount) continue
      const [, digits, unit = ''] = amount
      let value = Number(digits.replace(',', '.'))
      // "Paracetamol de 1 gramo".
      if (/^g/.test(unit) && value < 10) value *= 1000
      const written = sentence.slice(at, at + drug.length)
      found.push({
        drug: written,
        dose: `${digits}${unit ? ` ${unit}` : ''}`,
        exists: !STRENGTHS[drug] || STRENGTHS[drug].includes(value),
        sentence: sentence.trim(),
      })
    }
  }
  return found
}
