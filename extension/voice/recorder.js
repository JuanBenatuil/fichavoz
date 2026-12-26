/**
 * Transcribe con el reconocimiento de voz de Chrome, SOLO en el equipo (`processLocally`).
 * Si el equipo no puede, avisa y no escucha: nunca recurre al servicio en la nube.
 */
import { HINTS } from '../ai/vocabulary.js'
import { closeMicrophone } from './microphone.js'

const LANGS = ['es-CL', 'es-419', 'es-US', 'es-MX', 'es-ES']
/** De mejor a peor; lo que ofrece Chrome depende del computador. */
const QUALITIES = ['conversation', 'dictation', 'command']
/** Cuánto se inclina la voz hacia el vocabulario médico (0 a 10). */
const BOOST = 3

const Recognition = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition

/** Mejor combinación de idioma y calidad que este equipo puede transcribir, o null. */
export async function findVoice(skip = []) {
  if (!Recognition?.available) return null
  for (const quality of QUALITIES) {
    if (skip.includes(quality)) continue
    for (const lang of LANGS) {
      const options = { langs: [lang], processLocally: true, quality }
      const status = await Recognition.available(options).catch(() => 'unavailable')
      if (status !== 'unavailable') return { lang, quality, status }
    }
  }
  return null
}

/** Descarga la voz (una sola vez). Hay que llamarla desde un clic. */
export function installVoice({ lang, quality }) {
  return Recognition.install({
    langs: [lang],
    processLocally: true,
    quality,
  }).catch(() => false)
}

const FATAL = {
  'not-allowed': 'Chrome no tiene permiso para usar el micrófono.',
  'service-not-allowed': 'Chrome no permitió transcribir en este computador.',
  'audio-capture': 'No se encontró un micrófono conectado.',
  'language-not-supported': 'La voz en español no está instalada en este computador.',
}
const MAX_QUICK_ENDS = 5

/**
 * Empieza a escuchar y sigue hasta `stop()`. Chrome corta solo tras un silencio largo, así que se reanuda.
 * @param {{ lang: string, quality: string, stream: MediaStream, chosen: boolean, onInterim(text: string): void, onFinal(text: string): void,
 *   onStop(error: string | null): void }} options
 */
export function startRecorder({ lang, quality, stream, chosen, onInterim, onFinal, onStop }) {
  let wanted = true
  let error = null
  let quickEnds = 0
  let current = null
  let useHints = Boolean(globalThis.SpeechRecognitionPhrase)

  /** Lo que se oyó y Chrome todavía no confirma: si corta antes, igual se guarda. */
  let pending = ''
  const keepPending = () => {
    if (pending.trim()) onFinal(pending)
    pending = ''
  }

  const listen = () => {
    const startedAt = Date.now()
    const recognition = new Recognition()
    current = recognition
    recognition.lang = lang
    recognition.processLocally = true
    recognition.quality = quality
    recognition.continuous = true
    recognition.interimResults = true
    if (useHints) recognition.phrases = HINTS.map((hint) => new SpeechRecognitionPhrase(hint, BOOST))

    recognition.onresult = (event) => {
      quickEnds = 0
      let interim = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const { transcript } = event.results[i][0]
        if (event.results[i].isFinal) onFinal(transcript)
        else interim += transcript
      }
      if (interim) pending = interim
      else if (event.results[event.results.length - 1]?.isFinal) pending = ''
      onInterim(interim)
    }
    recognition.onerror = (event) => {
      if (event.error === 'phrases-not-supported') useHints = false // Se reanuda solo, sin vocabulario.
      if (FATAL[event.error]) {
        error = FATAL[event.error]
        wanted = false
      }
    }
    recognition.onend = () => {
      keepPending()
      quickEnds = Date.now() - startedAt < 1000 ? quickEnds + 1 : 0
      if (wanted && quickEnds >= MAX_QUICK_ENDS) {
        error = 'La voz se detiene apenas empieza. Cierra Chrome, ábrelo e intenta de nuevo.'
        wanted = false
      }
      if (wanted) listen()
      else {
        closeMicrophone(stream)
        onStop(error)
      }
    }
    // Chrome escucha el micrófono del computador; el que eligió el médico hay que pasárselo.
    if (chosen) recognition.start(stream.getAudioTracks()[0])
    else recognition.start()
  }

  listen()
  return {
    /** La voz está usando el vocabulario médico. */
    usesHints: () => useHints,
    /** Tramos por transcribir: Chrome va al día. */
    pending: () => 0,
    /** Termina y entrega lo último que se dijo antes de avisar por `onStop`. */
    stop() {
      wanted = false
      current.stop()
    },
  }
}
