/** El micrófono en los ajustes: elegirlo y probar que se oye y se entiende. */
import {
  QUIETEST,
  closeMicrophone,
  explain,
  findChosen,
  listMicrophones,
  openMicrophone,
  watchLevel,
} from '../voice/microphone.js'
import { createMeter } from './meter.js'

const $ = (id) => document.getElementById(id)
/** Más fuerte que esto es alguien hablando y no el ruido de la sala. */
const SPEECH = 0.01
/** La prueba termina sola tras la frase, o si no se oye nada. */
const PAUSE = 1500
const LONGEST = 12_000

let microphones = []
/** El que eligió el médico: { id, name }, o null para el del computador. */
let chosen = null
let meter = null
/** Termina la prueba en curso, o null. */
let endTest = null

export const chosenMicrophone = () => chosen
export const isTesting = () => Boolean(endTest)

/** Cuál se va a usar, para mostrarlo junto al botón de grabar. */
export function microphoneName() {
  if (!chosen) return 'Micrófono del computador'
  return findChosen(microphones, chosen)?.name ?? `${chosen.name} no está conectado`
}

export async function refreshMicrophones() {
  microphones = await listMicrophones()
  const found = findChosen(microphones, chosen)
  const missing = chosen && !found
  $('mic').replaceChildren(
    new Option('El que usa el computador', ''),
    ...microphones.map(({ id, name }) => new Option(name, id)),
    ...(missing ? [new Option(`${chosen.name} (no conectado)`, chosen.id)] : []),
  )
  $('mic').value = found?.id ?? chosen?.id ?? ''
}

function showResult(text, tone = '') {
  $('mic-result').textContent = text
  $('mic-result').className = `group__text ${tone}`
}

/**
 * Escucha una frase con la misma voz que se usa al grabar y muestra lo que entendió.
 * @param {null | ((options: object) => { stop(): void })} startVoice null si la voz todavía no está lista
 */
async function test(startVoice) {
  if (endTest) return endTest()
  let ended = false
  let stream = null
  let recorder = null
  let unwatch = null
  let loudest = 0
  let heardAt = 0
  let error = null
  const said = []

  const finish = () => {
    endTest = null
    unwatch?.()
    closeMicrophone(stream)
    $('mic-test').textContent = 'Probar de nuevo'
    $('mic').disabled = false
    if (error) return showResult(error, 'is-warn')
    if (said.length) return showResult(`Funciona. Se entendió: “${said.join(' ')}”`, 'is-ok')
    if (loudest <= QUIETEST)
      return showResult('No llega sonido. Elige otro micrófono o revisa que no esté silenciado.', 'is-warn')
    if (loudest < SPEECH) return showResult('Se oye muy bajo. Acerca el micrófono o elige otro.', 'is-warn')
    if (!startVoice)
      return showResult('El micrófono se oye bien. La voz en español se descarga la primera vez que grabas.')
    showResult('Llega sonido, pero no se entendió ninguna frase. Prueba hablando más cerca.', 'is-warn')
  }
  endTest = () => {
    if (ended) return
    ended = true
    unwatch?.()
    if (!recorder) return finish()
    showResult('Transcribiendo…')
    recorder.stop()
  }

  $('mic-test').textContent = 'Terminar prueba'
  $('mic').disabled = true
  meter ??= createMeter($('test-meter'))
  meter.clear()
  showResult('Di una frase, por ejemplo: “Me duele el oído hace tres días”.')
  try {
    stream = await openMicrophone(chosen)
  } catch (reason) {
    error = explain(reason)
    ended = true
    return finish()
  }
  if (ended) return closeMicrophone(stream)

  const startedAt = Date.now()
  unwatch = watchLevel(stream, (level) => {
    meter.push(level)
    loudest = Math.max(loudest, level)
    const now = Date.now()
    if (level >= SPEECH) heardAt = now
    if ((heardAt && now - heardAt > PAUSE) || now - startedAt > LONGEST) endTest?.()
  })
  recorder = startVoice?.({
    stream,
    chosen: Boolean(chosen),
    onInterim() {},
    onFinal: (text) => said.push(text.trim()),
    onFinishing() {},
    onStop(reason) {
      error = reason
      ended = true
      finish()
    },
  })
}

/** @param {{ getVoice(): Function | null, onChange(): void }} options */
export async function setupMicrophone({ getVoice, onChange }) {
  chosen = (await chrome.storage.local.get('microphone')).microphone ?? null
  await refreshMicrophones()
  $('mic').addEventListener('change', () => {
    chosen = microphones.find(({ id }) => id === $('mic').value) ?? null
    chrome.storage.local.set({ microphone: chosen })
    showResult('')
    onChange()
  })
  $('mic-test').addEventListener('click', () => test(getVoice()))
  navigator.mediaDevices.addEventListener('devicechange', async () => {
    await refreshMicrophones()
    onChange()
  })
}

/** Al salir de los ajustes no puede quedar un micrófono abierto. */
export const stopTest = () => endTest?.()
