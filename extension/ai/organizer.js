/**
 * Reparte una conversación en los campos con la IA de Chrome, que corre en este computador.
 * Se le hace una pregunta corta por dato: con un modelo de este tamaño es más rápido y se equivoca
 * menos que pedirle la ficha entera de una vez.
 */
import { FIELDS } from '../fields.js'
import { checkAnswers } from './check.js'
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
  const { plain, asked } = repairTalk(spoken)
  const missed = rescue(texts, plain, asked).map((item) => ({ ...item, extra: true }))
  const result = checkAnswers([...answers, ...missed], spoken)
  addPlan(result.fields)
  return result
}

/** El plan cierra la anamnesis, como lo escribe un médico. Además, Philaxmed no deja anotar exámenes en su campo. */
function addPlan(fields) {
  const control = fields.indicaciones?.text
    .split('. ')
    .find((text) => /^(control|nos vemos|volver|vuelv|regres)/i.test(text))
  const plan = [fields.examenes?.text, fields.tratamiento?.text, control?.replace(/\.?$/, '.')].filter(
    Boolean,
  )
  if (!plan.length) return
  const anamnesis = (fields.anamnesis ??= { text: '', sources: [], doubts: [] })
  anamnesis.text = [anamnesis.text, `Plan: ${plan.join(' ')}`].filter(Boolean).join('\n\n')
}

/** 'available' | 'downloadable' | 'downloading' | 'unavailable' */
export async function findAI() {
  if (!globalThis.LanguageModel) return 'unavailable'
  return LanguageModel.availability(MODEL).catch(() => 'unavailable')
}

/** Deja la IA cargada (y la descarga la primera vez). Hay que llamarla desde un clic. */
export async function prepareAI(onDownload = () => {}) {
  const session = await LanguageModel.create({
    ...MODEL,
    monitor: (target) => target.addEventListener('downloadprogress', (event) => onDownload(event.loaded)),
  })
  return session
}

function startSession(lines) {
  return LanguageModel.create({
    ...MODEL,
    initialPrompts: [
      { role: 'system', content: RULES },
      { role: 'user', content: `${conversation(EXAMPLE)}\n\n${questions[0].ask}` },
      { role: 'assistant', content: questions[0].example },
      ...questions.slice(1).flatMap(({ ask, example }) => [
        { role: 'user', content: ask },
        { role: 'assistant', content: example },
      ]),
      ...LEFTOVERS_EXAMPLE,
      {
        role: 'user',
        content: `Ahora otra consulta, de otro paciente. Olvida la anterior.\n${conversation(lines)}`,
      },
      { role: 'assistant', content: 'Listo. Responderé solo con lo que se dijo en esta consulta.' },
    ],
  })
}

function splitBlocks(lines) {
  const blocks = [[]]
  let words = 0
  for (const line of lines) {
    const count = line.split(/\s+/).length
    if (words + count > MAX_BLOCK_WORDS && words) {
      blocks.push([])
      words = 0
    }
    blocks.at(-1).push(line)
    words += count
  }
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

/**
 * @param {string[]} spoken la conversación, una frase por pausa
 * @param {(done: number, total: number, name: string) => void} onProgress
 * @returns {Promise<ReturnType<typeof checkAnswers>>}
 */
export async function organize(spoken, onProgress = () => {}) {
  const blocks = splitBlocks(repairTalk(spoken).lines.filter(Boolean))
  const total = blocks.length * (questions.length + 1)
  const answers = []
  const extras = []
  let done = 0
  for (const block of blocks) {
    onProgress(done, total, questions[0].field.name)
    const session = await startSession(block)
    try {
      const found = []
      for (const { field, ask, prefix } of questions) {
        onProgress(done++, total, field.name)
        found.push({ id: field.id, prefix, answer: await answerTo(session, ask) })
      }
      onProgress(done++, total, 'lo que falta')
      const missed = checkAnswers(found, block)
        .unused.map((index) => block[index])
        .filter((line) => contentOf(line).length > 1)
      if (missed.length) extras.push(...readLeftovers(await answerTo(session, askLeftovers(missed))))
      answers.push(...found)
    } finally {
      session.destroy()
    }
  }
  return finish([...answers, ...extras], spoken)
}
