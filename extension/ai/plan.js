/** El plan cierra la anamnesis, como lo escribe un médico. Los exámenes van también aquí, porque no todos tienen orden en Philaxmed. */

/** @param {Record<string, string>} texts lo escrito por campo */
export function planOf(texts) {
  const control = texts.indicaciones
    ?.split('. ')
    .find((text) => /^(control|nos vemos|volver|vuelv|regres)/i.test(text))
  const plan = [texts.examenes, texts.tratamiento, control?.replace(/\.?$/, '.')].filter(Boolean)
  return plan.length ? `Plan: ${plan.join(' ')}` : ''
}
