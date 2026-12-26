/**
 * El historial de lo conversado, solo texto. Cada versión de una consulta es un archivo en la carpeta
 * que eligió el médico. Mientras no se pueda escribir ahí (no hay carpeta, o Chrome pide permiso otra
 * vez) queda en la cola de este equipo, así no se pierde ni se interrumpe la consulta.
 */
export const KEEP_MONTHS = 12
const QUEUE = 'history:'
const FILE = /^\d{4}-\d{2}-\d{2} [0-9a-f-]{36} v\d+\.json$/

const fileName = ({ date, id, version }) => `${date.slice(0, 10)} ${id} v${version}.json`
const keyOf = ({ id, version }) => `${QUEUE}${id}:${version}`
/** Una sola pestaña o panel toca la carpeta a la vez. */
const locked = (task) => navigator.locks.request('fichavoz-history', task)

export function isExpired(record, now = new Date()) {
  const limit = new Date(now)
  limit.setMonth(limit.getMonth() - KEEP_MONTHS)
  return new Date(record.date) < limit
}

// ---------- La carpeta ----------

/** Un identificador de carpeta no cabe en chrome.storage: va en IndexedDB. */
async function database(mode, act) {
  const db = await new Promise((resolve, reject) => {
    const open = indexedDB.open('fichavoz', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('handles')
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(open.error)
  })
  const request = act(db.transaction('handles', mode).objectStore('handles'))
  return new Promise((resolve, reject) => {
    request.transaction.oncomplete = () => resolve(request.result)
    request.transaction.onerror = () => reject(request.transaction.error)
  }).finally(() => db.close())
}

const storedFolder = () => database('readonly', (store) => store.get('folder'))

/** `state`: 'none' (no se ha elegido), 'blocked' (falta el permiso) o 'ready'. */
export async function findFolder() {
  const handle = await storedFolder()
  if (!handle) return { state: 'none' }
  const permission = await handle.queryPermission({ mode: 'readwrite' })
  return { state: permission === 'granted' ? 'ready' : 'blocked', handle, name: handle.name }
}

/** Solo desde un clic. */
export async function chooseFolder() {
  const handle = await showDirectoryPicker({ id: 'fichavoz', mode: 'readwrite' })
  await database('readwrite', (store) => store.put(handle, 'folder'))
  await flush()
}

/** Solo desde un clic: Chrome puede volver a pedirlo después de reiniciarse. */
export async function allowFolder() {
  const { handle } = await findFolder()
  await handle?.requestPermission({ mode: 'readwrite' })
  await flush()
}

async function readFolder(handle) {
  const records = []
  for await (const [name, entry] of handle.entries()) {
    if (entry.kind !== 'file' || !FILE.test(name)) continue
    try {
      records.push(JSON.parse(await (await entry.getFile()).text()))
    } catch {
      // Un archivo a medio sincronizar o dañado no esconde a los demás.
    }
  }
  return records
}

// ---------- Guardar, leer y borrar ----------

async function queued() {
  const all = await chrome.storage.local.get(null)
  return Object.entries(all)
    .filter(([key]) => key.startsWith(QUEUE))
    .map(([, record]) => record)
}

/** Pasa la cola a la carpeta. Devuelve false si todavía no se puede. */
export function flush() {
  return locked(async () => {
    const waiting = await queued()
    const { state, handle } = await findFolder()
    if (state !== 'ready') return !waiting.length
    for (const record of waiting) {
      const file = await handle.getFileHandle(fileName(record), { create: true })
      const writable = await file.createWritable()
      await writable.write(JSON.stringify(record, null, 2))
      await writable.close()
      await chrome.storage.local.remove(keyOf(record))
    }
    return true
  })
}

/** Guarda una versión; si ya existía esa misma versión, la actualiza. */
export async function keep(record) {
  await locked(() => chrome.storage.local.set({ [keyOf(record)]: record }))
  return flush()
}

/** Todo lo guardado, borrando lo que ya cumplió su plazo. */
export async function load() {
  await flush()
  return locked(async () => {
    const { state, handle } = await findFolder()
    const records = new Map()
    for (const record of state === 'ready' ? await readFolder(handle) : []) records.set(keyOf(record), record)
    for (const record of await queued()) records.set(keyOf(record), record)
    const kept = []
    for (const record of records.values()) {
      if (!isExpired(record)) kept.push(record)
      else await erase(record, handle, state)
    }
    return kept
  })
}

async function erase(record, handle, state) {
  await chrome.storage.local.remove(keyOf(record))
  if (state === 'ready') await handle.removeEntry(fileName(record)).catch(() => {})
}

/** Borra una consulta con todas sus versiones. */
export function remove(versions) {
  return locked(async () => {
    const { state, handle } = await findFolder()
    for (const record of versions) await erase(record, handle, state)
  })
}
