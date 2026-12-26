/**
 * Red de seguridad: datos que un modelo chico se salta y que se reconocen por cómo se dicen, como los
 * remedios, las operaciones, el tabaco y el próximo control. Solo copia trozos de lo que se dijo.
 */
import { CONDITIONS, EXAMS } from './vocabulary.js'
import { answersNo, contentOf, drugsIn, fold, guessDrug, isUnknownDrug, sameWord, words } from './words.js'

/** Una frase hablada sigue con otra cosa después de esto. */
const CUT =
  /\s(?:y (?!media|medio)|pero |porque |antes |mientras|para |sí |no |doctora?\b|con el |con la |que |le |me |nos )/i
const until = (text) => text.split(CUT)[0].trim()
/** Trozo de la frase original desde donde calza el patrón: `fold` no cambia el largo del texto. */
const from = (line, pattern) => {
  const at = fold(line).search(pattern)
  return at < 0 ? null : line.normalize('NFC').slice(at)
}

/** La voz corta en cada pausa: la dosis puede haber quedado en la frase siguiente. */
function doseAfter(rest, next = '') {
  if (!/^\S+(?: de \d+)?$/.test(rest.trim())) return ''
  const dose = next.match(
    /^(?:una?o?|dos|tres|medi[oa]|\d+) .*?(?:cada|al d[ií]a|veces).*?(?= (?:si|l[ao] veo|nos vemos|y) |$)/i,
  )
  return dose ? `, ${dose[0]}` : ''
}

const PRESCRIBED =
  /\b(le (voy a )?(dar|dejo|dejar|doy|receto|recetar|mando)|(va a|puede) (tomar|usar)|tomese|pongase|por (un|una|\d+|dos|tres|cuatro|cinco|seis|siete|ocho|diez|quince) (dias?|semanas?|mes(es)?))\b/
const TAKEN = /\b(toma|tomo|uso|usa|tomando|usando|remedios?|medicamentos?)\b/
const STOPPED = /\b(antes|tomaba|usaba|deje|(?<!\ble )dejo|sacaron|suspend\w+)\b/

const SURGERY =
  /\b(me (sacaron|operaron)|(me hice|me hicieron) (una |la )?(vasectomia|circuncision|litotricia|biopsia|rtu)|(?:(?:una|dos|tres|cuatro|\d) )?cesareas?|operacion de|operad[oa] de)\b/
/** "Mi hijo" no: en una consulta de niños, es el paciente. */
const FAMILY =
  /\bmi (mam[aá]|pap[aá]|madre|padre|herman[oa]|abuel[oa]|t[ií][oa]|prim[oa]) (?:también )?(?:es|era|tiene|tuvo|tenía|murió de|ha tenido|han tenido|sufre de) (?:una? |el |la )?(.+?)(?= y (?:mi|yo) |$)/gi
const FIRST_PERSON = /\b(me|tengo|siento|ando|estoy|escucho|vomite|tuve|amanezco)\b/
const FAMILY_FIRST = /^mi \w+ |\bme (operaron|sacaron)\b/
/** Molestias que conviene no perder. El patrón también dice si ya están en la anamnesis. */
const SYMPTOMS = [
  [/me mueve|da(n|r)? vueltas?|doy vuelta|girar/],
  [/vomit/],
  [/pit(o|ito|ido)s?\b|zumb|tinnitus/],
  [/fiebre/],
  [/duele|dolor/],
  [/sangr/],
  [/orin|mear|miccion|chorro|goteo/],
  [/\barde\b|ardor/],
  [/erecci|eyacul/],
  [/colico/],
  [/tapad/],
  [/ahog|respirar/],
  [/tos\b|\btoso\b/],
  [/escucho (menos|mal|poco|bien)/],
]
const DENIABLE = [
  [/\bca(id|yo|er)/, 'caídas'],
  [/conocimiento|desmay/, 'pérdida de conocimiento'],
  [/fiebre/, 'fiebre'],
  [/vomit/, 'vómitos'],
  [/nausea/, 'náuseas'],
  [/duele|dolor/, 'dolor'],
  [/sangr.*orin|orin.*sangr/, 'sangre en la orina'],
  [/sangr(?!.*orin)(?<!orin.*)/, 'sangrado'],
  [/\barde\b|ardor/, 'ardor al orinar'],
  [/bajado de peso/, 'baja de peso'],
  [/reflujo|acidez/, 'reflujo'],
]
const CONDITION = new RegExp(`\\b(${CONDITIONS.map(fold).join('|')})\\b`)
const SINCE =
  /desde (?:ayer|anoche)|(?:hace|desde hace) (?:como |unos |unas )?(?:\d+|una?|dos|tres|cuatro|cinco|seis|siete|ocho|diez) (?:d[ií]as?|semanas?|mes(?:es)?|años?)(?!\p{L})/iu
const TIME = /\b(dias?|semanas?|mes(es)?|anos?|ayer|anoche)\b/
const CHRONIC =
  /\b(hipertens[oa]|hipertension|diabetic[oa]|diabetes|hipotiroidismo|hipertiroidismo|asmatic[oa]|asma|epilepsia|insuficiencia renal)\b/
const DURATION = /\bdura(n)?\b/
const LASTS =
  /(?:unos |como |medio |media |un |una |\d+ |dos |tres |cinco |diez )?(?:segundos?|minutos?|horas?|d[ií]as?)(?: (?:o )?(?:medio|media|un|una|dos|tres|\d+) (?:segundos?|minutos?|horas?))?/i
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
 * @returns {{ id: string, answer: string, unsure?: boolean, quote?: boolean }[]} `unsure`: se muestra como duda.
 *   `quote`: son las palabras del paciente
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
      const answer = rest && until(rest) + doseAfter(rest, lines[index + 1])
      if (!answer) continue
      // "No tome aspirina", o "¿toma aspirina?" sin un "sí" después.
      if (new RegExp(`\\b(no|evite?|sin|suspend\\w+)\\b.{0,15}${drug}`).test(said)) continue
      if (/^(y )?(toma|usa) /.test(said) && !/^si\b/.test(after)) continue
      if (PRESCRIBED.test(said)) found.push({ id: 'tratamiento', answer })
      else if (TAKEN.test(`${before} ${said}`)) found.push({ id: 'medicamentos', answer })
      else found.push({ id: 'medicamentos', answer, unsure: true })
    }

    // Un remedio que la voz oyó a medias, dicho con su dosis: `check.js` lo deja en duda.
    const guess = isUnknownDrug(line) ? guessDrug(line) : null
    if (guess && !somewhere(fold(guess.drug)) && !somewhere(fold(guess.heard))) {
      const rest = line.slice(line.indexOf(guess.heard))
      found.push({ id: 'tratamiento', answer: until(rest) + doseAfter(rest, lines[index + 1]) })
    }

    if (SURGERY.test(said) && !/\?|^(lo|la) han/.test(said)) {
      const answer = until(from(line, SURGERY))
        .replace(/^me (hice|hicieron) (una |la )?/i, '')
        .replace(/^me /i, 'le ')
      const topics = contentOf(answer).filter(
        (word) => !/^(sacaron|operaron|operacion|operad[oa]|\d+)$/.test(word),
      )
      if (topics.length && !topics.some((word) => has('enfermedades', word)))
        found.push({ id: 'enfermedades', answer })
    }

    // "Tengo hipotiroidismo", "soy hipertenso": una enfermedad de siempre no se puede perder.
    const chronic = said.match(CHRONIC)?.[0]
    if (
      chronic &&
      (/\b(tengo|soy|sufro)\b/.test(said) || /enfermedad/.test(`${before} ${said}`)) &&
      !/\bmi (?!s)\w+ (es|tiene|era|tenia|tuvo)\b/.test(said) &&
      !new RegExp(`\\bno (\\w+ ){0,2}${chronic}`).test(said) &&
      !['enfermedades', 'anamnesis', 'hipotesis'].some((id) => has(id, chronic))
    )
      found.push({
        id: 'enfermedades',
        answer: line.normalize('NFC').slice(said.indexOf(chronic)).split(' ')[0],
      })

    for (const [, relative, rest] of line.matchAll(FAMILY)) {
      const disease = until(rest)
      if (
        contentOf(disease).length &&
        !(has('familiares', fold(relative)) && contentOf(disease).some((word) => has('familiares', word)))
      )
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

    if (/\bno fumo\b/.test(said) && !has('anamnesis', 'fuma'))
      found.push({ id: 'anamnesis', answer: 'No fuma' })

    // Lo que el paciente contó con sus palabras y no quedó: va citado.
    if (FIRST_PERSON.test(said) && !FAMILY_FIRST.test(said) && !SURGERY.test(said)) {
      const clauses = line.split(/ (?:pero|y (?=me |tengo |ando )|porque) ?/i)
      for (const clause of clauses) {
        const symptom = SYMPTOMS.find(([pattern]) => pattern.test(fold(clause)))
        if (!symptom || symptom[0].test(fold(texts.anamnesis ?? ''))) continue
        const told = clause.trim().replace(/^(?:(?:ya|sí|mire|es que|doctora?|eh|uf) )+/i, '')
        found.push({ id: 'anamnesis', answer: `Refiere: “${told}”`, quote: true })
      }
    }

    // "¿Cómo andan las erecciones?" "Hace un año que me cuesta": el tema quedó en la pregunta.
    const topic = before.match(/\b(erecciones|chorro)\b/)?.[1]
    if (topic && !has('anamnesis', topic) && !answersNo(line) && !/^bien\b/.test(said))
      found.push({
        id: 'anamnesis',
        answer: `${topic[0].toUpperCase()}${topic.slice(1)}: “${line}”`,
        quote: true,
      })

    // "Le voy a pedir un antígeno, un examen de orina y una ecografía": van varios en una frase.
    const ordered = line.match(
      /(?<!\p{L})(?:pedir|pido|pidamos|h[aá]gase|solicit\p{L}+|quiero)(?!\p{L}) (.+)/iu,
    )?.[1]
    for (const exam of ordered?.split(/,? (?:y )?(?=una? )| y |, /i) ?? []) {
      const name = until(exam.replace(/^una? /i, '')).replace(/ por .*/i, '')
      const topics = contentOf(name)
      if (
        !/^según/i.test(name) &&
        EXAMS.test(fold(name)) &&
        topics.length < 6 &&
        !topics.some((word) => has('examenes', word))
      )
        found.push({ id: 'examenes', answer: name })
    }

    // Desde cuándo: lo primero que cuenta el paciente.
    const since = index < 10 && !SURGERY.test(said) && !STOPPED.test(said) && line.match(SINCE)?.[0]
    if (since && FIRST_PERSON.test(said) && !TIME.test(fold(`${texts.motivo} ${texts.anamnesis}`)))
      found.push({ id: 'anamnesis', answer: since })

    const suspected = line.match(/descartar (?:un |una |el |la )?(.+)/i)?.[1]
    if (suspected && !texts.hipotesis)
      found.push({ id: 'hipotesis', answer: `Descartar ${until(suspected)}` })
    // Un diagnóstico que la IA no vio se ofrece, pero lo confirma el médico.
    const diagnosis = line.match(/(?:parece|puede ser|debe ser|tiene|es) (?:un |una )(.+)/i)?.[1]
    if (
      diagnosis &&
      !texts.hipotesis &&
      !FIRST_PERSON.test(said) &&
      !/\bmi \w+/.test(said) &&
      CONDITION.test(fold(until(diagnosis)))
    )
      found.push({ id: 'hipotesis', answer: until(diagnosis), unsure: true })

    // "¿Se ha caído, ha perdido el conocimiento?" "No, nada de eso."
    if (!FIRST_PERSON.test(said) && answersNo(lines[index + 1]) && !isMixed(after.slice(0, 40))) {
      const denied = DENIABLE.filter(
        ([pattern]) => pattern.test(said) && !pattern.test(fold(texts.anamnesis ?? '')),
      )
      if (denied.length)
        found.push({ id: 'anamnesis', answer: `Niega ${denied.map(([, name]) => name).join(' y ')}` })
    }

    if (DURATION.test(before)) {
      const lasts = line.match(LASTS)?.[0]
      if (lasts && !contentOf(lasts).some((word) => has('anamnesis', word)))
        found.push({ id: 'anamnesis', answer: `Dura ${lasts}` })
    }

    const maneuver = line.match(/maniobra de \p{Lu}\p{L}+/u)?.[0]
    if (maneuver && !has('tratamiento', 'maniobra')) found.push({ id: 'tratamiento', answer: maneuver })

    const urgent = line.match(/(?<!\p{L})si .*urgencias?/iu)?.[0]
    if (urgent && !has('indicaciones', 'urgencia')) found.push({ id: 'indicaciones', answer: urgent })

    // "No, ninguna, a los gatos sí" no cuenta: ahí `check.js` avisa.
    if (/alergi/.test(said) && !texts.alergias && answersNo(lines[index + 1]) && !isMixed(after))
      found.push({ id: 'alergias', answer: 'No refiere alergias' })

    const visit = said.match(NEXT_VISIT)
    const spoken = line.normalize('NFC')
    const at = visit ? said.indexOf(visit[2], visit.index) : 0
    if (
      visit &&
      !/\b(control\w*|visita|volver|vuelv\w+|regres\w+)\b/.test(fold(texts.indicaciones ?? '')) &&
      !fold(texts.indicaciones ?? '').includes(visit[2])
    )
      found.push({ id: 'indicaciones', answer: `Control en ${spoken.slice(at, at + visit[2].length)}` })
  })
  return found
}
