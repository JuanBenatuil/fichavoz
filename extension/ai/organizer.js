/**
 * Reparte una conversación en los campos con la IA de Chrome, que corre en este computador.
 * Se le hace una pregunta corta por dato: con un modelo de este tamaño es más rápido y se equivoca
 * menos que pedirle la ficha entera de una vez.
 */
import { FIELDS } from '../fields.js'
import { canChange, isMentioned } from './changes.js'
import { checkAnswers } from './check.js'
import { FORMAL_FIELDS, formalize } from './lay.js'
import { planOf } from './plan.js'
import { rescue } from './rescue.js'
import { repairTalk } from './repair.js'
import { contentOf, fold } from './words.js'

const LANGUAGE = [{ type: 'text', languages: ['es'] }]
const MODEL = { expectedInputs: LANGUAGE, expectedOutputs: LANGUAGE }
const QUESTION_TIMEOUT = 60_000
/** Una consulta larga no cabe entera en el modelo: se reparte por tramos y se junta. */
const MAX_BLOCK_WORDS = 1200

const RULES = `Ayudas a un médico, urólogo u otorrino, a llenar la ficha. Te doy la transcripción automática de una consulta, frase por frase, y respondes preguntas cortas.
Usa las mismas palabras que se dijeron. Si alguien se corrige al hablar, vale solo lo último. Lo que es de otra persona no es del paciente. No agregues, supongas ni expliques nada. Escribe un dato por línea. Si no se dijo, responde solo: nada.
La transcripción no dice quién habla y a veces pega la pregunta con la respuesta. El médico pregunta, examina e indica; el paciente cuenta y responde.
Ignora la conversación que no es de salud.`

const EXAMPLE = [
  'hola cómo está qué le pasó',
  'doctor me duele el oído derecho hace tres días',
  'y fue a la piscina o algo así',
  'sí empezó después de ir a la piscina y me despierto en la noche por el dolor',
  'y cuánto le dura todo el día y peor cuando mastico',
  'ha tenido fiebre no',
  'trabaja en qué en una construcción harto calor uf sí me imagino',
  'fuma fumaba lo dejé hace dos años',
  'es alérgico a algo',
  'a la dipirona me hincho entero',
  'enfermedades operaciones',
  'tengo asma uso salbutamol y enalapril de 10 y me operaron de apendicitis el 2012',
  'alguien en la familia con sordera',
  'mi papá',
  'a ver el conducto derecho está rojo e hinchado es una otitis externa',
  'le voy a hacer un aseo de oído ahora',
  'le voy a dejar gotas de ciprofloxacino 3 gotas no perdón 4 gotas cada 12 horas por 7 días',
  'no se moje el oído hágase una audiometría y nos vemos en una semana',
  'si le da fiebre alta se va a urgencia',
]

const questions = FIELDS.flatMap((field) => field.questions.map((question) => ({ field, ...question })))
/** Al adelantar, primero lo que después puede quedar como está: el resto se vuelve a preguntar casi siempre. */
const AHEAD = questions.toSorted((a, b) => Boolean(b.topic) - Boolean(a.topic))
const list = (lines) => lines.map((line) => `- ${line}`).join('\n')
const conversation = (lines) => `Consulta:\n${list(lines)}`

/** Segunda vuelta: a dónde va lo que la primera se saltó. */
const LEFTOVER_FIELDS = {
  molestia: { id: 'anamnesis' },
  habito: { id: 'anamnesis' },
  hallazgo: { id: 'anamnesis', prefix: 'Examen físico: ' },
  receta: { id: 'tratamiento' },
  cuidado: { id: 'indicaciones' },
  alergia: { id: 'alergias' },
  enfermedad: { id: 'enfermedades' },
  familiar: { id: 'familiares' },
  toma: { id: 'medicamentos' },
}
const askLeftovers = (lines) =>
  `Estas frases no quedaron en la ficha:\n${list(lines)}\nEscribe solo los datos de salud que tengan, así: tipo: dato. Tipos: molestia, hábito, hallazgo, receta, cuidado, alergia, enfermedad, familiar, toma. Si no hay, responde: nada.`
const LEFTOVERS_EXAMPLE = [
  {
    role: 'user',
    content: askLeftovers(['hola cómo está qué le pasó', 'fuma fumaba lo dejé hace dos años']),
  },
  { role: 'assistant', content: 'hábito: dejó de fumar hace dos años' },
]
const readLeftovers = (answer) =>
  answer.split('\n').flatMap((line) => {
    const [, type, text] = line.match(/^[\s\-*•]*(\p{L}+)\s*:\s*(.+)$/u) ?? []
    const target = type && LEFTOVER_FIELDS[fold(type)]
    return target ? [{ ...target, answer: text, extra: true }] : []
  })

/** Revisa las respuestas y suma lo que la IA se saltó. */
export function finish(answers, spoken) {
  const { fields } = checkAnswers(answers, spoken)
  const texts = Object.fromEntries(Object.entries(fields).map(([id, { text }]) => [id, text]))
  const { lines, plain, asked } = repairTalk(spoken)
  const missed = rescue(texts, plain, asked, lines).map((item) => ({ ...item, extra: true }))
  const result = checkAnswers([...answers, ...missed], spoken)
  addPlan(result.fields)
  for (const id of FORMAL_FIELDS) {
    const field = result.fields[id]
    if (!field) continue
    field.text = formalize(field.text)
    for (const doubt of field.doubts) doubt.text = formalize(doubt.text)
  }
  return result
}

function addPlan(fields) {
  const plan = planOf(Object.fromEntries(Object.entries(fields).map(([id, { text }]) => [id, text])))
  if (!plan) return
  const anamnesis = (fields.anamnesis ??= { text: '', sources: [], doubts: [] })
  anamnesis.text = [anamnesis.text, plan].filter(Boolean).join('\n\n')
}

/** 'available' | 'downloadable' | 'downloading' | 'unavailable' */
export async function findAI() {
  if (!globalThis.LanguageModel) return 'unavailable'
  return LanguageModel.availability(MODEL).catch(() => 'unavailable')
}

/** Lo que la IA aprende antes de oír la consulta: las reglas y el ejemplo. */
const LESSON = [
  { role: 'system', content: RULES },
  { role: 'user', content: `${conversation(EXAMPLE)}\n\n${questions[0].ask}` },
  { role: 'assistant', content: questions[0].example },
  ...questions.slice(1).flatMap(({ ask, example }) => [
    { role: 'user', content: ask },
    { role: 'assistant', content: example },
  ]),
  ...LEFTOVERS_EXAMPLE,
]

/**
 * Deja la IA cargada y con la lección leída (y la descarga la primera vez). Hay que llamarla desde un clic.
 * Es más de la mitad de la espera, así que conviene hacerlo mientras se graba.
 * @param {object[]} lesson lo que aprende: ordenar la conversación, o entender correcciones
 */
export function prepareAI(onDownload = () => {}, lesson = LESSON) {
  return LanguageModel.create({
    ...MODEL,
    initialPrompts: lesson,
    monitor: (target) => target.addEventListener('downloadprogress', (event) => onDownload(event.loaded)),
  })
}

/** Le lee la conversación a la IA y la deja lista para las preguntas de `work`. */
async function withTalk(lesson, lines, work) {
  const session = await lesson.clone()
  try {
    await session.append([
      {
        role: 'user',
        content: `Ahora otra consulta, de otro paciente. Olvida la anterior.\n${conversation(lines.filter(Boolean))}`,
      },
      { role: 'assistant', content: 'Listo. Responderé solo con lo que se dijo en esta consulta.' },
    ])
    return await work(session)
  } finally {
    session.destroy()
  }
}

/** @returns {{ start: number, lines: string[] }[]} `start`: la primera frase del tramo */
function splitBlocks(lines) {
  const blocks = [{ start: 0, lines: [] }]
  let words = 0
  lines.forEach((line, index) => {
    const count = line ? line.split(/\s+/).length : 0
    if (words + count > MAX_BLOCK_WORDS && words) {
      blocks.push({ start: index, lines: [] })
      words = 0
    }
    blocks.at(-1).lines.push(line)
    words += count
  })
  return blocks
}

async function answerTo(session, ask) {
  const turn = await session.clone()
  try {
    return await turn.prompt(ask, { signal: AbortSignal.timeout(QUESTION_TIMEOUT) })
  } finally {
    turn.destroy()
  }
}

/** Palabras nuevas que tienen que juntarse para adelantar otra vuelta de preguntas. */
const NEWS = 20
const countWords = (lines) => lines.join(' ').split(/\s+/).filter(Boolean).length

/**
 * Lee la conversación mientras ocurre, para que al terminar falte poco.
 *
 * Lo adelantado es provisorio: cada respuesta recuerda la conversación con que se contestó, y al terminar se
 * vuelve a preguntar, con la conversación entera, todo lo que pudo cambiar (`canChange`). La revisión y las
 * correcciones habladas siempre se hacen al final y sobre todo lo que se dijo.
 *
 * @param {LanguageModel} lesson la sesión de `prepareAI`
 * @param {() => boolean} isBusy si la voz va atrasada: transcribir es primero
 */
export function createOrganizer(lesson, isBusy = () => false) {
  /** Por tramo de la conversación, lo ya preguntado: pregunta -> { answer, lines }. */
  const known = new Map()
  /** Por tramo, cuántas palabras tenía en la última vuelta de preguntas. */
  const read = new Map()
  let spoken = []
  let working = null
  let finishing = false

  /** Una conversación solo crece. Si no sigue a la anterior es otra, y nada de lo adelantado sirve. */
  function update(lines) {
    if (spoken.some((line, index) => line !== lines[index])) {
      known.clear()
      read.clear()
    }
    spoken = [...lines]
  }

  const answersOf = ({ start }) => {
    if (!known.has(start)) known.set(start, new Map())
    return known.get(start)
  }
  const isPending = (block, question) => {
    const before = answersOf(block).get(question)
    return !before || canChange(question, before, block.lines)
  }

  /** Pregunta lo indicado sobre un tramo. Se detiene entre dos preguntas si `mustStop`. */
  async function askBlock(session, block, pending, { mustStop = () => false, onAsk = () => {} } = {}) {
    for (const question of pending) {
      if (mustStop()) return
      onAsk(question.field.name)
      const answer = isMentioned(question, block.lines) ? await answerTo(session, question.ask) : 'Nada'
      answersOf(block).set(question, { answer, lines: block.lines })
    }
  }

  const foundIn = (block) =>
    questions.map((question) => ({
      id: question.field.id,
      prefix: question.prefix,
      answer: answersOf(block).get(question).answer,
    }))

  async function workAhead() {
    const mustStop = () => finishing || isBusy()
    while (!mustStop()) {
      const news = splitBlocks(repairTalk(spoken).lines).find(
        ({ start, lines }) => countWords(lines) - (read.get(start) ?? 0) >= NEWS,
      )
      if (!news) return
      const pending = AHEAD.filter((question) => isPending(news, question))
      if (pending.length)
        await withTalk(lesson, news.lines, (session) => askBlock(session, news, pending, { mustStop }))
      if (!mustStop()) read.set(news.start, countWords(news.lines))
    }
  }

  return {
    /** La conversación hasta ahora. */
    hear(lines) {
      update(lines)
      working ??= workAhead()
        // Si falla, no se pierde nada: se pregunta al terminar.
        .catch((error) => console.warn('No se pudo adelantar el ordenado', error))
        .finally(() => (working = null))
    },

    /**
     * @param {string[]} lines la conversación completa, una frase por pausa
     * @param {(done: number, total: number, name: string) => void} onProgress
     * @returns {Promise<ReturnType<typeof checkAnswers>>}
     */
    async finish(lines, onProgress = () => {}) {
      finishing = true
      await working
      update(lines)
      const blocks = splitBlocks(repairTalk(lines).lines)
      const pending = blocks.map((block) => questions.filter((question) => isPending(block, question)))
      const total = pending.flat().length + blocks.length
      let done = 0
      const answers = []
      const extras = []
      for (const [index, block] of blocks.entries())
        await withTalk(lesson, block.lines, async (session) => {
          await askBlock(session, block, pending[index], { onAsk: (name) => onProgress(done++, total, name) })
          onProgress(done++, total, 'lo que falta')
          const found = foundIn(block)
          const said = block.lines.filter(Boolean)
          const missed = checkAnswers(found, said)
            .unused.map((unused) => said[unused])
            .filter((line) => contentOf(line).length > 1)
          if (missed.length) extras.push(...readLeftovers(await answerTo(session, askLeftovers(missed))))
          answers.push(...found)
        })
      return finish([...answers, ...extras], lines)
    },

    close: () => lesson.destroy(),
  }
}
