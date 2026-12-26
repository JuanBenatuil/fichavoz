/** Tiene el modelo cargado y transcribe los tramos en orden, sin trabar el panel. */
import { COMMON, CONDITIONS, DRUGS, OTHER_TERMS } from '../ai/vocabulary.js'
import { createBooster } from './boost.js'
import { FILES, readFile } from './model.js'
import { createParakeet, parseTokens } from './parakeet.js'
import * as ort from './runtime/ort.wasm.min.mjs'

ort.env.wasm.wasmPaths = new URL('runtime/', import.meta.url).href
// Deja libres procesadores para Philaxmed y para el resto del computador.
ort.env.wasm.numThreads = Math.min(4, Math.max(1, Math.floor(navigator.hardwareConcurrency / 2)))

const open = async (file) =>
  ort.InferenceSession.create(await readFile(file), { executionProviders: ['wasm'] })

/** Cuánto se inclina hacia el vocabulario: con más, empieza a oír remedios que nadie dijo. */
const BOOST = 2

const loading = (async () => {
  const tokens = parseTokens(new TextDecoder().decode(await readFile(FILES.tokens)))
  return createParakeet({
    ort,
    encoder: await open(FILES.encoder),
    decoder: await open(FILES.decoder),
    tokens,
    booster: createBooster([...DRUGS, ...CONDITIONS, ...OTHER_TERMS, ...COMMON], tokens, BOOST),
  })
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
