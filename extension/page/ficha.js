/**
 * Se inyecta en la pestaña de Philaxmed. Lee la estructura de la ficha y escribe en ella.
 * Solo aprieta, con `press`, los botones que abren y guardan Hipótesis, Indicaciones y las listas
 * permanentes, y el de borrar un dato de una lista si lo agregó la extensión en esta misma consulta. También los que abren y guardan las órdenes
 * de examen y la receta, sin imprimirlas, y terminar la consulta es siempre del médico.
 * Ojo: Philaxmed guarda por su cuenta lo que se escribe, y cada ítem de una lista apenas se agrega.
 *
 * Los campos de Philaxmed no tienen `id` ni `name`, así que se ubican por su rótulo visible.
 */
;(() => {
  // Tras actualizar la extensión, una ficha que seguía abierta conserva el código de la versión anterior.
  const version = globalThis.chrome?.runtime?.getManifest?.().version
  if (globalThis.fichaVoz && globalThis.fichaVoz.version === version) return

  const NEW_CONSULTATION = '.newConsultation'
  const PAST_CONSULTATION = '.lastConsultation'
  /** Antecedentes y alergias: valen para todas las consultas y no son cuadros de texto de la consulta. */
  const PERMANENT = '[class*="permanentInformation"]'
  const PATIENT_NAME = '.patientTopBar-nameLabel'
  const TITLES = '.inputWidget-titleLabel, .objectDivWidget-title'
  /** Rótulos que no dicen qué campo es: se sigue buscando más arriba. */
  const GENERIC_TITLES = new Set(['', 'texto', 'detalle', 'descripcion', 'comentario'])
  const MAX_CLIMB = 10
  const {
    examsIn,
    codesFor,
    searchFor,
    sameDiagnosis,
    favoriteDiagnosis,
    isExamGroup,
    favoriteOrder,
    favoriteMedicine,
    hasDosage,
    withDetail,
    phraseFor,
    boxFor,
  } = globalThis.fichaVozCatalog

  /** Listas permanentes: la ventana que abre su "+", dónde se escribe y, si tiene, el botón que guarda. */
  const LISTS = {
    allergies: { popup: '.allergiesPopup', input: 'input.allergyInput-nameInput' },
    familiarDiseases: { popup: '.familyDiseasesPopup', input: 'input.gwt-TextBox', withRelative: true },
    // Al lado de cada remedio hay un cuadro de dosis, que puede estar vacío: no es una fila libre.
    medicineConsumption: {
      popup: '.medicinesConsumptionPopup',
      input: 'input[placeholder="Medicamento"]',
      /** Philaxmed lo muestra como "LOSARTÁN: 50 mg". */
      nameOf: (item) => item.split(':')[0].trim(),
    },
    seriousDiseases: {
      popup: '.seriousDiseasesView',
      input: 'input.gwt-TextBox',
      save: 'button[title="Guardar y salir"]',
    },
  }
  /** Campos que se escriben en una ventana propia; su botón "Volver" guarda. */
  const WINDOWS = {
    diagnosis: {
      button: '.newConsultation-diagnosisInput .newConsultation-focusButton',
      popup: '.diagnosisView',
      /** Un diagnóstico por fila, con el código de Philaxmed si lo tiene. */
      write: writeDiagnoses,
      isShown: (item, shown) => {
        const codes = codesFor(item)
        const hasCode = (code) => new RegExp(`\\b${code} - `, 'i').test(shown)
        return codes.length ? codes.every(hasCode) || shown.includes(fold(item)) : shown.includes(fold(item))
      },
      shown: '.newConsultation-diagnosisInput',
    },
    indications: {
      button: '.newConsultation-indicationsButton button',
      popup: '.medicalIndicationsView',
      write: writeIndications,
      /** Lo escrito queda como un documento en la consulta. */
      document: /indicaciones n[º°o]/i,
    },
  }
  const BACK = 'volver'
  const GLASS = '.gwt-PopupPanelGlass-transparent'
  const listWidget = (list) => visible(`.permanentInformationWidget-${list}Widget`)[0]
  const addButton = (list) => listWidget(list)?.querySelector('button.objectDivWidget-addButton')

  /** Familiares como los nombra Philaxmed. */
  const RELATIVES = [
    ['Padre', /^(papa|padre)\b/],
    ['Madre', /^(mama|madre)\b/],
    ['Hermano', /^hermanos?\b/],
    ['Hermana', /^hermanas?\b/],
    ['Hijo', /^hijos?\b/],
    ['Hija', /^hijas?\b/],
    ['Abuelo', /^abuelos?\b/],
    ['Abuela', /^abuelas?\b/],
    ['Tío', /^tios?\b/],
    ['Tía', /^tias?\b/],
    ['Primo', /^primos?\b/],
    ['Prima', /^primas?\b/],
  ]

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
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  async function waitFor(check, ms = 3000) {
    for (const end = Date.now() + ms; Date.now() < end; await wait(50)) {
      const found = check()
      if (found) return found
    }
    return null
  }
  const isWritable = (el) => !el.readOnly && !el.disabled
  const sameText = (a, b) => a.replace(/\r\n/g, '\n') === b.replace(/\r\n/g, '\n')

  function fieldForLabel(text, fields) {
    const label = fold(text)
    const starts = (name) => label === name || (label.startsWith(name) && !/\w/.test(label[name.length]))
    return fields.find((field) => field.labels?.some(starts))?.id ?? null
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

  const withBox = (fields) => fields.filter((field) => field.labels)

  /**
   * Qué hay en pantalla. No devuelve nada de lo escrito en la ficha, solo si hay algo (`isWritten`).
   * @param {Record<string, string>} written lo que la extensión ya escribió en esta consulta, por campo
   */
  function read(fields, written) {
    const { view, patient, root } = readView()
    const states = root
      ? Object.fromEntries([
          ...[...findBoxes(root, withBox(fields), written)].map(([id, f]) => [id, f.state]),
          ...fields.filter((f) => f.list).map((f) => [f.id, addButton(f.list) ? 'list' : 'missing']),
          ...fields.filter((f) => f.orders).map((f) => [f.id, ordersState(root, written[f.id])]),
          ...fields.filter((f) => f.window).map((f) => [f.id, windowState(f.window, root, written[f.id])]),
        ])
      : {}
    const isWritten = Boolean(root) && Object.values(chartTexts(fields, root)).some(Boolean)
    return { view, patient, fields: states, isWritten }
  }

  function write(box, text) {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), 'value').set.call(box, text)
    for (const type of ['input', 'keyup', 'change', 'blur']) {
      box.dispatchEvent(new Event(type, { bubbles: type !== 'blur' }))
    }
  }

  /** Escribe en un cuadro que busca mientras se teclea. */
  function type(box, text) {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), 'value').set.call(box, text)
    box.dispatchEvent(new Event('input', { bubbles: true }))
    for (const name of ['keydown', 'keypress', 'keyup'])
      box.dispatchEvent(new KeyboardEvent(name, { bubbles: true, key: 'a', keyCode: 65, which: 65 }))
    box.dispatchEvent(new Event('change', { bubbles: true }))
  }

  /** Único lugar donde se aprieta algo. */
  function press(button) {
    if (/terminar/i.test(`${button.textContent} ${button.title}`)) throw new Error('Terminar es del médico')
    button.click()
  }

  /** Philaxmed abre estas ventanas con la secuencia completa del ratón, no solo con el clic. */
  function pressWithMouse(button) {
    for (const type of ['mouseover', 'mousedown', 'mouseup'])
      button.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }))
    press(button)
  }

  /** Philaxmed sigue guardando un rato: si se abre otra ventana antes, lo nuevo se pierde o se duplica. */
  const SAVING = 2500
  let lastSave = -SAVING
  const saved = () => wait(Math.max(0, lastSave + SAVING - performance.now()))

  const windowButton = (name, root) => visible(WINDOWS[name].button, root)[0]
  const hasDocument = (pattern, root) =>
    [...root.querySelectorAll('*')].some((el) => pattern.test(ownText(el)) && isVisible(el))
  const shownText = (name, root) => fold(visible(WINDOWS[name].shown, root)[0]?.innerText ?? '')

  /** `ours`: ya lo escribió la extensión en esta consulta. */
  function windowState(name, root, ourText) {
    if (!windowButton(name, root)) return 'missing'
    const { document: pattern } = WINDOWS[name]
    if (pattern) return !hasDocument(pattern, root) ? 'empty' : ourText === undefined ? 'occupied' : 'ours'
    const isShown = (item) => WINDOWS[name].isShown(item, shownText(name, root))
    return ourText && splitSentences(ourText).some(isShown) ? 'ours' : 'empty'
  }

  async function writeIndications(items, popup) {
    const values = ['', '', '', '', '']
    for (const phrase of items.map(phraseFor)) {
      const at = boxFor(phrase)
      values[at] = [values[at], phrase].filter(Boolean).join('. ')
    }
    const boxes = await waitFor(() => {
      const all = visible('textarea.medicalIndicationGadget-textArea', popup)
      return all.length >= values.length && all
    })
    if (!boxes) return false
    values.forEach((value, index) => value && !boxes[index].value.trim() && write(boxes[index], value))
    return true
  }

  const DIAGNOSIS_ROW = '.diagnosisView-diagnosisPanel'
  const codeBox = (row) => row.querySelector('input.diagnosisView-codeInput')
  const nameBox = (row) => row.querySelector('textarea.diagnosisView-nameInput')

  /** @param {string[]} gone lo que la extensión escribió antes y ya no va */
  async function writeDiagnoses(wanted, popup, gone = []) {
    const isRow = (row, item) => {
      const codes = codesFor(item)
      const code = codeBox(row).value.trim()
      const name = fold(nameBox(row).value)
      return name === fold(item) || (codes.length && code ? codes.includes(code) : name.includes(fold(item)))
    }
    await waitFor(() => visible(DIAGNOSIS_ROW, popup).length)
    for (const row of visible(DIAGNOSIS_ROW, popup))
      if (nameBox(row).value.trim() && gone.some((item) => isRow(row, item))) {
        write(codeBox(row), '')
        write(nameBox(row), '')
      }
    const items = gone.length
      ? wanted.filter(
          (item) => !visible(DIAGNOSIS_ROW, popup).some((row) => nameBox(row).value && isRow(row, item)),
        )
      : wanted
    const freeRow = () =>
      visible(DIAGNOSIS_ROW, popup).find((row) => !codeBox(row).value.trim() && !nameBox(row).value.trim())
    if (!(await waitFor(freeRow))) return false
    const favorites = favoriteDiagnoses(popup)
    // Van al final: escribir en una fila la vuelve la activa, y la siguiente elección caería en ella.
    const details = []
    rows: for (const item of items) {
      const known = codesFor(item)
      const favorite = known.length ? null : favoriteDiagnosis(item, favorites)
      const codes = favorite ? [favorite] : known
      let isWritten = false
      for (const code of codes.length ? codes : [null]) {
        if (code && visible(DIAGNOSIS_ROW, popup).some((row) => codeBox(row).value.trim() === code)) {
          isWritten = true
          continue
        }
        const row = freeRow()
        if (!row) break rows // No quedan filas.
        const name = await pickDiagnosis(row, popup, item, code)
        if (!name) continue
        const full = isWritten ? name : withDetail(name, item)
        if (full !== name) details.push([row, full])
        isWritten = true
      }
      if (isWritten) continue
      const row = freeRow()
      if (!row) break
      write(nameBox(row), item)
    }
    for (const [row, text] of details) write(nameBox(row), text)
    return true
  }

  /** La lista "Favoritos" del médico, que es la que Philaxmed muestra al abrir la ventana. */
  const favoriteDiagnoses = (popup) =>
    [...popup.querySelectorAll('.diagnosisView-favoriteDiagnosesGrid .objectGrid-rows .simpleRowWidget')].map(
      (line) => {
        const [code = '', name = ''] = [...line.querySelectorAll('.cellWidget')].map((cell) =>
          clean(cell.textContent),
        )
        return { code, name }
      },
    )

  /**
   * Busca en la lista "Todos" y elige una fila, como lo haría el médico.
   * Lo GES y lo de notificación obligatoria trae trámites: eso lo elige el médico.
   * @returns {Promise<string | null>} el nombre que puso Philaxmed
   */
  async function pickDiagnosis(row, popup, item, code) {
    const query = code ?? searchFor(item)
    const all = popup.querySelector('.diagnosisSuggestionsRadioButton input')
    if (!query || !all) return null
    if (!all.checked) press(all)
    const box = code ? codeBox(row) : nameBox(row)
    const found = () =>
      visible('.diagnosisView-diagnosisSuggestionsGrid .objectGrid-rows .simpleRowWidget', popup).map(
        (line) => {
          const cells = [...line.querySelectorAll('.cellWidget')]
          const [id = '', name = '', ges = '', eno = ''] = cells.map((cell) => clean(cell.textContent))
          return { cell: cells[1], id, name, isFree: fold(ges) === 'no' && fold(eno) === 'no' }
        },
      )
    // La lista puede mostrar todavía la búsqueda anterior.
    const isCurrent = (line) =>
      code ? line.id.startsWith(code) : query.split(' ').every((word) => fold(line.name).includes(word))

    // Philaxmed llena la última fila que recibió el foco, y no se entera si ya lo tenía o si el foco
    // está en el panel lateral: se le avisa siempre.
    box.focus()
    box.dispatchEvent(new FocusEvent('focus'))
    type(box, query)
    const lines = await waitFor(() => {
      const now = found()
      return now.length > 0 && now.every(isCurrent) && now
    })
    const at = !lines
      ? -1
      : code
        ? lines.findIndex((line) => line.id === code)
        : sameDiagnosis(
            item,
            lines.map((line) => line.name),
          )
    const line = lines?.[at]
    if (line?.isFree) {
      pressWithMouse(line.cell)
      if (await waitFor(() => codeBox(row).value.trim() === line.id && nameBox(row).value.trim()))
        return clean(nameBox(row).value)
    }
    type(box, '')
    return null
  }

  async function fillWindow(name, text, root, ourText) {
    const { popup: selector, write: writeItems, isShown, document: pattern } = WINDOWS[name]
    const state = windowState(name, root, ourText)
    if (state === 'missing' || state === 'occupied') return state
    if (pattern && state === 'ours') return ourText === text ? 'filled' : 'occupied'
    const items = splitSentences(text)
    const shown = (item) => isShown(item, shownText(name, root))
    const missing = () => (pattern ? [] : items.filter((item) => !shown(item)))
    const before = pattern ? [] : splitSentences(ourText ?? '')
    const gone = before.filter((item) => !items.includes(item) && shown(item))
    if (!pattern && !missing().length && !gone.length) return 'filled'
    if (visible(GLASS).length || visible('.popupView').length) return 'busy'

    await saved()
    pressWithMouse(windowButton(name, root))
    const popup = await waitFor(() => visible(selector)[0])
    if (!popup) return 'changed'
    const written = await writeItems(pattern || gone.length ? items : missing(), popup, gone)
    if (written) await wait(1000)
    const back = visible('button').find((button) => fold(button.textContent || button.title) === BACK)
    if (back) pressWithMouse(back)
    await waitFor(() => !visible(selector).length)
    lastSave = performance.now()
    // "Sinusitis derecha" y "sinusitis izquierda" llevan el mismo código: ahí basta con que esté lo nuevo.
    const sameCode = (a, b) => codesFor(a).length > 0 && codesFor(a).join() === codesFor(b).join()
    const isGone = (item) => !shown(item) || items.some((other) => sameCode(item, other))
    const isSaved = () => (pattern ? hasDocument(pattern, root) : !missing().length && gone.every(isGone))
    return written && (await waitFor(isSaved)) ? 'filled' : 'changed'
  }

  const splitSentences = (text) =>
    text
      .split(/\n+|(?<=\p{L}{2}|\d)\.(?:\s+|$)/u)
      .map(clean)
      .filter(Boolean)

  // ---------- Órdenes de examen ----------

  /** Los códigos de laboratorio empiezan con 03 y los de imágenes con 04. */
  const ORDERS = [
    { prefix: '03', button: '.newConsultation-labExamsButton button', popup: '.labRequestView', row: 'lab' },
    {
      prefix: '04',
      button: '.newConsultation-imagingExamsButton button',
      popup: '.imagingRequestView',
      row: 'imaging',
    },
  ]
  /** Los exámenes que muestra la ficha: "UROCULTIVO (0306011)". */
  const shownExams = (root) =>
    bullets(visible('.newConsultation-examsInput', root)[0]).map((line) => {
      const [, code = ''] = line.match(/\((\d{7})\)/) ?? []
      return { code, name: sentenceCase(clean(line.replace(/\(\d{7}\)/, ''))) }
    })
  /** Como `examsIn`, y además reconoce los nombres que ya muestra la ficha. */
  const examsNamed = (text, shown) =>
    text
      .split(/\n+|\.(?:\s+|$)/)
      .filter((sentence) => fold(sentence))
      .flatMap((sentence) => {
        const { code } = shown.find(({ name }) => fold(name) === fold(sentence)) ?? {}
        return code
          ? [{ text: sentence, codes: [code], isNote: false }]
          : examsIn(sentence).map((exam) => ({
              ...exam,
              codes: exam.codes.length ? exam.codes : groupCodes(exam.text),
            }))
      })

  /** Las órdenes de laboratorio favoritas del médico, con sus códigos. Se leen una vez y no se guardan. */
  let favoriteOrders = null
  const patientSex = () => visible('.patientTopBar-gender')[0]?.title ?? ''
  const groupCodes = (text) =>
    favoriteOrders?.get(favoriteOrder(text, [...favoriteOrders.keys()], patientSex())) ?? []

  /** Solo mira: abrir la ventana y volver no deja nada en la ficha. */
  async function readFavoriteOrders(root) {
    if (visible(GLASS).length || visible('.popupView').length) return
    await saved()
    if (visible(GLASS).length || visible('.popupView').length) return
    pressWithMouse(orderButton(ORDERS[0], root))
    const popup = await waitFor(() => visible(ORDERS[0].popup)[0])
    if (!popup) return
    const tab = await waitFor(() =>
      visible('.topTabPanel-tabBarItem', popup).find((el) => fold(el.textContent) === 'ordenes favoritas'),
    )
    if (tab) {
      pressWithMouse(tab)
      const lines = () =>
        visible('.favoriteExamRequestPanel-templatesGrid .objectGrid-rows .simpleRowWidget', popup)
      await waitFor(() => lines().length)
      const found = new Map()
      for (const line of lines()) {
        const cell = line.querySelector('.cellWidget')
        const name = clean(cell.textContent)
        const title = () =>
          clean(visible('.favoriteExamRequestPanel-templateTitle', popup)[0]?.textContent ?? '')
        pressWithMouse(cell)
        if (!(await waitFor(() => title() === name))) continue
        await wait(200)
        const codes = [...popup.querySelectorAll('.favoriteExamRequestPanel-itemsPanel .labEntryWidget')].map(
          (row) => row.querySelector('.labEntryWidget-codeInput')?.value.trim(),
        )
        // Con un examen sin código la orden quedaría a medias.
        if (codes.length && codes.every(Boolean)) found.set(name, codes)
      }
      favoriteOrders = found
    }
    const back = visible('button.popupView-minimizeButton', popup)[0]
    if (back) pressWithMouse(back)
    await waitFor(() => !visible(ORDERS[0].popup).length)
    lastSave = performance.now()
  }
  const orderButton = ({ button }, root) => visible(button, root)[0]
  const orderedCodes = (root) =>
    [...(visible('.newConsultation-examsInput', root)[0]?.innerText ?? '').matchAll(/\((\d{7})\)/g)].map(
      ([, code]) => code,
    )

  function ordersState(root, ourText) {
    if (!ORDERS.every((order) => orderButton(order, root))) return 'missing'
    const ordered = orderedCodes(root)
    const ours = ourText ? examsNamed(ourText, shownExams(root)).flatMap(({ codes }) => codes) : []
    return ours.some((code) => ordered.includes(code)) ? 'ours' : 'empty'
  }

  /**
   * Deja en las órdenes los exámenes de `text` que tienen código. Volver las guarda; imprimirlas es del médico.
   * @param {string} ourText lo que decía el campo: si el médico pidió editar la consulta, incluye lo que ya estaba
   * @param {string[]} added los códigos que agregó la extensión o los nombres que el médico confirmó borrar, y
   *   "03:…" o "04:…" con lo que puso en Observaciones
   * @returns {Promise<{ result: string, added: string[] }>}
   */
  async function syncOrders(text, ourText = '', added = [], root, expectedPatient) {
    const shown = shownExams(root)
    const needsFavorites = ({ text: exam, codes }) => !codes.length && isExamGroup(exam)
    if (!favoriteOrders && examsNamed(text, shown).some(needsFavorites)) {
      await readFavoriteOrders(root)
      if (patientName() !== expectedPatient || !root.isConnected) return { result: 'changed', added }
    }
    const exams = examsNamed(text, shown)
    // A lo que ya estaba cuando el médico pidió editar se le puede sumar, pero no se borra.
    const known = shown
      .filter(
        ({ code, name }) =>
          code && ourText.split(/\n+|\.(?:\s+|$)/).some((said) => fold(said) === fold(name)),
      )
      .map(({ code }) => code)
    const codeOf = (item) => shown.find(({ code, name }) => code && fold(name) === fold(item))?.code ?? item
    let mine = added.map(codeOf).filter((item) => item.includes(':') || orderedCodes(root).includes(item))
    const problems = []
    for (const order of ORDERS) {
      const isKind = (code) => code.startsWith(order.prefix)
      const wanted = [...new Set(exams.flatMap(({ codes }) => codes).filter(isKind))]
      const note = exams
        .filter(({ codes, isNote }) => isNote && codes.some(isKind))
        .map((exam) => exam.text)
        .join('. ')
      const noteTag = `${order.prefix}:`
      const oldNote = mine.find((item) => item.startsWith(noteTag))?.slice(noteTag.length) ?? ''
      const ordered = orderedCodes(root).filter(isKind)
      const missing = wanted.filter((code) => !ordered.includes(code))
      const gone = ordered.filter((code) => mine.includes(code) && !wanted.includes(code))
      const isForeign = ordered.some((code) => !mine.includes(code) && !known.includes(code))
      // Lo que ya pidió el médico se deja como está.
      if (!missing.length && !gone.length && (note === oldNote || isForeign)) continue
      if (isForeign && missing.length) {
        problems.push('occupied')
        continue
      }
      if (patientName() !== expectedPatient || !root.isConnected) {
        problems.push('changed')
        break
      }
      const result = await writeOrder(
        order,
        { missing, gone, note, oldNote, mine: [...mine, ...known] },
        root,
      )
      if (result !== 'filled') problems.push(result)
      const now = orderedCodes(root)
      mine = [...mine, ...missing].filter((item) => (isKind(item) ? now.includes(item) : true))
      if (result === 'filled')
        mine = [...mine.filter((item) => !item.startsWith(noteTag)), ...(note ? [noteTag + note] : [])]
    }
    const withCode = exams.filter(({ codes }) => codes.length).length
    const covered = withCode === exams.length ? 'filled' : withCode ? 'partial' : 'byHand'
    return { result: problems[0] ?? covered, added: mine }
  }

  async function writeOrder(order, { missing, gone, note, oldNote, mine }, root) {
    const button = orderButton(order, root)
    if (!button) return 'missing'
    if (visible(GLASS).length || visible('.popupView').length) return 'busy'
    await saved()
    if (visible(GLASS).length || visible('.popupView').length) return 'busy'
    pressWithMouse(button)
    const popup = await waitFor(() => visible(order.popup)[0])
    if (!popup) return 'changed'

    const rows = () => visible(`.${order.row}EntryWidget`, popup)
    const boxOf = (row, name) => row.querySelector(`input.${order.row}EntryWidget-${name}Input`)
    const codeOf = (row) => boxOf(row, 'code').value.trim()
    const isFree = (row) => !codeOf(row) && !boxOf(row, 'name').value.trim()
    const notes = () => visible('.examsRequestGadget-observationsTextArea', popup)[0]
    await waitFor(() => rows().length && notes())
    // Un examen sin código, o una nota del médico, no se ve desde afuera.
    const isOurs = rows().every((row) => isFree(row) || mine.includes(codeOf(row)))
    const isNoteOurs = note === oldNote || ['', oldNote].includes(notes()?.value.trim())
    let result = isOurs && isNoteOurs ? 'filled' : 'occupied'
    if (result === 'filled') {
      for (const code of gone) {
        const row = rows().find((item) => codeOf(item) === code)
        const remove = row?.querySelector(`.${order.row}EntryWidget-deleteButton button`)
        if (remove) pressWithMouse(remove)
        await waitFor(() => !rows().some((item) => codeOf(item) === code))
      }
      for (const code of missing) {
        const row = await waitFor(() => rows().find(isFree))
        if (!row || !(await pickExam(boxOf(row, 'code'), boxOf(row, 'name'), popup, code))) result = 'changed'
      }
      if (note !== oldNote) write(notes(), note)
      await wait(500)
    }
    const back = visible('button.popupView-minimizeButton', popup)[0]
    if (back) pressWithMouse(back)
    await waitFor(() => !visible(order.popup).length)
    lastSave = performance.now()
    if (result !== 'filled') return result
    const isSaved = () => {
      const now = orderedCodes(root)
      return missing.every((code) => now.includes(code)) && !gone.some((code) => now.includes(code))
    }
    return (await waitFor(isSaved)) ? 'filled' : 'changed'
  }

  /** Busca el código en la lista de Philaxmed y elige esa fila. Si no está, deja el cuadro vacío. */
  async function pickExam(codeInput, nameInput, popup, code) {
    codeInput.focus()
    codeInput.dispatchEvent(new FocusEvent('focus'))
    type(codeInput, code)
    const grid = '[class*="ExamsGrid"]:not([class*="favorites"]) .objectGrid-rows .simpleRowWidget'
    const cells = await waitFor(() =>
      visible(grid, popup)
        .map((line) => [...line.querySelectorAll('.cellWidget')])
        .find(([id]) => id && clean(id.textContent) === code),
    )
    if (cells) {
      pressWithMouse(cells.at(-1))
      if (await waitFor(() => codeInput.value.trim() === code && nameInput.value.trim())) return true
    }
    type(codeInput, '')
    return false
  }

  // ---------- Receta ----------

  const RECIPE_BUTTON = '.newConsultation-pharmacyButton button'
  const RECIPE = '.prescriptionView'
  const MEDICINES = '.medicinesListsGadget-favoriteMedicinesGrid'
  const recipeKey = ({ name, text }) => `${fold(name)}|${fold(text)}`

  /** Los remedios que muestra la ficha: el nombre y, debajo, "Dosis: …" e "Indicaciones: …". */
  const shownMedicines = (root) =>
    (visible('.newConsultation-indicationsAndPharmacyInput', root)[0]?.innerText ?? '')
      .split('•')
      .slice(1)
      .map((block) => block.trim().split('\n'))
      .filter(([name]) => !/^(indicaciones|licencia)\b/i.test(name))
      .map(([name, ...lines]) => ({
        name,
        text: lines
          .filter((line) => /^\s*(dosis|indicaciones):/i.test(line))
          .map((line) => line.replace(/^\s*(dosis|indicaciones):/i, ''))
          .join(' '),
      }))

  /** Los favoritos del médico. Se leen una vez de su ventana y no se guardan. */
  let favoriteMedicines = null
  const medicineLines = (popup) =>
    visible(`${MEDICINES} .objectGrid-rows .simpleRowWidget`, popup).map((line) => {
      const [name, text] = [...line.querySelectorAll('.cellWidget')]
      return { cell: name, name: clean(name?.textContent ?? ''), text: clean(text?.textContent ?? '') }
    })

  /** Pasa por las páginas de favoritos desde la primera, hasta que `visit` devuelva algo. */
  async function throughMedicines(popup, visit) {
    const pager = () => visible(`${MEDICINES} .pagingWidget`, popup)[0]
    const where = () => (pager()?.innerText.match(/(\d+) de (\d+)/) ?? [0, 1, 1]).slice(1).map(Number)
    const turn = async (side) => {
      const [before] = where()
      const button = pager()?.querySelector(`.pagingWidget-pagingButton${side} button`)
      if (!button) return false
      pressWithMouse(button)
      const isTurned = await waitFor(() => where()[0] !== before)
      await wait(300) // El número puede cambiar antes que las filas.
      return Boolean(isTurned)
    }
    while (where()[0] > 1) if (!(await turn('Prev'))) return null
    for (;;) {
      const found = visit(medicineLines(popup))
      if (found) return found
      const [at, last] = where()
      if (at >= last || !(await turn('Next'))) return null
    }
  }

  /**
   * Deja en la receta los remedios de `text` que son favoritos del médico, con la dosis que él guardó.
   * Volver la guarda; imprimirla es suyo. Una receta que ya tiene algo de él no se toca.
   * @param {string} ourText lo que ya decía el campo: eso no se vuelve a recetar
   * @param {string[]} added "mine:…" lo que recetó la extensión, "retry:…" lo que no alcanzó a quedar y
   *   "hand:…" lo que tiene que recetar el médico
   * @returns {Promise<{ state: string | null, added: string[] }>}
   */
  async function syncRecipe(text, ourText = '', added = [], root, expectedPatient) {
    const button = visible(RECIPE_BUTTON, root)[0]
    if (!button) return { state: null, added }
    const split = (value) => splitSentences(value).filter((item) => fold(item))
    const old = new Set(split(ourText).map(fold))
    const tagged = (tag) => added.filter((item) => item.startsWith(tag)).map((item) => item.slice(tag.length))
    const [mine, retry, hand] = ['mine:', 'retry:', 'hand:'].map(tagged)
    const isNew = (item) => !old.has(fold(item)) || retry.includes(fold(item))
    const items = split(text)
    if (!items.some(isNew) && !mine.length)
      return finish(
        [],
        hand.filter((item) => items.some((now) => fold(now) === item)),
        [],
      )

    let popup = null
    const open = async () => {
      if (popup) return true
      if (visible(GLASS).length || visible('.popupView').length) return false
      await saved()
      if (visible(GLASS).length || visible('.popupView').length) return false
      if (patientName() !== expectedPatient || !root.isConnected) return false
      pressWithMouse(button)
      popup = await waitFor(() => visible(RECIPE)[0])
      const radio = popup?.querySelector('.medicinesListsGadget-favoriteMedicinesRadioButton input')
      if (!radio) return false
      if (!radio.checked) press(radio)
      await waitFor(() => medicineLines(popup).length)
      return true
    }
    const close = async () => {
      if (!popup) return
      await wait(500)
      const back = visible('button.popupView-minimizeButton', popup)[0]
      if (back) pressWithMouse(back)
      await waitFor(() => !visible(RECIPE).length)
      lastSave = performance.now()
    }
    const failed = () => finish(mine, hand, items.filter(isNew).map(fold), 'changed')

    if (!favoriteMedicines) {
      if (!(await open())) {
        await close()
        return failed()
      }
      const all = []
      await throughMedicines(popup, (lines) => {
        all.push(...lines.map(({ name, text: dose }) => ({ name, text: dose })))
        return null
      })
      favoriteMedicines = all.filter(({ name, text: dose }) => name && dose)
    }
    // Quien no usa favoritos hace sus recetas como siempre, sin avisos.
    if (!favoriteMedicines.length) {
      await close()
      return { state: null, added }
    }

    const matches = items.map((item) => ({ item, favorite: favoriteMedicine(item, favoriteMedicines) }))
    const wanted = matches.filter(
      ({ item, favorite }) => favorite && (isNew(item) || mine.includes(recipeKey(favorite))),
    )
    const byHand = matches
      .filter(
        ({ item, favorite }) => !favorite && (isNew(item) ? hasDosage(item) : hand.includes(fold(item))),
      )
      .map(({ item }) => fold(item))
    const keys = [...new Set(wanted.map(({ favorite }) => recipeKey(favorite)))]
    const shown = shownMedicines(root).map(recipeKey)
    const missing = keys.filter((key) => !shown.includes(key))
    const gone = mine.filter((key) => !keys.includes(key) && shown.includes(key))
    if (!missing.length && !gone.length) {
      await close()
      return finish(keys, byHand, [])
    }
    const pending = wanted.map(({ item }) => fold(item))
    if (shown.some((key) => !mine.includes(key))) {
      await close()
      return finish(
        mine.filter((key) => shown.includes(key)),
        [...byHand, ...pending],
        [],
        'occupied',
      )
    }
    if (!(await open())) {
      await close()
      return failed()
    }

    const rows = () =>
      visible('.medicineEntryWidget', popup).map((row) => {
        const [name, dose, how] = ['name', 'dose', 'indications'].map(
          (part) => row.querySelector(`.medicineEntryWidget-${part}Input`)?.value ?? '',
        )
        return {
          row,
          isFree: !`${name}${dose}${how}`.trim(),
          key: recipeKey({ name, text: `${dose} ${how}` }),
        }
      })
    await waitFor(() => rows().length)
    const isOurs =
      rows().every(({ isFree, key }) => isFree || mine.includes(key)) &&
      !visible('.prescriptionGadget-observationsTextArea', popup)[0]?.value.trim() &&
      visible('.bottomTabPanel-tabBarItem', popup).length <= 1
    if (!isOurs) {
      await close()
      return finish(
        mine.filter((key) => shown.includes(key)),
        [...byHand, ...pending],
        [],
        'occupied',
      )
    }
    for (const key of gone) {
      const remove = rows()
        .find((row) => row.key === key)
        ?.row.querySelector('.medicineEntryWidget-deleteButton button')
      if (remove) pressWithMouse(remove)
      await waitFor(() => !rows().some((row) => row.key === key))
    }
    for (const key of missing) {
      await throughMedicines(popup, (lines) => {
        const line = lines.find((item) => recipeKey(item) === key)
        if (line) pressWithMouse(line.cell)
        return line
      })
      await waitFor(() => rows().some((row) => row.key === key))
    }
    await close()
    const now = () => shownMedicines(root).map(recipeKey)
    await waitFor(() => keys.every((key) => now().includes(key)) && !gone.some((key) => now().includes(key)))
    const left = now()
    const lost = wanted.filter(({ favorite }) => !left.includes(recipeKey(favorite)))
    return finish(
      [...keys, ...gone].filter((key) => left.includes(key)),
      byHand,
      lost.map(({ item }) => fold(item)),
      lost.length || gone.some((key) => left.includes(key)) ? 'changed' : undefined,
    )

    function finish(ours, hands, again, problem) {
      const state =
        problem ??
        (again.length
          ? 'changed'
          : hands.length
            ? ours.length
              ? 'partial'
              : 'byHand'
            : ours.length
              ? 'filled'
              : null)
      return {
        state,
        added: [
          ...ours.map((key) => `mine:${key}`),
          ...again.map((item) => `retry:${item}`),
          ...hands.map((item) => `hand:${item}`),
        ],
      }
    }
  }

  function closePopup(popup, save) {
    const button =
      save && visible(save).find((el) => popup.contains(el) || el.closest('.popupView')?.contains(popup))
    if (button) return press(button)
    for (const type of ['mousedown', 'mouseup', 'click'])
      visible(GLASS)
        .at(-1)
        ?.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }))
  }

  const listItems = (list) =>
    [
      ...(listWidget(list)?.querySelectorAll(
        '.objectDivWidget-divsContainer > .objectDiv .objectDiv-label',
      ) ?? []),
    ].map((el) => fold(el.textContent.replace(/^[\s•]+/, '')))

  /** "Papá: cáncer de laringe" → ["Padre", "Cáncer de laringe"]. Sin familiar claro, null. */
  function splitRelative(text) {
    const words = clean(text).replace(/^(su|mi|el|la)\s+/i, '')
    const [name, pattern] = RELATIVES.find(([, test]) => test.test(fold(words))) ?? []
    if (!name) return null
    const rest = words
      .slice(fold(words).match(pattern)[0].length)
      .replace(
        /^\s*(patern[oa]|matern[oa])?\s*[:,]?\s*((es|con|tiene|tuvo|de|murió de|falleció de)\s+)*/i,
        '',
      )
    return rest ? [name, rest[0].toUpperCase() + rest.slice(1)] : null
  }

  /** Si la ventana no se cerró, Philaxmed rechazó la fila con un aviso: se acepta y se descarta. */
  async function discard(selector) {
    const button = (name, scope) =>
      visible('button', scope).find((el) => fold(el.textContent || el.title).startsWith(name))
    for (const [name, scope] of [
      ['aceptar', '.philaxmedDialog'],
      ['descartar', selector],
      ['aceptar', '.philaxmedDialog'],
    ]) {
      const root = visible(scope)[0]
      const target = root && button(name, root)
      if (target) press(target)
      await wait(300)
    }
  }

  /** Palabras enteras: "vitamina de 500" no contiene "vitamina D". */
  const hasWords = (item, wanted) => {
    const at = item.indexOf(wanted)
    return at >= 0 && !/[\p{L}\d]/u.test(item[at + wanted.length] ?? '')
  }

  /** "Losartán" y "losartán de 50" son el mismo remedio; "vitamina" y "vitamina D", no. */
  const isSameDrug = (name, wanted) =>
    name !== '' &&
    wanted.startsWith(`${name} `) &&
    /^((de )?\d|(en|cada|una?|dos|tres|media|tod[oa]s?)\b)/.test(wanted.slice(name.length + 1))

  const valuesOf = (list, text) => (LISTS[list].withRelative ? splitRelative(text) : [clean(text)])
  /** "Penicilina, ronchas" ya está si la lista dice "Penicilina", y "Hipertensión" si dice "Hipertensión arterial". */
  function isSameItem(list, item, wanted) {
    const { nameOf } = LISTS[list]
    return (
      hasWords(item, wanted) ||
      item === wanted.split(/[,(]/)[0].trim() ||
      Boolean(nameOf && isSameDrug(nameOf(item), wanted))
    )
  }

  /**
   * Borra de una lista un dato que agregó la extensión. Ante la duda de cuál es, no borra ninguno.
   * @returns {Promise<boolean>} si ya no está
   */
  async function removeItem(list, text) {
    const wanted = fold(valuesOf(list, text)?.join(': ') ?? '')
    const rows = () => [
      ...(listWidget(list)?.querySelectorAll('.objectDivWidget-divsContainer > .objectDiv') ?? []),
    ]
    const label = (row) =>
      fold((row.querySelector('.objectDiv-label')?.textContent ?? '').replace(/^[\s•]+/, ''))
    // Philaxmed separa el nombre y la dosis con dos puntos.
    const plain = (value) =>
      value
        .replace(/[:,]/g, '')
        .replace(/ de (?=\d)/g, ' ')
        .replace(/\s+/g, ' ')
        .replace(/[ .]+$/, '')
    const find = () => wanted && rows().filter((row) => plain(label(row)) === plain(wanted))
    const found = find()
    if (!found?.length) return !rows().some((row) => isSameItem(list, label(row), wanted))
    const button = found[0].querySelector('.objectDiv-deleteButton')
    if (found.length > 1 || !button || visible(GLASS).length) return false
    await saved()
    if (!button.isConnected || visible(GLASS).length) return false
    press(button)
    const dialog = await waitFor(() => visible('.philaxmedDialog')[0])
    const yes =
      dialog && visible('button', dialog).find((el) => /^s[ií]$/.test(fold(el.textContent || el.title)))
    if (yes) press(yes)
    const isGone = await waitFor(() => !find().length && !visible('.philaxmedDialog').length)
    lastSave = performance.now()
    return Boolean(isGone)
  }

  /**
   * Agrega un ítem a una lista permanente y confirma que apareció.
   * @returns {Promise<string>} `added` si lo agregó, `filled` si ya estaba, o por qué no se pudo
   */
  async function addItem(list, text) {
    const { popup: selector, input, save } = LISTS[list]
    const values = valuesOf(list, text)
    if (!values) return 'manual'
    const wanted = fold(values.join(': '))
    const isThere = () => listItems(list).some((item) => isSameItem(list, item, wanted))
    if (isThere()) return 'filled'
    const button = addButton(list)
    if (!button) return 'missing'
    if (visible(GLASS).length) return 'busy' // Hay otra ventana abierta: puede ser del médico.

    await saved()
    if (visible(GLASS).length) return 'busy'
    press(button)
    const popup = await waitFor(() => visible(selector)[0])
    if (!popup) return 'changed'
    const boxes = await waitFor(() => {
      const all = visible(input, popup)
      const row = all.findIndex(
        (_, index) => index % values.length === 0 && values.every((__, i) => all[index + i]?.value === ''),
      )
      return row >= 0 && all.slice(row, row + values.length)
    })
    if (boxes) {
      boxes.forEach((box, index) => write(box, values[index]))
      await wait(1000) // Philaxmed procesa lo escrito con retraso.
    }
    closePopup(popup, save)
    if (!(await waitFor(() => !visible(selector).length))) await discard(selector)
    const added = await waitFor(isThere)
    lastSave = performance.now()
    return added ? 'added' : 'changed'
  }

  const linesOf = (text = '') => text.split('\n').map(clean).filter(Boolean)

  /**
   * Deja la lista como dice `text`. Solo borra lo que agregó la extensión (`added`): lo demás ya estaba en la
   * ficha del paciente, y eso lo decide el médico.
   * @returns {Promise<{ result: string, added: string[] }>}
   */
  async function syncList(list, text, ourText, added = [], expectedPatient) {
    const wanted = linesOf(text)
    const mine = new Set(added)
    let isStale = false
    // También lo que una vuelta anterior no alcanzó a borrar.
    const before = new Set([...linesOf(ourText), ...mine])
    for (const item of [...before].filter((line) => !wanted.includes(line))) {
      if (patientName() !== expectedPatient) return { result: 'changed', added: [...mine] }
      if (mine.has(item) && (await removeItem(list, item))) mine.delete(item)
      else if (
        listItems(list).some((other) =>
          isSameItem(list, other, fold(valuesOf(list, item)?.join(': ') ?? item)),
        )
      )
        isStale = true
    }
    const outcomes = []
    for (const item of wanted) {
      if (patientName() !== expectedPatient) return { result: 'changed', added: [...mine] }
      const outcome = await addItem(list, item)
      if (outcome === 'added') mine.add(item)
      outcomes.push(outcome === 'added' ? 'filled' : outcome)
    }
    const failed = outcomes.find((outcome) => outcome !== 'filled')
    return { result: failed ?? (isStale ? 'stale' : 'filled'), added: [...mine] }
  }

  /**
   * Escribe los textos en los campos vacíos o propios y relee cada uno para confirmar.
   * Un texto vacío borra lo que la extensión había escrito.
   * @param {Record<string, string[]>} added por lista, lo que agregó la extensión en esta consulta
   * @returns {Promise<{ error?: 'view' | 'patient', results: Record<string, string>, added: Record<string, string[]> }>}
   */
  async function fill(fields, texts, written, expectedPatient, added = {}) {
    const { view, patient, root } = readView()
    if (view !== 'new') return { error: 'view', results: {}, added }
    if (patient !== expectedPatient) return { error: 'patient', results: {}, added }

    const fieldOf = Object.fromEntries(fields.map((field) => [field.id, field]))
    const boxes = findBoxes(root, withBox(fields), written)
    const results = {}
    const mine = { ...added }
    for (const [id, text] of Object.entries(texts)) {
      if (!fieldOf[id].labels) continue
      const { box, state } = boxes.get(id)
      if (state !== 'empty' && state !== 'ours') results[id] = state
      else if (box.maxLength > 0 && text.length > box.maxLength) results[id] = 'too-long'
      else {
        write(box, text)
        results[id] = 'filled'
      }
    }

    // La página puede reaccionar y cambiar lo escrito: se espera un momento y se vuelve a leer.
    await wait(300)
    for (const id of Object.keys(results).filter((key) => results[key] === 'filled')) {
      const { box } = boxes.get(id)
      if (!box.isConnected || !sameText(box.value, texts[id])) results[id] = 'changed'
    }
    // Lo que abre ventanas va al final, de a una. Si el médico cambia de paciente, no se sigue.
    for (const [id, text] of Object.entries(texts)) {
      const { list, orders, window: name } = fieldOf[id]
      if (!list && !name && !orders) continue
      if (patientName() !== expectedPatient || !root.isConnected) results[id] = 'changed'
      else if (list) {
        const { result, added: now } = await syncList(list, text, written[id], added[id], expectedPatient)
        results[id] = result
        mine[id] = now
      } else if (orders) {
        const { result, added: now } = await syncOrders(text, written[id], added[id], root, expectedPatient)
        results[id] = result
        mine[id] = now
      } else results[id] = await fillWindow(name, text, root, written[id])
    }
    let recipe
    for (const { id } of fields.filter((field) => field.recipe)) {
      if (results[id] !== 'filled' || patientName() !== expectedPatient || !root.isConnected) continue
      const { state, added: now } = await syncRecipe(texts[id], written[id], added[id], root, expectedPatient)
      recipe = state
      mine[id] = now
    }
    return { results, added: mine, recipe }
  }

  const capital = (text) => text[0].toUpperCase() + text.slice(1)
  /** Los catálogos de Philaxmed vienen en mayúsculas. */
  const sentenceCase = (text) => (text && !/\p{Ll}/u.test(text) ? capital(text.toLowerCase()) : text)
  /** Las líneas con viñeta de un cuadro que Philaxmed llena desde una ventana. */
  const bullets = (el) =>
    (el?.innerText ?? '')
      .split('•')
      .slice(1)
      .map((line) => clean(line.trim().split('\n')[0]))
      .filter(Boolean)

  const INDICATION_LABEL =
    /^(indicaciones generales|reposo|ejercicios?|r[eé]gimen|pr[oó]ximo control)\s*:\s*/i
  /** "Indicaciones Nº 1:" y debajo, una línea por cuadro. Al lado puede haber recetas y licencias. */
  function shownIndications(root) {
    const shown = visible('.newConsultation-indicationsAndPharmacyInput', root)[0]?.innerText ?? ''
    return shown
      .split('•')
      .filter((block) => /^\s*indicaciones n[º°o]/i.test(block))
      .flatMap((block) => block.trim().split('\n').slice(1))
      .filter((line) => INDICATION_LABEL.test(line.trim()))
      .map((line) => clean(line.trim().replace(INDICATION_LABEL, '')))
      .filter(Boolean)
  }

  /** Todo lo que ya dice la consulta, lo haya escrito quien lo haya escrito, en los mismos campos del panel. */
  function chartTexts(fields, root) {
    const texts = {}
    for (const [id, { box }] of findBoxes(root, withBox(fields), {}))
      if (box)
        texts[id] = box.value.trim() || (box.closest('.expandableTextArea-textArea')?.innerText ?? '').trim()
    for (const { id, list, window: name, orders } of fields) {
      if (list)
        texts[id] = [
          ...(listWidget(list)?.querySelectorAll(
            '.objectDivWidget-divsContainer > .objectDiv .objectDiv-label',
          ) ?? []),
        ]
          // Un remedio sin dosis se muestra como "LOSARTÁN: .".
          .map((el) => clean(el.textContent.replace(/^[\s•]+/, '')).replace(/[\s:.]+$/, ''))
          .filter(Boolean)
          .join('\n')
      if (orders)
        texts[id] = shownExams(root)
          .map(({ name: exam }) => exam)
          .join('\n')
      if (name === 'indications')
        texts[id] = shownIndications(root)
          .map((line) => line.replace(/\.?$/, '.'))
          .join(' ')
      if (name === 'diagnosis')
        texts[id] = bullets(visible(WINDOWS.diagnosis.shown, root)[0])
          .map((line) => sentenceCase(line.replace(/^[A-Z]?\d[A-Z\d]* - /i, '')))
          .join('\n')
    }
    return texts
  }

  /** @returns {Record<string, string> | null} lo que dice la consulta, o null si ya no es la de ese paciente */
  function readChart(fields, expectedPatient) {
    const { view, patient, root } = readView()
    return view === 'new' && patient === expectedPatient ? chartTexts(fields, root) : null
  }

  /** Lo que dicen ahora los cuadros de texto que se pueden escribir: el médico pudo cambiarlos en la ficha. */
  function readTexts(fields, expectedPatient) {
    const { view, patient, root } = readView()
    if (view !== 'new' || patient !== expectedPatient) return {}
    return Object.fromEntries(
      [...findBoxes(root, withBox(fields), {})].flatMap(([id, { box }]) => (box ? [[id, box.value]] : [])),
    )
  }

  /** Lo que la extensión puso en las listas y el médico ya borró de ahí. */
  function readErased(fields, written, expectedPatient) {
    const { view, patient } = readView()
    if (view !== 'new' || patient !== expectedPatient) return {}
    const isThere = (list, line) =>
      listItems(list).some((item) => isSameItem(list, item, fold(valuesOf(list, line)?.join(': ') ?? line)))
    return Object.fromEntries(
      fields
        .filter(({ id, list }) => list && written[id])
        .map(({ id, list }) => [id, linesOf(written[id]).filter((line) => !isThere(list, line))]),
    )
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

  globalThis.fichaVoz = { version, read, readTexts, readErased, readChart, fill, diagnose }
})()
