const views = { past: '.lastConsultation', new: '.newConsultation' }
const show = (view) => {
  for (const [name, selector] of Object.entries(views))
    document.querySelector(selector).classList.toggle('is-hidden', name !== view)
}
// Listas permanentes: el "+" abre una ventana con lo ya guardado y una fila vacía.
const lists = {
  allergies: { title: 'Alergias', popup: 'allergiesPopup', input: 'allergyInput-nameInput' },
  seriousDiseases: { title: 'Antecedentes Mórbidos', popup: 'seriousDiseasesView', save: true },
  familiarDiseases: { title: 'Antecedentes Familiares', popup: 'familyDiseasesPopup', boxes: 2 },
  medicineConsumption: {
    title: 'Consumo de medicamentos',
    popup: 'medicinesConsumptionPopup',
    dose: true,
  },
}
const make = (tag, className, text = '') =>
  Object.assign(document.createElement(tag), { className, textContent: text })
const saved = Object.fromEntries(Object.keys(lists).map((key) => [key, []]))

function drawList(key) {
  const items = saved[key].map((item) => {
    const row = make('div', 'objectDiv')
    const erase = make('button', 'objectDiv-deleteButton', 'x')
    erase.addEventListener('click', () => confirmErase(key, item))
    row.append(make('div', 'gwt-Label objectDiv-label', `• ${item}`), erase)
    return row
  })
  document
    .querySelector(`.permanentInformationWidget-${key}Widget .objectDivWidget-divsContainer`)
    .replaceChildren(...items)
}

function confirmErase(key, item) {
  const dialog = make('div', 'popup philaxmedDialog', '¿Está seguro?')
  const yes = make('button', '', 'Si')
  yes.addEventListener('click', () => {
    saved[key] = saved[key].filter((other) => other !== item)
    savedAt = performance.now()
    dialog.remove()
    drawList(key)
  })
  dialog.append(yes)
  document.body.append(dialog)
}

// Como Philaxmed: si se abre otra ventana mientras guarda la anterior, lo nuevo se pierde.
let savedAt = -Infinity
function openList(key) {
  const isSaving = performance.now() - savedAt < 2000
  const { popup: name, input = '', save, boxes = 1, dose } = lists[key]
  const glass = make('div', 'gwt-PopupPanelGlass-transparent')
  const popup = make('div', `popup popupView ${name}`)
  const rows = [...saved[key], ''].map((item) => {
    const values = boxes === 2 ? [item.split(': ')[0], item.split(': ')[1] ?? ''] : [item]
    return values.map((value) =>
      Object.assign(make('input', `gwt-TextBox ${input}`), {
        value,
        placeholder: dose ? 'Medicamento' : '',
      }),
    )
  })
  // El cuadro de dosis queda vacío al lado de cada remedio.
  const withDose = (row) => [...row, Object.assign(make('input', 'gwt-TextBox'), { placeholder: 'Dosis' })]
  popup.append(...rows.flatMap((row) => (dose ? withDose(row) : row)))
  const close = () => {
    if (isSaving) rows.pop()
    savedAt = performance.now()
    saved[key] = rows
      .map((row) =>
        row
          .map(({ value }) => value)
          .filter(Boolean)
          .join(': '),
      )
      .filter(Boolean)
    glass.remove()
    popup.remove()
    drawList(key)
  }
  if (save)
    popup.append(Object.assign(make('button', '', 'Guardar'), { title: 'Guardar y salir', onclick: close }))
  else glass.addEventListener('mouseup', close)
  document.body.append(glass, popup)
}

for (const [key, { title }] of Object.entries(lists)) {
  const widget = make('div', `objectDivWidget permanentInformationWidget-${key}Widget`)
  const add = make('button', 'objectDivWidget-addButton', '+')
  add.addEventListener('click', () => openList(key))
  widget.append(
    make('span', 'objectDivWidget-title', title),
    add,
    make('div', 'objectDivWidget-divsContainer'),
  )
  document.querySelector('#lists').append(widget)
}

// La lista "Todos": se busca tecleando el código o palabras del nombre, y elegir llena la fila activa.
const DIAGNOSES = [
  ['J019', 'SINUSITIS AGUDA, NO ESPECIFICADA', 'No'],
  ['J329', 'SINUSITIS CRONICA, NO ESPECIFICADA', 'No'],
  ['N40', 'HIPERPLASIA DE LA PROSTATA', 'No'],
  ['35', 'TRATAMIENTO DE LA HIPERPLASIA BENIGNA DE LA PRÓSTATA EN PERSONAS SINTOMÁTICAS', 'Sí'],
  ['N201', 'CALCULO DEL URETER', 'No'],
  ['H921', 'OTORREA', 'No'],
  ['Q181', 'FISTULA Y QUISTE PREAURICULAR', 'No'],
]
let activeRow
function diagnosisRow(_tag, _className, saved = '') {
  const row = make('div', 'diagnosisView-diagnosisPanel')
  const code = make('input', 'diagnosisView-codeInput')
  const name = make('textarea', 'diagnosisView-nameInput')
  const [, id = '', title = saved] = saved.match(/^([A-Z]?\d+) - (.+)$/) ?? []
  code.value = id
  name.value = title
  row.append(code, name)
  row.addEventListener('focus', () => (activeRow = row), true)
  const search = (event, matches) => {
    const query = event.target.value.toLowerCase()
    const found = query ? DIAGNOSES.filter((item) => matches(item, query)) : []
    setTimeout(() => drawDiagnoses(row.parentElement, found), 100)
  }
  code.addEventListener('keyup', (event) =>
    search(event, ([id], query) => id.toLowerCase().startsWith(query)),
  )
  name.addEventListener('keyup', (event) =>
    search(event, ([, title], query) => query.split(' ').every((w) => title.toLowerCase().includes(w))),
  )
  row.text = () => [code.value, name.value].filter(Boolean).join(' - ')
  return row
}
const diagnosisSearch = () => {
  const all = make('span', 'diagnosisSuggestionsRadioButton')
  all.append(Object.assign(make('input', '', ''), { type: 'radio', title: 'Todos' }))
  const grid = make('div', 'diagnosisView-diagnosisSuggestionsGrid')
  grid.append(make('div', 'objectGrid-rows'))
  const favorites = make('div', 'diagnosisView-favoriteDiagnosesGrid')
  const lines = make('div', 'objectGrid-rows')
  const line = make('div', 'simpleRowWidget')
  line.append(make('div', 'cellWidget', 'Q181'), make('div', 'cellWidget', 'FISTULA Y QUISTE PREAURICULAR'))
  lines.append(line)
  favorites.append(lines)
  return [all, grid, favorites]
}
function drawDiagnoses(popup, found) {
  const rows = found.map(([id, title, ges]) => {
    const line = make('div', 'simpleRowWidget')
    line.append(...[id, title, ges, 'No'].map((text) => make('div', 'cellWidget', text)))
    line.addEventListener('mouseup', () => {
      activeRow.querySelector('input').value = id
      activeRow.querySelector('textarea').value = title
    })
    return line
  })
  popup?.querySelector('.objectGrid-rows').replaceChildren(...rows)
}

// Hipótesis e Indicaciones se escriben en su propia ventana, y "Volver" guarda.
const windows = {
  diagnosis: {
    popup: 'diagnosisView',
    input: 'diagnosisView-nameInput',
    make: diagnosisRow,
    extra: diagnosisSearch,
    save: (texts) =>
      (box('hipotesis').textContent = texts
        .filter(Boolean)
        .map((text) => `• ${text} `)
        .join('')),
  },
  indications: {
    popup: 'medicalIndicationsView',
    input: 'medicalIndicationGadget-textArea',
    save(texts) {
      const labels = ['Indicaciones generales', 'Reposo', 'Ejercicios', 'Régimen', 'Próximo Control']
      const written = texts.flatMap((text, index) => (text ? [`${labels[index]}: ${text}`] : []))
      box('indicaciones').replaceChildren(
        ...(written.length ? ['• Indicaciones Nº 1:', ...written] : []).map((text) => make('div', '', text)),
      )
      box('indicaciones').title = texts.filter(Boolean).join(' | ')
    },
  },
}
const box = (name) => document.querySelector(`[data-test=${name}]`)
for (const button of document.querySelectorAll('[data-window]'))
  button.addEventListener('mouseup', () => {
    const { popup: name, input, save, extra, make: makeBox } = windows[button.dataset.window]
    const popup = make('div', `popup popupView ${name}`)
    const before = name === 'diagnosisView' ? box('hipotesis').textContent.split('•').slice(1) : []
    const boxes = Array.from({ length: 5 }, (_, index) =>
      (makeBox ?? make)('textarea', input, before[index]?.trim()),
    )
    const back = make('button', '', 'Volver')
    back.addEventListener('mouseup', () => {
      save(boxes.map((item) => item.text?.() ?? item.value))
      popup.remove()
    })
    popup.append(...boxes, ...(extra?.(popup) ?? []), back)
    document.body.append(popup)
  })

// Las órdenes de examen: una fila libre al final, y elegir de la lista la llena. "Volver" guarda.
const EXAMS = [
  ['0306011', 'MICROBIOLOGICOS', 'UROCULTIVO, RECUENTO DE COLONIAS Y ANTIBIOGRAMA'],
  ['0309022', 'ORINA', 'ORINA COMPLETA'],
  ['0302023', 'BIOQUIMICOS', 'CREATININA EN SANGRE'],
  ['0301045', 'HEMATOLOGIA', 'HEMOGRAMA'],
  ['0404014', 'ULTRASONOGRAFIA', 'ECOGRAFIA TESTICULAR'],
]
const FAVORITE_ORDERS = {
  'PREOPERATORIO VARON': ['0301045', '0302023'],
  'PREOPERATORIO  FEMENINO': ['0301045', '0309022'],
}
const orders = { lab: { exams: [], notes: '' }, imaging: { exams: [], notes: '' } }
window.orders = orders
const drawOrders = () =>
  (box('examenes').textContent = [...orders.imaging.exams, ...orders.lab.exams]
    .map(([code, , name]) => `• ${name} (${code}) `)
    .join(''))
function openOrder(kind) {
  const popup = make('div', `popup popupView ${kind}RequestView`)
  const rows = make('div', '')
  const grid = make('div', `${kind}RequestView-${kind}ExamsGrid`)
  const lines = make('div', 'objectGrid-rows')
  const notes = make('textarea', 'examsRequestGadget-observationsTextArea')
  notes.value = orders[kind].notes
  let active
  const addRow = (values = ['', '', '']) => {
    const row = make('div', `${kind}EntryWidget`)
    const inputs = ['code', 'area', 'name'].map((name, index) =>
      Object.assign(make('input', `${kind}EntryWidget-${name}Input`), { value: values[index] }),
    )
    const remove = make('span', `${kind}EntryWidget-deleteButton`)
    remove.append(Object.assign(make('button', '', 'x'), { title: 'Eliminar examen' }))
    remove.addEventListener('mouseup', () => row.remove())
    row.append(...inputs, remove)
    row.values = () => inputs.map(({ value }) => value)
    row.set = (exam) => exam.forEach((value, index) => (inputs[index].value = value))
    row.addEventListener('focus', () => (active = row), true)
    inputs[0].addEventListener('keyup', () => {
      const found = EXAMS.filter(([code]) => inputs[0].value && code.startsWith(inputs[0].value))
      setTimeout(() => {
        lines.replaceChildren(
          ...found.map((exam) => {
            const line = make('div', 'simpleRowWidget')
            line.append(...exam.map((text) => make('div', 'cellWidget', text)))
            line.addEventListener('mouseup', () => {
              active.set(exam)
              addRow()
            })
            return line
          }),
        )
      }, 100)
    })
    rows.append(row)
  }
  for (const exam of orders[kind].exams) addRow(exam)
  addRow()
  grid.append(lines)
  const print = Object.assign(make('button', '', 'Imprimir'), { title: 'Imprimir órdenes' })
  const back = Object.assign(make('button', 'popupView-minimizeButton'), { title: 'Volver' })
  back.addEventListener('mouseup', () => {
    orders[kind] = {
      exams: [...rows.children].map((row) => row.values()).filter(([, , name]) => name),
      notes: notes.value,
    }
    drawOrders()
    popup.remove()
  })
  const favorites = make('div', 'favoriteExamRequestPanel-templatesGrid')
  const names = make('div', 'objectGrid-rows')
  const title = make('div', 'favoriteExamRequestPanel-templateTitle')
  const items = make('div', 'favoriteExamRequestPanel-itemsPanel')
  const tab = make('div', 'topTabPanel-tabBarItem', 'Órdenes favoritas')
  for (const [name, codes] of Object.entries(FAVORITE_ORDERS)) {
    const line = make('div', 'simpleRowWidget')
    line.append(make('div', 'cellWidget', name))
    line.addEventListener('mouseup', () => {
      title.textContent = name
      items.replaceChildren(
        ...codes.map((code) => {
          const item = make('div', 'labEntryWidget')
          item.append(Object.assign(make('input', 'labEntryWidget-codeInput'), { value: code }))
          return item
        }),
      )
    })
    names.append(line)
  }
  favorites.append(names)
  tab.addEventListener('mouseup', () => {
    rows.hidden = true
    popup.append(favorites, title, items)
  })
  popup.append(tab, rows, notes, grid, print, back)
  document.body.append(popup)
}
// La receta: elegir un favorito llena la fila libre. "Volver" guarda.
const MEDICINES = [
  ['IBUPROFENO    CAPS  400  MG', '', 'TOMAR  UNA  CAPSULA  CADA  8  HORAS  POR  5  DIAS  '],
  ['INVENTAL Cápsulas', '', 'UNA CAPSULA EN LAS NOCHES POR 2 MESES'],
  ['CALMAZOL', '1 comprimido(s) cada 6 hora(s) durante 2 día(s)', 'EN CASO DE DOLOR'],
]
window.recipe = []
const drawRecipe = () =>
  document.querySelector('[data-test=receta]').replaceChildren(
    ...window.recipe.map(([name, dose, how]) => {
      const lines = [`• ${name}`, dose && `Dosis: ${dose}`, how && `Indicaciones: ${how}`]
      const item = make('div', '')
      item.append(...lines.filter(Boolean).map((line) => make('div', '', line)))
      return item
    }),
  )
document.querySelector('.newConsultation-pharmacyButton button').addEventListener('mouseup', () => {
  const popup = make('div', 'popup popupView prescriptionView')
  const rows = make('div', '')
  const addRow = (values = ['', '', '']) => {
    const row = make('div', 'medicineEntryWidget')
    const inputs = ['name', 'dose', 'indications'].map((name, index) =>
      Object.assign(make('input', `medicineEntryWidget-${name}Input`), { value: values[index] }),
    )
    const remove = make('span', 'medicineEntryWidget-deleteButton')
    remove.append(make('button', '', 'x'))
    remove.addEventListener('mouseup', () => row.remove())
    row.values = () => inputs.map(({ value }) => value)
    row.set = (medicine) => medicine.forEach((value, index) => (inputs[index].value = value))
    row.append(...inputs, remove)
    rows.append(row)
  }
  for (const medicine of window.recipe) addRow(medicine)
  addRow()
  const radio = make('span', 'medicinesListsGadget-favoriteMedicinesRadioButton')
  radio.append(Object.assign(make('input', ''), { type: 'radio', title: 'Medicamentos favoritos' }))
  const grid = make('div', 'medicinesListsGadget-favoriteMedicinesGrid')
  grid.hidden = true
  radio.addEventListener('click', () => (grid.hidden = false))
  const lines = make('div', 'objectGrid-rows')
  const pager = make('div', 'pagingWidget')
  const label = make('span', '')
  let at = 0
  const draw = () => {
    label.textContent = `${at + 1} de 2`
    lines.replaceChildren(
      ...MEDICINES.slice(at * 2, at * 2 + 2).map((medicine) => {
        const [name, dose, how] = medicine
        const line = make('div', 'simpleRowWidget')
        line.append(make('div', 'cellWidget', name), make('div', 'cellWidget', `${dose} ${how}`))
        line.addEventListener('mouseup', () => {
          rows.lastElementChild.set(medicine)
          addRow()
          at = 0
          draw()
        })
        return line
      }),
    )
  }
  for (const [side, step] of [
    ['Prev', -1],
    ['Next', 1],
  ]) {
    const turn = make('span', `pagingWidget-pagingButton${side}`)
    turn.append(Object.assign(make('button', '', side), { title: side }))
    turn.addEventListener('mouseup', () => {
      at = Math.min(1, Math.max(0, at + step))
      draw()
    })
    pager.append(turn)
  }
  pager.append(label)
  draw()
  grid.append(lines, pager)
  const print = Object.assign(make('button', '', 'Imprimir'), { title: 'Imprimir recetas' })
  const back = Object.assign(make('button', 'popupView-minimizeButton'), { title: 'Volver' })
  back.addEventListener('mouseup', () => {
    window.recipe = [...rows.children].map((row) => row.values()).filter(([name]) => name)
    drawRecipe()
    popup.remove()
  })
  popup.append(rows, radio, grid, print, back)
  document.body.append(popup)
})
for (const button of document.querySelectorAll('[data-order]'))
  button.addEventListener('mouseup', () => openOrder(button.dataset.order))

window.clicks = []
document.addEventListener('click', ({ target }) => {
  const { action } = target.dataset
  window.clicks.push(
    (action ?? (target.dataset.window === 'indications' ? 'indications' : target.title)) ||
      target.className ||
      target.tagName,
  )
  if (action in views) show(action)
  if (action === 'finish') show('past')
  if (action === 'other-patient') {
    document.querySelector('.patientTopBar-nameLabel').textContent = 'Paciente Ficticio Dos'
    for (const key of Object.keys(lists)) {
      saved[key] = []
      drawList(key)
    }
  }
  if (action === 'other-patient' || action === 'finish') {
    for (const name of ['hipotesis', 'indicaciones']) box(name).textContent = ''
    for (const kind of Object.keys(orders)) orders[kind] = { exams: [], notes: '' }
    window.recipe = []
    drawRecipe()
    drawOrders()
    for (const box of document.querySelectorAll('.newConsultation textarea')) box.value = ''
  }
})

if (location.hash === '#nueva') show('new')

// Dentro de la extensión, Chrome no deja inyectar el código en la página: ella lo carga y responde al panel.
if (location.protocol === 'chrome-extension:') {
  const load = (src) =>
    document.body.append(Object.assign(document.createElement('script'), { src, async: false }))
  load('../page/catalog.js')
  load('../page/ficha.js')
  chrome.tabs.getCurrent().then(({ id }) =>
    chrome.runtime.onMessage.addListener(({ practiceTab, method, args }, _sender, respond) => {
      if (practiceTab !== id) return
      Promise.resolve(globalThis.fichaVoz?.[method](...args)).then(respond, () => respond(null))
      return true
    }),
  )
}
