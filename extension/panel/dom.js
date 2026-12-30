/** Crear elementos sin armar HTML con texto: nada de lo que se dijo se interpreta como código. */
export const element = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}
export const button = (text, onClick, className = 'button') => {
  const node = element('button', { type: 'button', className, textContent: text })
  node.addEventListener('click', onClick)
  return node
}

const SVG = 'http://www.w3.org/2000/svg'
const PENCIL = 'M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1M14 7l3 3'

/** El lápiz: corregir lo que dice al lado. */
export const pencil = (onClick, label = 'Corregir') => {
  const node = button('', onClick, 'button button--icon')
  const icon = document.createElementNS(SVG, 'svg')
  const path = document.createElementNS(SVG, 'path')
  icon.setAttribute('viewBox', '0 0 24 24')
  icon.setAttribute('class', 'icon')
  icon.setAttribute('aria-hidden', 'true')
  path.setAttribute('d', PENCIL)
  icon.append(path)
  node.append(icon)
  node.title = label
  node.setAttribute('aria-label', label)
  return node
}
