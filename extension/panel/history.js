import { consultations } from '../history/record.js'
import { KEEP_MONTHS, allowFolder, chooseFolder, findFolder, load, remove } from '../history/store.js'

const $ = (id) => document.getElementById(id)
const element = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}
const when = (date) =>
  new Date(date).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23' })
let records = []

function version({ fields, lines, corrections = [] }) {
  const list = element('dl')
  for (const { name, text, written } of fields)
    list.append(
      element('dt', {}, `${name} `, element('small', {}, written ? 'en la ficha' : 'no se escribió')),
      element('dd', { textContent: text }),
    )
  return [
    ...(fields.length ? [element('h2', { textContent: 'Campos' }), list] : []),
    element('h2', { textContent: 'Conversación' }),
    element(
      'div',
      { className: 'entry__lines' },
      ...lines.map((line) => element('p', { textContent: line })),
    ),
    ...(corrections.length
      ? [
          element('h2', { textContent: 'Correcciones dictadas' }),
          element(
            'div',
            { className: 'entry__lines' },
            ...corrections.map((line) => element('p', { textContent: line })),
          ),
        ]
      : []),
  ]
}

function entry({ date, patient, versions }) {
  const name = patient || 'Sin paciente'
  const [latest, ...older] = versions
  const erase = element('button', { type: 'button', className: 'button', textContent: 'Borrar' })
  erase.addEventListener('click', async () => {
    // Dos clics: el primero solo avisa.
    if (erase.textContent === 'Borrar') return (erase.textContent = 'Confirmar: borrar para siempre')
    await remove(versions)
    await refresh()
  })
  return element(
    'details',
    { className: 'entry' },
    element(
      'summary',
      {},
      element('b', { textContent: name, title: name }),
      element('span', { textContent: when(date) }),
    ),
    ...version(latest),
    ...older.map((old) =>
      element(
        'details',
        { className: 'entry__old' },
        element('summary', { textContent: `Versión anterior ${old.version}` }),
        ...version(old),
      ),
    ),
    element('div', { className: 'entry__actions' }, erase),
  )
}

function render() {
  const found = consultations(records, $('order').value, $('search').value)
  $('list').replaceChildren(...found.map(entry))
  $('empty').hidden = found.length > 0
  $('empty').textContent = records.length
    ? 'Ningún paciente con ese nombre.'
    : 'Todavía no hay transcripciones guardadas.'
}

async function refresh() {
  records = await load().catch((error) => {
    console.error('No se pudo leer el historial', error)
    return []
  })
  const { state, name } = await findFolder()
  const texts = {
    none: 'Elige la carpeta donde se guardará. Mientras no la elijas, queda solo dentro de Chrome y se pierde si se quita la extensión.',
    blocked: `Chrome pide permiso otra vez para la carpeta “${name}”. Al aceptar, marca “Permitir en cada visita”.`,
    ready: `Se guarda en la carpeta “${name}” durante ${KEEP_MONTHS} meses.`,
  }
  $('folder-text').textContent = texts[state]
  $('folder-text').parentElement.classList.toggle('is-warn', state !== 'ready')
  $('folder-allow').hidden = state !== 'blocked'
  $('folder-choose').textContent = state === 'none' ? 'Elegir carpeta' : 'Cambiar carpeta'
  render()
}

const act = (action) => async () => {
  // Cerrar el selector de carpetas sin elegir no es un error.
  await action().catch((error) => error.name !== 'AbortError' && console.error(error))
  await refresh()
}

$('folder-choose').addEventListener('click', act(chooseFolder))
$('folder-allow').addEventListener('click', act(allowFolder))
$('search').addEventListener('input', render)
$('order').addEventListener('change', render)
// Se vuelve a leer al regresar a la pestaña: entretanto pudo haber consultas nuevas.
addEventListener('focus', refresh)
refresh()
