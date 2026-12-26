/**
 * Separa un modelo ONNX en su estructura y sus pesos, para cargarlo con la mitad de la memoria.
 *
 * ONNX Runtime, si recibe el archivo entero, tiene a la vez el archivo y los pesos ya leídos, y en WebAssembly la
 * memoria que se pidió no se devuelve. Con los pesos aparte los copia directo a su lugar. No cambia ningún número:
 * la estructura solo dice en qué parte del mismo archivo está cada peso.
 *
 * Un archivo ONNX es Protocol Buffers: una fila de campos, y cada uno puede traer otros adentro.
 */
const GRAPH = 7
const INITIALIZER = 5
const RAW_DATA = 9
const EXTERNAL_DATA = 13
const DATA_LOCATION = 14
/** Los pesos chicos se quedan: ONNX Runtime los necesita a la vista para preparar el modelo. */
const LEAST = 1024

const encoder = new TextEncoder()

/** Los números van de a 7 bits, y el octavo avisa que siguen más. */
function writeNumber(value) {
  const bytes = []
  for (; value > 127; value = Math.floor(value / 128)) bytes.push((value % 128) | 128)
  return [...bytes, value]
}

/** Un campo que contiene `parts`. */
function wrap(field, parts) {
  const length = parts.reduce((sum, part) => sum + part.length, 0)
  return [Uint8Array.from([...writeNumber(field * 8 + 2), ...writeNumber(length)]), ...parts]
}

/** @param {Uint8Array} bytes @returns {{ field: number, start: number, body: number, end: number }[]} */
function readFields(bytes, from, to) {
  const fields = []
  let at = from
  const readNumber = () => {
    let value = 0
    for (let scale = 1; ; scale *= 128) {
      const byte = bytes[at++]
      value += (byte & 127) * scale
      if (byte < 128) return value
    }
  }
  while (at < to) {
    const start = at
    const tag = readNumber()
    const type = tag & 7
    let body = at
    if (type === 0) readNumber()
    else if (type === 1) at += 8
    else if (type === 5) at += 4
    else if (type === 2) {
      const length = readNumber()
      body = at
      at += length
    } else throw new Error('El modelo de voz no se pudo leer')
    fields.push({ field: tag >>> 3, start, body, end: at })
  }
  return fields
}

/**
 * @param {Uint8Array} bytes el modelo completo
 * @param {string} name cómo se llamará a los pesos al cargarlo (`externalData`)
 * @returns {Uint8Array} la estructura; los pesos se siguen leyendo de `bytes`
 */
export function structureOf(bytes, name) {
  const copy = ({ start, end }) => bytes.subarray(start, end)
  const entry = (key, value) =>
    wrap(EXTERNAL_DATA, [...wrap(1, [encoder.encode(key)]), ...wrap(2, [encoder.encode(String(value))])])

  const tensor = ({ field, body, end }) => {
    const fields = readFields(bytes, body, end)
    const raw = fields.find((part) => part.field === RAW_DATA)
    if (!raw || raw.end - raw.body < LEAST) return wrap(field, fields.map(copy))
    return wrap(field, [
      ...fields.filter((part) => part !== raw && part.field !== DATA_LOCATION).map(copy),
      ...entry('location', name),
      ...entry('offset', raw.body),
      ...entry('length', raw.end - raw.body),
      Uint8Array.from([DATA_LOCATION * 8, 1]),
    ])
  }
  const graph = ({ field, body, end }) =>
    wrap(
      field,
      readFields(bytes, body, end).flatMap((part) =>
        part.field === INITIALIZER ? tensor(part) : [copy(part)],
      ),
    )

  const parts = readFields(bytes, 0, bytes.length).flatMap((part) =>
    part.field === GRAPH ? graph(part) : [copy(part)],
  )
  const structure = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    structure.set(part, at)
    at += part.length
  }
  return structure
}
