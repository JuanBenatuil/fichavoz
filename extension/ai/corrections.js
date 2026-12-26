/**
 * Las correcciones que el médico dicta después: "pusiste 7 días y eran 10, y te faltó que es alérgico al látex".
 * La IA separa lo dicho en cambios de una línea. Este archivo decide a qué dato de la ficha se refiere cada uno,
 * descarta lo que no se dictó y lo aplica sin tocar el resto del texto.
 */
import { FIELDS } from '../fields.js'
import { planOf } from './plan.js'
import {
  contentOf,
  drugsIn,
  fixHearing,
  fold,
  isNegative,
  isNumber,
  isSerious,
  isTerm,
  repairDrugs,
  repairTerms,
  sameWord,
  words,
} from './words.js'

const EXAM = 'Examen físico: '
const SURGERY = 'Operación: '
const PLAN = 'Plan: '

/** Las partes de la ficha, como se le nombran a la IA. `prefix`: comparte el campo con otra parte. */
const PARTS = [
  { id: 'motivo', name: 'Motivo', said: /^motivo/ },
  { id: 'anamnesis', name: 'Anamnesis', said: /^(anamnesis|historia|sintoma|habito)/ },
  { id: 'anamnesis', name: 'Examen físico', said: /^examen fisico|^hallazgo/, prefix: EXAM },
  { id: 'hipotesis', name: 'Diagnóstico', said: /^(diagnostico|hipotesis)/ },
  { id: 'examenes', name: 'Exámenes pedidos', said: /^examen/ },
  { id: 'tratamiento', name: 'Tratamiento', said: /^(tratamiento|receta)/ },
  { id: 'indicaciones', name: 'Indicaciones', said: /^(indicacion|control|cuidado)/ },
  { id: 'alergias', name: 'Alergias', said: /^alergia/ },
  { id: 'enfermedades', name: 'Enfermedades', said: /^(enfermedad|antecedente)/ },
  { id: 'enfermedades', name: 'Operaciones', said: /^(operaci|cirugia)/, prefix: SURGERY },
  { id: 'familiares', name: 'Familiares', said: /^(familia|antecedentes familiares)/ },
  { id: 'medicamentos', name: 'Medicamentos que toma', said: /^(medicamento|remedio)/ },
]
/** Secciones de Philaxmed que la extensión no llena. */
const UNFILLED = /\b(laboral(es)?|actividades|vacunas|heridas)\b/
/** Como se le puede decir a cada parte, aunque no empiece por su nombre. */
const OTHER_NAMES = [
  [/\bfamiliar(es)?\b/, 'Familiares'],
  [/quirurgic/, 'Operaciones'],
  [/morbido/, 'Enfermedades'],
  [/^consumo de/, 'Medicamentos que toma'],
]
const partNamed = (name) => {
  const wanted = fold(name).trim()
  if (UNFILLED.test(wanted)) return undefined
  const other = OTHER_NAMES.find(([test]) => test.test(wanted))?.[1]
  return PARTS.find((part) => (other ? part.name === other : part.said.test(wanted)))
}

/** El título de una sección escrito delante del dato ("Antecedentes familiares: asma") no es parte del dato. */
const TITLE =
  /^(motivo( de (la )?consulta)?|anamnesis|historia( familiar)?|sintomas|habitos|examen fisico|hallazgos?|diagnosticos?|hipotesis( diagnostica)?|examenes( pedidos)?|tratamiento|receta|indicaciones( generales)?|alergias?|enfermedades( y cirugias| familiares)?|antecedentes?( familiar(es)?| morbidos?| quirurgicos?| personales| laborales)?|familiar(es)?|operacion(es)?|cirugias?|(consumo de )?medicamentos( que toma)?|remedios( que toma)?)$/
/** Estos títulos dicen la sección mejor que la columna que puso la IA. */
const TELLING = /familia|morbido|quirurgic|laboral|alergia|medicamento|remedio|operacion|cirugia/
const LISTS = new Set(FIELDS.filter((field) => field.list).map(({ id }) => id))

const RULES = `Un médico revisa una ficha ya escrita y dicta correcciones. Tú conviertes lo que dictó en cambios, uno por línea, sin explicar nada.
Hay tres formas:
cambiar | parte | lo que dice ahora | cómo debe quedar entero
agregar | parte | dato nuevo
borrar | parte | lo que dice ahora
Copia lo que dice ahora tal como está en la ficha. Al cambiar, conserva lo que el médico no corrigió. Usa solo lo que dictó. Una sola frase puede traer varios cambios. Si no pide ningún cambio, responde: nada.
Partes: ${PARTS.map(({ name }) => name).join(', ')}.`

/** Cada ejemplo es de otro paciente: con uno solo, la IA contestaba con los datos del ejemplo. */
const LESSONS = [
  [
    {
      motivo: 'Dolor de oído derecho.',
      tratamiento: 'Gotas de ciprofloxacino, 4 gotas cada 12 horas por 7 días. Aseo de oído.',
      medicamentos: 'Enalapril de 10',
    },
    'oye pusiste que las gotas son por 7 días y en verdad eran 10 y te faltó poner que la mamá tiene diabetes',
    'cambiar | Tratamiento | Gotas de ciprofloxacino, 4 gotas cada 12 horas por 7 días | Gotas de ciprofloxacino, 4 gotas cada 12 horas por 10 días\nagregar | Familiares | Mamá: diabetes',
  ],
  [
    {
      motivo: 'Tos.',
      anamnesis: 'Tos hace una semana. Sin fiebre.',
      hipotesis: 'Faringitis.',
      examenes: 'Radiografía de tórax. Hemograma.',
    },
    'no es faringitis, es laringitis. en la anamnesis agrega que sí tuvo fiebre anoche y saca la radiografía que no la pedí',
    'cambiar | Diagnóstico | Faringitis | Laringitis\ncambiar | Anamnesis | Sin fiebre | Tuvo fiebre anoche\nborrar | Exámenes pedidos | Radiografía de tórax',
  ],
  [
    { motivo: 'Control.', indicaciones: 'Control en un mes.', alergias: 'Mariscos' },
    'no es alérgico a los mariscos, es al maní, al examen agrega que el tímpano está normal y que tome harta agua',
    'cambiar | Alergias | Mariscos | Maní\nagregar | Examen físico | Tímpano normal\nagregar | Indicaciones | Tomar harta agua',
  ],
  [{ motivo: 'Ronquidos.' }, 'ya está todo bien gracias', 'nada'],
]

/** Cada dato de la ficha, con dónde está escrito, para poder cambiarlo sin tocar lo de al lado. */
export function itemsOf(texts) {
  return Object.entries(texts).flatMap(([id, text = '']) => {
    const items = []
    let prefix = ''
    for (const { 0: paragraph, index: from } of text.matchAll(/[^\n]+/g)) {
      const named = [EXAM, SURGERY, PLAN].find((name) => paragraph.startsWith(name))
      if (named) prefix = named
      else if (LISTS.has(id) || text.slice(0, from).endsWith('\n\n')) prefix = ''
      if (prefix === PLAN) continue
      const start = from + (named?.length ?? 0)
      const body = paragraph.slice(named?.length ?? 0)
      // En las listas, cada línea es un dato aunque lleve puntos.
      const pattern = LISTS.has(id) ? /[^\s.].*/g : /[^\s.](?:.*?)(?=(?<=\p{L}{2}|\d)\.(?:\s|$)|$)/gu
      for (const { 0: found, index } of body.matchAll(pattern)) {
        const item = found.trim()
        if (/[\p{L}\d]/u.test(item)) items.push({ id, prefix, text: item, start: start + index })
      }
    }
    return items
  })
}

const partOf = ({ id, prefix = '' }) => PARTS.find((part) => part.id === id && (part.prefix ?? '') === prefix)
export const partName = (item) => partOf(item)?.name ?? ''

const askFor = (texts, said) => {
  const lines = itemsOf(texts).map((item) => `${partName(item)}: ${item.text}`)
  return `Ficha de otro paciente:\n${lines.join('\n') || 'vacía'}\n\nEl médico dictó: "${said}"\n\nCambios:`
}
export const CORRECTION_LESSON = [
  { role: 'system', content: RULES },
  ...LESSONS.flatMap(([texts, said, changes]) => [
    { role: 'user', content: askFor(texts, said) },
    { role: 'assistant', content: changes },
  ]),
]

/** Lo dictado, con los términos mal oídos corregidos. `heard`: remedios que se adivinaron. */
export function readDictation(lines) {
  const heard = new Map()
  const said = lines.map((line) => repairDrugs(repairTerms(fixHearing(line)), heard)).filter(Boolean)
  return { said, heard }
}

/** @returns {{ kind: 'add' | 'replace' | 'remove', part?: object, from: string, to: string }[]} */
export function parseChanges(answer) {
  const kinds = { cambi: 'replace', corre: 'replace', reemp: 'replace', agreg: 'add', borra: 'remove', elimi: 'remove', quita: 'remove' } // prettier-ignore
  return answer.split('\n').flatMap((line) => {
    const [verb, name = '', ...rest] = line.split('|').map((cell) => cell.trim().replace(/^["“]|["”]$/g, ''))
    const kind =
      kinds[
        fold(verb)
          .replace(/^[^a-z]+/, '')
          .slice(0, 5)
      ]
    // La IA a veces repite el nombre de la parte delante del dato.
    let part = partNamed(name)
    const [first = '', second = ''] = rest.map((cell) => {
      const [, label = '', value] = cell.match(/^([^:]{4,40}): (.+)$/) ?? []
      const title = fold(label).trim()
      const isTitle = TITLE.test(title) || (partNamed(label) && partNamed(label) === partNamed(name))
      if (isTitle && TELLING.test(title)) part = partNamed(label)
      return (isTitle ? value : cell).replace(/\.$/, '')
    })
    if (!kind || !first) return []
    if (kind === 'add') return [{ kind, part, from: second ? first : '', to: second || first }]
    // "borrar | Enfermedades | Hipertensión | Papá": era del papá.
    if (kind === 'remove' && part?.id === 'enfermedades' && RELATIVE.test(fold(second)))
      return [{ kind: 'replace', part, from: first, to: `${first}: ${second}` }]
    // "borrar | Papá: cáncer de próstata | Papá: cáncer de vejiga" es un cambio.
    const isChange = kind === 'remove' && fold(second) !== fold(first) && words(second)[0] === words(first)[0]
    if ((kind === 'remove' && !isChange) || !second || /^(nada|vac[ií]o|borrar)$/i.test(second))
      return [{ kind: 'remove', part, from: first, to: '' }]
    return [{ kind: 'replace', part, from: first, to: second }]
  })
}

const has = (list, word) => list.some((other) => sameWord(word, other))
/** "Un puff" puede quedar escrito como "1 puff". */
const wordsSaid = (line) => [...words(line), ...(/\bun[oa]?\b/.test(fold(line)) ? ['1'] : [])]
const capital = (text) => text[0].toUpperCase() + text.slice(1)

/** El dato de la ficha del que habla la IA, o null si no está claro cuál es. */
function findItem(items, { part, from }) {
  const same = ({ id, prefix }) => part && id === part.id && prefix === (part.prefix ?? '')
  const exact = items.filter(({ text }) => fold(text) === fold(from))
  if (exact.length) return exact.find(same) ?? exact[0]
  const inPart = items.filter(same)
  const wanted = contentOf(from)
  const scored = items
    .map((item) => {
      const own = contentOf(item.text)
      const shared = wanted.filter((word) => has(own, word)).length
      return {
        item,
        score: shared / Math.max(1, Math.min(wanted.length, own.length)) + (same(item) ? 0.2 : 0),
      }
    })
    .sort((a, b) => b.score - a.score)
  const [first, second] = scored
  if (first && first.score >= 0.6 && first.score - (second?.score ?? 0) >= 0.1) return first.item
  // El motivo y el diagnóstico suelen ser uno solo: no hay con qué confundirlo.
  return part && /^(motivo|hipotesis)$/.test(part.id) && inPart.length === 1 ? inPart[0] : null
}

/** "No anotaste la diabetes" pide agregarla; "no tiene diabetes", no. */
const FORGOT =
  /\bno (?:l[aeo]s? |me |se |te )?(pus\w*|anot\w*|agreg\w*|escrib\w*|aparec\w*|qued\w*|sal\w*|est[ae]\b|inclu\w*|dice\w*|regist\w*|marc\w*|consider\w*|veo|olvid\w*)/g
function isDenied(word, said) {
  const text = said.map((line) => fold(line).replace(FORGOT, 'falta')).join(' . ')
  const near = [...text.matchAll(/\b(no|nunca|tampoco|sin|ni)\b([^.,;]*)/g)].map(([, , after]) =>
    after
      // "Ciprofloxacino no, ponle cefixima": lo que viene ya no está negado.
      .replace(/\b(ponle|pon|mejor|dale|cambia\w*|agreg\w*|anota\w*|usa|es que)\b.*/, '')
      .split(/\b(?:sino|pero|es|era|son|eran|fue|y)\b (?=(?:a |al |la |el |un |una )?\w+)/)
      .slice(0, 2),
  )
  return near.some(([first = '', next = '']) => {
    // "No es alérgico a X, es a Y": lo negado llega hasta el segundo verbo.
    const reach = /^\s*$/.test(first) ? next : first
    return words(reach)
      .slice(0, 7)
      .some((other) => sameWord(word, other))
  })
}

const UNIT =
  '(d[ií]as?|semanas?|mes(?:es)?|años?|horas?|gotas?|puffs?|comprimidos?|veces|mg|miligramos|gramos)'
const AMOUNT = new RegExp(`(\\d+(?:,\\d+)?|\\p{L}+) ${UNIT}(?!\\p{L})`, 'iu')
/** La IA respondió solo el pedazo que cambia ("10 días"): se pone en su lugar dentro del dato. */
function insertPiece(from, to) {
  const [piece, , unit] = to.match(AMOUNT) ?? []
  if (!piece || contentOf(to.replace(piece, '')).length) return null
  const stem = fold(unit).slice(0, 3)
  const places = [...from.matchAll(new RegExp(AMOUNT, 'giu'))].filter((found) =>
    fold(found[2]).startsWith(stem),
  )
  return places.length === 1 ? from.replace(places[0][0], piece) : null
}

/** Dónde termina el nombre del remedio y empieza cómo se toma. */
const DOSE_START = /,? (?=\d|de \d|cada |por |en |una? |dos |tres |media |al )/i
/** "Amoxicilina con clavulánico por 7 días": lo que la IA no repitió de la dosis sigue igual. */
function mergeDose(from, to) {
  const at = from.search(DOSE_START)
  const cut = to.search(DOSE_START)
  if (at < 0) return null
  let rest = from.slice(at)
  for (const [piece] of (cut < 0 ? '' : to.slice(cut)).matchAll(new RegExp(AMOUNT, 'giu')))
    rest = insertPiece(rest, piece) ?? rest
  const merged = (cut < 0 ? to : to.slice(0, cut)) + rest
  return contentOf(to).every((word) => words(merged).includes(word)) ? merged : null
}

/**
 * Un médico junta varios datos en una línea ("EX FISICO: abdomen blando, próstata grado II") y la IA nombra solo
 * uno: se cambia ese pedazo y lo demás queda como estaba.
 * @returns {string | null} el dato entero ya cambiado, o null si la IA habló del dato completo
 */
function replacePart(whole, from, to) {
  const flat = (text) => text.normalize('NFC').replace(/./gsu, (letter) => fold(letter) || letter)
  const [line, piece] = [flat(whole), flat(from).trim()]
  const at = line.indexOf(piece)
  const isWord = (letter) => /[\p{L}\d]/u.test(letter ?? '')
  if (!piece || at < 0 || line.length !== whole.length || line.indexOf(piece, at + 1) >= 0) return null
  if (isWord(line[at - 1]) || isWord(line[at + piece.length])) return null
  const [before, after] = [whole.slice(0, at), whole.slice(at + piece.length)]
  const rest = contentOf(`${before} ${after}`)
  if (!rest.length || (to && rest.every((word) => has(words(to), word)))) return null
  if (to) {
    const isLower = whole[at] === whole[at].toLowerCase()
    return before + (isLower ? to[0].toLowerCase() : to[0].toUpperCase()) + to.slice(1) + after
  }
  return `${before.replace(/[\s,;]+(y|e|con)?\s*$/i, '')}${/[:]\s*$/.test(before) ? after.replace(/^[\s,;]+/, ' ') : after}`
    .replace(/^[\s,;]+/, '')
    .trim()
}

/** El tiempo que se corrigió en el motivo también está en la anamnesis, y al revés. */
const SINCE = new RegExp(`\\bhace ${AMOUNT.source}`, 'iu')
function sameTime(items, taken, { id, from, to }) {
  const [before, after] = [from, to].map((text) => text.match(SINCE)?.[0])
  const twin = { motivo: 'anamnesis', anamnesis: 'motivo' }[id]
  if (!twin || !before || !after || fold(before) === fold(after)) return []
  return items
    .filter((item) => item.id === twin && !taken.has(item) && fold(item.text).includes(fold(before)))
    .map((item) => {
      taken.add(item)
      const text = item.text.replace(SINCE, (hace) => hace.slice(0, 4) + after.slice(4))
      return { kind: 'replace', id: twin, prefix: item.prefix, from: item.text, to: text }
    })
}

const COMMANDS = new Set(
  `oye mira pusiste puso pusieron poner ponle ponga pongas pone puse anotaste anota anotar anote escribiste escribe dice
  decia digo dije dijo dijiste agrega agregar agregale agregue agregues agregaste falta falto faltaba faltan cambia
  cambiar cambialo cambie corrige corregir corrija borra borrar borralo borre saca sacar sacale saque quita quitar elimina
  verdad realidad eso esto esta este aqui ahi campo parte ficha tambien ademas correcto incorrecto malo mala bien
  mal perdon creo quiero necesito favor donde deberia debe decir vez cambio sino equivocaste equivoque otra otro
  antecedente morbido morbidos quirurgico gracias todo queda quede quedo aparece sale solamente entonces motivo consulta anamnesis examen fisico hipotesis diagnostico
  examenes tratamiento indicaciones alergias alergia alergico alergica enfermedades antecedentes familiares medicamentos
  paciente seria eran fueron tiene toma remedio porque hacer pedi pediste recete recetaste`.split(/\s+/),
)
/** "Saca el antígeno": se entiende sin la IA, que a veces hace lo contrario. */
const TAKE_OUT =
  /\b(?:saca|sacale|sacar|saque|borra|borrar|borre|quita|quitar|quite|elimina|eliminar)\b (?:el |la |los |las |lo de(?:l| la)? )?([a-zñ]+)(?: y (?:el|la|los|las) ([a-zñ]+))?/g
/** "La aspirina sácala" y "ya no toma aspirina". */
const TAKE_IT_OUT = /\b([a-zñ]+),? (?:saca|borra|quita|elimina)l[ao]s?\b/g
const STOPPED = /\bya no (?:toma|usa|esta tomando|esta usando) (?:el |la |los |las )?([a-zñ]+)/g
function takenOut(said, items) {
  return said.flatMap((line) =>
    [TAKE_OUT, TAKE_IT_OUT, STOPPED]
      .flatMap((pattern) => [...fold(line).matchAll(pattern)].map((match) => ({ match, pattern })))
      .flatMap(({ match: [, ...names], pattern }) =>
        names.flatMap((name = '') => {
          const found =
            name.length > 4
              ? items.filter(
                  ({ id, text }) => words(text)[0] === name && (pattern !== STOPPED || id === 'medicamentos'),
                )
              : []
          return found.length === 1 ? found : []
        }),
      ),
  )
}

const usedWords = (changes) => changes.flatMap(({ from, to }) => [...words(from), ...words(to)])
/** Trozos de lo dictado que no terminaron en ningún cambio: el médico tiene que saberlo. */
function leftovers(said, used) {
  return said.flatMap((line) =>
    line
      .split(/(?<=[.;?!])\s+| (?=y (?:que |tambi[eé]n |adem[aá]s |toma |tiene |le |lo ))/)
      .flatMap((sentence) => {
        const content = contentOf(sentence).filter((word) => !COMMANDS.has(word))
        const lost = content.filter((word) => !has(used, word))
        // Un examen, un remedio, un hábito o una cifra que se pierde importa aunque sea una sola palabra.
        const isKey = lost.some(
          (word) => isTerm(word) || isSerious(word) || isNumber(word) || HABIT.test(word),
        )
        return isKey ||
          (lost.length >= 2 && lost.length > content.length / 2) ||
          (sentence.startsWith('y ') && lost.length === content.length && lost.length > 0)
          ? [sentence]
          : []
      }),
  )
}

const RELATIVE =
  /\b(mama|madre|papa|padre|herman[oa]s?|hij[oa]s?|abuel[oa]s?|ti[oa]s?|prim[oa]s?|famili\w+)\b/
const HABIT = /\b(alcohol|cerveza|vino|cigarr\w+|tabaco|fuma\w*|trabaj\w+|embaraz\w+|deport\w+|vive)\b/
const ACCENTS = { mama: 'mamá', papa: 'papá', tio: 'tío', tia: 'tía' }
const OPERATION =
  /^(?:la |una )?(?:operaci[oó]n|cirug[ií]a|operad[oa]|(?:lo |la )?operaron)(?: (?:de|a))?(?: (?:la|las|el|los))?:? /i
/** La IA anota en la familia cosas del paciente. */
function rightPart(part, text) {
  // El alcohol, el trabajo o un embarazo no son remedios ni enfermedades: van en la anamnesis.
  if (/^(medicamentos|enfermedades)$/.test(part?.id) && HABIT.test(fold(text))) return partNamed('Anamnesis')
  if (!/^(familiares|enfermedades)$/.test(part?.id) || RELATIVE.test(fold(text))) return part
  if (OPERATION.test(text)) return partNamed('Operaciones')
  if (part.id === 'enfermedades') return part
  return partNamed(contentOf(text).some(isSerious) ? 'Enfermedades' : 'Anamnesis')
}

/** "Papá: operado de las amígdalas", y no se nombró a ningún papá: el familiar lo puso la IA. */
function withoutRelative(text, spoken) {
  const [, label, rest] = text.match(/^([^:]{3,12}): (.+)$/) ?? []
  const relative = label && fold(label).match(RELATIVE)?.[0]
  return relative && !has(spoken, relative) ? rest : text
}

/** "Es alérgico al látex": una alergia que quede en otra parte no la ve nadie. */
function isAllergyTo(text, said) {
  const [first] = contentOf(text).filter((word) => !/^(alergi|sensib|reaccion)/.test(word))
  return (
    Boolean(first) &&
    !isNegative(text) &&
    !RELATIVE.test(fold(text)) &&
    said.some((line) =>
      [...fold(line).matchAll(/\balergi\w* (?:a|al|con) ((?:\w+ ?){1,5})/g)].some(([, to]) =>
        words(to).some((word) => sameWord(word, first)),
      ),
    )
  )
}

/** Dice de nuevo un dato de la misma parte, con algo distinto. En las listas, dos datos parecidos son dos datos. */
function isRetold(item, to, part) {
  if (LISTS.has(item.id) || item.id !== part?.id || item.prefix !== (part.prefix ?? '')) return false
  const [own, theirs] = [contentOf(item.text), contentOf(to)]
  return own[0] === theirs[0] && own.length > 1 && own.filter((word) => has(theirs, word)).length > 1
}

/** "En antecedente familiar…", "como alergia…": la sección la eligió el médico. */
const NAMED =
  /\b(antecedentes? (?:familiar(?:es)?|morbidos?|quirurgicos?|laboral(?:es)?))\b|\b(?:en|como) (?:el |la |los |las |sus? )?(motivo|anamnesis|examen fisico|diagnostico|hipotesis|examenes|tratamiento|indicaciones|alergias?|enfermedades(?: familiares)?|historia familiar|familiares|medicamentos|operaciones|cirugias|actividades|vacunas|heridas tratadas)\b/g
const PHRASE =
  /(?<=[.;?!])\s+| y que |(?:,| y) (?=(?:tambi[eé]n |adem[aá]s )?(?:ponle|pon|agrega\w*|anota\w*)\b)/

/** La sección que se nombró junto a ese dato, si fue una sola. */
function sectionSaid(said, text) {
  const wanted = contentOf(text)
  const [best] = said
    .flatMap((line) => line.split(PHRASE))
    .map((phrase) => {
      const own = words(phrase)
      return { phrase, share: wanted.filter((word) => has(own, word)).length / Math.max(1, wanted.length) }
    })
    .sort((a, b) => b.share - a.share)
  if (!best || best.share < 0.5) return null
  const names = [...fold(best.phrase).matchAll(NAMED)].map(([, long, short]) => long ?? short)
  return names.length === 1 ? { name: names[0], phrase: best.phrase } : null
}

/**
 * Lo que se agrega va donde dijo el médico. Si junto a esa sección se dictaron varios datos, no se sabe cuáles
 * eran de ella: se pregunta.
 */
function obeySections(changes, said) {
  const found = changes.map((change) =>
    change.kind === 'add' && !isNegative(change.to) ? sectionSaid(said, change.to) : null,
  )
  return changes.map((change, index) => {
    const section = found[index]
    if (!section) return change
    const part = partNamed(section.name)
    if (!part) return { ...change, part, doubt: REASONS.unfilled(section.name) }
    if (part === change.part) return { ...change, isNamed: true }
    const isShared = found.filter((other) => other?.phrase === section.phrase).length > 1
    return { ...change, part, isNamed: true, ...(isShared && { doubt: REASONS.named(part.name) }) }
  })
}

const REASONS = {
  unfilled: (name) => `Dijiste “${name}”, que anotas tú. Esto iría en la anamnesis`,
  named: (name) => `Nombraste ${name}. ¿Va ahí?`,
  unheard: 'No lo oí en lo que dictaste',
  unclear: 'No sé bien a qué parte de la ficha te refieres',
  unasked: 'No estoy seguro de que lo hayas pedido',
  denied: 'Oí que no lo tiene',
  lost: 'Se perdería parte de lo que decía',
  drug: (said) => `El remedio se oyó como “${said}”`,
}

/**
 * Decide qué se cambia solo y qué se pregunta. Manda lo que dictó el médico, pero nada que no haya dictado.
 * @param {string} answer lo que respondió la IA
 * @returns {{ changes: Change[], asks: (Change & { reason: string })[], ignored: string[] }}
 * @typedef {{ kind: 'add' | 'replace' | 'remove', id: string, prefix: string, from: string, to: string }} Change
 */
export function checkChanges(answer, texts, { said, heard }) {
  const items = itemsOf(texts)
  const spoken = said.flatMap(wordsSaid)
  const spokenNames = spoken.filter((word) => !COMMANDS.has(word))
  const written = items.flatMap((item) => words(item.text))
  const changes = []
  const asks = []
  const unfound = []
  const taken = new Set()
  /** "Los cornetes estaban pálidos": aunque la IA no copie bien lo de antes, se dijo cuál era. */
  const itemLike = (to, part) => {
    const alike = items.filter(
      (item) =>
        item.id === part?.id &&
        contentOf(item.text).every((word) => has(spoken, word)) &&
        contentOf(to).some((word) => has(words(item.text), word)),
    )
    return to && alike.length === 1 ? alike[0] : null
  }
  /** "Aspirina, se hincha", y nadie dijo que se hincha. */
  const onlySaid = (text) =>
    text
      .split(', ')
      .filter(
        (piece, index) =>
          !index || !contentOf(piece).length || contentOf(piece).some((word) => has(spoken, word)),
      )
      .join(', ')
  const isKeyText = (text) => contentOf(text).some(isSerious)
  const out = [...new Set(takenOut(said, items))]
  const asked = parseChanges(answer).filter(
    ({ kind, from, to }) =>
      kind !== 'add' || !out.some(({ text }) => [from, to].some((said) => words(said)[0] === words(text)[0])),
  )
  const isAsked = (item) => asked.some((change) => change.kind !== 'add' && findItem(items, change) === item)
  const parsed = [
    ...obeySections(asked, said),
    ...out
      .filter((item) => !isAsked(item))
      .map((item) => ({ kind: 'remove', part: partOf(item), from: item.text, to: '' })),
  ]

  for (const { kind: wanted, part: named, from, to: answered, isNamed, doubt } of parsed) {
    let kind = wanted
    const to = kind === 'add' ? withoutRelative(answered, spoken) : answered
    const part =
      kind !== 'add' || isNamed || doubt
        ? named
        : isAllergyTo(to, said)
          ? partNamed('Alergias')
          : rightPart(named, to)
    // "Próstata aumentada, con un nódulo" no se suma a "Próstata aumentada, sin nódulos": la reemplaza.
    const retold = kind === 'add' && items.find((item) => isRetold(item, to, part))
    if (retold) kind = 'replace'
    const item = retold || (kind === 'add' ? null : (findItem(items, { part, from }) ?? itemLike(to, part)))
    // Dos cambios sobre el mismo dato se pisarían.
    if (item && taken.has(item)) continue
    if (kind !== 'add' && !item) {
      if (kind === 'remove') {
        unfound.push(from)
        continue
      }
      kind = 'add'
    }
    if (kind === 'add' && !part) {
      const reason = doubt ?? REASONS.unclear
      asks.push({ kind, id: 'anamnesis', prefix: '', from: '', to: capital(to), reason })
      continue
    }
    let { id, prefix = '' } = item ?? part
    // "La penicilina la tolera bien": deja de ser una alergia.
    if (item && id === 'alergias' && /\btoler/.test(fold(to)) && !/\b(no|mal)\b/.test(fold(to)))
      kind = 'remove'
    let text = kind === 'add' ? onlySaid(to) : kind === 'remove' ? '' : to
    let reason = doubt ?? null
    // "Metformina de 850" → "Metformina suspendida", y pidió sacarla. "De 100" en vez de "de 50" sí es un cambio.
    const isNews = (word) => (isNumber(word) || isSerious(word)) && !words(item.text).includes(word)
    if (kind === 'replace' && out.includes(item) && !words(text).some(isNews)) [kind, text] = ['remove', '']
    const partial = item && !retold && !out.includes(item) && replacePart(item.text, from, text)
    if (partial) {
      kind = 'replace'
      text = partial
    }
    // Ni una palabra se dictó: la IA repitió algo de la ficha o del ejemplo.
    if (kind === 'add' && !contentOf(text).some((word) => has(spoken, word)) && !isKeyText(text)) continue

    if (item && kind === 'replace') {
      const piece = !partial && insertPiece(item.text, text)
      if (piece) text = piece
      // Solo le puso o le quitó "mg": eso no lo pidió nadie.
      const bare = (value) => fold(value).replace(/\s*mg\b/g, '')
      if (bare(text) === bare(item.text)) continue
      const kept = words(text)
      const isDose = id === 'tratamiento' || id === 'medicamentos'
      const lost = contentOf(item.text).filter(
        (word) => (isNumber(word) || isSerious(word)) && !has(kept, word) && !has(spoken, word),
      )
      // Un relato con varios datos no puede quedar en uno solo sin que el médico lo sepa.
      const told = contentOf(item.text).filter((word) => !has(kept, word) && !has(spoken, word))
      if (id === 'anamnesis' && !partial && told.length >= 2) reason = REASONS.lost
      // Cambiar el remedio cambia su dosis; corregir la dosis no borra el remedio ni los días.
      const sameDrug = drugsIn(item.text).some((drug) => drugsIn(text).includes(drug))
      if (isDose && lost.length && (sameDrug || !drugsIn(text).length)) {
        const merged = mergeDose(item.text, text)
        if (merged) text = merged
        else reason = REASONS.lost
      }
      // "La hipertensión es del papá": cambia de lista.
      const [relative] = fold(text).match(RELATIVE) ?? []
      if (id === 'enfermedades' && relative && !RELATIVE.test(fold(item.text))) {
        taken.add(item)
        changes.push(
          { kind: 'remove', id, prefix, from: item.text, to: '' },
          {
            kind: 'add',
            id: 'familiares',
            prefix: '',
            from: '',
            to: `${capital(ACCENTS[relative] ?? relative)}: ${item.text}`,
          },
        )
        continue
      }
    }
    if (item && !reason) {
      const own = contentOf(item.text)
      const telling = own.filter((word) => !COMMANDS.has(word))
      const named = telling.length
        ? telling.some((word) => has(spokenNames, word))
        : own.some((word) => has(spoken, word))
      if (!named && !said.some((line) => mentions(line, item))) {
        // Habiendo otros cambios, es la IA que siguió de largo.
        if (parsed.length > 1) continue
        reason = REASONS.unasked
      }
    }
    if (text) {
      const known = item ? words(item.text) : written
      const invented = contentOf(text).filter((word) => !has(spoken, word) && !has(known, word))
      // Al agregar, un remedio o una cifra tiene que haberse dictado, aunque ya esté en otra parte de la ficha.
      const isGrave = contentOf(text).some(
        (word) =>
          (isSerious(word) || isNumber(word)) && !has(spoken, word) && !(item && has(words(item.text), word)),
      )
      if (isGrave || invented.length > contentOf(text).length / 2) reason = REASONS.unheard
      const guess = drugsIn(text).find((drug) => heard.has(drug) && !words(item?.text ?? '').includes(drug))
      if (guess) reason = REASONS.drug(heard.get(guess))
      const isNew = (word) => isSerious(word) && !(item && has(words(item.text), word))
      const denied = !isNegative(text) && contentOf(text).some((word) => isNew(word) && isDenied(word, said))
      if (denied) {
        const wrong = items.find(
          (other) => other.id === id && contentOf(other.text).some((word) => contentOf(text).includes(word)),
        )
        if (!wrong) reason = REASONS.denied
        else if (!taken.has(wrong)) {
          taken.add(wrong)
          changes.push({ kind: 'remove', id, prefix: wrong.prefix, from: wrong.text, to: '' })
          continue
        } else continue
      }
      // "No tiene alergias" no es un ítem de la lista: se cuenta en la anamnesis.
      if (kind === 'add' && LISTS.has(id) && isNegative(text)) [id, prefix] = ['anamnesis', '']
      const isThere = items.some(
        (other) => other !== item && other.id === id && fold(other.text) === fold(text),
      )
      if (kind === 'add' && isThere) continue
      if (prefix === SURGERY) text = text.replace(OPERATION, '')
      text = capital(text)
    }
    if (item) taken.add(item)
    const change = { kind, id, prefix, from: item?.text ?? '', to: kind === 'remove' ? '' : text }
    if (reason) asks.push({ ...change, reason })
    else changes.push(change, ...(kind === 'replace' ? sameTime(items, taken, change) : []))
  }
  const ignored = leftovers(said, usedWords([...changes, ...asks]))
  // Pidió borrar algo que no está: que lo sepa, salvo que ya se cuente entre lo no entendido.
  if (!changes.length && !asks.length && !ignored.length && unfound.length) ignored.push(...said)
  return { changes, asks, ignored }
}

/** "Borra el motivo": nombra la parte y no lo escrito. */
const mentions = (line, item) =>
  fold(line).includes(fold(partName(item)).split(' ')[0].slice(0, 7)) ||
  (item.id === 'hipotesis' && /hipotesis/.test(fold(line)))

function addText(id, text, { prefix, to }) {
  if (LISTS.has(id)) return [text.trimEnd(), prefix + to].filter(Boolean).join('\n')
  const sentence = `${to}.`
  const extend = (paragraph) => {
    const before = paragraph.trimEnd()
    return `${before}${/[.!?]$/.test(before) ? '' : '.'} ${sentence}`
  }
  if (!text.trim()) return prefix + sentence
  const paragraphs = text.split(/\n{2,}/)
  const named = (name) => paragraphs.findIndex((paragraph) => paragraph.startsWith(name))
  if (prefix) {
    const at = named(prefix)
    if (at >= 0) paragraphs[at] = extend(paragraphs[at])
    else paragraphs.splice(named(PLAN) >= 0 ? named(PLAN) : paragraphs.length, 0, prefix + sentence)
  } else if ([EXAM, PLAN].some((name) => paragraphs[0].startsWith(name))) paragraphs.unshift(sentence)
  else paragraphs[0] = extend(paragraphs[0])
  return paragraphs.join('\n\n')
}

/** Saca un dato con su punto, y el rótulo o la línea si queda vacía. */
const removeText = (text, start, length) => {
  const after = text.slice(start + length).replace(/^\.? */, '')
  return `${text.slice(0, start)}${after}`
    .replace(/^(Examen físico|Operación): *$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/ +$/gm, '')
    .replace(/^\n+|\n+$/g, '')
}

/** El plan puede decir "Control en una semana" y la ficha "Control en 1 semana". */
function samePhrase(plan, from) {
  const wordsOf = (text) => words(text).map((word) => (/^un[oa]?$/.test(word) ? '1' : word))
  const known = wordsOf(from)
  const alike = itemsOf({ plan }).filter(({ text }) => wordsOf(text).every((word) => known.includes(word)))
  return alike.length === 1 ? alike[0].text : null
}

/** Un plan distinto al que escribió la extensión es del médico: ahí solo se cambia el mismo dato. */
function fixPlan(anamnesis, changes) {
  const at = anamnesis.indexOf(PLAN)
  let plan = anamnesis.slice(at + PLAN.length)
  for (const { kind, id, from, to } of changes) {
    if (kind === 'add' || !/^(tratamiento|examenes|indicaciones)$/.test(id)) continue
    const said = plan.includes(from) ? from : samePhrase(plan, from)
    if (!said) continue
    const place = plan.indexOf(said)
    plan =
      kind === 'remove'
        ? removeText(plan, place, said.length)
        : plan.slice(0, place) + to + plan.slice(place + said.length)
  }
  return (anamnesis.slice(0, at) + (plan.trim() ? PLAN + plan : '')).trim()
}

/**
 * Aplica los cambios. El plan de la anamnesis se rehace si nadie lo tocó a mano.
 * `addsPlan`: si no hay plan, lo empieza. En una consulta que escribió el médico no se agrega lo que no pidió.
 */
export function applyChanges(texts, changes, { addsPlan = true } = {}) {
  const result = { ...texts }
  const before = planOf(texts)
  for (const change of changes) {
    const { kind, id, from, to } = change
    const text = result[id] ?? ''
    if (kind === 'add') {
      result[id] = addText(id, text, change)
      continue
    }
    const item = itemsOf({ [id]: text }).find(
      (other) => other.text === from && other.prefix === change.prefix,
    )
    if (!item) continue
    result[id] =
      kind === 'remove'
        ? removeText(text, item.start, from.length)
        : text.slice(0, item.start) + to + text.slice(item.start + from.length)
    // En las listas no quedan líneas en blanco.
    if (LISTS.has(id)) result[id] = result[id].replace(/\n{2,}/g, '\n')
  }
  const after = planOf(result)
  if (before === after) return result
  const anamnesis = result.anamnesis ?? ''
  if (before && anamnesis.endsWith(before))
    result.anamnesis = (anamnesis.slice(0, -before.length) + after).trim()
  else if (anamnesis.includes(PLAN)) result.anamnesis = fixPlan(anamnesis, changes)
  else if (addsPlan && !before) result.anamnesis = [anamnesis, after].filter(Boolean).join('\n\n')
  return result
}

/**
 * Le pregunta a la IA qué cambios pide lo dictado. Si algo quedó sin usar, se lo pregunta de nuevo, solo.
 * @param {LanguageModel} lesson una sesión que ya leyó `CORRECTION_LESSON`
 * @returns {Promise<{ texts: Record<string, string>, changes: Change[], asks: object[], ignored: string[] }>}
 *   `texts`: la ficha ya corregida
 */
export async function understand(lesson, texts, lines) {
  const dictation = readDictation(lines)
  const ask = async (current, said) => {
    const session = await lesson.clone()
    try {
      const answer = await session.prompt(askFor(current, said.join('. ')), {
        signal: AbortSignal.timeout(60_000),
      })
      return checkChanges(answer, current, { ...dictation, said })
    } finally {
      session.destroy()
    }
  }
  const first = await ask(texts, dictation.said)
  const result = { ...first, texts: applyChanges(texts, first.changes) }
  if (!first.ignored.length) return result
  const second = await ask(result.texts, first.ignored)
  // Lo que ya se cambió no se vuelve a tocar: la segunda vuelta solo cambia un dato que lo saltado nombra.
  const skipped = first.ignored.flatMap(contentOf).filter((word) => !isNumber(word))
  const isOpen = ({ kind, from }) =>
    kind !== 'replace' ||
    !first.changes.length ||
    (!first.changes.some(({ to }) => to === from) && contentOf(from).some((word) => skipped.includes(word)))
  const more = second.changes.filter(isOpen)
  const all = [...first.changes, ...more]
  const isNew = (ask) =>
    !first.asks.some(({ id, from, to }) => id === ask.id && from === ask.from && to === ask.to)
  const asks = [...first.asks, ...second.asks.filter((ask) => isOpen(ask) && isNew(ask))]
  const used = [...all, ...asks]
  return {
    texts: applyChanges(result.texts, more),
    changes: all,
    asks,
    ignored: leftovers(first.ignored, usedWords(used)),
  }
}
