/** Qué se guarda de una consulta y cómo se agrupa para mostrarlo. Sin Chrome, para poder probarlo. */

export function toRecord(draft, fields) {
  if (!draft.id || !draft.lines.length) return null
  return {
    id: draft.id,
    version: draft.version,
    date: draft.date,
    patient: draft.patient,
    lines: [...draft.lines],
    ...(draft.dictated?.length && { corrections: [...draft.dictated] }),
    fields: fields
      .filter(({ id }) => draft.texts[id]?.trim())
      .map(({ id, name }) => ({
        name,
        text: draft.texts[id].trim(),
        written: ['filled', 'stale'].includes(draft.results[id]) || draft.written[id] === draft.texts[id],
      })),
  }
}

const fold = (text = '') => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/**
 * Una entrada por consulta, con sus versiones de la más nueva a la más antigua.
 * `order`: 'date' (la más reciente primero) o 'patient' (por nombre).
 */
export function consultations(records, order = 'date', search = '') {
  const byId = new Map()
  for (const record of records) byId.set(record.id, [...(byId.get(record.id) ?? []), record])
  const all = [...byId.values()].map((versions) => {
    versions.sort((a, b) => b.version - a.version)
    const { id, date, patient } = versions[0]
    return { id, date, patient: patient ?? '', versions }
  })
  const newest = (a, b) => b.date.localeCompare(a.date)
  const byName = (a, b) => a.patient.localeCompare(b.patient, 'es') || newest(a, b)
  const words = fold(search).split(/\s+/).filter(Boolean)
  return all
    .filter(({ patient }) => words.every((word) => fold(patient).includes(word)))
    .sort(order === 'patient' ? byName : newest)
}
