/**
 * Una sola imagen, o un texto, con todo lo de una prueba: campos, dudas y conversación. Se arma en este
 * computador y queda en el portapapeles; no se envía a ninguna parte. No lleva el nombre del paciente.
 *
 * @typedef {{ version: string, details: string[], fields: { name: string, state: string, text: string,
 *   doubts: string[] }[], lines: { said: string, understood: string, unused: boolean }[], timings: string[],
 *   chart: { name: string, text: string }[] }} Report
 */

const LEGEND = 'Con › va lo que la extensión entendió. Destacado: lo que no quedó en ningún campo.'

/** @param {Report} report */
export function reportText({ version, details, fields, lines, timings, chart }) {
  return [
    `FichaVoz ${version}. ${details.join('. ')}.`,
    ...fields.map(({ name, state, text, doubts }) =>
      [
        `${name}${state ? ` (${state})` : ''}`,
        text || 'Sin datos',
        ...doubts.map((doubt) => `[Duda] ${doubt}`),
      ].join('\n'),
    ),
    [
      'Conversación',
      ...lines.map(
        ({ said, understood }) => said + (understood === said ? '' : `\n  › ${understood || '(nada)'}`),
      ),
    ].join('\n'),
    timings.length && ['Tiempos', ...timings].join('\n'),
    chart.length && ['Lo que dice la ficha', ...chart.map(({ name, text }) => `${name}: ${text}`)].join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n')
}

const COLUMN = 620
const MARGIN = 32
const PADDING = 8
/** Más alto que esto, Chrome no puede hacer la imagen. */
const MAX_HEIGHT = 16_000

/** Parte un texto en renglones que caben en la columna. */
function wrap(context, text, width) {
  return text.split('\n').flatMap((paragraph) => {
    const rows = ['']
    for (const word of paragraph.split(' ')) {
      const longer = rows.at(-1) ? `${rows.at(-1)} ${word}` : word
      if (context.measureText(longer).width <= width || !rows.at(-1)) rows[rows.length - 1] = longer
      else rows.push(word)
    }
    return rows
  })
}

/** @param {Report} report @returns {Promise<Blob>} imagen PNG en dos columnas */
export async function reportImage({ version, details, fields, lines, timings, chart }) {
  await document.fonts.ready
  const theme = getComputedStyle(document.documentElement)
  const color = (name) => theme.getPropertyValue(`--${name}`).trim()
  const family = getComputedStyle(document.body).fontFamily
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')

  const title = { size: 17, weight: 600, gap: 18 }
  const small = { size: 14, color: color('muted'), gap: 2 }
  const columns = [
    [
      { text: `FichaVoz ${version}`, size: 22, weight: 600, gap: 0 },
      { text: `${details.join('. ')}.`, ...small },
      ...fields.flatMap(({ name, state, text, doubts }) => [
        { text: state ? `${name} (${state})` : name, ...title },
        { text: text || 'Sin datos', size: 16, color: color(text ? 'text' : 'muted'), gap: 2 },
        ...doubts.map((doubt) => ({
          text: doubt,
          size: 14,
          color: color('warn-text'),
          fill: color('warn-bg'),
          gap: 6,
        })),
      ]),
      ...(timings.length
        ? [
            { text: 'Tiempos', ...title },
            { text: timings.join('\n'), ...small },
          ]
        : []),
      ...(chart.length ? [{ text: 'Lo que dice la ficha', ...title }] : []),
      ...chart.map(({ name, text }) => ({ text: `${name}: ${text}`, size: 14, gap: 4 })),
    ],
    [
      { text: 'Conversación', ...title, gap: 0 },
      { text: LEGEND, ...small },
      ...lines.flatMap(({ said, understood, unused }) => [
        { text: said, size: 15, gap: 5, fill: unused ? color('primary-soft') : null },
        ...(understood === said ? [] : [{ text: `› ${understood || '(nada)'}`, ...small, gap: 0 }]),
      ]),
    ],
  ]

  const setFont = ({ size, weight = 400 }) => (context.font = `${weight} ${size}px ${family}`)
  const placed = columns.map((blocks) => {
    let y = MARGIN
    return blocks.map((block) => {
      setFont(block)
      const rows = wrap(context, block.text, COLUMN - PADDING * 2)
      const height = rows.length * block.size * 1.4 + (block.fill ? PADDING : 0)
      const place = { ...block, rows, y: y + block.gap, height }
      y += block.gap + height
      return place
    })
  })
  const height = Math.max(...placed.map((blocks) => blocks.at(-1).y + blocks.at(-1).height)) + MARGIN
  const scale = Math.min(1.5, MAX_HEIGHT / height)
  canvas.width = (COLUMN * 2 + MARGIN * 3) * scale
  canvas.height = height * scale
  context.scale(scale, scale)
  context.fillStyle = color('surface')
  context.fillRect(0, 0, canvas.width / scale, height)
  context.textBaseline = 'middle'
  placed.forEach((blocks, column) => {
    const x = MARGIN + column * (COLUMN + MARGIN)
    for (const block of blocks) {
      if (block.fill) {
        context.fillStyle = block.fill
        context.fillRect(x, block.y, COLUMN, block.height)
      }
      setFont(block)
      context.fillStyle = block.color ?? color('text')
      const top = block.y + (block.fill ? PADDING / 2 : 0)
      block.rows.forEach((row, index) =>
        context.fillText(row, x + PADDING, top + (index + 0.5) * block.size * 1.4),
      )
    }
  })
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
}
