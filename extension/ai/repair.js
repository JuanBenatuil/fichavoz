/**
 * Deja la conversación como se quiso decir, antes de que la lea la IA: al hablar uno se corrige ("tres, no,
 * perdón, cinco") y nombra cosas de otras personas ("esa fue mi señora"). Un modelo chico no lo resuelve.
 *
 * Solo quita o reordena palabras que se dijeron. Devuelve la misma cantidad de frases, para poder citarlas.
 */
import { CHRONIC, CONDITIONS, EXAMS } from './vocabulary.js'
import { NICKNAMES } from './lay.js'
import { drugsIn, fixHearing, fold, numberOf, repairDrugs, repairTerms, words } from './words.js'

const UNITS = {
  time: /^(dias?|semanas?|mes(es)?|anos?|horas?|minutos?|segundos?)$/,
  times: /^(vez|veces)$/,
  dose: /^(gotas?|puffs?|gramos?|miligramos?|mg|comprimidos?|pastillas?|capsulas?|ml)$/,
  size: /^(centimetros?|milimetros?|kilos?|cigarros?|cigarrillos?|copas?|litros?)$/,
}
const kindOf = (word = '') => Object.keys(UNITS).find((kind) => UNITS[kind].test(word)) ?? null

const SETS = {
  month:
    /^(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)$/,
  weekday: /^(lunes|martes|miercoles|jueves|viernes|sabado|domingo)$/,
  side: /^(derech[oa]s?|izquierd[oa]s?|ambos|ambas)$/,
  daypart: /^(manana|tarde|noche|mediodia)$/,
}
const RELATIVE =
  /^(mama|papa|madre|padre|herman[oa]s?|abuel[oa]s?|ti[oa]s?|prim[oa]s?|hij[oa]s?|niet[oa]s?|senora|marido|espos[oa]|mujer)$/
const CONDITION_WORDS = new Set(CONDITIONS.map(fold))

/** Lo que se dice al corregirse. "No" solo es débil: también contesta preguntas. */
const STRONG = /^(perdon|perdone|mentira|miento|digo|esper\w+|aguard\w+|corrijo|tampoco)$/
/** Se cuentan como "perdón": la forma de corregirse da lo mismo, importa que después venga otro valor. */
const SORRY =
  /(?<!\p{L})(m[aá]s bien|mejor dicho|en (?:realidad|verdad)|me equivoqu[eé]|me equivoco|me confund[ií]|qu[eé] digo|qui(?:se|ero) decir|al rev[eé]s|no es cierto|ahora que me acuerdo|yo dir[ií]a|pero (?:mejor|era|eran|es|son|fue))(?!\p{L})/giu
const WEAK = /^(no|ay|uy|mejor|dicho|que|sabes?|bueno|me|al|o|sea)$/
/** Palabras que pueden quedar entre la corrección y el dato nuevo. */
const LINK =
  /^(que|en|el|la|los|las|al|a|de|del|por|como|unos|unas|cada|con|mi|su|son|es|fue|era|hace|desde|hasta)$/

/** El dato que empieza en `at`: de qué tipo es, cuánto vale y cuántas palabras ocupa. */
function itemAt(tokens, at) {
  const word = tokens[at]?.fold
  if (!word) return null
  const value =
    numberOf.get(word) ?? (/^\d+(?:[.,]\d+)?$/.test(word) ? word : /^una?$/.test(word) ? '1' : null)
  if (value !== null) {
    const unit = kindOf(tokens[at + 1]?.fold)
    if (/^una?$/.test(word) && !unit) return null
    const type = /^(19|20)\d\d$/.test(word) && !unit ? 'year' : 'number'
    return { type, value: value + (unit ?? ''), unit, start: at, end: at + (unit ? 2 : 1) }
  }
  for (const [type, pattern] of Object.entries(SETS))
    if (pattern.test(word)) return { type, value: word.replace(/[oa]s?$/, ''), start: at, end: at + 1 }
  // "Cáncer de mama" no es la mamá.
  if (RELATIVE.test(word) && !(/^mama$/i.test(tokens[at].word) && tokens[at - 1]?.fold === 'de')) {
    const start = /^(mi|su)$/.test(tokens[at - 1]?.fold) ? at - 1 : at
    return { type: 'relative', value: word, start, end: at + 1 }
  }
  if (drugsIn(word).length) return { type: 'drug', value: word, start: at, end: at + 1 }
  if (CHRONIC.test(word) || CONDITION_WORDS.has(word))
    return { type: 'condition', value: word, start: at, end: at + 1 }
  return null
}

/** El conector que empieza en `at` ("no, perdón", "no, qué", "mejor"), o null. */
function connectorAt(tokens, at) {
  let end = at
  let strong = false
  while (end < tokens.length && end - at < 7) {
    const word = tokens[end].fold
    if (STRONG.test(word)) strong = true
    else if (!WEAK.test(word)) break
    end++
  }
  const said = tokens.slice(at, end).map((token) => token.fold)
  // "Al" y "que" también empiezan el dato: solo cuentan dentro de "al revés" y "no, qué tres".
  while (said.length && /^(al|me|o|que)$/.test(said.at(-1))) {
    said.pop()
    end--
  }
  if (
    !said.length ||
    (said.join(' ') !== 'bueno' &&
      /^(al|me|que|sabes?|bueno|dicho|o|tampoco)$/.test(said[0]) &&
      !said.join(' ').startsWith('o sea no'))
  )
    return null
  if (!strong && !said.includes('no') && !/^(mejor|bueno)$/.test(said.join(' '))) return null
  return { start: at, end, strong, said }
}

/** "Tuve 38, no, dos días": números de cosas distintas. */
const isFar = (a, b) => {
  const [x, y] = [a, b].map(({ value }) => parseFloat(value.replace(',', '.')))
  return a.type === 'number' && !a.unit !== !b.unit && Math.max(x, y) > 6 * Math.min(x, y)
}
const sameKind = (a, b) => a.type === b.type && (!a.unit || !b.unit || a.unit === b.unit) && !isFar(a, b)

/** Lo último que se dijo antes del conector y que podría haberse corregido. */
function itemsBefore(tokens, connector) {
  const items = []
  for (let at = connector.start - 1; at >= 0 && connector.start - at <= 7; at--) {
    const item = itemAt(tokens, at)
    if (item && item.end <= connector.start) items.push({ ...item, gap: connector.start - item.end })
  }
  return items
}

function itemAfter(tokens, connector, before) {
  let from = connector.end
  let repeated = false
  const reach = connector.strong ? 9 : 4
  for (let at = from; at < tokens.length && at - from < reach; at++) {
    const item = itemAt(tokens, at)
    if (!item || !sameKind(item, before)) {
      if (!connector.strong && !item && !LINK.test(tokens[at].fold)) return null
      continue
    }
    // "No, qué tres, cinco": repite lo anterior antes de corregirlo.
    if (item.value.replace(/[a-z]+$/, '') === before.value.replace(/[a-z]+$/, '') && item.value !== '') {
      if (item.type === 'number' || item.value === before.value) {
        repeated = true
        from = item.end
        at = item.end - 1
        continue
      }
    }
    // "A la mañana no, a la noche tampoco": son dos negaciones.
    if (/^(tampoco|no)$/.test(tokens[item.end]?.fold) && !connectorAt(tokens, item.end)?.strong) {
      const next = tokens.slice(item.end + 1, item.end + 4)
      if (!next.some((_, index) => itemAt(next, index))) return null
    }
    return { ...item, gap: item.start - from, repeated }
  }
  return null
}

/** "Dos semanas, no, tres": hereda "semanas". Pero "un día no 2 vómitos" no es una corrección. */
const canFollow = (tokens, before, after) => {
  const next = tokens[after.end]
  if (before.type !== 'number' || after.unit || !before.unit || !next) return true
  return (
    next.line !== tokens[after.start].line ||
    LINK.test(next.fold) ||
    Boolean(connectorAt(tokens, after.end)) ||
    /^(ya|y|si|pero)$/.test(next.fold)
  )
}

function resolveOnce(tokens) {
  for (let at = 1; at < tokens.length; at++) {
    const connector = connectorAt(tokens, at)
    if (!connector) continue
    for (const before of itemsBefore(tokens, connector)) {
      // Entre una frase y otra tiene que notarse que se está corrigiendo.
      const crosses = tokens[before.start].line !== tokens[connector.start].line
      if (tokens[connector.start].line - tokens[before.start].line > 1) continue
      const after = itemAfter(tokens, connector, before)
      // "Dos litros de agua al día, mejor tres": lo nuevo cierra la frase.
      const closes = after && (!tokens[after.end] || tokens[after.end].line !== tokens[after.start].line)
      const isDistant = before.type === 'number' && before.gap <= 5 && closes && after.gap <= 1
      if (
        before.gap > (connector.strong ? 4 : 0) &&
        !isDistant &&
        !(before.type === 'relative' && before.gap <= 4)
      )
        continue
      if (!after || !canFollow(tokens, before, after)) continue
      if (tokens[after.start].line - tokens[connector.start].line > 0) continue
      if (!connector.strong && before.gap > 0 && !after.repeated && !isDistant) continue
      if (connector.said.join(' ') === 'mejor' && ((before.gap && !isDistant) || after.gap > 1)) continue
      // "Diabético, bueno, prediabético": solo si va pegado; "bueno" casi siempre es una muletilla.
      if (connector.said.join(' ') === 'bueno' && (before.gap || after.gap || before.type === 'drug'))
        continue
      if (crosses && !connector.strong && before.type !== 'number' && before.type !== 'year') continue

      if (((before.type === 'relative' || isDistant) && before.gap) || (crosses && after.gap <= 3)) {
        // "Mi hermano, de próstata. No, mi papá": cambia la persona, no la enfermedad.
        const right = tokens
          .slice(after.start, after.end)
          .map((token) => ({ ...token, line: tokens[before.start].line }))
        return [
          ...tokens.slice(0, before.start),
          ...right,
          ...(before.unit && !after.unit ? [tokens[before.end - 1]] : []),
          ...tokens.slice(before.end, connector.start),
          ...tokens.slice(after.end),
        ]
      }
      const inherited =
        before.unit && !after.unit && kindOf(tokens[after.end]?.fold) === null
          ? [{ ...tokens[before.end - 1], line: tokens[after.start].line }]
          : []
      // Si entre medio se dijo otra cosa, esa parte se queda.
      const resume = after.gap <= 3 ? after.start : connector.end
      return [
        ...tokens.slice(0, before.start),
        ...tokens.slice(resume, after.end),
        ...inherited,
        ...tokens.slice(after.end),
      ]
    }
  }
  return null
}

const toTokens = (lines) =>
  lines.flatMap((text, line) => {
    const apologies = [...text.matchAll(SORRY)].map(({ index, 0: said }) => [index, index + said.length])
    return [...text.matchAll(/\S+/g)].map(({ index, 0: word }) => ({
      word,
      line,
      fold: apologies.some(([from, to]) => index >= from && index < to)
        ? 'perdon'
        : fold(word).replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, ''),
    }))
  })

function toLines(tokens, count) {
  const lines = Array.from({ length: count }, () => [])
  tokens.forEach((token) => lines[token.line].push(token.word))
  return lines.map((said) =>
    said
      .join(' ')
      .replace(/(?<!\p{L})(\p{L}{4,}) \1(?!\p{L})/giu, '$1')
      .replace(/ (?:como|unos|unas|a los|en el|de)$/i, ''),
  )
}

/** La frase es una pregunta: que se nombre algo ahí no significa que el paciente lo tenga. */
export const isQuestion = (line) => /\?$/.test(line.trim())

/** "En septiembre." "No, en octubre.": el punto separó la corrección de lo que corrige. */
function joinCorrections(lines) {
  lines.forEach((line, index) => {
    const before = lines[index - 1]
    if (!before || !line || isQuestion(before) || isQuestion(line)) return
    const tokens = toTokens([before, line])
    const start = tokens.findIndex((token) => token.line === 1)
    const connector = connectorAt(tokens, start)
    if (!connector || !/[,.]$/.test(tokens[connector.end - 1].word)) return
    const nearest = itemsBefore(tokens, connector).filter(({ gap }) => gap <= 2)
    if (!nearest.some((item) => itemAfter(tokens, { ...connector, strong: false }, item))) return
    lines[index] = `${before.replace(/[.,…]+$/, ',')} ${line}`
    lines[index - 1] = ''
  })
  return lines
}

function resolveCorrections(lines) {
  let tokens = toTokens(lines)
  for (let round = 0; round < 60; round++) {
    const next = resolveOnce(tokens)
    if (!next) break
    tokens = next
  }
  return toLines(tokens, lines.length)
}

const OTHERS =
  '(?:señora|señor|espos[oa]|marido|mujer|pareja|polol[oa]|suegr[oa]|cuñad[oa]|yerno|nuera|vecin[oa]|amig[oa])'
const FAMILY = '(?:mam[aá]|pap[aá]|madre|padre|herman[oa]|abuel[oa]|t[ií][oa]|prim[oa]|niet[oa])'
const UNTIL_ME = '.*?(?= (?:pero )?yo (?!no|ni)|$)'
/** Lo que toma o tiene otra persona no es del paciente. "Mi hijo" sí puede serlo. */
const NOT_MINE = [
  new RegExp(
    `(?<!\\p{L})(?:y )?mi ${OTHERS} (?:también )?(?:toma|usa|tiene|tuvo|tomaba|se oper[oó]|la operaron|lo operaron)(?!\\p{L})${UNTIL_ME}`,
    'giu',
  ),
  new RegExp(
    `(?<!\\p{L})(?:(?:y )?(?:mi|su|el|la)|y) ${FAMILY},? (?:también,? |sí,? |igual )?(?:toma|usa|tomaba)(?!\\p{L})${UNTIL_ME}`,
    'giu',
  ),
]
/** "De la vesícula. Ay, no, esa fue mi señora": lo anterior era de otra persona. */
const WAS_OTHERS =
  /^(.*?)\s*(?:(?:ay|uy|no|mentira|perd[oó]n|espere) )+(?:es[aeo] )(?:fue|es|era) (?:de |a )?(?:mi|la|el) \p{L}+(?!\p{L})/iu

/** "La alérgica a la penicilina es mi hija, yo no." */
const IS_OTHERS = new RegExp(
  `(?<!\\p{L})(?:y |no )*(?:la|el) (?:al[eé]rgi(?:c[oa]|a)|enferm[oa]|que (?:toma|tiene|usa|fuma)) .*(?:es|era) mi (?:${OTHERS}|${FAMILY}|hij[oa])(?: yo no)?(?!\\p{L})`,
  'iu',
)

/** "Mi señora [algo que se oyó mal] de la vesícula": basta con que la nombre junto a una operación o un remedio. */
const NEAR_OTHERS = new RegExp(
  `(?<!\\p{L})(?:y )?mi ${OTHERS} (?!dice|cree|piensa|not[oó]|me |quiere|insiste|est[aá] )${UNTIL_ME}`,
  'iu',
)
const dropNearOthers = (line) =>
  line.replace(NEAR_OTHERS, (said) => (OPERATED.test(fold(said)) || drugsIn(said).length ? '' : said))

/** "Mi papá toma warfarina por una arritmia": el remedio no es del paciente, pero la enfermedad es un antecedente. */
const onlyDisease = (told) => {
  const relative = told.match(new RegExp(FAMILY, 'iu'))?.[0]
  const disease = told.match(/ (?:por|para) ((?:una? |el |la |su )\p{L}{4,}.*)$/iu)?.[1]
  return relative && disease ? `mi ${relative} tiene ${disease}` : ''
}

function dropOthers(lines) {
  return lines.map((line, index) => {
    let own = NOT_MINE.reduce((text, pattern) => text.replace(pattern, onlyDisease), line).replace(
      IS_OTHERS,
      '',
    )
    own = dropNearOthers(own)
    const [whole, before] = own.match(WAS_OTHERS) ?? []
    if (whole) {
      const kept = before.includes(' y ') ? before.slice(0, before.lastIndexOf(' y ')) : ''
      own = `${kept} ${own.slice(whole.length)}`
      if (!before) lines[index - 1] = othersAnswer(lines[index - 1])
    }
    return own.trim()
  })
}
/** Una respuesta corta, sin la pregunta: "a la penicilina". */
const othersAnswer = (line = '') => (/^(a|de|al|del) /i.test(line) && line.split(' ').length <= 5 ? '' : line)

const EXAM_CANCELLED =
  /(?:(?:el|la|un|una) )?(\p{L}{3,})(?: también)? no(?: sabes? qu[eé] (?:el|la) \1 no)?(?: (?:todav[ií]a|por ahora|a[uú]n|mejor)(?: no)?)(?!\p{L})/giu
/** "La resonancia no hace falta", "no necesitas un escáner": nombrarlo para descartarlo no es pedirlo. */
const NEEDLESS =
  '(?:hace(?:n)? falta|(?:es|son|ser[ií]a) necesari[oa]s?|se necesita|corresponde|vale la pena|se justifica|l[oa]s? (?:vamos a|voy a|necesit\\p{L}+|haremos|pediremos)(?: \\p{L}+)?)'
const NEED =
  '(?:hace falta|es necesari[oa]|necesit\\p{L}+|se necesita|vamos a (?:pedir|hacer)|(?:te |le )?voy a (?:pedir|hacer))'
const UNNEEDED = [
  new RegExp(
    `(?:(?:el|la|un|una) )?(\\p{L}{3,})(?: (?!no |y )\\p{L}+){0,3},? (?:creo que )?no ${NEEDLESS}(?!\\p{L})(?: (?:por ahora|todav[ií]a))?`,
    'giu',
  ),
  new RegExp(
    `(?<!\\p{L})no ${NEED} (?:hacer |pedir |hacerse |hacerte )?(?:el|la|un|una|ning[uú]n|ninguna)? ?(\\p{L}{3,})(?: de \\p{L}+)?`,
    'giu',
  ),
]
const DRUG_CANCELLED = /(\p{L}{5,})(?: de \d+)? no (?:mejor|perd[oó]n) no(?!\p{L})/giu

/** "El escáner por ahora no", "la finasterida la vemos más adelante". */
const POSTPONED = [
  /(?:(?:el|la|un|una) )?(\p{L}{3,}) (?:por ahora|todav[ií]a|a[uú]n|de momento) no(?!\p{L})/giu,
  /(?:(?:el|la|un|una) )?(\p{L}{3,}) l[oa] (?:vemos|veremos|dejamos|evaluamos|podemos ver) (?:para )?(?:m[aá]s adelante|despu[eé]s|otro d[ií]a)(?!\p{L})/giu,
]
/** "Antes tomaba enalapril, pero me lo cambiaron por losartán": vale lo de ahora. */
const REPLACED =
  /^.*?(?:tomaba|usaba|tomo|estaba con) (\p{L}{5,}).*? me l[oa] cambi(?:aron|[oó]) (?:por|a) (?:el |la )?/iu
/** "El resfrío es de hace una semana, pero esto no": esa fecha es de otra molestia. */
const OTHER_PROBLEM = /^.*?(?:hace|desde) .*? (?:pero|y) (?=(?:esto|lo otro|lo de ahora)(?!\p{L}))/iu

const CHANGED_DRUG =
  /^(?:no )?(?:es[ae] )?(?:ya )?me l[oa] (?:cambiaron|quitaron|suspendieron|sacaron)(?!\p{L})/iu

/** Remedios y exámenes que se nombraron y se descartaron. */
function dropCancelled(lines) {
  const dropped = lines.map((line) =>
    line
      .replace(/(?<!\p{L})no sabes? qu[eé] (?=(?:el|la) )/iu, '')
      .replace(EXAM_CANCELLED, (all, name) => (EXAMS.test(fold(name)) ? '' : all))
      .replace(POSTPONED[0], (all, name) => (EXAMS.test(fold(name)) || drugsIn(name).length ? '' : all))
      .replace(POSTPONED[1], (all, name) => (EXAMS.test(fold(name)) || drugsIn(name).length ? '' : all))
      .replace(REPLACED, (all, name) => (drugsIn(name).length ? '' : all))
      .replace(UNNEEDED[0], (all, name) => (EXAMS.test(fold(all)) || drugsIn(name).length ? '' : all))
      .replace(UNNEEDED[1], (all, name) => (EXAMS.test(fold(name)) || drugsIn(name).length ? '' : all))
      .replace(OTHER_PROBLEM, '')
      .replace(DRUG_CANCELLED, (all, name) => (drugsIn(name).length ? '' : all))
      .replace(
        /(\p{L}{5,})(?: de \d+)?(?: algo)?,? (?:no )?(?:es[ae] )?(?:ya )?me l[oa] (?:cambiaron|quitaron|suspendieron|sacaron|retiraron)(?!\p{L})/iu,
        (all, name) => (drugsIn(name).length ? '' : all),
      ),
  )
  return dropped.map((line, index) => {
    if (!CHANGED_DRUG.test(dropped[index + 1] ?? '')) return line
    return drugsIn(line)
      .reduce((text, drug) => text.replace(new RegExp(drug, 'iu'), ''), line)
      .trim()
  })
}

const LASTS = /(?:hace |como |unos |unas )*(?:\d+|\p{L}+) (d[ií]as?|semanas?|mes(?:es)?|años?)(?!\p{L})/iu
const singular = (unit) => fold(unit).replace(/(?<=mes)es$|(?<!me)s$/, '')
/** "¿Desde cuándo?" "Dos meses" "unos diez meses": la pausa se comió el "no", pero vale lo último. */
function lastDurationWins(lines) {
  return lines.map((line, index) => {
    const next = lines[index + 1] ?? ''
    const asked = lines
      .slice(Math.max(0, index - 3), index)
      .some((other) => /desde cu[aá]ndo|hace cu[aá]nto|cu[aá]nto tiempo/i.test(other))
    const [now, unit] = line.match(LASTS) ?? []
    const [later, laterUnit] = (next.split(' ').length <= 6 && next.match(LASTS)) || []
    return asked && now && later && singular(unit) === singular(laterUnit) ? line.replace(now, later) : line
  })
}

/** "Si se le duerme la cara o no puede hablar." "Vaya a urgencia.": la condición y qué hacer van juntas. */
function joinAdvice(lines) {
  lines.forEach((line, index) => {
    const before = lines[index - 1] ?? ''
    if (
      !/^(y |pero )?si (se|le|no|tiene|hay|sigue|aparece|siente|sangra|vuelve|sube|empeora)\b/.test(
        fold(before),
      )
    )
      return
    if (
      isQuestion(before) ||
      ADVISED.test(fold(before)) ||
      !new RegExp(`^${ADVISED.source}`).test(fold(line))
    )
      return
    lines[index] = `${before.replace(/[.,…]+$/, ',')} ${line[0].toLowerCase()}${line.slice(1)}`
    lines[index - 1] = ''
  })
  return lines
}
const ADVISED =
  /(?:se )?(?:va|vaya|venga|vuelva|parta|llame|llameme|consulte|acuda|avise|aviseme|tome|suspenda|me (?:lo|la) trae|a urgencia|directo|de inmediato)\b/

/** "Una hernia inguinal." "2016": la voz cortó el año. */
const joinYears = (lines) => {
  lines.forEach((line, index) => {
    const [whole, year] = line.match(/^(?:(?:el|en) )?((?:19|20)\d\d)(?!\d)[.,]? ?/i) ?? []
    const before = lines[index - 1] ?? ''
    if (!whole || !OPERATED.test(fold(before)) || /\b(19|20)\d\d\b/.test(before)) return
    lines[index - 1] = `${before.replace(/[.,]$/, '')} el ${year}`
    lines[index] = line.slice(whole.length)
  })
  return lines
}
const OPERATED = /\b(operad\w+|operaron|operacion|sacaron|hernia|apendic\w+|vesicula|amigdal\w+|cesarea)\b/

const clean = (line) =>
  line
    // Lo que el médico pide hacer al examinar no es una indicación ni un tratamiento.
    .replace(
      /^(?:(?:ok|ya|bien)[,.]? )?(?:empuje|puje|tosa|respire(?: hondo)?|trague|rel[aá]jese)[.!]?$/iu,
      '',
    )
    // "La próstata, prostatitis aguda": se arrepintió a media frase.
    .replace(/(?<!\p{L})(?:la )?pr[oó]stata,? (?=prostatitis)/giu, '')
    // "Unos 40, yo diría 50 gramos": vale el que lleva la medida.
    .replace(
      /(?<!\p{L})(unos|unas|como) \d+ (?:(?!a |o |y |por |entre |hasta |de )\p{L}+ ){1,2}(?=\d+ (?:gramos|miligramos|mil[ií]metros|cent[ií]metros|kilos))/giu,
      '$1 ',
    )
    .replace(/(?<=\p{L} )antes (?:era|estaba) \p{L}+ (?=ahora )/giu, '')
    // El examen físico se dice de corrido: sin separarlo, "testículos normales al tacto rectal" cambia el sentido.
    .replace(/(?<=\p{L}{3}) (?=al tacto rectal pr[oó]stata|test[ií]culos? (?:\p{L}+ )?normal)/giu, ', ')
    // "Hace tres días, cuatro."
    .replace(
      /(?<!\p{L})(?:\d+|\p{L}+) (d[ií]as|semanas|meses|años|horas|veces) (\d+|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)$/iu,
      '$2 $1',
    )
    // "Fuerte era antes, ahora está débil."
    .replace(/^.*(?<!\p{L})(?:era|estaba|tenía) antes,? (?=ahora )/iu, '')
    .replace(
      /^antes (?:era|eran|estaba|tenía) (?:.*(?<!\p{L})(vez|veces|gotas|horas) )?(?:.* )?(?=ahora )(.*)$/iu,
      (all, unit, now) => {
        const last = now.split(' ').at(-1)
        return unit && (/^\d+$/.test(last) || numberOf.has(fold(last))) ? `${now} ${unit}` : now
      },
    )
    .replace(/^(?:perd[oó]n|digo|mentira|miento) (?=en |por |de |la |el |una |\d)/i, '')
    // "Izquierdo, era el izquierdo."
    .replace(/(?<!\p{L})(\p{L}{4,}) era (?:el|la) \1(?!\p{L})/giu, '$1')
    // "Después de las comidas, no, mejor solo en la noche."
    .replace(
      / (?:despu[eé]s de|antes de|con|en|al|a la) [^,.]{3,30},? no,? (?:perd[oó]n,? )?mejor (?=(?:s[oó]lo )?(?:en|al|a la|con|despu[eé]s|antes) )/giu,
      ' ',
    )
    // "En la cabeza… no, en la cola." Sin la coma después del "no" quiere decir otra cosa.
    .replace(/ (en|de|con|por|a) (?:el|la|los|las) [^,.…]{3,25}[,.…]+ no, (?=\1 (?:el|la|los|las) )/giu, ' ')
    // "Cada 12. horas": el número venía de otra frase.
    .replace(/(\d)[.,] (?=(?:horas|d[ií]as|semanas|mes(?:es)?|años|veces)(?!\p{L}))/giu, '$1 ')
    .replace(/ {2,}/g, ' ')
    .trim()

/** Sin puntuación, para reconocer frases sin importar dónde puso las comas la voz. */
export const plain = (line) =>
  line
    .replace(/[¿?¡!…"]/g, '')
    .replace(/[,;:.](?!\d)/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim()

const TO = '(?:(?:a|al|por|del?|con|la|el|los|las) )*'
const TOOK_BACK = new RegExp(
  `(?<!\\p{L})no (era|eran|es|son|fue|fueron) ${TO}(\\p{L}{4,}),? (?:sino|(?:era|eran|es|son|fue|fueron)) ${TO}(\\p{L}{4,})`,
  'iu',
)
const REGRETS = /\b(perdon|mentira|equivo\w+|confund\w+|acuerdo|acorde|corrij\w+|en realidad|en verdad)\b/
/**
 * "No era a la penicilina, era a los mariscos", dicho mucho después: cambia lo que se dijo antes. Solo remedios y
 * alergias: "no es cáncer, es un pólipo" es el médico descartando, no alguien que se corrige.
 */
function applyRetractions(lines) {
  lines.forEach((line, index) => {
    const [whole, verb, wrong, right] = line.match(TOOK_BACK) ?? []
    if (!whole || (/^(es|son)$/i.test(verb) && !REGRETS.test(fold(line)))) return
    const mention = new RegExp(`(?<!\\p{L})${wrong}(?!\\p{L})`, 'iu')
    const place = lines.slice(0, index).findLastIndex((other) => mention.test(other))
    if (place < 0) return
    const isAllergy = lines
      .slice(Math.max(0, place - 1), place + 1)
      .some((other) => /alergi/.test(fold(other)))
    if (!isAllergy && !drugsIn(wrong).length) return
    lines[place] = lines[place].replace(mention, right)
    lines[index] = line.replace(whole, `${verb} ${right}`)
  })
  return lines
}

/**
 * @param {string[]} spoken
 * @returns {{ lines: string[], plain: string[], asked: boolean[], heard: Map<string, string> }}
 *   `plain`: sin puntuación. `asked`: es una pregunta. `heard`: remedios que se adivinaron, y qué se oyó
 */
export function repairTalk(spoken) {
  const heard = new Map()
  const named = (line) =>
    NICKNAMES.reduce(
      (text, [pattern, drug]) =>
        text.replace(pattern, (said) => {
          heard.set(fold(drug), said)
          return drug
        }),
      line,
    )
  const known = joinYears(spoken.map((line) => repairDrugs(repairTerms(named(fixHearing(line))), heard)))
  const steps = [
    applyRetractions,
    joinCorrections,
    dropCancelled,
    resolveCorrections,
    dropOthers,
    dropCancelled,
    joinAdvice,
    lastDurationWins,
  ]
  const lines = steps.reduce((said, step) => step([...said]), known).map(clean)
  // Un adjetivo suelto termina el examen de la frase anterior: "ecografía renal" "y prostática".
  lines.forEach((line, index) => {
    const isLoose = /^(?:y )?\p{L}{5,}(?:ica|al|ar)$/iu.test(line)
    if (
      index &&
      isLoose &&
      /(ecograf|radiograf|escaner|resonancia)\p{L}* \p{L}+$/iu.test(fold(lines[index - 1]))
    ) {
      lines[index - 1] += ` y ${line.replace(/^y /i, '')}`
      lines[index] = ''
    }
  })
  // Si alguien (casi siempre el médico) dijo bien el nombre, ese vale y no hay nada que confirmar.
  for (const drug of heard.keys()) if (spoken.some((line) => words(line).includes(drug))) heard.delete(drug)
  return { lines, plain: lines.map(plain), asked: lines.map(isQuestion), heard }
}
