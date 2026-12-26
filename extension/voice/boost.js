/**
 * Inclina la transcripción hacia palabras que se esperan en una consulta. Es un árbol con los pedazos
 * de cada palabra: seguir una de sus ramas suma, y salirse a medio camino devuelve lo sumado.
 */

/** Parte una palabra como la parte el modelo: junta primero los pares que más se repiten. */
export function createSplitter(tokens) {
  const rank = new Map(tokens.map((token, id) => [token, id]))
  return function split(word) {
    const parts = [...`▁${word}`]
    for (;;) {
      let best = null
      for (let i = 0; i + 1 < parts.length; i++) {
        const id = rank.get(parts[i] + parts[i + 1])
        if (id !== undefined && (best === null || id < best.id)) best = { id, i }
      }
      if (!best) break
      parts.splice(best.i, 2, parts[best.i] + parts[best.i + 1])
    }
    const ids = parts.map((part) => rank.get(part))
    return ids.includes(undefined) ? null : ids
  }
}

/** @param {number} boost cuánto suma cada pedazo acertado */
export function createBooster(words, tokens, boost) {
  const root = { next: new Map(), earned: 0, ends: false }
  const split = createSplitter(tokens)
  const add = (ids) => {
    let node = root
    for (const id of ids) {
      if (!node.next.has(id)) node.next.set(id, { next: new Map(), earned: node.earned + boost, ends: false })
      node = node.next.get(id)
    }
    node.ends = true
  }
  for (const word of words)
    for (const written of [word, word[0].toUpperCase() + word.slice(1)]) {
      const ids = split(written)
      if (ids) add(ids)
    }

  return {
    root,
    /** @returns {{ node: object, score: number }} dónde queda y cuánto suma o devuelve */
    step(node, token) {
      const further = node.next.get(token)
      if (further) return { node: further, score: boost }
      const refund = node.ends ? 0 : -node.earned
      const again = root.next.get(token)
      return again ? { node: again, score: refund + boost } : { node: root, score: refund }
    },
  }
}
