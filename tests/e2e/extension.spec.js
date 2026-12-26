import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect, test as base } from '@playwright/test'

const extensionPath = fileURLToPath(new URL('../../extension', import.meta.url))
const demoPath = fileURLToPath(new URL('../../demo/index.html', import.meta.url))
const DEMO_URL = 'https://demo.philaxmed.cl/'

/** Reemplaza el micrófono y el reconocimiento de voz: `say(texto)` hace de médico hablando. */
function fakeVoice() {
  const microphone = Object.assign(new EventTarget(), { state: 'granted' })
  navigator.permissions.query = async () => microphone
  globalThis.setMicrophone = (state) => {
    microphone.state = state
    microphone.dispatchEvent(new Event('change'))
  }

  class FakeRecognition {
    static available = async ({ langs, processLocally }) => {
      if (!processLocally) throw new Error('La voz nunca debe salir del equipo')
      if (langs[0] !== 'es-ES') return 'unavailable'
      return globalThis.voiceStatus ?? 'available'
    }
    static install = async () => {
      globalThis.voiceStatus = 'available'
      return true
    }
    start() {
      if (this.processLocally !== true) throw new Error('La voz nunca debe salir del equipo')
      globalThis.starts = (globalThis.starts ?? 0) + 1
      globalThis.say = (transcript, isFinal = true) =>
        this.onresult({
          resultIndex: 0,
          results: [Object.assign([{ transcript }], { isFinal })],
        })
      globalThis.fail = (error) => {
        this.onerror({ error })
        this.onend()
      }
      globalThis.silence = () => this.onend()
    }
    stop() {
      this.onend()
    }
  }
  globalThis.SpeechRecognition = FakeRecognition
  globalThis.webkitSpeechRecognition = FakeRecognition
}

const test = base.extend({
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      viewport: { width: 1100, height: 900 },
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
    })
    await context.addInitScript(fakeVoice)
    const body = await readFile(demoPath, 'utf8')
    await context.route(`${DEMO_URL}**`, (route) => route.fulfill({ contentType: 'text/html', body }))
    await use(context)
    await context.close()
  },
  /** La ficha de ejemplo, ya en una consulta nueva. */
  chart: async ({ context }, use) => {
    const chart = await context.newPage()
    await chart.goto(DEMO_URL)
    await chart.getByRole('button', { name: 'Nueva Consulta' }).click()
    await use(chart)
  },
  /** El panel, abierto en otra ventana para que la ficha siga siendo la pestaña activa de la suya. */
  panel: async ({ context, chart }, use) => {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'))
    const id = new URL(worker.url()).host
    const panel = await context.newPage()
    await panel.setViewportSize({ width: 380, height: 860 })
    await panel.addInitScript(() => {
      // Un panel lateral ve la pestaña que tiene al lado; aquí se le indica cuál es.
      const query = chrome.tabs.query.bind(chrome.tabs)
      chrome.tabs.query = () => query({ url: 'https://demo.philaxmed.cl/*' })
    })
    await panel.goto(`chrome-extension://${id}/panel/panel.html`)
    await chart.bringToFront()
    await use(panel)
  },
})

const box = (page, name) => page.locator(`[data-test=${name}]`)
const field = (panel, name) => panel.getByLabel(name, { exact: true })
const say = (panel, text, isFinal) => panel.evaluate(([t, f]) => globalThis.say(t, f), [text, isFinal])

test('dicta por campos y rellena la ficha sin tocar ningún botón', async ({ chart, panel }) => {
  await expect(panel.getByRole('heading', { level: 1 })).toHaveText('Paciente Ficticia Uno')
  await panel.getByRole('button', { name: 'Grabar' }).click()
  await say(panel, 'motivo de cons', false)
  await expect(panel.locator('#live')).toHaveText('motivo de cons')
  await say(panel, 'motivo de consulta dolor de oído')
  await say(panel, 'anamnesis')
  await say(panel, 'hace tres días, ha tenido tratamiento con gotas')
  await say(panel, 'Tratamiento reposo')
  await say(panel, 'diagnóstico otitis externa')
  await panel.screenshot({ path: 'test-results/grabando.png' })
  await panel.getByRole('button', { name: 'Detener' }).click()

  expect(await box(chart, 'motivo').inputValue()).toBe('') // Nada pasa a la ficha hasta apretar Rellenar.
  await expect(panel.getByText('Philaxmed guarda automáticamente lo que pasa a la ficha')).toBeVisible()
  const clicksBefore = await chart.evaluate(() => window.clicks.length)
  await panel.getByRole('button', { name: 'Rellenar la ficha' }).click()
  await expect(panel.getByRole('status')).toHaveText(
    '3 campos quedaron en la ficha. Falta a mano: Hipótesis diagnóstica.',
  )
  await panel.screenshot({ path: 'test-results/rellenado.png' })
  await expect(box(chart, 'motivo')).toHaveValue('Dolor de oído')
  await expect(box(chart, 'anamnesis')).toHaveValue('Hace tres días, ha tenido tratamiento con gotas')
  await expect(box(chart, 'tratamiento')).toHaveValue('Reposo')
  for (const name of ['hipotesis', 'examenes', 'notas', 'permanente'])
    await expect(box(chart, name)).toHaveValue('')
  expect(await chart.evaluate(() => window.clicks.length)).toBe(clicksBefore)
})

test('no pisa lo que ya estaba escrito, pero sí corrige lo suyo', async ({ chart, panel }) => {
  await box(chart, 'motivo').fill('Escrito por el médico')
  await field(panel, 'Motivo de la consulta').fill('Otro motivo')
  await field(panel, 'Tratamiento').fill('Reposo')
  const fill = panel.getByRole('button', { name: 'Rellenar la ficha' })
  await fill.click()
  await expect(panel.getByRole('status')).toContainText('Falta a mano: Motivo de la consulta')
  await expect(box(chart, 'motivo')).toHaveValue('Escrito por el médico')

  await field(panel, 'Tratamiento').fill('Reposo por tres días')
  await fill.click()
  await expect(box(chart, 'tratamiento')).toHaveValue('Reposo por tres días')

  await box(chart, 'tratamiento').fill('Corregido a mano')
  await field(panel, 'Tratamiento').fill('Reposo por una semana')
  await fill.click()
  await expect(panel.getByRole('status')).toContainText('Tratamiento')
  await expect(box(chart, 'tratamiento')).toHaveValue('Corregido a mano')
})

test('avisa si la página cambia lo escrito', async ({ chart, panel }) => {
  await box(chart, 'motivo').evaluate((el) => el.addEventListener('change', () => (el.value = '')))
  await field(panel, 'Motivo de la consulta').fill('Dolor')
  await panel.getByRole('button', { name: 'Rellenar la ficha' }).click()
  await expect(panel.getByText('No quedó igual, revísalo')).toBeVisible()
})

test('en consultas anteriores no se puede rellenar', async ({ chart, panel }) => {
  await field(panel, 'Motivo de la consulta').fill('Dolor')
  await chart.getByRole('button', { name: 'Consultas Anteriores' }).click()
  await expect(panel.getByText('Estás viendo consultas anteriores')).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Rellenar la ficha' })).toBeDisabled()
})

test('el borrador de un paciente no entra en la ficha de otro', async ({ chart, panel }) => {
  await expect(panel.getByRole('heading', { level: 1 })).toHaveText('Paciente Ficticia Uno')
  await field(panel, 'Motivo de la consulta').fill('Dolor')
  await chart.getByRole('button', { name: 'Otro paciente' }).click()
  await expect(panel.getByRole('alert')).toContainText('Este borrador es de Paciente Ficticia Uno')
  await panel.screenshot({ path: 'test-results/otro-paciente.png' })
  await expect(panel.getByRole('button', { name: 'Rellenar la ficha' })).toBeDisabled()
  await panel.getByRole('button', { name: 'Usarlo en esta ficha' }).click()
  await panel.getByRole('button', { name: 'Rellenar la ficha' }).click()
  await expect(box(chart, 'motivo')).toHaveValue('Dolor')
})

test('sin Philaxmed abierto se dicta igual y el borrador sobrevive al cerrar', async ({ chart, panel }) => {
  await chart.goto('about:blank')
  await expect(panel.getByRole('heading', { level: 1 })).toHaveText('Abre Philaxmed')
  await panel.getByRole('button', { name: 'Grabar' }).click()
  await say(panel, 'exámenes audiometría')
  await expect(field(panel, 'Exámenes')).toHaveValue('Audiometría')
  await panel.reload()
  await expect(field(panel, 'Exámenes')).toHaveValue('Audiometría')
})

test('sigue escuchando tras un silencio y explica los errores', async ({ panel }) => {
  await panel.getByRole('button', { name: 'Grabar' }).click()
  await panel.evaluate(() => globalThis.silence())
  expect(await panel.evaluate(() => globalThis.starts)).toBe(2)
  await panel.evaluate(() => globalThis.fail('audio-capture'))
  await expect(panel.getByText('No se encontró un micrófono conectado.')).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Grabar' })).toBeVisible()
})

test('el diagnóstico no incluye nada de lo escrito', async ({ chart, context, panel }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await box(chart, 'motivo').fill('SECRETO')
  await panel.getByText('Comprobar que todo funciona').click()
  await panel.bringToFront()
  await panel.screenshot({ path: 'test-results/comprobar.png' })
  await panel.getByRole('button', { name: 'Copiar diagnóstico' }).click()
  await expect(panel.getByRole('status')).toContainText('Diagnóstico copiado')
  const report = await panel.evaluate(() => navigator.clipboard.readText())
  expect(report).toContain('Motivo de la Consulta')
  expect(report).not.toContain('SECRETO')
  expect(report).not.toContain('Ficticia')
})

test('pide el micrófono en una pestaña y descarga la voz una sola vez', async ({ context, panel }) => {
  await panel.evaluate(() => globalThis.setMicrophone('prompt'))
  const opened = context.waitForEvent('page')
  await panel.getByRole('button', { name: 'Grabar' }).click()
  const permission = await opened
  await expect(permission).toHaveURL(/voice\/permission\.html$/)
  await permission.screenshot({ path: 'test-results/permiso.png' })
  await permission.close()

  await panel.addInitScript(() => (globalThis.voiceStatus = 'downloadable'))
  await panel.reload()
  await expect(panel.locator('#check-voice')).toHaveText('Se descarga al grabar')
  await panel.getByRole('button', { name: 'Grabar' }).click()
  await expect(panel.getByRole('button', { name: 'Detener' })).toBeVisible()
  await expect(panel.locator('#check-voice')).toHaveText('Lista, sin internet')
})
