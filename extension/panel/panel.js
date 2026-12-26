import { FIELDS } from '../fields.js'
import { appendDictation, splitDictation } from '../voice/dictation.js'
import { findVoice, installVoice, startRecorder } from '../voice/recorder.js'
import { diagnosePage, fillPage, readPage } from './page.js'

const $ = (id) => document.getElementById(id)
const nameOf = (id) => FIELDS.find((field) => field.id === id).name

/**
 * Lo dictado, guardado en este equipo hasta que se borre: sirve aunque Philaxmed no cargue.
 * - `written`: lo que la extensión ya escribió en la ficha, por campo.
 * - `results`: cómo quedó cada campo, hasta que se edite.
 */
const emptyDraft = () => ({ patient: null, active: FIELDS[0].id, texts: {}, written: {}, results: {} })
let draft = emptyDraft()
/** Lo que hay en la pestaña: { view, patient, fields }. */
let page = null
let recorder = null
let voice = null
let filling = false
/** Mostrando el borrador ya escrito en la ficha, para revisarlo. */
let reviewing = false
/** Escribir en la ficha apenas se detiene la grabación. */
let autoFill = true
/** Se dejó de ver la consulta nueva: la próxima puede ser otra del mismo paciente. */
let leftConsultation = true

const IDLE = 'Di el nombre de un campo y sigue hablando.'
const PAGE_STATES = {
  none: ['Abre una consulta nueva', 'En la ficha del paciente, aprieta “Nueva Consulta”.'],
  past: ['Abre una consulta nueva', 'Estás viendo consultas anteriores y ahí Philaxmed no guarda.'],
  unclear: ['No reconozco esta ficha', 'No está claro de qué paciente es. Copia el diagnóstico, abajo.'],
}
const FIELD_STATES = {
  filled: ['En la ficha', 'is-ok'],
  copied: ['Copiado', 'is-ok', true],
  occupied: ['La ficha ya tiene texto', 'is-warn', true],
  locked: ['Bloqueado en la ficha', 'is-warn', true],
  missing: ['No está en la ficha', 'is-warn', true],
  changed: ['No quedó igual, revísalo', 'is-warn', true],
  'too-long': ['Demasiado largo', 'is-warn', true],
}

// ---------- Borrador ----------

const save = () => chrome.storage.local.set({ draft })
const hasText = () => Object.values(draft.texts).some((text) => text.trim())
const textsToFill = () => Object.fromEntries(Object.entries(draft.texts).filter(([, text]) => text.trim()))
const pendingFields = () =>
  Object.keys(textsToFill()).filter((id) => !['filled', 'copied'].includes(draft.results[id]))

/** Por qué este borrador no debe entrar en la ficha abierta, o null. */
function conflict() {
  if (page?.view !== 'new' || !hasText()) return null
  if (draft.patient && draft.patient !== page.patient)
    return `Este borrador es de ${draft.patient}, y la ficha abierta es de ${page.patient}.`
  const written = Object.keys(draft.written)
  if (leftConsultation && written.length && written.every((id) => page.fields[id] === 'empty'))
    return `Este borrador ya se escribió en otra consulta de ${page.patient}.`
  return null
}

function setText(id, text) {
  // El borrador pertenece a la ficha que estaba abierta al empezarlo.
  if (!hasText()) draft.patient = page?.view === 'new' ? page.patient : null
  draft.texts[id] = text
  delete draft.results[id]
  $('outcome').textContent = ''
  save()
}

function clearDraft() {
  draft = emptyDraft()
  reviewing = false
  save()
  $('outcome').textContent = ''
  for (const { id } of FIELDS) fieldView(id).text.value = ''
  render()
}

// ---------- Pantalla ----------

const views = new Map()
const fieldView = (id) => views.get(id)

function buildFields() {
  for (const { id, name } of FIELDS) {
    const root = $('field-template').content.firstElementChild.cloneNode(true)
    const find = (part) => root.querySelector(`.field__${part}`)
    const view = {
      root,
      name: find('name'),
      state: find('state'),
      copy: find('copy'),
      text: find('text'),
      read: find('read'),
    }
    view.name.textContent = name
    view.text.id = `text-${id}`
    view.name.htmlFor = view.text.id
    view.copy.setAttribute('aria-label', `Copiar ${name}`)
    view.text.value = draft.texts[id] ?? ''
    view.text.addEventListener('focus', () => {
      draft.active = id
      render()
    })
    view.text.addEventListener('input', () => {
      setText(id, view.text.value)
      render()
    })
    view.copy.addEventListener('click', async () => {
      await copy(draft.texts[id], `Copiaste ${name}. Pégalo en la ficha con Ctrl+V.`)
      draft.results[id] = 'copied'
      save()
      render()
    })
    views.set(id, view)
    $('fields').append(root)
  }
}

function fieldState(id) {
  if (!draft.texts[id]?.trim()) return []
  if (draft.results[id]) return FIELD_STATES[draft.results[id]]
  return (page?.view === 'new' && FIELD_STATES[page.fields[id]]) || []
}

function render() {
  const ready = page?.view === 'new'
  const [title, detail] = ready
    ? [page.patient, 'Consulta nueva abierta']
    : (PAGE_STATES[page?.view] ?? ['Abre Philaxmed', 'Puedes dictar igual: el borrador queda guardado aquí.'])
  $('chart-title').textContent = title
  $('chart-title').title = title
  $('chart-detail').textContent = detail

  const problem = conflict()
  $('mismatch').hidden = !problem
  $('mismatch-text').textContent = problem ?? ''

  const pending = pendingFields()
  document.body.classList.toggle('is-reviewing', reviewing)
  $('review').hidden = !reviewing
  $('review-detail').textContent = pending.length
    ? `Falta pasar a mano: ${pending.map(nameOf).join(', ')}.`
    : 'Lo dictado ya está en Philaxmed.'
  $('reviewed').disabled = pending.length > 0

  for (const { id } of FIELDS) {
    const { root, state, copy: copyButton, read } = fieldView(id)
    const text = draft.texts[id]?.trim()
    read.textContent = text || 'Sin dictar'
    read.classList.toggle('is-empty', !text)
    const [label = '', tone = '', canCopy = false] = fieldState(id)
    root.classList.toggle('is-active', id === draft.active)
    state.textContent = label
    state.className = `field__state ${tone}`
    copyButton.hidden = !canCopy
  }

  $('fill').disabled = !ready || Boolean(problem) || !hasText() || filling || Boolean(recorder)
  $('hint').hidden = autoFill || $('fill').disabled || $('outcome').textContent !== ''
  $('clear').disabled = !hasText()
  document.body.classList.toggle('is-recording', Boolean(recorder))
  $('record-label').textContent = recorder ? 'Detener' : 'Grabar'
  setCheck('check-chart', ready, ready ? 'Consulta nueva abierta' : title)
}

function setCheck(id, ok, text) {
  $(id).textContent = text
  $(id).className = ok ? 'is-ok' : 'is-warn'
}

function showLive(text, tone = '') {
  $('live').textContent = text
  $('live').className = `voice__live ${tone}`
}

async function copy(text, done) {
  await navigator.clipboard.writeText(text)
  $('outcome').textContent = done
}

// ---------- Rellenar ----------

async function fill() {
  const texts = textsToFill()
  const patient = page.patient
  filling = true
  render()
  const answer = await fillPage(texts, draft.written, patient)
  filling = false

  if (!answer || answer.error) {
    $('outcome').textContent =
      answer?.error === 'patient'
        ? 'Cambió el paciente en pantalla. No se escribió nada.'
        : 'La consulta nueva ya no está en pantalla. No se escribió nada.'
  } else {
    draft.patient = patient
    for (const [id, result] of Object.entries(answer.results)) {
      // Lo que ya se copió a mano sigue resuelto aunque la ficha no deje escribirlo.
      if (result === 'filled' || draft.results[id] !== 'copied') draft.results[id] = result
    }
    for (const [id, result] of Object.entries(answer.results))
      if (result === 'filled' || result === 'changed') draft.written[id] = texts[id]
    leftConsultation = false
    reviewing = autoFill
    save()
    $('outcome').textContent = reviewing ? '' : summarize(answer.results)
    if (reviewing) scrollTo(0, 0)
  }
  await refresh()
}

/** Al detener la grabación. Solo sigue si no hay duda de que la ficha abierta es la del borrador. */
async function fillAfterRecording() {
  await refresh()
  if (page?.view === 'new' && !conflict() && draft.patient === page.patient) return fill()
  if (conflict()) return
  $('outcome').textContent =
    page?.view === 'new'
      ? 'Empezaste a dictar sin una ficha abierta. Confirma el paciente y aprieta Rellenar la ficha.'
      : 'Todavía no se escribe en la ficha. Abre una consulta nueva y aprieta Rellenar la ficha.'
}

function summarize(byField) {
  const ids = Object.keys(byField)
  const pending = ids.filter((id) => byField[id] !== 'filled')
  const filled = ids.length - pending.length
  const count = `${filled} ${filled === 1 ? 'campo quedó' : 'campos quedaron'} en la ficha.`
  if (!pending.length) return `${count} Revisa y termina la consulta en Philaxmed.`
  return `${filled ? count : 'No se escribió nada.'} Falta a mano: ${pending.map(nameOf).join(', ')}.`
}

// ---------- Dictar ----------

const micPermission = () => navigator.permissions.query({ name: 'microphone' })

async function toggleRecording() {
  if (recorder) return recorder.stop()
  await refresh() // Lo primero que se dicte queda atado al paciente que está en pantalla ahora.

  if ((await micPermission()).state !== 'granted') {
    // Un panel lateral no puede mostrar la pregunta de Chrome; una pestaña sí.
    showLive('Acepta el micrófono en la pestaña que se abrió y vuelve a apretar Grabar.')
    return chrome.tabs.create({
      url: chrome.runtime.getURL('voice/permission.html'),
    })
  }

  if (voice && voice.status !== 'available') {
    showLive('Descargando la voz en español. Se hace una sola vez y puede tardar unos minutos.')
    $('record').disabled = true
    const installed = await installVoice(voice)
    $('record').disabled = false
    await checkVoice()
    if (!installed || voice?.status !== 'available')
      return showLive('No se pudo descargar la voz. Revisa internet y aprieta Grabar otra vez.', 'is-error')
  }
  if (!voice)
    return showLive('Este computador no puede transcribir sin enviar la voz a internet.', 'is-error')

  showLive('Escuchando…')
  recorder = startRecorder({
    ...voice,
    onInterim: (text) => (text ? showLive(text, 'is-speech') : showLive('Escuchando…')),
    onFinal: dictate,
    onStop(error) {
      recorder = null
      showLive(error ?? IDLE, error ? 'is-error' : '')
      render()
      if (!error && autoFill && hasText()) fillAfterRecording()
    },
  })
  render()
}

function dictate(spoken) {
  const { parts, active } = splitDictation(spoken, draft.active)
  for (const { field, text } of parts) {
    const { text: box } = fieldView(field)
    setText(field, appendDictation(draft.texts[field] ?? '', text))
    box.value = draft.texts[field]
    box.scrollTop = box.scrollHeight
  }
  draft.active = active
  save()
  fieldView(active).root.scrollIntoView({ block: 'nearest' })
  render()
}

async function checkMic() {
  const { state } = await micPermission()
  const texts = {
    granted: 'Permitido',
    denied: 'Bloqueado en Chrome',
    prompt: 'Se pide al grabar',
  }
  setCheck('check-mic', state === 'granted', texts[state])
}

async function checkVoice() {
  voice = await findVoice()
  const texts = {
    available: 'Lista, sin internet',
    downloading: 'Descargándose',
  }
  setCheck(
    'check-voice',
    voice?.status === 'available',
    voice ? (texts[voice.status] ?? 'Se descarga al grabar') : 'Este computador no puede',
  )
}

// ---------- Inicio ----------

async function refresh() {
  if (!filling) {
    page = await readPage(draft.written)
    if (page?.view !== 'new') leftConsultation = true
    // Lo que ya quedó en la ficha se borra solo al pasar a otra; lo que falta pasar, se avisa.
    else if (conflict()) {
      reviewing = false
      if (!pendingFields().length) clearDraft()
    } else if (Object.keys(draft.written).some((id) => page.fields[id] !== 'empty')) leftConsultation = false
  }
  render()
}

async function start() {
  const stored = await chrome.storage.local.get(['draft', 'autoFill'])
  draft = { ...draft, ...stored.draft }
  autoFill = stored.autoFill ?? autoFill
  $('auto').checked = autoFill
  buildFields()
  render()
  showLive(IDLE)
  $('version').textContent = chrome.runtime.getManifest().version

  $('fill').addEventListener('click', fill)
  $('clear').addEventListener('click', clearDraft)
  $('mismatch-clear').addEventListener('click', clearDraft)
  $('mismatch-keep').addEventListener('click', () => {
    Object.assign(draft, { patient: page.patient, written: {}, results: {} })
    save()
    render()
  })
  $('edit').addEventListener('click', () => {
    reviewing = false
    render()
  })
  $('reviewed').addEventListener('click', () => {
    clearDraft()
    $('outcome').textContent = 'Revisado. Ya puedes terminar la consulta en Philaxmed.'
  })
  $('auto').addEventListener('change', () => {
    autoFill = $('auto').checked
    chrome.storage.local.set({ autoFill })
    render()
  })
  $('record').addEventListener('click', toggleRecording)
  $('diagnose').addEventListener('click', async () => {
    const report = {
      version: chrome.runtime.getManifest().version,
      voice,
      page: await diagnosePage(),
    }
    await copy(JSON.stringify(report, null, 2), 'Diagnóstico copiado. Pégalo en un mensaje.')
  })

  const mic = await micPermission()
  mic.addEventListener('change', checkMic)
  await Promise.all([checkMic(), checkVoice(), refresh()])
  $('record').disabled = false
  setInterval(refresh, 1000)
}

start()
