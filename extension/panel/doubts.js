/** Lo que no se entendió bien, como preguntas que el médico responde de un clic. */

/** Primero lo que más daño hace si queda mal. */
const ORDER = ['alergias', 'medicamentos', 'tratamiento', 'hipotesis', 'examenes']
const rank = (id) => ORDER.indexOf(id) + 1 || ORDER.length + 1

/** Se habló de algo y no se oyó qué: no hay nada que confirmar, hay que escribirlo. */
const OPEN = {
  alergias: { ask: '¿Tiene alguna alergia?', none: 'No, ninguna' },
  examenes: { ask: '¿Qué otro examen pediste?', none: 'Ninguno' },
}

const element = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}
const button = (text, onClick, className = 'button') => {
  const node = element('button', { type: 'button', className, textContent: text })
  node.addEventListener('click', onClick)
  return node
}

/** Lo que cambia entre las dos lecturas: “amoxicilina”, y no la frase con su dosis. */
const onlyIn = (text, other) => {
  const theirs = other.split(' ')
  return text
    .split(' ')
    .filter((word) => !theirs.includes(word))
    .join(' ')
    .toLowerCase()
}

function questionOf({ id, doubt, name }) {
  if (!doubt.text) return OPEN[id]?.ask ?? `¿Falta algo en ${name}?`
  if (doubt.other) {
    const [ours, heard] = [onlyIn(doubt.text, doubt.other), onlyIn(doubt.other, doubt.text)]
    return `¿Dijiste “${ours}” o “${heard}”?`
  }
  return `¿Agrego “${doubt.text}” a ${name}?`
}

/**
 * @param {{ id: string, doubt: object, name: string, quotes: string }} item
 * @param {{ accept(item: object, text: string): void, dismiss(item: object): void, restore(item: object): void }} actions
 */
function card(item, actions) {
  const { id, doubt, name, quotes } = item
  const root = element('li', { className: 'doubt' })
  const question = questionOf(item)

  const accept = (text) => {
    root.remove()
    actions.accept(item, text)
  }
  const dismiss = () => {
    actions.dismiss(item)
    const undo = button(
      'Deshacer',
      () => {
        actions.restore(item)
        show()
      },
      'link',
    )
    root.replaceChildren(
      element(
        'p',
        { className: 'doubt__done' },
        doubt.text ? `No se agregó “${doubt.text}”. ` : 'Listo. ',
        undo,
      ),
    )
    undo.focus()
  }

  const edit = () => {
    const input = element('input', { className: 'doubt__input', value: doubt.text, maxLength: 300 })
    input.setAttribute('aria-label', `${name}: escribe lo correcto`)
    const form = element(
      'form',
      { className: 'doubt__edit' },
      input,
      element('button', { className: 'button', textContent: 'Agregar' }),
    )
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      if (input.value.trim()) accept(input.value.trim())
      else input.focus()
    })
    return { form, input }
  }

  const show = () => {
    const parts = [
      element('p', { className: 'doubt__ask', textContent: question }),
      element('p', {
        className: 'doubt__why',
        textContent:
          doubt.other && quotes
            ? `Se oyó: ${quotes}`
            : [`${doubt.reason}.`, quotes].filter(Boolean).join(' '),
      }),
    ]
    if (!doubt.text) {
      const { form } = edit()
      return root.replaceChildren(...parts, form, button(OPEN[id]?.none ?? 'Nada', dismiss, 'link'))
    }
    const row = element('div', { className: 'doubt__row' })
    const startEditing = () => {
      const { form, input } = edit()
      root.replaceChildren(...parts, form, button('Cancelar', show, 'link'))
      input.focus()
    }
    if (doubt.other) {
      row.classList.add('doubt__row--options')
      row.append(
        button(doubt.text, () => accept(doubt.text)),
        button(doubt.other, () => accept(doubt.other)),
      )
    } else row.append(button('Sí, agregar', () => accept(doubt.text)))
    row.append(button('Editar', startEditing), button(doubt.other ? 'Ninguno' : 'No', dismiss))
    root.replaceChildren(...parts, row)
  }
  show()
  root.setAttribute('aria-label', question)
  return root
}

export const doubtCards = (items, actions) =>
  items.toSorted((a, b) => rank(a.id) - rank(b.id)).map((item) => card(item, actions))
