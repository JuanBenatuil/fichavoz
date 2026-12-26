/**
 * Se inyecta en la pestaña de Philaxmed. Lee la estructura de la ficha y escribe en ella.
 * Nunca hace clic en nada: terminar la consulta es siempre del médico. Ojo: Philaxmed guarda por su
 * cuenta lo que se escribe en la ficha, así que lo escrito queda guardado.
 *
 * Los campos de Philaxmed no tienen `id` ni `name`, así que se ubican por su rótulo visible.
 */
;(() => {
  if (globalThis.fichaVoz) return

  const NEW_CONSULTATION = '.newConsultation'
  const PAST_CONSULTATION = '.lastConsultation'
  /** Antecedentes y alergias: valen para todas las consultas, no se tocan todavía. */
  const PERMANENT = '[class*="permanentInformation"]'
  const PATIENT_NAME = '.patientTopBar-nameLabel'
  const TITLES = '.inputWidget-titleLabel, .objectDivWidget-title'
  /** Rótulos que no dicen qué campo es: se sigue buscando más arriba. */
  const GENERIC_TITLES = new Set(['', 'texto', 'detalle', 'descripcion', 'comentario'])
  const MAX_CLIMB = 10

  const clean = (text) => text.replace(/\s+/g, ' ').trim()
  const fold = (text) =>
    clean(text)
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/^[*\s]+|[\s:*]+$/g, '')
  const isVisible = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
  const visible = (selector, root = document) => [...root.querySelectorAll(selector)].filter(isVisible)
  const isBefore = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
  const isWritable = (el) => !el.readOnly && !el.disabled
  const sameText = (a, b) => a.replace(/\r\n/g, '\n') === b.replace(/\r\n/g, '\n')

  function fieldForLabel(text, fields) {
    const label = fold(text)
    const starts = (name) => label === name || (label.startsWith(name) && !/\w/.test(label[name.length]))
    return fields.find((field) => field.labels.some(starts))?.id ?? null
  }

  const ownText = (el) =>
    [...el.childNodes]
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.data)
      .join(' ')

  /**
   * Sube desde el cuadro de texto hasta el primer ancestro con un rótulo que lo anteceda.
   * @returns {{ id: string, depth: number } | null} `depth`: qué tan lejos estaba el rótulo
   */
  const toMatch = (id, depth) => (id ? { id, depth } : null)

  function fieldForBox(box, root, fields) {
    let node = box.parentElement
    for (let depth = 0; node && depth < MAX_CLIMB; depth++, node = node.parentElement) {
      const title = [...node.querySelectorAll(TITLES)]
        .filter((el) => isBefore(el, box) && !GENERIC_TITLES.has(fold(el.textContent)))
        .at(-1)
      // Un rótulo propio que no conocemos es otro campo: mejor no escribir que escribir en el equivocado.
      if (title) return toMatch(fieldForLabel(title.textContent, fields), depth)
      const label = [...node.querySelectorAll('*')]
        .filter((el) => isBefore(el, box) && fieldForLabel(ownText(el), fields))
        .at(-1)
      if (label) return toMatch(fieldForLabel(ownText(label), fields), depth)
      if (node === root) break
    }
    return null
  }

  function patientName() {
    const names = new Set(
      visible(PATIENT_NAME)
        .map((el) => clean(el.textContent))
        .filter(Boolean),
    )
    return names.size === 1 ? [...names][0] : null
  }

  /** @returns {{ view: 'new' | 'past' | 'none' | 'unclear', patient: string | null, root?: Element }} */
  function readView() {
    const roots = visible(NEW_CONSULTATION)
    const patient = patientName()
    if (roots.length > 1) return { view: 'unclear', patient }
    if (roots.length === 1) return { view: patient ? 'new' : 'unclear', patient, root: roots[0] }
    return {
      view: visible(PAST_CONSULTATION).length ? 'past' : 'none',
      patient,
    }
  }

  /** Un cuadro por campo: el que tiene el rótulo más cerca. Si hay empate, no se elige ninguno. */
  function findBoxes(root, fields, written) {
    const found = new Map(fields.map((field) => [field.id, []]))
    for (const box of visible('textarea', root)) {
      if (box.closest(`${NEW_CONSULTATION}, ${PAST_CONSULTATION}`) !== root || box.closest(PERMANENT))
        continue
      const match = fieldForBox(box, root, fields)
      if (match) found.get(match.id).push({ box, depth: match.depth })
    }
    return new Map(
      [...found].map(([id, candidates]) => {
        const [first, second] = candidates
          .filter(({ box }) => isWritable(box))
          .sort((a, b) => a.depth - b.depth)
        if (!first) return [id, { state: candidates.length ? 'locked' : 'missing' }]
        if (first.depth === second?.depth) return [id, { state: 'missing' }]
        return [id, { box: first.box, state: boxState(first.box, written[id]) }]
      }),
    )
  }

  /** `ours`: sigue tal como lo escribió la extensión, así que se puede corregir sin pisar al médico. */
  function boxState(box, ourText) {
    if (box.value.trim() === '') return 'empty'
    return ourText !== undefined && sameText(box.value, ourText) ? 'ours' : 'occupied'
  }

  /**
   * Qué hay en pantalla. No devuelve nada de lo escrito en la ficha.
   * @param {Record<string, string>} written lo que la extensión ya escribió en esta consulta, por campo
   */
  function read(fields, written) {
    const { view, patient, root } = readView()
    const states = root
      ? Object.fromEntries([...findBoxes(root, fields, written)].map(([id, f]) => [id, f.state]))
      : {}
    return { view, patient, fields: states }
  }

  function write(box, text) {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, text)
    for (const type of ['input', 'keyup', 'change', 'blur']) {
      box.dispatchEvent(new Event(type, { bubbles: type !== 'blur' }))
    }
  }

  /**
   * Escribe los textos en los campos vacíos o propios y relee cada uno para confirmar.
   * @returns {Promise<{ error?: 'view' | 'patient', results: Record<string, string> }>}
   */
  async function fill(fields, texts, written, expectedPatient) {
    const { view, patient, root } = readView()
    if (view !== 'new') return { error: 'view', results: {} }
    if (patient !== expectedPatient) return { error: 'patient', results: {} }

    const boxes = findBoxes(root, fields, written)
    const results = {}
    for (const [id, text] of Object.entries(texts)) {
      const { box, state } = boxes.get(id)
      if (state !== 'empty' && state !== 'ours') results[id] = state
      else if (box.maxLength > 0 && text.length > box.maxLength) results[id] = 'too-long'
      else {
        write(box, text)
        results[id] = 'filled'
      }
    }

    // La página puede reaccionar y cambiar lo escrito: se espera un momento y se vuelve a leer.
    await new Promise((resolve) => setTimeout(resolve, 300))
    for (const id of Object.keys(results).filter((key) => results[key] === 'filled')) {
      const { box } = boxes.get(id)
      if (!box.isConnected || !sameText(box.value, texts[id])) results[id] = 'changed'
    }
    return { results }
  }

  /** Estructura de la ficha para corregir el mapa de campos. Solo rótulos y clases, jamás lo escrito. */
  function diagnose(fields) {
    const { view, root } = readView()
    const scope = root ?? document.body
    const describe = (el) =>
      `${el.tagName.toLowerCase()}${el.className ? `.${String(el.className).trim().replace(/\s+/g, '.')}` : ''}`
    const path = (el) => {
      const steps = []
      for (let node = el; node && node !== scope && steps.length < 6; node = node.parentElement)
        steps.unshift(describe(node))
      return steps.join(' > ')
    }
    return {
      view,
      newConsultations: visible(NEW_CONSULTATION).length,
      pastConsultations: visible(PAST_CONSULTATION).length,
      patientNameFound: patientName() !== null,
      titles: visible(TITLES, scope).map((el) => clean(el.textContent).slice(0, 80)),
      boxes: visible('textarea, input[type=text], input:not([type]), [contenteditable=true]', scope).map(
        (el) => ({
          path: path(el),
          field: el.tagName === 'TEXTAREA' ? fieldForBox(el, scope, fields)?.id : undefined,
          writable: isWritable(el),
          empty: (el.value ?? el.textContent).trim() === '',
          maxLength: el.maxLength > 0 ? el.maxLength : undefined,
        }),
      ),
    }
  }

  globalThis.fichaVoz = { read, fill, diagnose }
})()
