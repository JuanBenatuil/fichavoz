/**
 * Alternativas de diagnóstico para que el médico las tenga presentes. No van a la ficha ni al historial.
 *
 * Tres fuentes, porque ninguna basta sola: la IA elige de una lista cerrada (`diagnoses.js`) lo que mejor calza;
 * reglas fijas agregan lo grave, que la IA a veces se salta; y la misma lista dice qué más considerar.
 */
import { DIAGNOSES } from './diagnoses.js'
import { isQuestion, repairTalk } from './repair.js'
import { answersNo, contentOf, fold, isNegative, sameWord } from './words.js'

const MAX_HINTS = 4
/** Con menos que esto todavía no hay de qué hablar. */
const MIN_WORDS = 15

const byName = new Map(DIAGNOSES.map((diagnosis) => [fold(diagnosis.name), diagnosis]))
const conversation = (lines) => `Consulta:\n${lines.map((line) => `- ${line}`).join('\n')}`

export const HINTS_LESSON = [
  {
    role: 'system',
    content: `Eres un urólogo y otorrino con experiencia. Lees lo que va de una consulta y eliges de esta lista los diagnósticos que calzan con lo que se dijo.
Lista (diagnóstico = cómo se presenta):
${DIAGNOSES.map(({ name, signs }) => `${name} = ${signs}`).join('\n')}
Responde de 1 a 3 líneas: primero el que mejor calza, después otros que también podrían ser, sobre todo si son graves, así: diagnóstico | datos de la consulta que lo apoyan.
Escribe el diagnóstico igual que en la lista. Usa solo datos que el paciente dijo que tiene; lo que negó no cuenta. Si ninguno calza, o viene a un control o trámite, responde solo: nada.`,
  },
  {
    role: 'user',
    content: conversation([
      'Me duele el oído derecho hace tres días.',
      '¿Fue a la piscina?',
      'Sí, empezó después. Me duele al tocarme la oreja.',
      '¿Fiebre?',
      'No.',
    ]),
  },
  {
    role: 'assistant',
    content: 'otitis externa | dolor de tres días, después de la piscina, duele al tocar la oreja',
  },
  {
    role: 'user',
    content: conversation(['Vengo a buscar un certificado.', '¿Se siente bien?', 'Sí, perfecto.']),
  },
  { role: 'assistant', content: 'nada' },
  {
    role: 'user',
    content: conversation([
      'Tengo ronquera hace dos meses.',
      '¿Está resfriado?',
      'No.',
      '¿Trabaja en qué?',
      'Canto en un coro.',
      '¿Fuma?',
      'Un poco.',
    ]),
  },
  {
    role: 'assistant',
    content:
      'nódulos de las cuerdas vocales | dos meses de ronquera, canta en un coro\ncáncer de laringe | dos meses de ronquera, fuma un poco',
  },
]

// ---------- Lo que el paciente dijo que tiene ----------

/** "Si tiene fiebre, vaya a urgencia" no es que tenga fiebre. Con tilde es otra palabra. */
const ADVICE = /^(?:y |pero )?si (?!,)/i

/**
 * La conversación en trozos: { text, line, denied }. Una pregunta vale por su respuesta: "¿Fiebre?" "No" es fiebre
 * negada, "¿Fuma?" "Sí, harto" es que fuma.
 */
function piecesOf(lines) {
  const pieces = lines.flatMap((line, index) =>
    line
      // Una pregunta es un solo trozo: "¿Dolor, hinchazón?" "No" niega las dos cosas.
      .replace(/¿[^?]*\?/g, (question) => question.replaceAll(',', ' o'))
      .split(/(?<=[.?!,;])\s+|\s+(?=(?:y|pero) )/)
      .filter(Boolean)
      .map((text) => ({
        text: fold(text),
        line: index,
        asked: isQuestion(text),
        denied: isNegative(text) || ADVICE.test(text),
      })),
  )
  pieces.forEach((piece, index) => {
    const next = pieces[index + 1]
    // La voz a veces no pone el signo: "Fiebre, no, ayer nada".
    const isAsking = piece.asked || contentOf(piece.text).length < 4
    if (isAsking && next && answersNo(next.text)) piece.denied = true
    // Sin una respuesta que lo afirme, una pregunta no dice nada del paciente.
    else if (piece.asked) piece.denied = !next || next.asked
  })
  return pieces
}

const LONG =
  /\b(mes(es)?|anos?|(3|4|5|6|7|8|tres|cuatro|cinco|seis|siete|ocho) semanas|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|verano|otono|invierno|primavera)\b/
const SUDDEN =
  /\b(horas?|de golpe|de repente|de un (momento|dia)|de la nada|subit\w+|me desperto|amaneci|desperte|anoche|ayer|recien)\b/
const NUMBER = /\b(\d+(?:[.,]\d+)?)\b/

const FEVER = /\b(fiebre|tiriton\w*|escalofrio\w*|38|39|40)\b/
const EAR = /\boidos?\b|\boreja/
const BLADDER = /\b(orin\w*|pipi|pichi|meo|mear)\b/
const LUMP = /\b(bulto|poroto|porotito|pelot\w+|bolita)\b/
const TESTICLE = /\b(testicul\w*|cocos?|escroto)\b/

/**
 * Cuadros que no se pueden pasar por alto. Cada condición tiene que encontrarse en lo que el paciente dijo que
 * tiene; con `any` da lo mismo si la frase es negativa ("no puedo orinar"), y `near` la busca justo después.
 */
const has = (pattern) => (pieces) => pieces.findIndex(({ text, denied }) => !denied && pattern.test(text))
const any = (pattern) => (pieces) => pieces.findIndex(({ text, asked }) => !asked && pattern.test(text))
const near =
  (pattern, then, find = has) =>
  (pieces) =>
    pieces.findIndex(
      (piece, index) =>
        find(pattern)([piece]) === 0 &&
        pieces
          .slice(Math.max(0, index - 4), index + 7)
          .some(({ text, denied }) => (!denied || find !== has) && then.test(text)),
    )
const oneOf =
  (...conditions) =>
  (pieces) =>
    conditions.map((condition) => condition(pieces)).find((index) => index >= 0) ?? -1
const not = (condition) => (pieces) => (condition(pieces) < 0 ? Infinity : -1)

/** El primer valor del antígeno que se dijo: el de ahora. */
function antigenOf(pieces) {
  const index = pieces.findIndex(({ text }) => /\b(antigeno|psa)\b/.test(text))
  if (index < 0) return null
  for (let at = index; at < index + 5 && at < pieces.length; at++) {
    const said = at === index ? pieces[at].text.replace(/^.*?\b(antigeno|psa)\b/, '') : pieces[at].text
    if (/\b(ano|vez) pasad[oa]\b/.test(said)) continue
    const value = said.match(NUMBER)?.[1]
    if (value) return { at, value: Number(value.replace(',', '.')) }
  }
  return null
}
const highAntigen = (pieces) => {
  const antigen = antigenOf(pieces)
  return antigen && antigen.value >= 4 && antigen.value < 5000 ? antigen.at : -1
}

const RED_FLAGS = [
  [
    'cáncer de vejiga',
    oneOf(near(/\b(sangre|coagulos?|colorad\w+|roj[oa]|rosad\w+)\b/, BLADDER), has(/\bhematuria\b/)),
    oneOf(has(/\b(fum\w+|cigarr\w+|cajetillas?)\b/), not(has(/\b(arde|ardor|colico|piedras?|calculos?)\b/))),
  ],
  [
    'torsión testicular',
    near(TESTICLE, /\b(duel\w+|dolor)\b/),
    oneOf(near(/\b(duel\w+|dolor)\b/, SUDDEN), has(/\bvomit\w+/)),
    not(has(LONG)),
  ],
  ['cáncer de testículo', near(/\b(bolita|pelotita|bulto|poroto|dur[oa]|masa)\b/, TESTICLE)],
  ['cáncer de próstata', highAntigen],
  [
    'retención aguda de orina',
    any(
      /\bno (he )?(puedo|puede|podido|pude|logro) (\w+ )?(orinar|mear|hacer (pipi|pichi))|\bno me sale (nada )?(la orina|el pipi)/,
    ),
  ],
  [
    'cólico renal infectado',
    oneOf(
      has(/\b(colico|calculos?|piedras?)\b/),
      near(/\b(dolor|duel\w+)\b/, /\b(ingle|baja (al|a la|hacia))\b/),
    ),
    has(/\b(espalda|costado|rinon|ingle|colico)\b/),
    has(FEVER),
  ],
  ['pielonefritis', has(/\b(espalda|costado|rinon)\b/), has(FEVER), has(/\b(arde|ardor|orin\w+)\b/)],
  ['parálisis facial', any(/\bcara (chueca|torcida|caida)|\bno (puedo|puede) cerrar el ojo/)],
  ['priapismo', any(/\bereccion\b.*\b(no|horas)\b|\bno se me (baja|pasa) la ereccion/)],
  [
    'parafimosis',
    near(/\b(prepucio|cuero|pellejo)\b/, /\bno (vuelve|baja|puedo bajar\w*)\b|\batascad\w+/, any),
  ],
  ['gangrena de Fournier', near(TESTICLE, /\b(negr\w+|hedi\w+|podrid\w+|mal olor)\b/), has(FEVER)],
  [
    'cáncer de laringe',
    near(/\b(ronc[oa]|ronquera|rasposa|disfoni\w+|afonic\w+|sin voz|voz (rara|cambiada))\b/, LONG, any),
  ],
  [
    'sordera súbita',
    near(
      /\b(sord[oa]|sordera|sin (escuchar|oir)|no (escucho|oigo|escuchaba)|deje de (oir|escuchar))\b/,
      SUDDEN,
      any,
    ),
  ],
  [
    'ataque cerebral',
    has(/\b(mare\w+|vertigo|vueltas|me voy para el lado|chueca)\b/),
    any(
      /\btraba la lengua|\b(veo|vision) doble|\bcuesta hablar|\bhabl\w+ (raro|enredado)|\bsin fuerza|\bse me cae\w* (el|la|las) (tenedor|taza|cosas|vaso)|\b(brazo|pierna) (dormid\w+|debil)/,
    ),
  ],
  [
    'absceso periamigdalino',
    has(/\bgarganta\b/),
    any(/\bpapa (caliente )?en la boca|\babrir(la)?( la boca)?\b|\bno (puedo|puede) abrir/),
    not(near(/\babr\w+ (bien )?la boca/, /^si,? (bien|normal)/)),
  ],
  ['epiglotitis', has(/\bgarganta\b/), has(/\b(babe\w+|cuesta respirar)\b/), has(FEVER)],
  [
    'tumor nasal',
    has(/\bnariz\b/),
    has(/\b(solo|una?|un solo) .{0,12}(lado|derech\w+|izquierd\w+)|\bsolo l[ao] (derech|izquierd)/),
    has(/\bsangr\w+/),
  ],
  [
    'mastoiditis',
    has(EAR),
    has(/\b(detras de la oreja|atras de la oreja|oreja salida|oreja (para|hacia) (afuera|adelante))/),
    has(/\b(fiebre|otitis|hinchad\w+|roj[oa]|38|39)\b/),
  ],
  ['otitis media aguda', near(EAR, /\b(duel\w+|dolor)\b/), has(FEVER)],
  [
    'otitis externa maligna',
    near(EAR, /\b(duel\w+|dolor)\b/),
    has(/\b(diabet\w+|azucar|dialisis|quimio\w*)\b/),
  ],
  ['tumor de cuello', near(LUMP, /\bcuello\b/, any), near(LUMP, LONG, any)],
  [
    'sinusitis complicada',
    has(/\bojo\b.*\b(hinchad\w+|cerrad\w+)|\bhinch\w+\b.*\bojo\b/),
    has(/\b(sinusitis|mocos?|resfri\w+|nariz)\b/),
  ],
]

/** @returns {{ name: string, line: number }[]} */
function redFlags(pieces) {
  return RED_FLAGS.flatMap(([name, ...conditions]) => {
    const found = conditions.map((condition) => condition(pieces))
    return found.every((index) => index >= 0) ? [{ name, line: pieces[found[0]].line }] : []
  })
}

// ---------- Lo que eligió la IA ----------

/** La frase del paciente que más se parece a los datos en que se apoya la IA, si es que están. */
function supportOf(evidence, { signs }, pieces) {
  const asked = contentOf(`${evidence} ${signs}`)
  const seen = new Set()
  let best = null
  for (const { text, line, denied } of pieces) {
    if (denied) continue
    const found = contentOf(text).filter((word) => asked.some((other) => sameWord(word, other)))
    for (const word of found) seen.add(word)
    if (found.length > (best?.count ?? 0)) best = { line, count: found.length }
  }
  // Una sola palabra en común ("oído") no apoya nada.
  return seen.size > 1 ? best : null
}

function readPicks(answer, pieces) {
  return answer.split('\n').flatMap((row) => {
    const [name, evidence = ''] = row.split('|')
    const diagnosis = byName.get(
      fold(name)
        .replace(/^[\s\-*•!\d.)]+/, '')
        .trim(),
    )
    const support = diagnosis && supportOf(evidence, diagnosis, pieces)
    return support ? [{ name: diagnosis.name, line: support.line }] : []
  })
}

/** El antígeno bajó o está normal: la IA igual lo lee como alto. */
const isRuledOut = ({ name }, pieces) => {
  const antigen = name === 'cáncer de próstata' && antigenOf(pieces)
  return Boolean(antigen) && antigen.value < 4
}

const WELL =
  /\bse me paso (todo|por completo)\b|\btodo (bien|perfecto|igual|normal)\b|\b(estoy|me siento|siguio|anda) (muy |super )?bien\b|\bmolestias?\b/
const COMPLAINT =
  /\b(duel\w+|dolor\w*|molesta|arde|ardor|pica|picazon|sangr\w+|hinch\w+|mare\w+|vertigo|vueltas|fiebre|tapad\w+|pito|zumbido|ronc\w+|cuesta|bulto|bolita|escapa|chueca)\b|\bno (puedo|escucho|oigo|aguanto|alcanzo)\b/
/** Viene a mostrar un examen o a contar que ya está bien: no hay nada que sugerir. */
const isWell = (pieces) =>
  pieces.some(({ text, denied }) => (/molestia/.test(text) ? denied : !denied) && WELL.test(text)) &&
  !pieces.some(
    ({ text, denied, asked }) => (denied ? !asked && /^no /.test(text) : true) && COMPLAINT.test(text),
  )

/**
 * @param {string} answer lo que respondió la IA, o '' si no se le preguntó
 * @param {string[]} spoken la conversación hasta ahora
 * @returns {{ name: string, quote: string }[]} `quote`: la frase que lo sugiere; vacía si es otra alternativa
 */
export function hintsFrom(answer, spoken) {
  const { lines } = repairTalk(spoken)
  const pieces = piecesOf(lines)
  const flags = redFlags(pieces)
  if (!flags.length && isWell(pieces)) return []
  const picks = readPicks(answer, pieces).filter((pick) => !isRuledOut(pick, pieces))
  const [first] = picks.length ? picks : flags
  if (!first) return []
  // Lo que pasó por una regla no puede quedar afuera por falta de espacio.
  const also = byName.get(fold(first.name)).also.map((name) => ({ name, line: null }))
  const others = also.filter((other) => !isRuledOut(other, pieces))
  const unique = new Map()
  for (const { name, line } of [first, ...flags, ...picks, ...others])
    if (!unique.has(name)) unique.set(name, { name, quote: line === null ? '' : spoken[line] || lines[line] })
  return [...unique.values()].slice(0, MAX_HINTS)
}

/** Le pregunta a la IA. `lesson` es una sesión con `HINTS_LESSON`. */
export async function askHints(lesson, spoken) {
  const lines = repairTalk(spoken).lines.filter(Boolean)
  if (lines.join(' ').split(/\s+/).length < MIN_WORDS) return []
  const session = await lesson.clone()
  try {
    const answer = await session.prompt(conversation(lines), { signal: AbortSignal.timeout(30_000) })
    return hintsFrom(answer, spoken)
  } finally {
    session.destroy()
  }
}

/** Palabras nuevas que tienen que juntarse para volver a preguntar. */
const NEWS = 20
const countWords = (lines) => lines.join(' ').split(/\s+/).filter(Boolean).length

/**
 * Va sugiriendo mientras se conversa.
 * @param {() => Promise<LanguageModel>} load la IA con `HINTS_LESSON`; se pide recién cuando hay de qué hablar
 * @param {{ isBusy(): boolean, onHints(hints: object[]): void }} options `isBusy`: transcribir y ordenar es primero
 */
export function createHinter(load, { isBusy, onHints }) {
  let lesson = null
  let read = 0
  let spoken = []
  let working = null
  let closed = false

  async function ask() {
    const lines = spoken
    read = countWords(lines)
    lesson ??= load()
    const hints = await askHints(await lesson, lines)
    if (!closed) onHints(hints)
  }
  const run = (task) =>
    (working = task()
      .catch((error) => console.warn('No se pudo sugerir', error))
      .finally(() => (working = null)))

  return {
    hear(lines) {
      spoken = [...lines]
      const count = countWords(spoken)
      if (working || closed || isBusy() || count < MIN_WORDS || count - read < NEWS) return
      run(ask)
    },
    /** Con la conversación completa. */
    async finish(lines) {
      await working
      spoken = [...lines]
      if (!closed && countWords(spoken) !== read) await run(ask)
    },
    async close() {
      closed = true
      ;(await lesson?.catch(() => null))?.destroy()
    },
  }
}
