/** Tiene el modelo cargado y transcribe los tramos en orden, sin trabar el panel. */
import { COMMON, CONDITIONS, DRUGS, OTHER_TERMS } from '../ai/vocabulary.js'
import { createBooster } from './boost.js'
import { createCohere } from './cohere.js'
import { COHERE, PARAKEET, findModels, readFile } from './model.js'
import { createParakeet, parseTokens } from './parakeet.js'
import * as ort from './runtime/ort.wasm.min.mjs'
import { structureOf } from './weights.js'

ort.env.wasm.wasmPaths = new URL('runtime/', import.meta.url).href
// Deja libres procesadores para Philaxmed y para el resto del computador.
ort.env.wasm.numThreads = Math.min(4, Math.max(1, Math.floor(navigator.hardwareConcurrency / 2)))

/** @param {{ path: string, data: Uint8Array }[]} weights */
async function open(structure, weights) {
  const session = await ort.InferenceSession.create(structure, {
    executionProviders: ['wasm'],
    externalData: weights,
  })
  // Ya están copiados. Se devuelven ahora: Chrome puede demorar minutos en hacerlo solo.
  for (const { data } of weights) data.buffer.transfer(0)
  return session
}

/** Cuánto se inclina hacia el vocabulario: con más, empieza a oír remedios que nadie dijo. */
const BOOST = 2

async function loadParakeet() {
  const { encoder, decoder, tokens: list } = PARAKEET.files
  const openWhole = async (file) => {
    const data = await readFile(PARAKEET, file)
    return open(structureOf(data, 'pesos'), [{ path: 'pesos', data }])
  }
  const tokens = parseTokens(new TextDecoder().decode(await readFile(PARAKEET, list)))
  return createParakeet({
    ort,
    encoder: await openWhole(encoder),
    decoder: await openWhole(decoder),
    tokens,
    booster: createBooster([...DRUGS, ...CONDITIONS, ...OTHER_TERMS, ...COMMON], tokens, BOOST),
  })
}

/** Su estructura viene con la extensión; los pesos son los pedazos descargados. */
async function loadCohere() {
  const own = (name) => fetch(new URL(`cohere/${name}`, import.meta.url))
  const openPart = async (part) => {
    const { body } = await own(`${part}.onnx.gz`)
    const structure = await new Response(body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    const weights = []
    for (const [path, file] of Object.entries(COHERE.files))
      if (file.part === part) weights.push({ path, data: await readFile(COHERE, file) })
    return open(new Uint8Array(structure), weights)
  }
  return createCohere({
    ort,
    encoder: await openPart('enc8'),
    decoder: await openPart('dec8'),
    tokens: parseTokens(await (await own('vocab.txt')).text()),
  })
}

const LOADERS = { [COHERE.name]: loadCohere, [PARAKEET.name]: loadParakeet }

/** La mejor que esté descargada; si no parte, la que sigue. */
const loading = (async () => {
  const { ready } = await findModels()
  let reason = new Error('No hay una voz descargada')
  for (const { name } of ready) {
    try {
      return await LOADERS[name]()
    } catch (error) {
      console.error('No partió la voz', name, error)
      reason = error
    }
  }
  throw reason
})()
loading.then(
  () => postMessage({ ready: true }),
  (error) => postMessage({ error: String(error) }),
)

let queue = loading
onmessage = ({ data: { id, audio } }) => {
  queue = queue.then(async () => {
    const transcribe = await loading
    try {
      postMessage({ id, text: await transcribe(audio) })
    } catch (error) {
      postMessage({ id, error: String(error) })
    }
  })
}
