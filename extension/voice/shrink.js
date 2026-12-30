/**
 * Aligera un pedazo del modelo oficial de Cohere en este computador: de 16 bits por peso a 8.
 * Nadie publica la versión de 8 bits que mejor transcribió, así que se baja la original y se hace acá.
 *
 * Cada peso se guarda como un entero de -127 a 127, y aparte la escala de su columna.
 * Qué hay en cada pedazo lo dice `cohere/chunks.json`, que se genera con `scripts/cohere/`.
 */
const MOST = 127
const SMALLEST = 1e-9

/** Los 16 bits del original son la primera mitad de un número de 32. */
function widen(half) {
  const bits = new Uint32Array(half.length)
  for (let i = 0; i < half.length; i++) bits[i] = half[i] << 16
  return new Float32Array(bits.buffer)
}

function scalesOf(values, rows, columns) {
  const scales = new Float32Array(rows)
  for (let row = 0, at = 0; row < rows; row++) {
    let top = SMALLEST
    for (const end = at + columns; at < end; at++) top = Math.max(top, Math.abs(values[at]))
    scales[row] = top / MOST
  }
  return scales
}

/** Queda dado vuelta, de columnas a filas, que es como lo multiplica ONNX Runtime. */
function toBytes(values, rows, columns) {
  const scales = scalesOf(values, rows, columns)
  const bytes = new Int8Array(values.length)
  for (let row = 0, at = 0; row < rows; row++)
    for (let column = 0; column < columns; column++, at++)
      bytes[column * rows + row] = Math.max(-MOST, Math.min(MOST, Math.round(values[at] / scales[row])))
  return bytes
}

const MAKERS = { copia: (values) => values, escala: scalesOf, peso: toBytes }

/**
 * @param {ArrayBuffer} original
 * @param {{ size: number, weights: [string, number, number, number, number][] }} chunk
 * @returns {Uint8Array}
 */
export function shrink(original, { size, weights }) {
  const result = new Uint8Array(size)
  for (const [kind, from, rows, columns, to] of weights) {
    const made = MAKERS[kind](widen(new Uint16Array(original, from, rows * columns)), rows, columns)
    result.set(new Uint8Array(made.buffer), to)
  }
  return result
}
