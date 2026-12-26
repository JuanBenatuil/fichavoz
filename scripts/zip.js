// Arma dist/fichavoz-<versión>.zip con lo que está en el último commit.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'

const { version } = JSON.parse(readFileSync('extension/manifest.json', 'utf8'))
const file = `dist/fichavoz-${version}.zip`
mkdirSync('dist', { recursive: true })
execFileSync('git', ['archive', '--format=zip', '--prefix=FichaVoz/', '-o', file, 'HEAD:extension'])
console.log(file)
