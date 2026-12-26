// Prueba la extensión sin Philaxmed: sirve la ficha de ejemplo y arma una copia de la extensión que la acepta.
import { cp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'

const PORT = 5190
const target = 'dist/demo-extension'

await rm(target, { recursive: true, force: true })
await cp('extension', target, { recursive: true })
const manifest = JSON.parse(await readFile(`${target}/manifest.json`, 'utf8'))
delete manifest.key // Puede convivir con la extensión de verdad.
manifest.name += ' (demo)'
manifest.host_permissions = ['http://localhost/*']
await writeFile(`${target}/manifest.json`, JSON.stringify(manifest, null, 2))

createServer(async (_, response) => {
  response.setHeader('Content-Type', 'text/html; charset=utf-8')
  response.end(await readFile('demo/index.html'))
}).listen(PORT, 'localhost', () => {
  console.log(`1. En chrome://extensions, "Cargar descomprimida" y elige ${target}`)
  console.log(
    `2. Abre http://localhost:${PORT}, aprieta "Nueva Consulta" y abre FichaVoz desde la barra de Chrome`,
  )
})
