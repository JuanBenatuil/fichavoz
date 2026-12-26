import assert from 'node:assert/strict'
import { test } from 'node:test'
import { consultations, toRecord } from '../extension/history/record.js'
import { isExpired } from '../extension/history/store.js'

const record = (id, version, date, patient) => ({ id, version, date, patient, lines: [], fields: [] })
const records = [
  record('a', 1, '2026-03-01T10:00:00Z', 'Zoila Prueba'),
  record('b', 1, '2026-05-01T10:00:00Z', 'Álvaro Prueba'),
  record('a', 2, '2026-03-01T10:00:00Z', 'Zoila Prueba'),
]

test('agrupa las versiones y ordena por fecha o por nombre', () => {
  assert.deepEqual(
    consultations(records).map((c) => c.id),
    ['b', 'a'],
  )
  assert.deepEqual(
    consultations(records, 'patient').map((c) => c.id),
    ['b', 'a'],
  )
  assert.deepEqual(
    consultations(records, 'date')[1].versions.map((v) => v.version),
    [2, 1],
  )
  assert.deepEqual(
    consultations(records, 'date', 'alvaro').map((c) => c.id),
    ['b'],
  )
})

test('caduca a los 12 meses', () => {
  const now = new Date('2027-03-02T00:00:00Z')
  assert.equal(isExpired(records[0], now), true)
  assert.equal(isExpired(records[1], now), false)
})

test('sin conversación no hay nada que guardar', () => {
  assert.equal(toRecord({ id: 'a', lines: [] }, []), null)
})
