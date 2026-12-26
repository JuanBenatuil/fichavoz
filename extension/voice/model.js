/**
 * El modelo que transcribe en el equipo: qué archivos son, de dónde se bajan una sola vez y si ya están.
 * Solo se descarga; el audio nunca se envía.
 */
const REPO = 'csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8'
const REVISION = '1b9656b62082e659d631466eedad15e7fa75b2e0'
const CACHE = 'modelo-de-voz'

/** Con su huella, para no usar nunca un archivo cortado o cambiado. */
export const FILES = {
  encoder: {
    name: 'encoder.int8.onnx',
    size: 653312901,
    sha256: '75746d7d8c3c386eb12e4a853f97bc821c577f2635aba078777ed3466c5dfd2f',
  },
  decoder: {
    name: 'decoder.int8.onnx',
    size: 11845274,
    sha256: '0222a86147299d4dee90edf95b6d13827edb42ad8b7c9cf0b2582f030937c0b5',
  },
  joiner: {
    name: 'joiner.int8.onnx',
    size: 6355277,
    sha256: 'cbd02f3696e9944970111fb439d9c3fd365a80374565f13f2b9c7007d253fc98',
  },
  tokens: {
    name: 'tokens.txt',
    size: 93939,
    sha256: 'd58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d',
  },
}
const TOTAL = Object.values(FILES).reduce((sum, { size }) => sum + size, 0)
export const MEGABYTES = Math.round(TOTAL / 1e6)

const urlOf = ({ name }) => `https://huggingface.co/${REPO}/resolve/${REVISION}/${name}`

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
