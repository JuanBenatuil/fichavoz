import assert from 'node:assert/strict'
import { test } from 'node:test'
import { writeNumbers } from '../extension/ai/numbers.js'
import { createBooster } from '../extension/voice/boost.js'
import { BANDS, melSpectrogram } from '../extension/voice/mel.js'
import { RATE, createSegmenter, splitSentences } from '../extension/voice/segments.js'

/** Alguien hablando (un tono que sube y baja como las sílabas) o callado, con el ruido de fondo de la consulta. */
const sound = (seconds, volume) =>
  Float32Array.from(
    { length: Math.round(seconds * RATE) },
    (_, i) => volume * Math.max(0, Math.sin((i / RATE) * 20)) * Math.sin(i * 0.2) + 0.001 * Math.sin(i * 1.7),
  )
const speech = (seconds) => sound(seconds, 0.2)
const silence = (seconds) => sound(seconds, 0)

function segmentsOf(...parts) {
  const segments = []
  const segmenter = createSegmenter((audio) => segments.push(audio.length / RATE))
  // Como llega del micrófono: de a pedacitos.
  for (const part of parts)
    for (let i = 0; i < part.length; i += 128) segmenter.push(part.subarray(i, i + 128))
  segmenter.flush()
  return segments
}

test('corta el audio en las pausas y no en medio de una frase', () => {
  const segments = segmentsOf(silence(1), speech(10), silence(1), speech(10), silence(1))
  assert.equal(segments.length, 2)
  for (const seconds of segments) assert.ok(seconds >= 10 && seconds < 12, `duró ${seconds}`)
})

test('no pierde un "no" corto ni alarga un tramo para siempre', () => {
  assert.equal(segmentsOf(silence(2), speech(0.25), silence(4)).length, 1)
  assert.ok(segmentsOf(speech(70)).every((seconds) => seconds <= 26))
  assert.deepEqual(segmentsOf(silence(10)), [])
})

test('separa lo transcrito en frases, sin partir los decimales', () => {
  assert.deepEqual(splitSentences('¿Fuma? No. Tomo losartán de 0.4 en la noche.'), [
    '¿Fuma?',
    'No.',
    'Tomo losartán de 0.4 en la noche.',
  ])
})

test('escribe con cifras los números que se dicen en palabras', () => {
  const cases = {
    'Me operaron el dos mil dieciséis.': 'Me operaron el 2016.',
    'El antígeno salió siete coma dos.': 'El antígeno salió 7,2.',
    'Metformina de ochocientos cincuenta': 'Metformina de 850',
    'Tengo una duda y dos hijos': 'Tengo una duda y dos hijos',
  }
  for (const [said, written] of Object.entries(cases)) assert.equal(writeNumbers(said), written)
})

test('el vocabulario suma mientras se arma la palabra y lo devuelve si no era', () => {
  const tokens = ['▁l', '▁lo', 'sa', 'sar', 'tá', 'tán', '▁casa']
  const booster = createBooster(['losartán'], tokens, 2)
  const start = booster.step(booster.root, 1)
  const next = booster.step(start.node, 3)
  const whole = booster.step(next.node, 5)
  assert.ok(start.score > 0 && next.score > 0 && whole.score > 0)
  const wrong = booster.step(next.node, 6)
  assert.ok(Math.abs(start.score + next.score + wrong.score) < 1e-6)
})

test('el espectrograma tiene un cuadro cada 10 milésimas y queda normalizado', () => {
  const { data, frames } = melSpectrogram(speech(1))
  assert.ok(Math.abs(frames - 100) <= 1)
  assert.equal(data.length, BANDS * frames)
  assert.ok(data.every(Number.isFinite))
})
