/**
 * Red de seguridad: datos que un modelo chico se salta y que se reconocen por cómo se dicen, como los
 * remedios, las operaciones, el tabaco y el próximo control. Solo copia trozos de lo que se dijo.
 */
import { answersNo, contentOf, drugsIn, fold, sameWord, words } from './words.js'

/** Una frase hablada sigue con otra cosa después de esto. */
const CUT =
  /\s(?:y (?!media|medio)|pero |porque |antes |mientras|para |sí |no |doctora?\b|con el |con la |que |le |me |nos )/i
const until = (text) => text.split(CUT)[0].trim()
/** Trozo de la frase original desde donde calza el patrón: `fold` no cambia el largo del texto. */
const from = (line, pattern) => {
  const at = fold(line).search(pattern)
  return at < 0 ? null : line.normalize('NFC').slice(at)
}

const PRESCRIBED =
  /\b(le (voy a )?(dar|dejo|dejar|doy|receto|recetar|mando)|va a (tomar|usar)|tomese|pongase|por (un|una|\d+|dos|tres|cuatro|cinco|seis|siete|ocho|diez|quince) (dias?|semanas?|mes(es)?))\b/
const TAKEN = /\b(toma|tomo|uso|usa|tomando|usando|remedios?|medicamentos?)\b/
const STOPPED = /\b(antes|tomaba|usaba|deje|dejo|sacaron|suspend\w+)\b/

const SURGERY =
  /\b(me (sacaron|operaron)|(?:(?:una|dos|tres|cuatro|\d) )?cesareas?|operacion de|operad[oa] de)\b/
/** "Mi hijo" no: en una consulta de niños, es el paciente. */
const FAMILY =
  /\bmi (mam[aá]|pap[aá]|madre|padre|herman[oa]|abuel[oa]|t[ií][oa]|prim[oa]) (?:también )?(?:es|era|tiene|tuvo|tenía|murió de|sufre de) (?:una? |el |la )?(.+?)(?= y (?:mi|yo) |$)/gi
const SMOKING = /\b(fum\w+|cigarr\w*|tabaco)\b/
const SMOKED = /\b(fumaba|fume|dej[eo])\b/
const NEXT_VISIT =
  /\b(nos vemos|control|controlo|vuelv[ae]|venga|l[ao] veo|volver)\b.*?\b(?:en|dentro de) ((?:\d+|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|diez|quince) (?:dias?|semanas?|mes(?:es)?|anos?))\b/

/** Después de negar, nombró algo. */
export const isMixed = (reply) => /\b(si|pero|salvo|excepto|solo|menos)\b/.test(reply)

/** El médico lo está recetando hoy; no es algo que el paciente ya tome. */
export const isPrescription = (line) => PRESCRIBED.test(fold(line)) && !TAKEN.test(fold(line))

/**
 * @param {Record<string, string>} texts lo que ya quedó en cada campo
 * @param {string[]} lines la conversación, ya corregida
 * @returns {{ id: string, answer: string, unsure?: boolean }[]} `unsure`: se muestra como duda
 */
export function rescue(texts, lines) {
  const found = []
  const has = (id, word) => words(texts[id] ?? '').some((other) => sameWord(word, other))
  const somewhere = (word) => Object.keys(texts).some((id) => has(id, word))

  lines.forEach((line, index) => {
    const said = fold(line)
    const before = fold(lines[index - 1] ?? '')
    const after = fold(lines[index + 1] ?? '')

    for (const drug of drugsIn(line)) {
      if (somewhere(drug) || STOPPED.test(said) || /alergi/.test(said)) continue
      if (/alergi/.test(before) && !PRESCRIBED.test(said)) continue
      const rest = from(line, new RegExp(`\\b${drug}\\b`))
      const answer = rest && until(rest)
      if (!answer) continue
      if (PRESCRIBED.test(said)) found.push({ id: 'tratamiento', answer })
      else if (TAKEN.test(`${before} ${said}`)) found.push({ id: 'medicamentos', answer })
      else found.push({ id: 'medicamentos', answer, unsure: true })
    }

    if (SURGERY.test(said) && !/\?|^(lo|la) han/.test(said)) {
      const answer = until(from(line, SURGERY)).replace(/^me /i, 'le ')
      const topics = contentOf(answer).filter(
        (word) => !/^(sacaron|operaron|operacion|operad[oa]|\d+)$/.test(word),
      )
      if (topics.length && !topics.some((word) => has('enfermedades', word)))
        found.push({ id: 'enfermedades', answer })
    }

    for (const [, relative, rest] of line.matchAll(FAMILY)) {
      const disease = until(rest)
      if (contentOf(disease).length && !contentOf(disease).some((word) => has('familiares', word)))
        found.push({ id: 'familiares', answer: `${relative}: ${disease}` })
    }

    if (SMOKING.test(said) && !has('anamnesis', 'fuma') && !found.some(({ smoking }) => smoking)) {
      const reply = SMOKED.test(said) ? line : SMOKED.test(after) ? lines[index + 1] : null
      const since = reply?.match(/hace .*?años?|(?:el|en) \d{4}/i)?.[0]
      if (reply)
        found.push({ id: 'anamnesis', answer: `Dejó de fumar${since ? ` ${since}` : ''}`, smoking: true })
      else if (
        /\bfum[ao]\b/.test(said) &&
        !/\bno fum/.test(said) &&
        /^(si|como|un|una|medi[oa]|\d+|dos|tres|cuatro|cinco)\b/.test(after)
      )
        found.push({
          id: 'anamnesis',
          answer: `Fuma ${until(lines[index + 1].replace(/^sí\s*/i, ''))}`,
          smoking: true,
        })
    }

    // "No, ninguna, a los gatos sí" no cuenta: ahí `check.js` avisa.
    if (/alergi/.test(said) && !texts.alergias && answersNo(lines[index + 1]) && !isMixed(after))
      found.push({ id: 'alergias', answer: 'No refiere alergias' })

    const visit = said.match(NEXT_VISIT)
    const spoken = line.normalize('NFC')
    const at = visit ? said.indexOf(visit[2], visit.index) : 0
    if (
      visit &&
      !/\b(control\w*|visita|volver|vuelve|semanas?|mes(es)?)\b/.test(fold(texts.indicaciones ?? ''))
    )
      found.push({ id: 'indicaciones', answer: `Control en ${spoken.slice(at, at + visit[2].length)}` })
  })
  return found
}
