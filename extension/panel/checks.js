/** Lo que falta mirar después de llenar la ficha: las dosis, y lo que no se pudo escribir. */
import { dosesIn } from '../ai/doses.js'
import { button, element } from './dom.js'

/**
 * Las frases con una dosis o con un remedio deducido, una vez cada una.
 * @param {{ id: string, text?: string, inferred?: { drug: string, heard: string }[] }} field
 */
export function dosesToCheck({ id, text = '', inferred = [] }) {
  const bySentence = Map.groupBy(dosesIn(text), ({ sentence }) => sentence)
  for (const { drug } of inferred) {
    const sentence = text.split(/\n+|\.(?:\s+|$)|;/).find((part) => part.includes(drug))
    if (sentence && !bySentence.has(sentence.trim())) bySentence.set(sentence.trim(), [])
  }
  return [...bySentence].map(([sentence, doses]) => ({
    id,
    sentence,
    doses,
    inferred: inferred.filter(({ drug }) => sentence.includes(drug)),
  }))
}

/** La frase con sus dosis destacadas. */
function marked({ sentence, doses }) {
  const parts = []
  let rest = sentence
  for (const { drug, dose, exists } of doses) {
    const at = rest.indexOf(dose, Math.max(0, rest.indexOf(drug)) + drug.length)
    if (at < 0) continue
    parts.push(
      rest.slice(0, at),
      element('strong', { className: exists ? 'dose' : 'dose dose--odd', textContent: dose }),
    )
    rest = rest.slice(at + dose.length)
  }
  return [...parts, rest]
}

/**
 * @param {ReturnType<typeof dosesToCheck>} items
 * @param {{ confirm(item: object): void, correct(item: object, text: string): void }} actions
 */
export const doseItems = (items, { confirm, correct }) =>
  items.map((item) => {
    const root = element('li', { className: 'check-item' })
    const why = [
      ...item.doses.filter(({ exists }) => !exists).map(({ drug, dose }) => `${drug} no viene en ${dose}.`),
      ...item.inferred.map(({ drug, heard }) => `Se oyó “${heard}” y puse ${drug}.`),
    ].join(' ')
    const show = () =>
      root.replaceChildren(
        element(
          'div',
          { className: 'check-item__text' },
          element('p', {}, ...marked(item)),
          ...(why ? [element('p', { className: 'check-item__why', textContent: why })] : []),
        ),
        button('Corregir', edit, 'link'),
        button('Bien', () => confirm(item)),
      )
    const edit = () => {
      const input = element('textarea', {
        className: 'doubt__input',
        value: item.sentence,
        maxLength: 300,
        rows: 2,
      })
      input.setAttribute('aria-label', 'Escribe lo correcto')
      const form = element(
        'form',
        { className: 'check-item__edit' },
        input,
        element(
          'div',
          { className: 'doubt__row' },
          element('button', { className: 'button button--primary', textContent: 'Guardar' }),
          button('Cancelar', show),
        ),
      )
      form.addEventListener('submit', (event) => {
        event.preventDefault()
        const text = input.value.trim()
        if (text === item.sentence) confirm(item)
        else if (text) correct(item, text)
        else input.focus()
      })
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') show()
        if (event.key !== 'Enter') return
        event.preventDefault()
        form.requestSubmit()
      })
      root.replaceChildren(form)
      input.focus()
      input.select()
    }
    show()
    return root
  })

/**
 * @param {{ id: string, name: string, state: string, text: string }[]} items
 * @param {{ copy(item: object): void, done(item: object): void }} actions
 */
export const pendingItems = (items, { copy, done }) =>
  items.map((item) =>
    element(
      'li',
      { className: 'check-item' },
      element(
        'div',
        { className: 'check-item__text' },
        element('p', {}, element('b', { textContent: item.name }), item.text && `: ${item.text}`),
        element('p', { className: 'check-item__why', textContent: `${item.state}.` }),
      ),
      ...(item.text ? [button('Copiar', () => copy(item), 'link')] : []),
      button('Listo', () => done(item)),
    ),
  )
