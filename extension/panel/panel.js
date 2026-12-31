import { CORRECTION_LESSON, applyChanges, understand } from '../ai/corrections.js'
import { HINTS_LESSON, createHinter } from '../ai/hints.js'
import { createOrganizer, findAI, prepareAI } from '../ai/organizer.js'
import { repairTalk } from '../ai/repair.js'
import { contentOf, sameWord, words } from '../ai/words.js'
import { FIELDS } from '../fields.js'
import { toRecord } from '../history/record.js'
import { findFolder, keep } from '../history/store.js'
import { findLocalVoice, startLocalRecorder, warmUpLocalVoice } from '../voice/local.js'
import { openAudioFile } from '../voice/file.js'
import { findVoice, installVoice, startRecorder } from '../voice/recorder.js'
import { QUIETEST, closeMicrophone, explain, openMicrophone, watchLevel } from '../voice/microphone.js'
import { createMeter } from './meter.js'
import {
  chosenMicrophone,
  isTesting,
  microphoneProblem,
  refreshMicrophones,
  setupMicrophone,
  stopTest,
} from './mic.js'
import { formatTimings, setupDev, showDevMessage } from './dev.js'
import { dosesIn } from '../ai/doses.js'
import { doseItems, dosesToCheck, pendingItems } from './checks.js'
import { doubtCards } from './doubts.js'
import { element } from './dom.js'
import { askItems, changeItems } from './fixes.js'
import { PRACTICE, diagnosePage, fillPage, readChart, readErased, readPage, readTexts } from './page.js'
import { reportImage, reportText } from './report.js'

const $ = (id) => document.getElementById(id)
const fieldOf = (id) => FIELDS.find((field) => field.id === id)
const nameOf = (id) => fieldOf(id).name
/** Alergias y antecedentes: en Philaxmed son listas, un dato por línea. */
const isList = (id) => Boolean(fieldOf(id).list)

/**
 * La consulta en curso, guardada en este equipo hasta que se borre: sirve aunque Philaxmed no cargue.
 * - `lines`: lo que se conversó, una frase por pausa. `organized`: ya se repartió en los campos.
 * - `notes`: por campo, las frases de donde salió y lo que quedó en duda. `unused`: frases sin campo.
 * - `edited`: campos corregidos a mano, que la IA ya no toca.
 * - `written`: lo que la extensión ya escribió en la ficha, por campo.
 * - `added`: por lista, lo que agregó la extensión y por eso puede borrar.
 * - `dictated`: las correcciones que dictó el médico. `fixes`: qué cambió con ellas, lo más nuevo primero, y qué
 *   falta aclarar.
 * - `fromPage`: no viene de una grabación, sino de lo que ya decía la consulta cuando el médico pidió editarla. Ahí
 *   `written` es lo que decía, y de eso solo se borra lo que el médico confirma.
 * - `checked`: las frases con dosis que el médico ya confirmó.
 * - `seconds`: cuánto tardó en ordenarse. `voice`: con qué voz se transcribió.
 * - `results`: cómo quedó cada campo, hasta que se edite. `recipe`: cómo quedó la receta.
 * - `hints`: los diagnósticos que se sugieren. Son para mirar: no van a la ficha ni al historial.
 * - `timings`: cuánto tardó cada paso, para Developer Settings.
 */
const emptyDraft = () => ({
  id: null,
  version: 1,
  date: null,
  patient: null,
  lines: [],
  organized: true,
  fromPage: false,
  notes: {},
  unused: [],
  texts: {},
  edited: {},
  written: {},
  added: {},
  dictated: [],
  fixes: { changes: [], asks: [], ignored: [] },
  results: {},
  recipe: null,
  checked: [],
  hints: [],
  seconds: null,
  voice: null,
  timings: [],
})
let draft = emptyDraft()
/** Lo que hay en la pestaña: { view, patient, fields }. */
let page = null
let recorder = null
/** Audio subido en Developer Settings que la próxima grabación escucha en vez del micrófono. */
let testAudio = null
/** Cuándo se dejó de hablar, para medir cuánto falta hasta la ficha. */
let stoppedAt = null
/** Abriendo el micrófono, antes de que haya grabación. */
let opening = false
let micState = 'prompt'
let voice = null
const failedVoices = []
/** La voz precisa: 'available' si ya se descargó, 'downloadable' o 'unavailable'. */
let precise = 'unavailable'
let usePrecise = true
/** Una voz mejor que la que hay, para descargarla. */
let offer = null
let downloading = false
/** Si la voz aceptó el vocabulario médico la última vez que se grabó. */
let voiceHints = null
/** La IA, que se carga al apretar Grabar y va ordenando mientras se conversa. Promesa, o null si no se ha pedido. */
let organizer = null
/** La misma IA con la lección de corregir. Promesa, o null si no se ha pedido. */
let corrector = null
/** Sugiere diagnósticos mientras se conversa, o null. */
let hinter = null
/** Se marca en Ajustes. */
let suggests = false
/** Cuándo se usó la IA por última vez. */
let aiUsedAt = -Infinity
let organizing = false
/** Dictando correcciones, y lo que se lleva dicho. */
let fixing = false
let dictation = []
let filling = false
/** Ya se revisó qué puede hacer este computador. */
let started = false
/** La ficha ya está escrita: aquí se muestra solo lo que falta confirmar. */
let reviewing = false
/** Al revisar, mostrando también todo lo que se entendió. */
let showsAll = false
/** No llegó sonido la última vez que se grabó: se ofrece probar el micrófono. */
let soundTrouble = false
/** Escribir en la ficha apenas se detiene la grabación. */
let autoFill = true
/**
 * La consulta que el médico dio por terminada aquí y que sigue abierta en Philaxmed: { patient, draft }, o null.
 * Mientras siga abierta no se escribe en ella, porque lo próximo que se grabe es de otro paciente.
 */
let finished = null
/** Se dejó de ver la consulta nueva: la próxima puede ser otra del mismo paciente. */
let leftConsultation = true

/**
 * GB para tener la voz precisa y la IA cargadas a la vez, y así ordenar mientras se graba. Con 8, Chrome llegó a
 * quedarse sin memoria y a cerrar pestañas, y una puede ser la ficha. Ahí la IA se carga al terminar, salvo que
 * se marque en Ajustes.
 */
const MEMORY_FOR_BOTH = 16
let workAhead = navigator.deviceMemory >= MEMORY_FOR_BOTH

/** Si la IA puede estar cargada junto con la voz. */
const canShareMemory = () => !isPrecise() || workAhead

/** Medido: al cerrarla, Chrome la deja en la memoria cerca de un minuto, y pedirla antes de eso es inmediato. */
const AI_STAYS = 40_000
const isAILoaded = () => Date.now() - aiUsedAt < AI_STAYS

const isPrecise = () => precise === 'available' && usePrecise

const IDLE = ''
const LOADING_AI = 'Preparando…'
/** Sin ningún sonido por este tiempo, el micrófono puede estar desconectado o silenciado. */
const SILENCE = 20_000
/** Lo que hay que hacer cuando no hay una consulta nueva abierta. */
const PAGE_STATES = {
  none: ['Abre una consulta nueva'],
  finished: ['Abre una consulta nueva'],
  past: ['Abre una consulta nueva'],
  unclear: ['No reconozco esta ficha', 'Recarga Philaxmed'],
}
let aiStatus = 'unavailable'
const AI_FAILED = {
  unavailable: 'Este computador no puede ordenar la conversación.',
  available: 'No se pudo ordenar. La conversación está guardada.',
}
const FIELD_STATES = {
  filled: ['En la ficha', 'is-ok'],
  added: ['En la lista de la ficha', 'is-ok'],
  stale: ['Borra tú lo anterior', 'is-warn'],
  busy: ['Cierra la ventana abierta en Philaxmed', 'is-warn', true],
  copied: ['Copiado', 'is-ok', true],
  occupied: ['La ficha ya tiene texto', 'is-warn', true],
  locked: ['Bloqueado en la ficha', 'is-warn', true],
  ordered: ['Falta imprimir la orden', ''],
  partial: ['Completa tú la orden', 'is-warn', true],
  byHand: ['Haz tú la orden', 'is-warn', true],
  yours: ['Cámbialo tú', 'is-warn', true],
  order: ['Haz tú la orden', 'is-warn', true],
  manual: ['Anótalo a mano', 'is-warn', true],
  missing: ['No está en la ficha', 'is-warn', true],
  changed: ['No quedó igual', 'is-warn', true],
  'too-long': ['Demasiado largo', 'is-warn', true],
}

/** El texto quedó en Tratamiento; esto dice qué pasó además con la receta. */
const RECIPE_STATES = {
  filled: ['Falta imprimir la receta', ''],
  partial: ['Completa tú la receta', 'is-warn'],
  byHand: ['Haz tú la receta', 'is-warn'],
  occupied: ['Completa tú la receta', 'is-warn'],
  changed: ['Revisa la receta', 'is-warn'],
  done: ['En la ficha', 'is-ok'],
}

// ---------- Borrador ----------

function save() {
  chrome.storage.local.set({ draft })
  const record = toRecord(draft, FIELDS)
  if (record) keep(record).then(showHistory, (error) => console.error('No se pudo guardar', error))
}

/** En Ajustes avisa cuando el historial todavía no está llegando a la carpeta. */
async function showHistory() {
  const { state } = await findFolder()
  const texts = { none: 'Falta elegir la carpeta', blocked: 'Falta dar acceso a la carpeta', ready: '' }
  $('history-state').textContent = texts[state]
}
const filledIds = () => Object.keys(draft.texts).filter((id) => draft.texts[id].trim())
const hasContent = () => draft.lines.length > 0 || filledIds().length > 0
/** Escrito en la ficha y después borrado aquí: también hay que borrarlo allá. */
const erasedIds = () => Object.keys(draft.written).filter((id) => !draft.texts[id]?.trim())
const isUntouched = (id) => draft.fromPage && (draft.texts[id] ?? '') === (draft.written[id] ?? '')
/** Ya quedó en la ficha: desde ahí la cuida el médico, que corrige en Philaxmed, y no se vuelve a escribir. */
const isSettled = (id) => reviewing && draft.results[id] === 'filled' && draft.texts[id] === draft.written[id]
const textsToFill = () =>
  Object.fromEntries(
    [...filledIds(), ...erasedIds()]
      .filter((id) => !isUntouched(id) && !isSettled(id))
      .map((id) => [id, draft.texts[id]?.trim() ? draft.texts[id] : '']),
  )
const pendingFields = () =>
  [...filledIds(), ...erasedIds()].filter((id) => !['filled', 'stale', 'copied'].includes(draft.results[id]))
/** Lo escrito en la consulta misma; las listas son del paciente y siguen ahí en la próxima. */
const writtenHere = () => Object.keys(draft.written).filter((id) => !isList(id))
const doubtCount = () => Object.values(draft.notes).reduce((sum, note) => sum + note.doubts.length, 0)

/** Por qué este borrador no debe entrar en la ficha abierta, o null. */
function conflict() {
  if (page?.view !== 'new' || !hasContent()) return null
  if (draft.patient && draft.patient !== page.patient) return `Esta grabación es de ${draft.patient}.`
  const written = writtenHere()
  if (leftConsultation && written.length && written.every((id) => page.fields[id] === 'empty'))
    return `Esta grabación ya se escribió en otra consulta de ${page.patient}.`
  return null
}

/** El borrador pertenece a la ficha que estaba abierta al empezarlo. */
function claimPatient() {
  if (!hasContent()) draft.patient = page?.view === 'new' ? page.patient : null
}

function editText(id, text) {
  claimPatient()
  draft.texts[id] = text
  draft.edited[id] = true
  delete draft.results[id]
  $('outcome').textContent = ''
  save()
}

/** Guarda en la ficha lo que se acaba de cambiar en el panel, sin pasar por encima de lo corregido en Philaxmed. */
async function fillChange(edit) {
  if (reviewing && !filling) {
    await takeFromPage()
    await takeErased()
  }
  edit()
  save()
  renderChecks()
  render()
  if (reviewing && page?.view === 'new' && !conflict()) await fill()
}

/** El médico respondió una duda: pasa al campo y, si la ficha ya está escrita, también a la ficha. */
function acceptDoubt({ id, doubt }, answer) {
  dismissDoubt({ id, doubt })
  return fillChange(() => {
    const text = draft.texts[id]?.trim() ?? ''
    const separator = isList(id) ? '\n' : /[.!?]$/.test(text) ? ' ' : '. '
    editText(id, text ? text + separator + answer : answer)
    fieldView(id).text.value = draft.texts[id]
    const note = draft.notes[id]
    note.sources = [...new Set([...note.sources, ...doubt.sources])].sort((a, b) => a - b)
    // Lo acaba de confirmar: no se le pregunta de nuevo por la dosis.
    checkDoses(uncheckedDoses().filter(({ sentence }) => answer.includes(sentence)))
    renderNotes(id)
  })
}

// ---------- Lo que falta confirmar ----------

const doseKey = ({ id, sentence }) => `${id}|${sentence}`
const uncheckedDoses = () =>
  ['tratamiento', 'medicamentos']
    .flatMap((id) => dosesToCheck({ id, text: draft.texts[id], inferred: draft.notes[id]?.inferred }))
    .filter((item) => !draft.checked.includes(doseKey(item)))

function checkDoses(items) {
  draft.checked = [...draft.checked, ...items.map(doseKey)]
}

function correctDose({ id, sentence }, answer) {
  return fillChange(() => {
    const swap = (text) => text?.replace(sentence, () => answer.replace(/\.$/, ''))
    // El plan repite el tratamiento.
    const plan = id === 'tratamiento' && { anamnesis: swap(draft.texts.anamnesis) }
    setTexts({ ...draft.texts, ...plan, [id]: swap(draft.texts[id]) })
    checkDoses(uncheckedDoses().filter((item) => answer.includes(item.sentence)))
  })
}

/** Lo que no se pudo dejar en la ficha: lo hace el médico. */
const toDoByHand = () =>
  FIELDS.filter(({ id, recipe }) => {
    const result = draft.results[id]
    if (result === 'filled') return recipe && RECIPE_STATES[draft.recipe]?.[1] === 'is-warn'
    return result && result !== 'copied'
  }).map(({ id, name }) =>
    draft.results[id] === 'filled'
      ? { id, name: '', text: '', state: RECIPE_STATES[draft.recipe][0] }
      : {
          id,
          name,
          text: draft.texts[id]?.trim() || '',
          state: fieldState(id)[0] ?? FIELD_STATES[draft.results[id]]?.[0] ?? 'Revísalo',
        },
  )

function settlePending({ id }) {
  if (draft.results[id] === 'filled') draft.recipe = 'done'
  else draft.results[id] = 'copied'
  save()
  renderChecks()
  render()
}

/** Solo se rehace cuando algo cambió, para no perder lo que se está escribiendo. */
let shownChecks = ''
function renderChecks() {
  const doses = uncheckedDoses()
  const pending = toDoByHand()
  const now = JSON.stringify([doses, pending])
  if (now === shownChecks) return
  shownChecks = now
  const confirm = (items) => {
    checkDoses(items)
    save()
    renderChecks()
    render()
  }
  $('doses-list').replaceChildren(
    ...doseItems(doses, { confirm: (item) => confirm([item]), correct: correctDose }),
  )
  $('doses-all').hidden = doses.length < 3
  $('doses-all').onclick = () => confirm(doses)
  $('pending').replaceChildren(
    ...pendingItems(pending, {
      done: settlePending,
      async copy(item) {
        await copy(item.text, `${item.name}: copiado`)
        settlePending(item)
      },
    }),
  )
}

function dismissDoubt({ id, doubt }) {
  const note = draft.notes[id]
  note.doubts = note.doubts.filter((other) => other !== doubt)
  save()
  render()
}

function restoreDoubt({ id, doubt }) {
  draft.notes[id].doubts.push(doubt)
  save()
  render()
}

// ---------- Tiempos ----------

function showTimings() {
  $('timings').textContent = formatTimings(draft.timings).join('\n')
}

function addTiming(step, since) {
  draft.timings = [...draft.timings, { step, ms: Math.round(performance.now() - since) }].slice(-30)
  chrome.storage.local.set({ draft })
  showTimings()
}

/** Lo que pasó desde que se dejó de hablar, una sola vez. */
function addTotal(step) {
  if (stoppedAt !== null) addTiming(step, stoppedAt)
  stoppedAt = null
}

// ---------- Correcciones dictadas ----------

function setTexts(texts) {
  for (const { id } of FIELDS) {
    if ((texts[id] ?? '') === (draft.texts[id] ?? '')) continue
    draft.texts[id] = texts[id] ?? ''
    // Manda lo que dijo el médico: la IA ya no lo toca al ordenar de nuevo.
    draft.edited[id] = true
    delete draft.results[id]
    fieldView(id).text.value = draft.texts[id]
  }
}

/** Trae al borrador lo que dice la consulta abierta. Lo que quedó sin poder escribirse no se pierde. */
async function takeChart() {
  const { patient } = page
  const texts = await readChart(patient)
  if (!texts) return
  Object.assign(draft, { fromPage: true, patient })
  leftConsultation = false
  for (const [id, text] of Object.entries(texts)) {
    if (draft.results[id] && draft.results[id] !== 'filled') continue
    draft.texts[id] = text
    draft.written[id] = text
    draft.results[id] = 'filled'
    fieldView(id).text.value = text
    // Philaxmed cambia mayúsculas y puntos: lo propio sigue siendo propio como lo muestra ahora.
    if (isList(id) && draft.added[id])
      draft.added[id] = text
        .split('\n')
        .filter((line) => draft.added[id].some((item) => words(item).join() === words(line).join()))
  }
  save()
}

/** El médico pudo escribir en la misma ficha después: se corrige sobre lo que dice ahora. */
async function takeFromPage() {
  if (page?.view !== 'new' || conflict() || draft.patient !== page.patient) return
  if (draft.fromPage) return takeChart()
  const now = (await readTexts(page.patient)) ?? {}
  for (const [id, text] of Object.entries(now)) {
    if (draft.written[id] === undefined || !text.trim() || text === draft.written[id]) continue
    // Lo que quedó sin pasar se conserva.
    const isPending = draft.texts[id] !== draft.written[id]
    draft.written[id] = text
    if (isPending) continue
    const asked = uncheckedDoses().map(doseKey)
    setTexts({ ...draft.texts, [id]: text })
    settle(id)
    // La dosis que escribió el médico no se le pregunta.
    checkDoses(uncheckedDoses().filter((item) => item.id === id && !asked.includes(doseKey(item))))
    save()
  }
}

/** El campo ya dice lo mismo aquí y en la ficha, porque lo escribió el médico. */
function settle(id) {
  draft.results[id] = 'filled'
  save()
  renderNotes(id)
}

/** Lo que el médico borró en Philaxmed no se vuelve a poner. */
async function takeErased() {
  if (page?.view !== 'new' || conflict() || draft.patient !== page.patient) return
  const { patient } = page
  const [erased, now] = [await readErased(draft.written, patient), await readTexts(patient)]
  for (const [id, lines] of Object.entries(erased ?? {})) {
    if (!lines.length || draft.results[id] !== 'filled') continue
    const keep = (text) =>
      (text ?? '')
        .split('\n')
        .filter((line) => !lines.includes(line.trim()))
        .join('\n')
    draft.written[id] = keep(draft.written[id])
    draft.added[id] = (draft.added[id] ?? []).filter((line) => !lines.includes(line))
    setTexts({ ...draft.texts, [id]: keep(draft.texts[id]) })
    if (draft.written[id]) settle(id)
    else delete draft.written[id]
  }
  for (const [id, text] of Object.entries(now ?? {})) {
    if (text.trim() || !draft.written[id] || draft.results[id] !== 'filled') continue
    setTexts({ ...draft.texts, [id]: '' })
    delete draft.written[id]
  }
}

/** Una duda que el médico ya aclaró hablando no se vuelve a preguntar. */
function settleDoubts(changes) {
  const said = changes.flatMap(({ from, to }) => words(`${from} ${to}`))
  for (const note of Object.values(draft.notes))
    note.doubts = note.doubts.filter(({ text, other }) => {
      const isSettled = (reading) =>
        reading && contentOf(reading).every((word) => said.some((known) => sameWord(word, known)))
      return !isSettled(text) && !isSettled(other)
    })
}

const change = (texts, changes) => applyChanges(texts, changes, { addsPlan: !draft.fromPage })

/** Listas y órdenes: ahí Philaxmed borra el dato entero, así que solo se borra lo propio o lo confirmado. */
const isGuarded = (id) => isList(id) || Boolean(fieldOf(id).orders)

/** Al editar lo que ya estaba en la consulta, borrar algo que no escribió la extensión se pregunta primero. */
function askBeforeErasing({ changes, asks, ignored }) {
  if (!draft.fromPage) return { changes, asks, ignored }
  const isOurs = ({ id, from }) => draft.fixes.changes.some((other) => other.id === id && other.to === from)
  const isErasing = ({ from, to }) => words(to).every((word) => words(from).includes(word))
  const needsYes = (item) => item.from && !isOurs(item) && (isErasing(item) || isGuarded(item.id))
  const held = changes
    .filter(needsYes)
    .map((item) => ({ ...item, reason: 'Ya estaba escrito en la consulta' }))
  return { changes: changes.filter((item) => !needsYes(item)), asks: [...held, ...asks], ignored }
}

/** El médico confirmó: desde ahora la extensión puede borrar ese dato de la lista. */
function allowErasing({ id, prefix, from }) {
  if (from && draft.fromPage && isGuarded(id)) draft.added[id] = [...(draft.added[id] ?? []), prefix + from]
}

async function applyFix(changes) {
  setTexts(change(draft.texts, changes))
  draft.fixes.changes.unshift(...changes)
  save()
  renderFixes()
  await updatePage()
}

/** Pasa a la ficha lo corregido, si ya estaba escrita o si se escribe sin preguntar. */
async function updatePage() {
  render()
  if (reviewing || autoFill) await fillAfterRecording()
}

const INVERSE = { add: 'remove', remove: 'add', replace: 'replace' }
async function undoFix(fix) {
  const { kind, from, to } = fix
  const texts = change(draft.texts, [{ ...fix, kind: INVERSE[kind], from: to, to: from }])
  const isSame = FIELDS.every(({ id }) => (texts[id] ?? '') === (draft.texts[id] ?? ''))
  if (isSame) return ($('outcome').textContent = 'Eso ya cambió otra vez.')
  setTexts(texts)
  draft.fixes.changes = draft.fixes.changes.filter((other) => other !== fix)
  save()
  renderFixes()
  await updatePage()
}

function dismissAsk(ask) {
  draft.fixes.asks = draft.fixes.asks.filter((other) => other !== ask)
  save()
  renderFixes()
  render()
}

function renderFixes() {
  const { changes, asks, ignored } = draft.fixes
  $('fixes-list').replaceChildren(...changeItems(changes, { undo: undoFix }))
  $('fixes-asks').replaceChildren(
    ...askItems(asks, {
      dismiss: dismissAsk,
      accept(ask) {
        draft.fixes.asks = draft.fixes.asks.filter((other) => other !== ask)
        allowErasing(ask)
        return applyFix([ask])
      },
    }),
  )
  $('fixes-ignored').hidden = !ignored.length
  $('fixes-ignored').textContent = `No entendí ${ignored.map((said) => `“${said}”`).join(' ni ')}.`
  $('fixes').hidden = !(changes.length || asks.length || ignored.length)
}

/** Lo dictado ya está: se entiende, se cambia y se muestra. */
async function finishFix() {
  const said = dictation
  dictation = []
  const target = draft
  organizing = true
  showLive('Corrigiendo…')
  render()
  let result = null
  const wasLoaded = Boolean(corrector)
  const startedAt = performance.now()
  try {
    await takeFromPage()
    result = await askCorrector(said)
    // Pudo fallar por falta de memoria, con la voz todavía cargada.
    if (!result && wasLoaded) result = await askCorrector(said)
  } catch (error) {
    console.error('No se pudo leer la ficha', error)
  }
  addTiming('Entender la corrección', startedAt)
  organizing = false
  fixing = false
  showLive(IDLE)
  // Se borró el borrador mientras tanto.
  if (draft !== target) return render()
  draft.dictated.push(...said)
  if (!result) {
    draft.fixes.ignored = said
    save()
    renderFixes()
    render()
    return showLive('No se pudo corregir. Intenta de nuevo.', 'is-error')
  }
  const { changes, asks, ignored } = askBeforeErasing(result)
  Object.assign(draft.fixes, { asks, ignored })
  settleDoubts(changes)
  renderDoubts()
  if (changes.length) {
    await applyFix(changes)
    addTotal('Total desde que paraste hasta el cambio')
  } else {
    save()
    renderFixes()
    render()
    if (!asks.length && !ignored.length) $('outcome').textContent = 'No oí ningún cambio.'
  }
  scrollTo(0, 0)
}

function loadCorrector() {
  corrector ??= prepareAI(showDownload, CORRECTION_LESSON).catch((error) => {
    console.warn('No se pudo cargar la IA', error)
    return null
  })
  return corrector
}

async function unloadCorrector() {
  const loaded = corrector
  corrector = null
  ;(await loaded)?.destroy()
}

/** Los cambios que pide lo dictado, o null si la IA no pudo. */
async function askCorrector(said) {
  const lesson = await loadCorrector()
  let result = null
  try {
    result = lesson && (await understand(lesson, draft.texts, said))
  } catch (error) {
    console.error('No se pudo entender la corrección', error)
  }
  if (lesson) aiUsedAt = Date.now()
  // Si se puede, queda lista para la próxima corrección.
  if (!result || !canShareMemory()) await unloadCorrector()
  return result
}

function addLine(spoken) {
  const line = spoken.trim()
  if (!line) return
  claimPatient()
  // Seguir conversando sobre algo ya ordenado abre una versión nueva: la anterior no se pisa.
  if (draft.organized && draft.lines.length) draft.version++
  draft.id ??= crypto.randomUUID()
  draft.date ??= new Date().toISOString()
  draft.lines.push(line)
  draft.organized = false
  organizer?.then((ready) => ready?.hear(draft.lines))
  if (recorder && canShareMemory()) loadHinter()?.hear(draft.lines)
  save()
  renderTalk()
  render()
  $('talk-lines').lastElementChild?.scrollIntoView({ block: 'nearest' })
}

function applyAnswers({ fields, unused }) {
  for (const [id, { text }] of Object.entries(fields)) {
    // Lo corregido a mano manda, y lo que ya está en la ficha no se pierde por una respuesta vacía.
    if (draft.edited[id] || text === draft.texts[id] || (!text && draft.written[id])) continue
    draft.texts[id] = text
    delete draft.results[id]
    fieldView(id).text.value = text
  }
  Object.assign(draft, { notes: fields, unused, organized: true })
  save()
}

/** Guarda la consulta y deja el panel limpio para la siguiente. En Philaxmed no aprieta nada. */
async function finishConsultation() {
  $('finish').disabled = true
  if (reviewing) await takeFromPage()
  save()
  finished = { patient: page?.view === 'new' ? page.patient : null, draft }
  chrome.storage.local.set({ finished })
  clearDraft()
  scrollTo(0, 0)
  await refresh()
}

async function undoFinish() {
  const { draft: previous } = finished
  forgetFinished()
  draft = previous
  reviewing = autoFill
  leftConsultation = false
  for (const { id } of FIELDS) fieldView(id).text.value = draft.texts[id] ?? ''
  save()
  renderFixes()
  renderTalk()
  showTimings()
  await refresh()
}

function forgetFinished() {
  finished = null
  chrome.storage.local.remove('finished')
}

/** Si en pantalla sigue la consulta ya terminada, es como si no hubiera ninguna abierta. */
function skipFinished() {
  if (!finished) return
  const written = Object.keys(finished.draft.written).filter((id) => !isList(id))
  const isSame =
    page?.view === 'new' &&
    page.patient === finished.patient &&
    !(written.length && written.every((id) => page.fields[id] === 'empty'))
  if (isSame) page = { ...page, view: 'finished' }
  else forgetFinished()
}

function clearDraft() {
  unloadAI()
  unloadHinter()
  unloadCorrector()
  draft = emptyDraft()
  reviewing = false
  save()
  $('outcome').textContent = ''
  for (const { id } of FIELDS) fieldView(id).text.value = ''
  renderFixes()
  renderTalk()
  showTimings()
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
      notes: find('notes'),
    }
    view.name.textContent = name
    view.text.id = `text-${id}`
    view.name.htmlFor = view.text.id
    view.copy.setAttribute('aria-label', `Copiar ${name}`)
    view.text.value = draft.texts[id] ?? ''
    view.text.addEventListener('input', () => {
      editText(id, view.text.value)
      renderNotes(id)
      render()
    })
    view.text.addEventListener('blur', render)
    // Con la ficha ya escrita, lo que se cambia aquí pasa solo.
    view.text.addEventListener('change', () => {
      // La espera deja que llegue el clic que sacó el cursor del campo.
      setTimeout(() => {
        if (reviewing && page?.view === 'new' && !conflict()) fill()
      }, 300)
    })
    view.copy.addEventListener('click', async () => {
      await copy(draft.texts[id], `${name}: copiado`)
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
  if (draft.results[id] === 'filled' && isList(id)) return FIELD_STATES.added
  if (draft.results[id] === 'filled' && fieldOf(id).recipe && draft.recipe) return RECIPE_STATES[draft.recipe]
  if (draft.results[id] === 'filled' && fieldOf(id).orders) return FIELD_STATES.ordered
  if (draft.fromPage && draft.results[id] === 'occupied') return FIELD_STATES.yours
  if (draft.fromPage && draft.results[id] === 'byHand') return FIELD_STATES.order
  const state = draft.results[id] || (page?.view === 'new' && page.fields[id])
  return FIELD_STATES[state] || []
}

const quote = (index) => `“${draft.lines[index]}”`

/** Las dosis, destacadas para la repasada: con más fuerza las que ese remedio no trae. */
function doseNotes(id) {
  const doses = ['medicamentos', 'tratamiento'].includes(id) ? dosesIn(draft.texts[id]) : []
  if (!doses.length) return []
  const list = element('p', { className: 'field__doses', textContent: 'Dosis: ' })
  list.append(
    ...doses.map(({ drug, dose, exists }) =>
      element('strong', {
        className: exists ? 'dose' : 'dose dose--odd',
        textContent: exists ? `${drug} ${dose}` : `${drug} ${dose} (no viene así)`,
      }),
    ),
  )
  return [list]
}

/** De dónde salió cada campo. */
function renderNotes(id) {
  const { sources = [], inferred = [] } = draft.notes[id] ?? {}
  fieldView(id).notes.replaceChildren(
    ...doseNotes(id),
    // Solo mientras el nombre deducido siga escrito.
    ...inferred
      .filter(({ drug }) => draft.texts[id]?.includes(drug))
      .map(({ drug, heard }) =>
        element('p', {
          className: 'field__inferred',
          textContent: `Oí “${heard}” y puse ${drug}.`,
        }),
      ),
    ...(sources.length
      ? [element('p', { className: 'field__source', textContent: sources.map(quote).join(' ') })]
      : []),
  )
}

function renderDoubts() {
  const items = FIELDS.flatMap(({ id, name }) =>
    (draft.notes[id]?.doubts ?? []).map((doubt) => ({
      id,
      name,
      doubt,
      quotes: doubt.sources.map(quote).join(' '),
    })),
  )
  $('doubts').replaceChildren(
    ...doubtCards(items, { accept: acceptDoubt, dismiss: dismissDoubt, restore: restoreDoubt }),
  )
}

function renderTalk() {
  const unused = new Set(draft.organized ? draft.unused : [])
  $('talk-lines').replaceChildren(
    ...draft.lines.map((line, index) =>
      element('p', { className: unused.has(index) ? 'is-unused' : '', textContent: line }),
    ),
  )
  $('talk-legend').hidden = !unused.size
  for (const { id } of FIELDS) renderNotes(id)
  renderDoubts()
}

/** Hay algo que corregir hablando: el borrador ya ordenado, o lo que dice la consulta abierta. */
function canCorrect() {
  return (
    draft.organized &&
    (hasContent() ? filledIds().length > 0 : page?.view === 'new' && page.isWritten) &&
    aiStatus !== 'unavailable' &&
    !conflict()
  )
}

/** El micrófono solo se nombra cuando algo anda mal, y siempre con cómo arreglarlo. */
function renderMicrophone(isIdle) {
  const [text, action] =
    micState === 'denied'
      ? ['Micrófono bloqueado', 'Permitir']
      : soundTrouble
        ? ['', 'Probar micrófono']
        : microphoneProblem()
          ? [microphoneProblem(), 'Cambiar']
          : []
  $('mic-notice').hidden = !action || !isIdle
  $('mic-name').textContent = text ?? ''
  $('mic-check').textContent = action ?? ''
}

function render() {
  const ready = page?.view === 'new'
  const [title, detail = ''] = ready ? [page.patient] : (PAGE_STATES[page?.view] ?? ['Abre Philaxmed'])
  $('chart-title').textContent = title
  $('chart-title').title = title
  $('chart-detail').textContent = detail

  const problem = conflict()
  $('mismatch').hidden = !problem
  $('mismatch-text').textContent = problem ?? ''

  const isRecording = Boolean(recorder)
  const busy = organizing || filling || isRecording
  // Mientras se graba más, vuelve a ser una grabación.
  const inReview = reviewing && draft.organized && (!recorder || fixing)
  const isBlank = !hasContent()
  renderHints()
  if (inReview) renderChecks()
  const classes = {
    'is-reviewing': inReview,
    'shows-all': showsAll,
    'is-auto': autoFill,
    'is-blank-draft': isBlank,
    'is-recording': isRecording,
    'is-fixing': fixing,
    // Desde que se detiene hasta que la ficha está escrita, la pantalla es una sola.
    'is-organizing': organizing || (filling && !reviewing && autoFill),
    // Los campos vacíos solo sirven para escribir en ellos.
    'hides-blank': autoFill && !(started && aiStatus === 'unavailable'),
  }
  for (const [name, isOn] of Object.entries(classes)) document.body.classList.toggle(name, isOn)

  // Mientras se dicta, lo de arriba se lee pero no se toca.
  $('visit').inert = fixing
  $('review').hidden = !inReview
  $('doses').hidden = !inReview || !$('doses-list').children.length
  $('pending').hidden = !inReview || !$('pending').children.length
  $('show-all').hidden = !inReview
  $('show-all').setAttribute('aria-expanded', showsAll)

  for (const { id } of FIELDS) {
    const { root, state, copy: copyButton, text: input } = fieldView(id)
    const text = draft.texts[id]?.trim()
    // Mientras se escribe no cambia de forma.
    if (document.activeElement !== input) root.classList.toggle('is-empty', !text)
    root.classList.toggle('is-blank', !text)
    const [label = '', tone = '', canCopy = false] = fieldState(id)
    // Que esté bien no necesita aviso.
    state.textContent = tone === 'is-ok' ? '' : label
    state.className = `field__state ${tone}`
    copyButton.hidden = !canCopy
  }

  // Lo recién descartado sigue a la vista, por si hay que deshacerlo.
  $('doubts').hidden = !$('doubts').children.length

  const blank = FIELDS.filter(({ id }) => !draft.texts[id]?.trim())
  $('blank').hidden = !inReview || !showsAll || !blank.length
  $('blank').textContent = `Sin datos: ${blank.map(({ name }) => name).join(', ')}`

  // Un solo botón para hablar: grabar la consulta y, una vez grabada, agregarle o corregirla. Van los dos solo si
  // la ficha ya decía algo y todavía no se graba.
  const canFix = canCorrect() && !organizing
  const canOrganize = !draft.organized && !recorder
  const isIdle = !busy && !opening
  $('fix').hidden = fixing ? !recorder && !opening : !canFix || isRecording
  $('fix').disabled = !started || opening || filling
  $('fix-label').textContent = fixing && recorder ? 'Detener' : 'Agregar o corregir'
  $('record').hidden =
    fixing || organizing || (!isRecording && (Boolean(problem) || (canFix && !isBlank && !draft.fromPage)))
  $('record').disabled = !started || opening || organizing || filling
  $('record').classList.toggle('button--primary', !recorder && !canOrganize)
  $('record-label').textContent = recorder ? 'Detener' : 'Grabar'
  $('organize').hidden = !canOrganize || Boolean(problem)
  $('organize').disabled = busy
  $('fill').hidden = canOrganize || busy || inReview || Boolean(problem) || !Object.keys(textsToFill()).length
  $('fill').disabled = !ready
  const isWritten = draft.organized && Object.keys(draft.written).length > 0
  $('finish').hidden =
    isBlank || !isWritten || isRecording || fixing || organizing || Boolean(problem) || !$('fill').hidden
  $('finish').disabled = !started || opening || filling
  $('finished').hidden = !finished || !isBlank || busy || opening
  // Se grabó sin una ficha abierta: antes de escribir, el médico confirma de quién es.
  $('hint').textContent =
    ready && !draft.patient && !$('fill').hidden ? `¿Es la consulta de ${page.patient}?` : ''
  $('clear').hidden = isBlank || busy || Boolean(problem)
  $('open-settings').disabled = busy || opening
  $('talk').hidden = !draft.lines.length
  $('report-image').disabled = $('report-text').disabled = busy || isBlank
  renderMicrophone(isIdle)
  setCheck('check-chart', ready, ready ? 'Consulta nueva abierta' : title)
}

function setCheck(id, ok, text) {
  $(id).textContent = text
  $(id).className = ok ? 'is-ok' : 'is-warn'
}

function showLive(text, tone = '') {
  $('live').textContent = text
  $('live').className = `dock__live ${tone}`
}

/** Sin números, solo dice que se está trabajando. */
function showProgress(done = 0, total = 1) {
  const bar = $('progress')
  bar.hidden = false
  bar.max = total
  if (done) bar.value = done
  else bar.removeAttribute('value')
}
const hideProgress = () => ($('progress').hidden = true)

async function copy(text, done, status = 'outcome') {
  await navigator.clipboard.writeText(text)
  $(status).textContent = done
}

// ---------- Mostrar una prueba ----------

async function buildReport() {
  const chart = page?.view === 'new' ? await readChart(page.patient) : null
  const { lines } = repairTalk(draft.lines)
  const unused = new Set(draft.organized ? draft.unused : [])
  return {
    version: chrome.runtime.getManifest().version,
    details: [
      new Date().toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23' }),
      draft.voice,
      draft.seconds !== null && `Tardó ${draft.seconds} segundos en ordenar`,
      `${navigator.deviceMemory} GB de memoria, IA ${aiStatus}${workAhead ? ', ordena mientras graba' : ''}`,
    ].filter(Boolean),
    timings: formatTimings(draft.timings),
    chart: FIELDS.filter(({ id }) => chart?.[id]?.trim()).map(({ id, name }) => ({ name, text: chart[id] })),
    fields: FIELDS.map(({ id, name }) => ({
      name,
      state: fieldState(id)[0] ?? '',
      text: draft.texts[id]?.trim() ?? '',
      doubts: (draft.notes[id]?.doubts ?? []).map(({ text, reason }) =>
        text ? `No escribí “${text}”. ${reason}.` : `${reason}.`,
      ),
    })),
    lines: draft.lines.map((said, index) => ({ said, understood: lines[index], unused: unused.has(index) })),
  }
}

async function copyReport(item, done) {
  try {
    await navigator.clipboard.write([new ClipboardItem(item)])
    showDevMessage(done)
  } catch {
    showDevMessage('Chrome no dejó copiar. Haz clic en el panel e intenta de nuevo.')
  }
}

// ---------- Rellenar ----------

async function fill() {
  // Respondieron otra duda mientras se escribía: se escribe al terminar.
  if (filling) return
  const texts = textsToFill()
  const patient = page.patient
  filling = true
  showLive('Escribiendo en la ficha. No la toques.')
  showProgress()
  render()
  const startedAt = performance.now()
  const answer = await fillPage(texts, draft.written, patient, draft.added)
  addTiming('Escribir en la ficha', startedAt)
  filling = false
  hideProgress()
  showLive(IDLE)

  if (!answer || answer.error) {
    $('outcome').textContent =
      answer?.error === 'patient'
        ? 'Cambió el paciente. No se escribió nada.'
        : 'Se cerró la consulta. No se escribió nada.'
  } else {
    draft.patient = patient
    draft.added = answer.added
    if (answer.recipe !== undefined) draft.recipe = answer.recipe
    for (const [id, result] of Object.entries(answer.results)) {
      // Lo que ya se copió a mano sigue resuelto aunque la ficha no deje escribirlo.
      if (draft.texts[id] === texts[id] && (result === 'filled' || draft.results[id] !== 'copied'))
        draft.results[id] = result
    }
    for (const [id, result] of Object.entries(answer.results)) {
      if (!['filled', 'changed', 'stale', 'partial'].includes(result)) continue
      if (texts[id] || result !== 'filled') draft.written[id] = texts[id]
      else delete draft.written[id]
    }
    leftConsultation = false
    if (autoFill && !reviewing) {
      showsAll = false
      scrollTo(0, 0)
    }
    reviewing = autoFill
    save()
    $('outcome').textContent = reviewing ? '' : summarize(answer.results)
  }
  await refresh()
  const isLate = Object.entries(textsToFill()).some(([id, text]) => text !== texts[id])
  if (reviewing && isLate && page?.view === 'new' && !conflict()) await fill()
}

/** Al detener la grabación. Solo sigue si no hay duda de que la ficha abierta es la del borrador. */
async function fillAfterRecording() {
  await refresh()
  if (page?.view === 'new' && !conflict() && draft.patient === page.patient) await fill()
}

function summarize(byField) {
  const ids = Object.keys(byField)
  const pending = ids.filter((id) => byField[id] !== 'filled')
  const filled = ids.length - pending.length
  const count = `${filled} ${filled === 1 ? 'campo quedó' : 'campos quedaron'} en la ficha.`
  if (!pending.length) return `${count} Revísala.`
  return `${filled ? count : 'No se escribió nada.'} Falta: ${pending.map(nameOf).join(', ')}.`
}

// ---------- Ordenar la conversación ----------

/** Chrome avisa "100 %" también cuando la IA ya estaba descargada y recién la está cargando. */
function showDownload(loaded) {
  if (!organizing || aiStatus === 'available') return
  showLive(loaded < 1 ? `Descargando la IA: ${Math.round(loaded * 100)} %` : LOADING_AI)
}

/** Se llama al apretar Grabar: así se va ordenando mientras se conversa, y Chrome solo deja descargar la IA tras un clic. */
function loadAI() {
  const startedAt = performance.now()
  organizer ??= prepareAI(showDownload)
    .then((session) => {
      addTiming('Cargar la IA', startedAt)
      return createOrganizer(session, () => (recorder?.pending() ?? 0) > 1)
    })
    .catch((error) => {
      console.warn('No se pudo cargar la IA', error)
      return null
    })
  return organizer
}

/** Suelta la IA y devuelve su memoria. */
async function unloadAI() {
  const loaded = organizer
  organizer = null
  ;(await loaded)?.close()
}

function loadHinter() {
  if (!suggests || aiStatus !== 'available') return null
  hinter ??= createHinter(() => prepareAI(undefined, HINTS_LESSON), {
    isBusy: () => organizing || (recorder?.pending() ?? 0) > 1,
    onHints(hints) {
      draft.hints = hints
      chrome.storage.local.set({ draft })
      renderHints()
    },
  })
  return hinter
}

function unloadHinter() {
  hinter?.close()
  hinter = null
}

/** Con todo lo que se conversó. No se espera: la ficha es primero. */
async function finishHints() {
  await loadHinter()?.finish(draft.lines)
  unloadHinter()
}

let shownHints = ''
function renderHints() {
  $('hints').hidden = !suggests || !draft.hints.length
  const now = JSON.stringify(draft.hints)
  if (now === shownHints) return
  shownHints = now
  $('hints-list').replaceChildren(
    ...draft.hints.map(({ name, quote }) =>
      element(
        'li',
        {},
        element('span', { className: 'hints__name', textContent: name }),
        ...(quote ? [element('q', { className: 'hints__quote', textContent: quote, title: quote })] : []),
      ),
    ),
  )
}

/** Las respuestas para la ficha, o null si la IA no pudo. */
async function askAI() {
  const ready = await loadAI()
  try {
    return await ready?.finish(draft.lines, (done, total) => {
      showProgress(done, total)
      showLive('Ordenando…')
    })
  } catch (error) {
    console.error('No se pudo ordenar', error)
  } finally {
    if (ready) aiUsedAt = Date.now()
    await unloadAI()
  }
}

async function organizeTalk() {
  organizing = true
  $('outcome').textContent = ''
  showLive(LOADING_AI)
  showProgress()
  render()
  const startedAt = Date.now()
  const wasLoaded = Boolean(organizer)
  let answers = await askAI()
  // La que venía de la grabación pudo fallar por falta de memoria: con la voz ya cerrada, se intenta de nuevo.
  if (!answers && wasLoaded) answers = await askAI()
  hideProgress()
  organizing = false
  await checkAI()
  if (answers) {
    draft.seconds = Math.round((Date.now() - startedAt) / 1000)
    addTiming('Ordenar la conversación', performance.now() - (Date.now() - startedAt))
    applyAnswers(answers)
    finishHints()
    // Lo que sigue suele ser una corrección corta: con la IA y la voz ya cargadas, no se espera por ellas.
    if (filledIds().length && canShareMemory()) {
      loadCorrector()
      if (isPrecise()) warmUpLocalVoice()
    }
  }
  showLive(answers ? IDLE : (AI_FAILED[aiStatus] ?? AI_FAILED.available), answers ? '' : 'is-error')
  // Sigue a la vista hasta que la ficha está escrita.
  $('talk').open = !answers || autoFill
  renderTalk()
  render()
  if (!answers) return
  if (!autoFill) addTotal('Total desde que paraste hasta el borrador')
  if (!filledIds().length && !doubtCount()) {
    $('outcome').textContent = 'No encontré datos para la ficha.'
  } else if (autoFill) {
    await fillAfterRecording()
    $('talk').open = false
    addTotal('Total desde que paraste hasta la ficha')
  }
}

// ---------- Grabar ----------

const micPermission = () => navigator.permissions.query({ name: 'microphone' })

const askPermission = () => chrome.tabs.create({ url: chrome.runtime.getURL('voice/permission.html') })

/** No se dictó nada. */
function stopFixing() {
  fixing = false
  // Nada cambió: la consulta sigue siendo solo del médico.
  if (draft.fromPage && !draft.dictated.length) clearDraft()
  if (!canShareMemory()) unloadCorrector()
}

function stopRecording() {
  stoppedAt = performance.now()
  recorder?.stop()
}

async function toggleFix() {
  if (recorder) return stopRecording()
  fixing = true
  dictation = []
  $('outcome').textContent = ''
  if (!hasContent()) {
    // Un segundo clic mientras se lee la ficha abriría dos grabaciones.
    opening = true
    render()
    await takeChart()
    opening = false
    if (!draft.fromPage) {
      fixing = false
      render()
      return showLive('No pude leer la consulta. Intenta de nuevo.', 'is-error')
    }
  }
  await toggleRecording()
  // No se pudo abrir el micrófono.
  if (!recorder) stopFixing()
  render()
}

async function toggleRecording() {
  if (recorder) return stopRecording()
  // Una conversación nueva no se mezcla con lo que ya decía la consulta: eso sigue en Philaxmed.
  if (draft.fromPage && !fixing) clearDraft()
  // Un segundo clic mientras se prepara abriría dos grabaciones.
  opening = true
  $('record').disabled = true
  await prepareRecording().finally(() => {
    opening = false
    testAudio = null
  })
  render()
}

async function prepareRecording() {
  const canLoadAI = canShareMemory() || aiStatus !== 'available'
  if (fixing) {
    if (canLoadAI || isAILoaded()) loadCorrector()
  } else {
    unloadCorrector()
    if (canLoadAI) loadAI()
  }
  await refresh() // La conversación queda atado al paciente que está en pantalla ahora.

  if (!testAudio && (await micPermission()).state !== 'granted') {
    // Un panel lateral no puede mostrar la pregunta de Chrome; una pestaña sí.
    showLive('Acepta el micrófono en la pestaña que se abrió.')
    return askPermission()
  }

  if (isPrecise()) return record(startLocalRecorder, () => 'Voz precisa')

  if (voice && voice.status !== 'available') {
    showLive('Descargando la voz en español. Puede tardar unos minutos.')
    showProgress()
    let installed = await installVoice(voice)
    // Si la mejor voz no se puede bajar, se intenta con la que sigue.
    while (!installed) {
      failedVoices.push(voice.quality)
      voice = await findVoice(failedVoices)
      if (!voice) break
      installed = voice.status === 'available' || (await installVoice(voice))
    }
    await checkVoice()
    hideProgress()
    if (!installed || voice?.status !== 'available')
      return showLive('No se pudo descargar la voz. Revisa internet.', 'is-error')
  }
  if (!voice)
    return showLive('Este computador no puede transcribir sin enviar la voz a internet.', 'is-error')

  return record(startRecorder, () => {
    voiceHints = recorder.usesHints()
    return `Voz ${VOICE_LEVELS[voice?.quality]}, ${voiceHints ? 'con' : 'sin'} vocabulario médico`
  })
}

let recordMeter = null
/** Muestra que está oyendo: el volumen, el tiempo, y un aviso si no llega ningún sonido. */
function watchSound(stream) {
  const startedAt = Date.now()
  let heardAt = startedAt
  let warned = false
  recordMeter ??= createMeter($('record-meter'))
  recordMeter.clear()
  $('clock').textContent = '0:00'
  return watchLevel(stream, (level) => {
    const now = Date.now()
    const seconds = Math.floor((now - startedAt) / 1000)
    $('clock').textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
    recordMeter.push(level)
    if (level > QUIETEST) heardAt = now
    const silent = now - heardAt > SILENCE
    if (silent && !warned) showLive('No llega sonido. Revisa el micrófono.', 'is-warn')
    else if (!silent && warned) showSaid()
    warned = silent
  })
}

/** Lo que se va oyendo. Al corregir se deja a la vista todo lo dictado, que no queda en otra parte. */
const showSaid = (text = '') =>
  showLive([...(fixing ? dictation : []), text].filter(Boolean).join(' '), 'is-speech')

/** Graba con una de las dos voces. `describe` dice cuál fue, para el informe de la prueba. */
async function record(start, describe) {
  const wasPrecise = isPrecise()
  let audio = null
  let stream
  try {
    audio = testAudio && (await openAudioFile(testAudio))
    stream = audio ? audio.stream : await openMicrophone(chosenMicrophone())
  } catch (error) {
    console.error('No se pudo abrir el audio', error)
    return showLive(
      testAudio ? 'Chrome no pudo leer ese audio. Prueba con un .m4a, .mp3 o .wav.' : explain(error),
      'is-error',
    )
  }
  const startedAt = performance.now()
  if (!fixing) $('talk').open = true
  soundTrouble = false
  showSaid()
  const unwatch = watchSound(stream)
  recorder = start({
    ...voice,
    stream,
    chosen: Boolean(audio) || Boolean(chosenMicrophone()),
    onInterim: showSaid,
    onFinal(line) {
      if (!fixing) return addLine(line)
      if (line.trim()) dictation.push(line.trim())
      showSaid()
    },
    onFinishing: (left) => showLive(`Terminando de transcribir${left > 1 ? `, quedan ${left}` : ''}…`),
    onStop(error) {
      unwatch()
      closeMicrophone(stream)
      audio?.close()
      // Sin botón, la voz se cortó sola: se cuenta desde ahora.
      stoppedAt ??= performance.now()
      addTiming(audio ? 'Escuchar el audio subido' : 'Grabar', startedAt)
      addTiming('Terminar de transcribir', stoppedAt)
      if (!fixing) draft.voice = audio ? `${describe()}, desde un audio subido` : describe()
      recorder = null
      if (fixing && dictation.length) return finishFix()
      if (fixing) stopFixing()
      if (error && wasPrecise) checkPrecise()
      showLive(error ?? IDLE, error ? 'is-error' : '')
      render()
      if (!error && !draft.organized) organizeTalk()
      else if (!error) {
        soundTrouble = true
        showLive('No se oyó nada.', 'is-error')
        render()
      }
    },
  })
  audio?.play(stopRecording)
  render()
}

// ---------- Developer Settings ----------

const NOTHING_TO_FIX = 'No hay nada que corregir todavía. Primero carga una consulta.'

/** Un audio subido hace de micrófono: como consulta, o como corrección. */
async function useTestAudio(file, isFix) {
  if (isFix && !canCorrect()) return showDevMessage(NOTHING_TO_FIX)
  toggleSettings(false)
  testAudio = file
  if (isFix) await toggleFix()
  else await toggleRecording()
}

/** Texto pegado que entra como si ya se hubiera transcrito. */
async function useTestText(lines, isFix) {
  if (isFix && !canCorrect()) return showDevMessage(NOTHING_TO_FIX)
  toggleSettings(false)
  if (isFix) {
    fixing = true
    $('outcome').textContent = ''
    if (!hasContent()) await takeChart()
    dictation = lines
    stoppedAt = performance.now()
    return finishFix()
  }
  if (draft.fromPage) clearDraft()
  unloadCorrector()
  await refresh()
  lines.forEach(addLine)
  draft.voice = 'Texto pegado'
  stoppedAt = performance.now()
  await organizeTalk()
}

async function checkPrecise() {
  const found = await findLocalVoice()
  offer = found.offer
  precise = found.ready ? 'available' : offer ? 'downloadable' : 'unavailable'
  $('precise').hidden = !offer
  $('precise-choice').hidden = precise !== 'available'
  $('ahead-choice').hidden = !isPrecise()
  $('ahead').checked = workAhead
  $('precise-use').checked = usePrecise
  if (!downloading && offer) $('precise-text').textContent = `Voz más precisa (${offer.size})`
}

async function downloadPrecise() {
  downloading = true
  $('precise-download').hidden = true
  $('precise-progress').hidden = false
  $('precise-progress').removeAttribute('value')
  $('precise-text').textContent = 'Descargando la voz precisa'
  let failed = false
  await offer
    .install((loaded) => {
      $('precise-progress').value = loaded
      $('precise-text').textContent = `Descargando la voz precisa: ${Math.round(loaded * 100)} %`
    })
    .catch((error) => {
      console.error('No se pudo descargar la voz precisa', error)
      failed = true
    })
  downloading = false
  $('precise-download').hidden = false
  $('precise-progress').hidden = true
  await checkVoice()
  $('precise-download').textContent = failed ? 'Reintentar' : 'Descargar'
  if (failed)
    $('precise-text').textContent = 'No se pudo descargar la voz. Revisa internet y el espacio en disco.'
}

async function checkMic() {
  const { state } = await micPermission()
  micState = state
  $('mic-allowed').hidden = state !== 'granted'
  $('mic-blocked').hidden = state === 'granted'
  $('mic-blocked-text').textContent =
    state === 'denied' ? 'Bloqueado en Chrome' : 'Falta el permiso de Chrome'
  if (state === 'granted') await refreshMicrophones()
  const texts = {
    granted: 'Permitido',
    denied: 'Bloqueado en Chrome',
    prompt: 'Se pide al grabar',
  }
  setCheck('check-mic', state === 'granted', texts[state])
  render()
}

const VOICE_LEVELS = { conversation: 'conversación', dictation: 'dictado', command: 'básico' }

async function checkVoice() {
  await checkPrecise()
  voice = await findVoice(failedVoices)
  const texts = {
    available: `Lista, sin internet. Nivel ${VOICE_LEVELS[voice?.quality]}`,
    downloading: 'Descargándose',
  }
  if (isPrecise()) return setCheck('check-voice', true, 'Precisa, lista y sin internet')
  setCheck(
    'check-voice',
    voice?.status === 'available',
    voice ? (texts[voice.status] ?? 'Se descarga al grabar') : 'Este computador no puede',
  )
}

async function checkAI() {
  aiStatus = await findAI()
  const texts = {
    available: 'Lista, sin internet',
    downloading: 'Descargándose',
    unavailable: 'Este computador no puede',
  }
  setCheck('check-ai', aiStatus === 'available', texts[aiStatus] ?? 'Se descarga al grabar')
}

// ---------- Ajustes ----------

function toggleSettings(open) {
  if (!open) stopTest()
  $('settings').hidden = !open
  document.body.classList.toggle('is-settings', open)
  showDevMessage('')
  scrollTo(0, 0)
  $(open ? 'settings-title' : 'open-settings').focus()
}

/** La voz con que se graba, para la prueba del micrófono, o null si falta descargarla. */
function voiceForTest() {
  if (isPrecise()) return startLocalRecorder
  return voice?.status === 'available' ? (options) => startRecorder({ ...voice, ...options }) : null
}

// ---------- Inicio ----------

async function refresh() {
  if (!filling) {
    page = await readPage(draft.written)
    skipFinished()
    if (page?.view !== 'new') leftConsultation = true
    // Lo que ya quedó en la ficha se borra solo al pasar a otra; lo que falta pasar, se avisa.
    else if (conflict()) {
      reviewing = false
      const done = draft.organized && Object.keys(draft.written).length && !pendingFields().length
      if (done && !recorder && !organizing) clearDraft()
    } else if (writtenHere().some((id) => page.fields[id] !== 'empty')) leftConsultation = false
    // El médico corrige en Philaxmed: aquí se muestra lo que dejó.
    if (reviewing && !organizing && writtenHere().some((id) => page?.fields[id] === 'occupied'))
      await takeFromPage()
  }
  render()
}

async function start() {
  const stored = await chrome.storage.local.get([
    'draft',
    'finished',
    'autoFill',
    'usePrecise',
    'workAhead',
    'suggests',
  ])
  draft = { ...draft, ...stored.draft }
  finished = stored.finished ?? null
  autoFill = stored.autoFill ?? autoFill
  usePrecise = stored.usePrecise ?? usePrecise
  workAhead = stored.workAhead ?? workAhead
  suggests = stored.suggests ?? suggests
  $('auto').checked = autoFill
  $('suggests').checked = suggests
  buildFields()
  renderFixes()
  renderTalk()
  render()
  showLive(IDLE)
  $('version').textContent = chrome.runtime.getManifest().version

  $('fill').addEventListener('click', fill)
  $('finish').addEventListener('click', finishConsultation)
  $('finish-undo').addEventListener('click', undoFinish)
  $('organize').addEventListener('click', organizeTalk)
  // Dos clics: el primero solo pregunta.
  const CLEAR = 'Borrar esta grabación'
  $('clear').textContent = CLEAR
  $('clear').addEventListener('click', () => {
    if ($('clear').textContent === CLEAR) return ($('clear').textContent = '¿Borrar? Aprieta de nuevo')
    $('clear').textContent = CLEAR
    clearDraft()
  })
  $('clear').addEventListener('blur', () => ($('clear').textContent = CLEAR))
  $('mismatch-clear').addEventListener('click', clearDraft)
  $('mismatch-keep').addEventListener('click', () => {
    Object.assign(draft, { patient: page.patient, written: {}, added: {}, results: {}, recipe: null })
    save()
    render()
  })
  $('show-all').addEventListener('click', () => {
    showsAll = !showsAll
    render()
  })
  $('auto').addEventListener('change', () => {
    autoFill = $('auto').checked
    chrome.storage.local.set({ autoFill })
    render()
  })
  $('suggests').addEventListener('change', () => {
    suggests = $('suggests').checked
    chrome.storage.local.set({ suggests })
    if (!suggests) unloadHinter()
    render()
  })
  // Antes de esto, desmarcarlo se perdería.
  $('auto').disabled = $('suggests').disabled = false
  $('record').addEventListener('click', toggleRecording)
  chrome.commands.onCommand.addListener((name) => {
    if (name !== 'record' || !started || opening || organizing || filling) return
    if (!$('settings').hidden) toggleSettings(false)
    // Hace lo mismo que el botón que se ve.
    const visible = ['record', 'fix'].find((id) => !$(id).hidden)
    if (visible) $(visible).click()
  })
  $('fix').addEventListener('click', toggleFix)
  $('precise-download').addEventListener('click', downloadPrecise)
  $('precise-use').addEventListener('change', () => {
    usePrecise = $('precise-use').checked
    chrome.storage.local.set({ usePrecise })
    checkVoice()
  })
  $('ahead').addEventListener('change', () => {
    workAhead = $('ahead').checked
    chrome.storage.local.set({ workAhead })
  })
  $('reload').addEventListener('click', () => chrome.runtime.reload())
  $('report-image').addEventListener('click', () =>
    copyReport({ 'image/png': buildReport().then(reportImage) }, 'Imagen copiada. Pégala con Ctrl+V.'),
  )
  $('report-text').addEventListener('click', () => {
    const text = buildReport().then((report) => new Blob([reportText(report)], { type: 'text/plain' }))
    return copyReport({ 'text/plain': text }, 'Texto copiado. Pégalo con Ctrl+V.')
  })
  setupDev({
    onPractice() {
      toggleSettings(false)
      chrome.tabs.create({ url: `${PRACTICE}#nueva` })
    },
    onAudio: useTestAudio,
    onText: useTestText,
  })
  showTimings()
  showHistory()
  addEventListener('focus', showHistory)
  $('history').addEventListener('click', () =>
    chrome.tabs.create({ url: chrome.runtime.getURL('panel/history.html') }),
  )
  $('diagnose').addEventListener('click', async () => {
    const report = {
      version: chrome.runtime.getManifest().version,
      voice,
      precise: isPrecise() ? 'en uso' : precise,
      voiceHints,
      ai: aiStatus,
      memory: navigator.deviceMemory,
      workAhead,
      seconds: draft.seconds,
      page: await diagnosePage(),
    }
    await copy(JSON.stringify(report, null, 2), 'Diagnóstico copiado. Pégalo en un mensaje.', 'dev-done')
  })

  $('open-settings').addEventListener('click', () => toggleSettings(true))
  $('close-settings').addEventListener('click', () => toggleSettings(false))
  $('mic-check').addEventListener('click', () => {
    if (micState === 'denied') return askPermission()
    const wantsTest = soundTrouble
    soundTrouble = false
    showLive(IDLE)
    toggleSettings(true)
    if (wantsTest && !isTesting()) $('mic-test').click()
  })
  $('mic-allow').addEventListener('click', askPermission)
  await setupMicrophone({ getVoice: voiceForTest, onChange: render })

  const mic = await micPermission()
  mic.addEventListener('change', checkMic)
  await Promise.all([checkMic(), checkVoice(), checkAI(), refresh()])
  // Se cerró el panel con la ficha ya escrita.
  reviewing = autoFill && draft.organized && Object.keys(draft.written).length > 0 && !conflict()
  started = true
  render()
  setInterval(refresh, 1000)
}

start()
