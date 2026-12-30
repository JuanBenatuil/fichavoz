/**
 * Los modelos que transcriben en el equipo: qué archivos son, de dónde se bajan una sola vez y si ya están.
 * Solo se descarga; el audio nunca se envía.
 */
import CHUNKS from './cohere/chunks.json' with { type: 'json' }
import { shrink } from './shrink.js'

const urlIn = (repo, revision, name) => `https://huggingface.co/${repo}/resolve/${revision}/${name}`

const PARAKEET_AT = (name) =>
  urlIn('istupakov/parakeet-tdt-0.6b-v3-onnx', '14bad591109f9512ad41f964d38c55b3c5d4a67e', name)
const COHERE_AT = urlIn(
  'CohereLabs/cohere-transcribe-2.0',
  'e7a14c47621a0b2f905fe22e42f601ac0e218201',
  'model.safetensors',
)

/**
 * Cada archivo lleva su huella, para no usar nunca uno cortado o cambiado.
 * `memory` son los GB que necesita el computador; Chrome nunca informa más de 32.
 */
export const PARAKEET = {
  name: 'parakeet',
  cache: 'modelo-de-voz',
  memory: 8,
  files: {
    encoder: {
      url: PARAKEET_AT('encoder-model.int8.onnx'),
      size: 636386400,
      sha256: '9aae7296cc0207f48dab8f983a8a359ec21cf7bdc224d0e70af1a817681cc441',
    },
    decoder: {
      url: PARAKEET_AT('decoder_joint-model.int8.onnx'),
      size: 23543873,
      sha256: '4a4a463225c6fb65618ce2d26b4a38e825a372a170b7dcbc1cd23a3e6d6dc5b0',
    },
    tokens: {
      url: PARAKEET_AT('vocab.txt'),
      size: 93939,
      sha256: 'd58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d',
    },
  },
}

/** La que mejor transcribe. Se baja de a pedazos, y cada uno se aligera y se guarda antes de seguir. */
export const COHERE = {
  name: 'cohere',
  cache: 'modelo-de-voz-cohere',
  memory: 16,
  files: Object.fromEntries(
    CHUNKS.map((chunk, index) => [
      index,
      {
        url: COHERE_AT,
        // Todos salen del mismo archivo: sin esto se guardarían uno encima de otro.
        savedAs: `${COHERE_AT}?pedazo=${index}`,
        range: `bytes=${chunk.from}-${chunk.to - 1}`,
        size: chunk.to - chunk.from,
        sha256: chunk.sha256,
        part: chunk.model,
        convert: (bytes) => shrink(bytes.buffer, chunk),
      },
    ]),
  ),
}

/** De la mejor a la más liviana. */
const MODELS = [COHERE, PARAKEET]

const sizeOf = ({ files }) => Object.values(files).reduce((sum, { size }) => sum + size, 0)
export const keyOf = ({ savedAs, url }) => savedAs ?? url

/** @returns {string} "660 MB", "4,3 GB" */
export function downloadSize(model) {
  const megabytes = sizeOf(model) / 1e6
  return megabytes < 1000
    ? `${Math.round(megabytes)} MB`
    : `${(megabytes / 1000).toFixed(1).replace('.', ',')} GB`
}

async function isDownloaded({ cache: name, files }) {
  const cache = await caches.open(name)
  const saved = new Set((await cache.keys()).map(({ url }) => url))
  return Object.values(files).every((file) => saved.has(keyOf(file)))
}

/** La mejor que este computador puede usar, y las que ya están descargadas, de mejor a peor. */
export async function findModels() {
  const possible = MODELS.filter(({ memory }) => !(navigator.deviceMemory < memory))
  const ready = await Promise.all(possible.map((model) => isDownloaded(model).catch(() => false)))
  return { best: possible[0], ready: possible.filter((_, index) => ready[index]) }
}

/** Baja lo que falte. Cada archivo se guarda recién cuando se comprobó completo. */
export async function download(model, onProgress) {
  // Que Chrome no lo borre cuando falte espacio.
  await navigator.storage.persist?.()
  const cache = await caches.open(model.cache)
  const total = sizeOf(model)
  let before = 0
  for (const file of Object.values(model.files)) {
    if (!(await cache.match(keyOf(file)))) {
      const bytes = await insist(() => fetchFile(file, (loaded) => onProgress((before + loaded) / total)))
      await cache.put(keyOf(file), new Response(bytes))
    }
    before += file.size
    onProgress(before / total)
  }
}

/** Son varios minutos de descarga: un corte breve de internet no la termina. */
const WAITS = [2000, 10_000]
async function insist(task) {
  for (const wait of WAITS) {
    try {
      return await task()
    } catch (error) {
      // Así avisa Chrome que se cortó la conexión; lo demás no se arregla insistiendo.
      if (!(error instanceof TypeError)) throw error
      console.warn('Se corta la descarga, se intenta de nuevo', error)
      await new Promise((resolve) => setTimeout(resolve, wait))
    }
  }
  return task()
}

async function fetchFile({ url, range, size, sha256, convert }, onLoaded) {
  const response = await fetch(url, range && { headers: { Range: range } })
  if (!response.ok) throw new Error(`No se pudo bajar ${url}: ${response.status}`)
  if (range && response.status !== 206) throw new Error(`${url} no se puede bajar por pedazos`)
  const bytes = new Uint8Array(size)
  let loaded = 0
  for await (const chunk of response.body) {
    if (loaded + chunk.length > size) throw new Error(`${url} no es el esperado`)
    bytes.set(chunk, loaded)
    loaded += chunk.length
    onLoaded(loaded)
  }
  const result = convert ? convert(bytes) : bytes
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', result))
  if ([...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('') !== sha256)
    throw new Error(`${url} llegó dañado`)
  return result
}

export async function readFile(model, file) {
  const cache = await caches.open(model.cache)
  const saved = await cache.match(keyOf(file))
  return new Uint8Array(await saved.arrayBuffer())
}
