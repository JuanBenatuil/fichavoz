/** Lo que cambió con una corrección dictada: qué decía, qué dice ahora y cómo deshacerlo. */
import { FIELDS } from '../fields.js'
import { button, element } from './dom.js'

const nameOf = (id) => FIELDS.find((field) => field.id === id).name

/** Lo que cambia entre las dos versiones se lee primero. */
function compared(text, other) {
  const theirs = other.split(/\s+/)
  return text
    .split(/(\s+)/)
    .map((word) => (word.trim() && !theirs.includes(word) ? element('strong', { textContent: word }) : word))
}

function describe({ kind, from, to }) {
  if (kind === 'add') return [element('ins', { textContent: to })]
  if (kind === 'remove') return [element('del', { textContent: from })]
  return [element('del', {}, ...compared(from, to)), ' ', element('ins', {}, ...compared(to, from))]
}

const QUESTIONS = {
  add: ({ id, to }) => [`¿Agrego “${to}” a ${nameOf(id)}?`],
  replace: ({ from, to }) => ['¿Cambio “', ...compared(from, to), '” por “', ...compared(to, from), '”?'],
  remove: ({ id, from }) => [`¿Borro “${from}” de ${nameOf(id)}?`],
}

/** @param {{ undo(change: object): void }} actions */
export const changeItems = (changes, { undo }) =>
  changes.map((change) =>
    element(
      'li',
      { className: 'todo__row fix' },
      element('p', {}, element('b', { textContent: `${nameOf(change.id)}: ` }), ...describe(change)),
      button('Deshacer', () => undo(change), 'link'),
    ),
  )

/** Lo que no quedó claro se pregunta antes de tocar la ficha. */
export const askItems = (asks, { accept, dismiss }) =>
  asks.map((ask) =>
    element(
      'li',
      { className: 'todo__item' },
      element('p', {}, ...QUESTIONS[ask.kind](ask)),
      element('p', { className: 'todo__note todo__why', textContent: ask.reason }),
      element(
        'div',
        { className: 'todo__answers' },
        button('Sí', () => accept(ask)),
        button('No', () => dismiss(ask)),
      ),
    ),
  )
