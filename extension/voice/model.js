/**
 * El modelo que transcribe en el equipo: qué archivos son, de dónde se bajan una sola vez y si ya están.
 * Solo se descarga; el audio nunca se envía.
 */
const REPO = 'istupakov/parakeet-tdt-0.6b-v3-onnx'
const REVISION = '14bad591109f9512ad41f964d38c55b3c5d4a67e'
const CACHE = 'modelo-de-voz'

/** Con su huella, para no usar nunca un archivo cortado o cambiado. */
export const FILES = {
  encoder: {
    name: 'encoder-model.int8.onnx',
    size: 636386400,
    sha256: '9aae7296cc0207f48dab8f983a8a359ec21cf7bdc224d0e70af1a817681cc441',
  },
  decoder: {
    name: 'decoder_joint-model.int8.onnx',
    size: 23543873,
    sha256: '4a4a463225c6fb65618ce2d26b4a38e825a372a170b7dcbc1cd23a3e6d6dc5b0',
  },
  tokens: {
    name: 'vocab.txt',
    size: 93939,
    sha256: 'd58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d',
  },
}
const TOTAL = Object.values(FILES).reduce((sum, { size }) => sum + size, 0)
export const MEGABYTES = Math.round(TOTAL / 1e6)

export const urlOf = ({ name }) => `https://huggingface.co/${REPO}/resolve/${REVISION}/${name}`

export async function isDownloaded() {
  const cache = await caches.open(CACHE)
  const found = await Promise.all(Object.values(FILES).map((file) => cache.match(urlOf(file))))
  return found.every(Boolean)
}

/** Baja lo que falte. Cada archivo se guarda recién cuando se comprobó completo. */
export async function download(onProgress) {
  // Que Chrome no lo borre cuando falte espacio.
  await navigator.storage.persist?.()
  const cache = await caches.open(CACHE)
  let before = 0
  for (const file of Object.values(FILES)) {
    if (!(await cache.match(urlOf(file)))) {
      const bytes = await fetchFile(file, (loaded) => onProgress((before + loaded) / TOTAL))
      await cache.put(urlOf(file), new Response(bytes))
    }
    before += file.size
    onProgress(before / TOTAL)
  }
}

async function fetchFile(file, onLoaded) {
  const response = await fetch(urlOf(file))
  if (!response.ok) throw new Error(`No se pudo bajar ${file.name}: ${response.status}`)
  const bytes = new Uint8Array(file.size)
  let loaded = 0
  for await (const chunk of response.body) {
    if (loaded + chunk.length > file.size) throw new Error(`${file.name} no es el esperado`)
    bytes.set(chunk, loaded)
    loaded += chunk.length
    onLoaded(loaded)
  }
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const sha256 = [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  if (sha256 !== file.sha256) throw new Error(`${file.name} llegó dañado`)
  return bytes
}

export async function readFile(file) {
  const cache = await caches.open(CACHE)
  const saved = await cache.match(urlOf(file))
  return new Uint8Array(await saved.arrayBuffer())
}

export async function removeModel() {
  await caches.delete(CACHE)
}
