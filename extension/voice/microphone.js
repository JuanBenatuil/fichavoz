/** El micrófono: cuál se usa, cómo se abre y cuánto suena. */

/** Entradas que Windows repite; "default" es la que está puesta en el computador. */
const REPEATED = ['default', 'communications']

const FAILED = {
  NotFoundError: 'No se encontró un micrófono conectado.',
  NotAllowedError: 'Chrome no tiene permiso para usar el micrófono.',
  NotReadableError:
    'El micrófono está ocupado o no responde. Desconéctalo, vuelve a conectarlo e intenta de nuevo.',
}
export const explain = (error) => FAILED[error?.name] ?? 'No se pudo abrir el micrófono. Intenta de nuevo.'

/** "Yeti (046d:0ab7)" → "Yeti": el código del aparato no le dice nada a nadie. */
const nameOf = (label) => label.replace(/\s*\([\da-f]{4}:[\da-f]{4}\)$/i, '')

/**
 * Los micrófonos conectados. Sin permiso, Chrome no dice sus nombres y la lista queda vacía.
 * @returns {Promise<{ id: string, name: string }[]>}
 */
export async function listMicrophones() {
  const devices = await navigator.mediaDevices.enumerateDevices()
  return devices
    .filter(({ kind, label, deviceId }) => kind === 'audioinput' && label && !REPEATED.includes(deviceId))
    .map(({ deviceId, label }) => ({ id: deviceId, name: nameOf(label) }))
}

/** El elegido, si está conectado. Chrome puede cambiarle el código, así que también vale el nombre. */
export const findChosen = (microphones, chosen) =>
  chosen &&
  (microphones.find(({ id }) => id === chosen.id) ?? microphones.find(({ name }) => name === chosen.name))

/** Abre el elegido o, si no está conectado, el del computador. */
export async function openMicrophone(chosen) {
  const found = findChosen(await listMicrophones(), chosen)
  return navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, ...(found && { deviceId: { exact: found.id } }) },
  })
}

export const closeMicrophone = (stream) => stream?.getTracks().forEach((track) => track.stop())

/** Menos que esto es un micrófono callado: el mismo límite con que se corta el audio. */
export const QUIETEST = 0.002
const EVERY = 80

/** Mide el volumen (0 a 1) varias veces por segundo, hasta que se llame a lo que devuelve. */
export function watchLevel(stream, onLevel) {
  const context = new AudioContext()
  const analyser = new AnalyserNode(context, { fftSize: 4096 })
  context.createMediaStreamSource(stream).connect(analyser)
  const samples = new Float32Array(analyser.fftSize)
  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(samples)
    onLevel(Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length))
  }, EVERY)
  return () => {
    clearInterval(timer)
    // Se puede llamar dos veces; cerrar un contexto ya cerrado es un error.
    if (context.state !== 'closed') context.close()
  }
}
