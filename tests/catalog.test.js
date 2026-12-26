import assert from 'node:assert/strict'
import { test } from 'node:test'
import '../extension/page/catalog.js'

const { codesFor, sameDiagnosis, withDetail, phraseFor, boxFor } = globalThis.fichaVozCatalog

test('le pone a cada diagnóstico el código que le corresponde', () => {
  for (const [said, ...codes] of [
    ['Hiperplasia prostática benigna', 'N40'],
    ['HPB', 'N40'],
    ['Cáncer de próstata', 'C61'],
    ['Epididimitis aguda, infección del epidídimo, probablemente de transmisión sexual', 'N459'],
    ['Cólico renal', 'N23'],
    ['Cólico renal por cálculo ureteral derecho', 'N201'],
    ['Cálculo renal izquierdo', 'N200'],
    ['Cálculos en el riñón y en el uréter', 'N202'],
    ['Nefrolitiasis', 'N200'],
    ['Estenosis uretral', 'N359'],
    ['Infección urinaria', 'N390'],
    ['Infección del tracto urinario', 'N390'],
    ['Cistitis con hematuria', 'N309', 'R31'],
    ['Vértigo posicional paroxístico benigno', 'H811'],
    ['Hipoacusia sensorioneural bilateral', 'H903'],
    ['Hipoacusia neurosensorial derecha', 'H905'],
    ['Rinitis alérgica', 'J304'],
    ['Rinosinusitis aguda', 'J019'],
    ['Otitis media aguda', 'H669'],
    ['Tabique desviado', 'J342'],
  ])
    assert.deepEqual(codesFor(said), codes, said)
})

test('no pone código si no está afirmado o si hay más de uno posible', () => {
  for (const said of [
    'Descartar cáncer de próstata',
    'Sospecha de torsión testicular',
    'Probable cáncer de vejiga',
    'Cistitis o prostatitis',
    'Sinusitis',
    'Disfunción eréctil',
    'Otitis media crónica',
    'Nasofaringitis',
    'Cistitis actínica',
    'PSA elevado',
  ])
    assert.deepEqual(codesFor(said), [], said)
})

test('sin regla, solo acepta un nombre que diga lo mismo', () => {
  assert.equal(sameDiagnosis('Lumbago', ['LUMBAGO CON CIATICA', 'LUMBAGO NO ESPECIFICADO']), 1)
  assert.equal(sameDiagnosis('Mareo', ['MAREO Y DESVANECIMIENTO']), -1)
})

test('conserva el lado y los detalles junto al nombre', () => {
  assert.equal(
    withDetail('HIPERPLASIA DE LA PROSTATA', 'Hiperplasia prostática benigna').includes(':'),
    false,
  )
  assert.match(withDetail('CALCULO DEL URETER', 'Cálculo ureteral derecho de 6 mm'), /: Cálculo .* 6 mm$/)
})

test('usa la frase y el cuadro de Philaxmed solo si dicen lo mismo', () => {
  for (const [said, phrase, at] of [
    ['Control en una semana', 'Control en 1 semana', 4],
    ['Control en 2 meses', 'Control en 2 meses', 4],
    ['Control en 10 días', 'Control en 10 días', 4],
    ['Control en una semana con ecografía', 'Control en una semana con ecografía', 4],
    ['Reposo por tres días', 'Reposo por tres días', 1],
    ['Aplicar hielo', 'Hielo local', 1],
    ['Tomar abundante agua', 'Con abundante líquido', 3],
    ['Dieta liviana', 'Régimen liviano', 3],
    ['No hacer ejercicio', 'No hacer ejercicio', 2],
    ['No mojarse el oído con agua', 'No mojarse el oído con agua', 0],
  ]) {
    assert.equal(phraseFor(said), phrase)
    assert.equal(boxFor(phraseFor(said)), at, said)
  }
})

test('el próximo control va en su cuadro, y lo que dura hasta el control no', () => {
  const { boxFor } = globalThis.fichaVozCatalog
  assert.equal(boxFor('Te veo en dos semanas'), 4)
  assert.equal(boxFor('Volver en un mes'), 4)
  assert.equal(boxFor('Suspender aspirina hasta el control'), 0)
})
