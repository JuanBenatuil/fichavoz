/**
 * Reparte una conversación en los campos con la IA de Chrome, que corre en este computador.
 * Se le hace una pregunta corta por dato: con un modelo de este tamaño es más rápido y se equivoca
 * menos que pedirle la ficha entera de una vez.
 */
import { FIELDS } from '../fields.js'
import { checkAnswers } from './check.js'

const LANGUAGE = [{ type: 'text', languages: ['es'] }]
const MODEL = { expectedInputs: LANGUAGE, expectedOutputs: LANGUAGE }
const QUESTION_TIMEOUT = 60_000
/** Una consulta larga no cabe entera en el modelo: se reparte por tramos y se junta. */
const MAX_BLOCK_WORDS = 1200

const RULES = `Ayudas a un otorrino a llenar la ficha. Te doy la transcripción automática de una consulta, frase por frase, y respondes preguntas cortas.
Usa las mismas palabras que se dijeron. No agregues, supongas ni expliques nada. Escribe un dato por línea. Si no se dijo, responde solo: nada.
La transcripción no dice quién habla. El médico pregunta, examina e indica; el paciente cuenta y responde.`

const EXAMPLE = [
  'hola cómo está qué le pasó',
  'doctor me duele el oído derecho hace tres días',
  'y fue a la piscina o algo así',
  'sí empezó después de ir a la piscina y me despierto en la noche por el dolor',
  'ha tenido fiebre',
  'no',
  'es alérgico a algo',
  'a la dipirona me hincho entero',
  'enfermedades operaciones',
  'tengo asma uso salbutamol y me operaron de apendicitis el 2012 mi papá es sordo',
  'a ver el conducto derecho está rojo e hinchado es una otitis externa',
  'le voy a dejar gotas de ciprofloxacino 4 gotas cada 12 horas por 7 días',
  'no se moje el oído hágase una audiometría y nos vemos en una semana',
]

const conversation = (lines) => `Consulta:\n${lines.map((line) => `- ${line}`).join('\n')}`
const questions = FIELDS.flatMap((field) => field.questions.map((question) => ({ field, ...question })))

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

/**
 * @param {string[]} lines la conversación, una frase por pausa
 * @param {(done: number, total: number, name: string) => void} onProgress
 * @returns {Promise<ReturnType<typeof checkAnswers>>}
 */
export async function organize(lines, onProgress = () => {}) {
  const blocks = splitBlocks(lines)
  const total = blocks.length * questions.length
  const answers = []
  let done = 0
  for (const block of blocks) {
    onProgress(done, total, questions[0].field.name)
    const session = await startSession(block)
    try {
      for (const { field, ask, prefix = '' } of questions) {
        onProgress(done++, total, field.name)
        const turn = await session.clone()
        const answer = await turn.prompt(ask, { signal: AbortSignal.timeout(QUESTION_TIMEOUT) })
        turn.destroy()
        answers.push({ id: field.id, kind: field.kind, prefix, answer })
      }
    } finally {
      session.destroy()
    }
  }
  return checkAnswers(answers, lines)
}
