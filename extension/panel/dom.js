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
