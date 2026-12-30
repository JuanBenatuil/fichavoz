/** Developer Settings: probar la extensión con un audio o un texto, y ver cuánto tarda cada paso. */

const $ = (id) => document.getElementById(id)

export const formatTimings = (timings) =>
  timings.map(({ step, ms }) => `${step}: ${(ms / 1000).toFixed(1).replace('.', ',')} s`)

export const showDevMessage = (text) => ($('dev-done').textContent = text)

/** @param {{ onPractice(): void, onAudio(file: File, isFix: boolean): void, onText(lines: string[], isFix: boolean): void }} actions */
export function setupDev({ onPractice, onAudio, onText }) {
  $('dev-practice').addEventListener('click', onPractice)
  let last = null
  let asFix = false

  const pick = (isFix) => {
    asFix = isFix
    $('dev-file').click()
  }
  $('dev-audio').addEventListener('click', () => pick(false))
  $('dev-audio-fix').addEventListener('click', () => pick(true))
  $('dev-file').addEventListener('change', () => {
    const file = $('dev-file').files[0]
    // Vacío, para que elegir el mismo archivo otra vez vuelva a avisar.
    $('dev-file').value = ''
    if (!file) return
    last = { file, isFix: asFix }
    $('dev-audio-again').disabled = false
    onAudio(file, asFix)
  })
  $('dev-audio-again').addEventListener('click', () => onAudio(last.file, last.isFix))

  const useText = (isFix) => {
    const lines = $('dev-text')
      .value.split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
    if (!lines.length) return showDevMessage('Escribe o pega algo primero.')
    onText(lines, isFix)
  }
  $('dev-text-talk').addEventListener('click', () => useText(false))
  $('dev-text-fix').addEventListener('click', () => useText(true))
}
