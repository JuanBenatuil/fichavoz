/**
 * La voz precisa: un modelo que transcribe en este computador, con puntuación y preguntas.
 * Se usa igual que la de Chrome (`recorder.js`), que queda para los equipos donde esta no está descargada.
 */
import { closeMicrophone as closeStream } from './microphone.js'
import { download, downloadSize, findModels } from './model.js'
import { RATE, createSegmenter, splitSentences } from './segments.js'

/** Si el modelo no parte, no hay cómo transcribir. */
const FAILED =
  'La voz precisa no funcionó en este computador. Desmárcala en Ajustes y graba con la de Chrome.'

/**
 * `ready`: hay una descargada. `offer`: la que conviene descargar, si la mejor para este computador todavía no está.
 * @returns {Promise<{ ready: boolean, offer: { size: string, install(onProgress: (loaded: number) => void): Promise<void> } | null }>}
 */
export async function findLocalVoice() {
  if (!globalThis.crossOriginIsolated) return { ready: false, offer: null }
  const { best, ready } = await findModels()
  const offer = best &&
    ready[0] !== best && { size: downloadSize(best), install: (onProgress) => download(best, onProgress) }
  return { ready: ready.length > 0, offer: offer || null }
}

const createWorker = () => new Worker(new URL('worker.js', import.meta.url), { type: 'module' })

/** Cuánto se guarda cargada sin usarla: ocupa de 1 a 3 GB. */
const SPARE_LIFE = 4 * 60_000
/** La voz ya cargada para la próxima grabación: { worker, timer }, o null. */
let spare = null

/** Carga la voz por adelantado: lo que se dicte corto, como una corrección, no la espera. */
export function warmUpLocalVoice() {
  if (spare) return
  const worker = createWorker()
  const drop = () => {
    worker.terminate()
    if (spare?.worker === worker) spare = null
  }
  worker.onmessage = ({ data }) => data.error && drop()
  worker.onerror = drop
  spare = { worker, timer: setTimeout(drop, SPARE_LIFE) }
}

function takeWorker() {
  if (!spare) return createWorker()
  const { worker, timer } = spare
  clearTimeout(timer)
  spare = null
  return worker
}

/**
 * @param {{ stream: MediaStream, onInterim(text: string): void, onFinal(text: string): void, onFinishing(left: number): void,
 *   onStop(error: string | null): void }} options
 */
export function startLocalRecorder({ stream, onInterim, onFinal, onFinishing, onStop }) {
  const worker = takeWorker()
  let context = null
  let stopping = false
  let ended = false
  let sent = 0
  let received = 0

  const segmenter = createSegmenter((audio) => worker.postMessage({ id: sent++, audio }, [audio.buffer]))

  const finish = (error) => {
    if (ended) return
    ended = true
    closeMicrophone()
    // Libera la memoria: la IA que ordena la necesita.
    worker.terminate()
    onStop(error)
  }
  const checkDone = () => {
    if (!stopping) return
    if (received === sent) finish(null)
    else onFinishing(sent - received)
  }

  worker.onmessage = ({ data }) => {
    if (data.ready) return
    if (data.id === undefined) return finish(FAILED)
    received++
    if (data.error) console.error('No se transcribió un tramo', data.error)
    // Un tramo perdido no puede pasar inadvertido.
    for (const line of data.error
      ? ['[Aquí hubo un tramo que no se pudo transcribir]']
      : splitSentences(data.text))
      onFinal(line)
    checkDone()
  }
  worker.onerror = () => finish(FAILED)

  function closeMicrophone() {
    closeStream(stream)
    context?.close()
    context = null
  }

  function stop() {
    if (stopping) return
    stopping = true
    closeMicrophone()
    segmenter.flush()
    checkDone()
  }

  const listen = async () => {
    stream.getAudioTracks()[0].onended = stop
    context = new AudioContext({ sampleRate: RATE })
    await context.audioWorklet.addModule(new URL('capture.js', import.meta.url))
    if (stopping || ended) return
    const capture = new AudioWorkletNode(context, 'capture', { numberOfOutputs: 0 })
    capture.port.onmessage = ({ data }) => !stopping && segmenter.push(data)
    context.createMediaStreamSource(stream).connect(capture)
    onInterim('')
  }
  listen().catch((error) => {
    console.error('No se pudo escuchar', error)
    finish('No se pudo escuchar el micrófono. Intenta de nuevo.')
  })

  return { usesHints: () => false, pending: () => sent - received, stop }
}
