/** Lo que cambió con una corrección dictada: qué decía, qué dice ahora y cómo deshacerlo. */
import { FIELDS } from '../fields.js'
import { button, element } from './dom.js'

const nameOf = (id) => FIELDS.find((field) => field.id === id).name

function describe({ kind, from, to }) {
  if (kind === 'add') return [element('ins', { textContent: to })]
  if (kind === 'remove') return [element('del', { textContent: from })]
  return [element('del', { textContent: from }), ' ', element('ins', { textContent: to })]
}

const QUESTIONS = {
  add: ({ id, to }) => `¿Agrego “${to}” a ${nameOf(id)}?`,
  replace: ({ id, from, to }) => `En ${nameOf(id)}, ¿cambio “${from}” por “${to}”?`,
  remove: ({ id, from }) => `¿Borro “${from}” de ${nameOf(id)}?`,
}

/** @param {{ undo(change: object): void }} actions */
export const changeItems = (changes, { undo }) =>
  changes.map((change) =>
    element(
      'li',
      { className: 'fix' },
      element(
        'p',
        { className: 'fix__text' },
        element('b', { textContent: `${nameOf(change.id)}: ` }),
        ...describe(change),
      ),
      button('Deshacer', () => undo(change), 'link'),
    ),
  )

/** Lo que no quedó claro se pregunta antes de tocar la ficha. */
export const askItems = (asks, { accept, dismiss }) =>
  asks.map((ask) =>
    element(
      'li',
      { className: 'fix' },
      element('p', { className: 'doubt__ask', textContent: QUESTIONS[ask.kind](ask) }),
      element('p', { className: 'fix__why', textContent: `${ask.reason}.` }),
      element(
        'div',
        { className: 'doubt__row' },
        button('Sí', () => accept(ask)),
        button('No', () => dismiss(ask)),
      ),
    ),
  )
