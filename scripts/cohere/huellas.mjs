/**
 * Anota la huella de cada pedazo ya aligerado, para que la extensión compruebe lo que guarda.
 * Uso: node huellas.mjs <chunks.json> <model.safetensors> [carpeta donde dejar los pedazos]
 */
import { createHash } from 'node:crypto'
import { open, readFile, writeFile } from 'node:fs/promises'
import { shrink } from '../../extension/voice/shrink.js'

const [, , list, weights, out] = process.argv
const chunks = JSON.parse(await readFile(list, 'utf8'))
const file = await open(weights)
let slowest = 0
for (const [index, chunk] of chunks.entries()) {
  const original = new Uint8Array(chunk.to - chunk.from)
  await file.read(original, 0, original.length, chunk.from)
  const start = performance.now()
  const bytes = shrink(original.buffer, chunk)
  slowest = Math.max(slowest, performance.now() - start)
  chunk.sha256 = createHash('sha256').update(bytes).digest('hex')
  if (out) await writeFile(`${out}/${index}`, bytes)
}
await file.close()
await writeFile(list, JSON.stringify(chunks))
console.log(`${chunks.length} pedazos; el más lento, ${Math.round(slowest)} ms`)
