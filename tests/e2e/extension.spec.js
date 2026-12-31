import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { FIELDS } from '../../extension/fields.js'
import { chromium, expect, test as base } from '@playwright/test'

const extensionPath = fileURLToPath(new URL('../../extension', import.meta.url))
const demoUrl = new URL('../../extension/demo/', import.meta.url)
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
    static available = async ({ langs, processLocally, quality }) => {
      if (!processLocally) throw new Error('La voz nunca debe salir del equipo')
      if (langs[0] !== 'es-ES' || quality === 'command') return 'unavailable'
      if (quality === 'conversation') return globalThis.bestVoice ?? 'unavailable'
      return globalThis.voiceStatus ?? 'available'
    }
    static install = async ({ quality }) => {
      if (quality === 'conversation') return false
      globalThis.voiceStatus = 'available'
      return true
    }
    start() {
      if (this.processLocally !== true) throw new Error('La voz nunca debe salir del equipo')
      globalThis.starts = (globalThis.starts ?? 0) + 1
      globalThis.hints = this.phrases?.length ?? 0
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

  // La IA responde lo que cada prueba le indique con `answer`, y "nada" al resto.
  globalThis.aiAnswers = {}
  const session = {
    clone: async () => session,
    append: async () => {},
    destroy() {},
    async prompt(ask) {
      if (globalThis.aiFails) throw new Error('kErrorUnknown')
      globalThis.asked = [...(globalThis.asked ?? []), ask]
      if (ask.startsWith('Consulta:')) return globalThis.aiHints ?? 'nada'
      await globalThis.aiPause
      if (ask.includes('El médico dictó')) return globalThis.aiFixes?.shift() ?? 'nada'
      return globalThis.aiAnswers[ask] ?? 'Nada'
    },
  }
  globalThis.LanguageModel = {
    availability: async () => globalThis.aiStatus ?? 'available',
    create: async () => session,
  }
}

const test = base.extend({
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      viewport: { width: 1100, height: 900 },
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
      ],
    })
    await context.addInitScript(fakeVoice)
    await context.route(`${DEMO_URL}**`, async (route) => {
      const isScript = route.request().url().endsWith('.js')
      await route.fulfill({
        contentType: isScript ? 'text/javascript' : 'text/html',
        body: await readFile(new URL(isScript ? 'ficha.js' : 'ficha.html', demoUrl), 'utf8'),
      })
    })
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
      globalThis.realQuery = query
      chrome.tabs.query = () => query({ url: 'https://demo.philaxmed.cl/*' })
    })
    await panel.goto(`chrome-extension://${id}/panel/panel.html`)
    await chart.bringToFront()
    await use(panel)
  },
})

const box = (page, name) => page.locator(`[data-test=${name}]`)
/** Lo que hay en una lista permanente de la ficha. */
const items = (chart, list) => chart.locator(`.permanentInformationWidget-${list}Widget .objectDiv-label`)
const field = (panel, name) => panel.getByLabel(name, { exact: true })
const say = (panel, text, isFinal) => panel.evaluate(([t, f]) => globalThis.say(t, f), [text, isFinal])

/** Lo que responderá la IA, por campo. Anamnesis tiene tres preguntas: lo que contó, sus hábitos y el examen físico. */
const answer = (panel, byField) =>
  panel.evaluate(
    (answers) => Object.assign(globalThis.aiAnswers, answers),
    Object.fromEntries(
      Object.entries(byField).flatMap(([id, texts]) =>
        [texts].flat().map((text, index) => [FIELDS.find((f) => f.id === id).questions[index].ask, text]),
      ),
    ),
  )
const openSettings = (panel) => panel.getByRole('button', { name: 'Ajustes' }).click()
const closeSettings = (panel) => panel.getByRole('button', { name: 'Volver' }).click()
const reviewFirst = async (panel) => {
  await openSettings(panel)
  await panel.getByLabel('Escribir en la ficha al terminar de grabar').uncheck()
  await closeSettings(panel)
}
const startRecording = async (panel, ...phrases) => {
  await panel.getByRole('button', { name: 'Grabar' }).click()
  await expect(panel.getByRole('button', { name: 'Detener' })).toBeVisible()
  for (const phrase of phrases) await say(panel, phrase)
}
const record = async (panel, ...phrases) => {
  await startRecording(panel, ...phrases)
  await panel.getByRole('button', { name: 'Detener' }).click()
}

/** Philaxmed necesita una pausa entre una ventana y otra, así que escribir las listas toma segundos. */
const SLOW = { timeout: 25_000 }

test('reparte una conversación libre, la escribe en la ficha y pide revisar', async ({ chart, panel }) => {
  await expect(panel.getByRole('heading', { level: 1 })).toHaveText('Paciente Ficticia Uno')
  await answer(panel, {
    motivo: 'Nariz tapada',
    anamnesis: ['Hace dos semanas\nNiega alergia a medicamentos', '', 'Tabique desviado a la derecha'],
    hipotesis: 'Sinusitis',
    examenes: 'Lavados nasales',
    tratamiento: 'Lavados nasales',
    indicaciones: 'Control en 10 días',
    alergias: 'Penicilina, ronchas',
    enfermedades: 'Diabetes',
  })
  await startRecording(panel, 'qué la trae por acá', 'hace dos semanas ando con la nariz tapada')
  await say(panel, 'es alér', false)
  await expect(panel.locator('#live')).toHaveText('es alér')
  await say(panel, 'es alérgica a algo')
  await say(panel, 'sí a la penicilina me salen ronchas')
  await say(panel, 'el tabique está desviado a la derecha')
  await expect(panel.getByText('el tabique está desviado a la derecha')).toBeVisible()
  await say(panel, 'es una sinusitis haga lavados nasales y la veo en 10 días')
  await panel.screenshot({ path: 'test-results/grabando.png' })
  await panel.getByRole('button', { name: 'Detener' }).click()

  const review = panel.getByRole('alert')
  await expect(review).toHaveText('Ficha escrita. Revísala.', SLOW)
  await expect(field(panel, 'Motivo de la consulta')).toBeHidden()
  await expect(panel.getByRole('button', { name: 'Agregar o corregir' })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Grabar' })).toBeHidden()
  await panel.screenshot({ path: 'test-results/revision.png', fullPage: true })

  await expect(box(chart, 'motivo')).toHaveValue('Obstrucción nasal.')
  await expect(box(chart, 'anamnesis')).toHaveValue(
    'Hace dos semanas.\n\nExamen físico: Tabique desviado a la derecha.\n\nPlan: Lavados nasales. Control en 10 días.',
  )
  await expect(box(chart, 'tratamiento')).toHaveValue('Lavados nasales.')
  await expect(box(chart, 'hipotesis')).toHaveText('• Sinusitis')
  await expect(box(chart, 'indicaciones')).toHaveAttribute('title', 'Control en 10 días')
  await expect(items(chart, 'allergies')).toHaveText(['• Penicilina, ronchas'])
  await expect(items(chart, 'seriousDiseases')).toHaveCount(0)
  for (const name of ['notas', 'permanente']) await expect(box(chart, name)).toHaveValue('')
  await expect(box(chart, 'examenes')).toHaveText('')
  // Solo aprieta botones que abren o guardan esos campos: nunca "Terminar Consulta" ni imprimir.
  expect(await chart.evaluate(() => window.clicks)).toEqual([
    'new',
    'objectDivWidget-addButton',
    'newConsultation-focusButton',
    'Todos', // la lista donde se busca el código del diagnóstico
    'indications',
    'Receta',
    'Medicamentos favoritos',
    'Next',
  ])

  // Lo que la IA inventó no se escribe, pero se ve. Y cada dato muestra la frase de donde salió.
  await expect(panel.getByText('¿Agrego “Niega alergia a medicamentos” a Anamnesis')).toBeVisible()
  await panel.getByRole('button', { name: 'Todo lo que entendí' }).click()
  await expect(panel.getByText('Diabetes')).toBeHidden()
  await expect(panel.getByText('“sí a la penicilina me salen ronchas”', { exact: true })).toBeVisible()
  await expect(panel.locator('.is-unused')).toHaveText(['qué la trae por acá'])

  // Al pasar a otro paciente se limpia solo.
  await chart.getByRole('button', { name: 'Otro paciente' }).click()
  await expect(field(panel, 'Motivo de la consulta')).toHaveValue('')
  await expect(panel.locator('#talk')).toBeHidden()
})

test('agrega a las listas sin repetir, y lo dudoso entra solo con "Agregar"', async ({ chart, panel }) => {
  await answer(panel, {
    enfermedades: ['Hipertensión', 'Vesícula'],
    alergias: 'Látex',
    familiares: 'Mamá: diabetes',
    medicamentos: 'Losartán de 50\nAspirina',
  })
  await record(
    panel,
    'soy hipertensa tomo losartán de 50 aspirina y me operaron de la vesícula',
    'mi mamá tiene diabetes',
  )
  await expect(panel.getByRole('alert')).toBeVisible(SLOW)
  await expect(items(chart, 'seriousDiseases')).toHaveText(['• Hipertensión', '• Operación: Colecistectomía'])
  await expect(items(chart, 'familiarDiseases')).toHaveText(['• Madre: Diabetes'])
  await expect(items(chart, 'medicineConsumption')).toHaveText(['• Losartán de 50', '• Aspirina'])
  await expect(items(chart, 'medicineConsumption')).toHaveCount(2)

  const doubt = panel.getByRole('listitem', { name: '¿Agrego “Látex” a Alergias?' })
  await doubt.getByRole('button', { name: 'Sí', exact: true }).click()
  await expect(items(chart, 'allergies')).toHaveText(['• Látex'], SLOW)
  await expect(items(chart, 'seriousDiseases')).toHaveCount(2)
  await expect(items(chart, 'medicineConsumption')).toHaveCount(2)
  await expect(doubt).toBeHidden()
})

test('al terminar solo pide confirmar las dosis, y corregirlas aquí cambia la ficha y el plan', async ({
  chart,
  panel,
}) => {
  await answer(panel, {
    motivo: 'Ardor al orinar',
    tratamiento: 'Nitrofurantoína 100 cada 12 horas por 5 días',
    medicamentos: 'Losartán de 50',
  })
  await record(panel, 'me arde al orinar tomo losartán de 50', 'nitrofurantoína 100 cada 12 horas por 5 días')
  const doses = panel.locator('#doses')
  await expect(doses.locator('.dose')).toHaveText(['100', '50'], SLOW)
  await doses.getByRole('button', { name: 'Corregir' }).first().click()
  await panel.getByLabel('Escribe lo correcto').fill('Nitrofurantoína 100 cada 12 horas por 7 días')
  await doses.getByRole('button', { name: 'Guardar' }).click()
  await expect(box(chart, 'tratamiento')).toHaveValue(/por 7 días/, SLOW)
  await expect(box(chart, 'anamnesis')).toHaveValue(/Plan: Nitrofurantoína 100 cada 12 horas por 7 días/)
  await expect(doses.locator('.dose')).toHaveText(['50'])
  await doses.getByRole('checkbox').check({ force: true })
  await expect(doses).toBeHidden()
  await panel.getByRole('checkbox', { name: 'Haz tú la receta' }).click()
  await expect(panel.locator('#pending')).toBeHidden()
  // Al cerrar y abrir el panel no se pregunta de nuevo.
  await panel.reload()
  await expect(panel.getByRole('alert')).toContainText('Ficha escrita')
  await expect(doses).toBeHidden()
})

test('lo que el médico corrige o borra en Philaxmed se respeta al confirmar una duda', async ({
  chart,
  panel,
}) => {
  await answer(panel, {
    motivo: 'Dolor de oído',
    tratamiento: 'Paracetamol de 500',
    alergias: 'Penicilina\nLátex',
  })
  await record(panel, 'me duele el oído soy alérgico a la penicilina', 'tome paracetamol de 500')
  await expect(items(chart, 'allergies')).toHaveText(['• Penicilina'], SLOW)
  await expect(panel.locator('#doses .dose')).toHaveText(['500'], SLOW)

  await box(chart, 'tratamiento').fill('Paracetamol de 1 gramo')
  await expect(field(panel, 'Tratamiento')).toHaveValue('Paracetamol de 1 gramo')
  await expect(panel.locator('#doses')).toBeHidden()
  await box(chart, 'motivo').fill('')
  await chart.evaluate(() => {
    saved.allergies = []
    drawList('allergies')
  })
  await panel.getByRole('button', { name: 'Sí', exact: true }).click()
  await expect(items(chart, 'allergies')).toHaveText(['• Látex'], SLOW)
  await expect(panel.getByRole('alert')).toContainText('Ficha escrita', SLOW)
  await expect(box(chart, 'motivo')).toHaveValue('')
  await expect(box(chart, 'tratamiento')).toHaveValue('Paracetamol de 1 gramo')
})

test('en los medicamentos distingue otra dosis de otro remedio', async ({ chart, panel }) => {
  await reviewFirst(panel)
  const fill = panel.getByRole('button', { name: 'Rellenar la ficha' })
  const drugs = field(panel, 'Medicamentos que toma')
  await drugs.fill('Vitamina')
  await fill.click()
  await expect(items(chart, 'medicineConsumption')).toHaveText(['• Vitamina'], SLOW)
  await drugs.fill('Vitamina\nVitamina de 500\nVitamina D')
  await expect(fill).toBeEnabled(SLOW)
  await fill.click()
  await expect(items(chart, 'medicineConsumption')).toHaveText(['• Vitamina', '• Vitamina D'], SLOW)
})

test('destaca las dosis para la repasada, y la que el remedio no trae', async ({ panel }) => {
  await reviewFirst(panel)
  await field(panel, 'Medicamentos que toma').fill('Levotiroxina de 65 microgramos\nMetformina de 850')
  await expect(panel.locator('.dose')).toHaveText([
    'Levotiroxina 65 microgramos (no viene así)',
    'Metformina 850',
  ])
  await expect(panel.locator('.dose--odd')).toHaveCount(1)
  await panel.screenshot({ path: 'test-results/dosis.png' })
})

test('al seguir grabando ordena todo de nuevo sin tocar lo corregido a mano', async ({ chart, panel }) => {
  await answer(panel, { motivo: 'Dolor de oído', tratamiento: 'Gotas' })
  await record(panel, 'me duele el oído', 'use estas gotas')
  await panel.getByRole('button', { name: 'Todo lo que entendí' }).click()
  await field(panel, 'Motivo de la consulta').fill('Otalgia derecha')
  await field(panel, 'Motivo de la consulta').blur()
  await answer(panel, { tratamiento: 'Gotas por 7 días' })
  await expect(box(chart, 'motivo')).toHaveValue('Otalgia derecha', SLOW)
  await openDev(panel)
  await panel.getByLabel('Texto de prueba').fill('las gotas son por 7 días')
  await panel.getByRole('button', { name: 'Usar como consulta' }).click()
  await expect(box(chart, 'tratamiento')).toHaveValue('Gotas por 7 días.')
  await expect(box(chart, 'motivo')).toHaveValue('Otalgia derecha')
})

test('va ordenando mientras se graba, y al terminar vale lo último que se dijo', async ({ panel }) => {
  await answer(panel, { alergias: 'Penicilina, ronchas' })
  await startRecording(panel)
  await say(
    panel,
    'hola cómo está me duele la espalda desde el lunes sobre todo cuando me agacho en el trabajo',
  )
  await say(panel, 'es alérgico a algo')
  await say(panel, 'soy alérgico a la penicilina me salen ronchas en todo el cuerpo cada vez que la tomo')
  await say(panel, 'ya y vive solo o con alguien más en la casa cuénteme un poco')
  await expect.poll(() => panel.evaluate(() => globalThis.asked?.length ?? 0)).toBeGreaterThan(10)
  await expect(field(panel, 'Alergias')).toHaveValue('')
  await answer(panel, { alergias: 'Mariscos' })
  await say(panel, 'ahora que me acuerdo no era a la penicilina era a los mariscos')
  await panel.getByRole('button', { name: 'Detener' }).click()
  await expect(field(panel, 'Alergias')).toHaveValue('Mariscos')
})

test('sugiere varios diagnósticos mientras se graba, sin llevarlos a la ficha ni al historial', async ({
  chart,
  panel,
}) => {
  await answer(panel, { motivo: 'Orina con sangre' })
  await panel.evaluate(() => {
    globalThis.aiHints = 'cáncer de vejiga | orina con sangre, fumador\ncáncer de páncreas | orina con sangre'
  })
  await openSettings(panel)
  await panel.getByLabel('Sugerir diagnósticos durante la consulta').check()
  await closeSettings(panel)
  await startRecording(
    panel,
    'Hace tres semanas que estoy orinando con sangre y no me duele nada.',
    '¿Usted fuma?',
    'Sí, una cajetilla al día hace cuarenta años.',
  )
  const hints = panel.getByRole('region', { name: 'Podría ser' })
  await expect(hints.locator('.hints__name')).toHaveText([
    'cáncer de vejiga',
    'cáncer de riñón',
    'cálculo renal',
    'cistitis',
  ])
  await expect(hints.locator('.hints__quote')).toHaveText([/orinando con sangre/])
  await panel.screenshot({ path: 'test-results/sugerencias.png' })
  await panel.getByRole('button', { name: 'Detener' }).click()
  await expect(panel.getByRole('alert')).toHaveText('Ficha escrita. Revísala.', SLOW)
  await expect(hints).toBeVisible()
  await panel.screenshot({ path: 'test-results/sugerencias-revision.png' })
  await expect(box(chart, 'hipotesis')).toHaveText('')
  const kept = await panel.evaluate(() => chrome.storage.local.get(null))
  const history = Object.entries(kept).filter(([key]) => key.startsWith('history:'))
  expect(history.length).toBeGreaterThan(0)
  expect(JSON.stringify(history)).not.toContain('vejiga')
  await panel.getByRole('button', { name: 'Terminar y empezar otra' }).click()
  await expect(hints).toBeHidden()
})

test('si no se marcan en Ajustes, no hay sugerencias ni se le preguntan a la IA', async ({ panel }) => {
  await record(panel, 'Hace tres semanas que estoy orinando con sangre y no me duele nada, y fumo hace años.')
  await expect(panel.getByRole('button', { name: 'Detener' })).toBeHidden()
  await expect.poll(() => panel.evaluate(() => globalThis.asked?.length ?? 0)).toBeGreaterThan(3)
  await expect(panel.locator('#hints')).toBeHidden()
  expect(await panel.evaluate(() => globalThis.asked.some((ask) => ask.startsWith('Consulta:')))).toBe(false)
})

test('si la IA falla, la conversación queda y se puede ordenar de nuevo', async ({ chart, panel }) => {
  await answer(panel, { motivo: 'Dolor de oído' })
  await panel.evaluate(() => (globalThis.aiFails = true))
  await record(panel, 'me duele el oído')
  await expect(panel.getByText('No se pudo ordenar.')).toBeVisible()
  await panel.reload()
  await answer(panel, { motivo: 'Dolor de oído' })
  await panel.getByRole('button', { name: 'Intentar de nuevo' }).click()
  await expect(box(chart, 'motivo')).toHaveValue('Otalgia.')
})

test('si la IA ya está descargada dice que la carga, aunque Chrome avise de una descarga', async ({
  panel,
}) => {
  await answer(panel, { motivo: 'Dolor de oído' })
  await panel.evaluate(() => {
    const create = LanguageModel.create
    LanguageModel.create = async ({ monitor, ...options }) => {
      const target = new EventTarget()
      monitor(target)
      await new Promise((resolve) => (globalThis.endLoading = resolve))
      target.dispatchEvent(Object.assign(new Event('downloadprogress'), { loaded: 1 }))
      await new Promise((resolve) => (globalThis.endLoading = resolve))
      return create(options)
    }
  })
  await record(panel, 'me duele el oído')
  await expect(panel.getByText('Preparando…')).toBeVisible()
  await panel.evaluate(() => globalThis.endLoading())
  await panel.waitForTimeout(200)
  await expect(panel.getByText('Preparando…')).toBeVisible()
  await expect(panel.getByText('Descargando la IA')).toHaveCount(0)
  // La IA de las correcciones se carga después con este mismo aviso.
  await panel.evaluate(() => globalThis.endLoading())
  await expect(field(panel, 'Motivo de la consulta')).toHaveValue('Otalgia.')
})

test('en un computador sin IA lo explica y deja la conversación', async ({ panel }) => {
  await panel.evaluate(() => {
    globalThis.aiStatus = 'unavailable'
    LanguageModel.create = async () => Promise.reject(new Error('NotSupportedError'))
  })
  await record(panel, 'me duele el oído')
  await expect(panel.getByText('Este computador no puede ordenar la conversación.')).toBeVisible()
  await expect(panel.getByText('me duele el oído')).toBeVisible()
})

test('lo ya escrito no pasa a la consulta siguiente, ni del mismo paciente ni de otro', async ({
  chart,
  panel,
}) => {
  await answer(panel, { motivo: 'Dolor de oído' })
  await record(panel, 'me duele el oído')
  await expect(panel.getByRole('alert')).toContainText('Ficha escrita')
  await chart.getByRole('button', { name: 'Terminar Consulta' }).click()
  await expect(panel.getByRole('heading', { level: 1 })).toHaveText('Abre una consulta nueva')
  await chart.getByRole('button', { name: 'Nueva Consulta' }).click()
  await expect(panel.getByRole('button', { name: 'Grabar' })).toBeVisible()
  await expect(field(panel, 'Motivo de la consulta')).toHaveValue('')

  await answer(panel, { motivo: 'Control' })
  await record(panel, 'vengo a control')
  await expect(panel.getByRole('alert')).toContainText('Ficha escrita')
  await expect(box(chart, 'motivo')).toHaveValue('Control.')
  await chart.getByRole('button', { name: 'Otro paciente' }).click()
  await expect(panel.getByRole('button', { name: 'Grabar' })).toBeVisible()
  await expect(field(panel, 'Motivo de la consulta')).toHaveValue('')
  await expect(panel.locator('#talk')).toBeHidden()
})

test('terminar guarda y deja el panel limpio, y no vuelve a escribir en esa consulta', async ({
  chart,
  panel,
}) => {
  const finish = panel.getByRole('button', { name: 'Terminar y empezar otra' })
  const saved = panel.getByText('Consulta guardada')
  await answer(panel, { motivo: 'Dolor de oído' })
  await record(panel, 'me duele el oído')
  await finish.click()
  await expect(saved).toBeVisible()
  await expect(panel.getByRole('heading', { level: 1 })).toHaveText('Abre una consulta nueva')
  await expect(panel.getByRole('button', { name: 'Grabar' })).toBeVisible()
  for (const name of ['Agregar o corregir', 'Terminar y empezar otra'])
    await expect(panel.getByRole('button', { name })).toBeHidden()
  expect(await chart.evaluate(() => window.clicks)).not.toContain('finish')

  // Un clic por error se deshace, también después de cerrar el panel.
  await panel.reload()
  await panel.getByRole('button', { name: 'Deshacer' }).click()
  await expect(panel.getByRole('alert')).toContainText('Ficha escrita')
  await expect(field(panel, 'Motivo de la consulta')).toHaveValue('Otalgia.')
  await finish.click()

  // Se grabó al siguiente sin cambiar la ficha: no va a la del anterior.
  await answer(panel, { motivo: 'Control', alergias: 'Penicilina' })
  await record(panel, 'vengo a control soy alérgico a la penicilina')
  await expect(field(panel, 'Motivo de la consulta')).toHaveValue('Control.')
  await expect(box(chart, 'motivo')).toHaveValue('Otalgia.')
  await expect(items(chart, 'allergies')).toHaveCount(0)
  await chart.getByRole('button', { name: 'Otro paciente' }).click()
  await expect(panel.getByText('¿Es la consulta de Paciente Ficticio Dos?')).toBeVisible()
  await panel.getByRole('button', { name: 'Rellenar la ficha' }).click()
  await expect(box(chart, 'motivo')).toHaveValue('Control.')
  await expect(items(chart, 'allergies')).toHaveText(['• Penicilina'], SLOW)
})

test('un borrador con algo sin pasar avisa al abrir otra consulta del mismo paciente', async ({
  chart,
  panel,
}) => {
  await answer(panel, { motivo: 'Dolor de oído', examenes: 'Audiometría' })
  await record(panel, 'me duele el oído', 'hágase una audiometría')
  await expect(panel.locator('#pending')).toContainText('Audiometría')
  await chart.getByRole('button', { name: 'Terminar Consulta' }).click()
  await expect(panel.getByRole('heading', { level: 1 })).toHaveText('Abre una consulta nueva')
  await chart.getByRole('button', { name: 'Nueva Consulta' }).click()
  await expect(panel.getByText('ya se escribió en otra consulta de Paciente Ficticia Uno')).toBeVisible()
  // Hasta decidir qué hacer con él, no se graba encima ni se escribe.
  for (const name of ['Rellenar la ficha', 'Grabar', 'Agregar o corregir'])
    await expect(panel.getByRole('button', { name })).toBeHidden()
  await expect(box(chart, 'motivo')).toHaveValue('')
  await panel.getByRole('button', { name: 'Borrar', exact: true }).click()
  await expect(panel.getByRole('button', { name: 'Grabar' })).toBeEnabled()
})

for (const moment of ['graba', 'ordena'])
  test(`si cambia el paciente mientras se ${moment}, no escribe ni pierde lo conversado`, async ({
    chart,
    panel,
  }) => {
    await answer(panel, { motivo: 'Dolor de oído' })
    await panel.evaluate(() => {
      globalThis.aiPause = new Promise((go) => (globalThis.resumeAI = go))
    })
    await startRecording(panel, 'me duele el oído')
    const stop = () => panel.getByRole('button', { name: 'Detener' }).click()
    if (moment === 'ordena') await stop()
    await chart.getByRole('button', { name: 'Otro paciente' }).click()
    await expect(panel.getByRole('alert')).toContainText('Esta grabación es de Paciente Ficticia Uno')
    if (moment === 'graba') await stop()
    await panel.evaluate(() => globalThis.resumeAI())
    await expect(field(panel, 'Motivo de la consulta')).toHaveValue('Otalgia.')
    await expect(panel.getByRole('alert')).toContainText('Esta grabación es de Paciente Ficticia Uno')
    await expect(box(chart, 'motivo')).toHaveValue('')
  })

test('con "escribir al terminar" desmarcado, espera el botón', async ({ chart, panel }) => {
  await reviewFirst(panel)
  // Recargar antes de que Chrome guarde la opción la perdería.
  await expect
    .poll(() => panel.evaluate(async () => (await chrome.storage.local.get('autoFill')).autoFill))
    .toBe(false)
  await panel.reload()
  await answer(panel, { motivo: 'Dolor de oído' })
  await record(panel, 'me duele el oído')
  await expect(box(chart, 'motivo')).toHaveValue('')
  await panel.getByRole('button', { name: 'Rellenar la ficha' }).click()
  await expect(panel.getByRole('status')).toContainText('1 campo quedó en la ficha.')
  await expect(box(chart, 'motivo')).toHaveValue('Otalgia.')
})

test('no pisa lo que ya estaba escrito, pero sí corrige lo suyo', async ({ chart, panel }) => {
  await reviewFirst(panel)
  await box(chart, 'motivo').fill('Escrito por el médico')
  await field(panel, 'Motivo de la consulta').fill('Otro motivo')
  await field(panel, 'Tratamiento').fill('Reposo')
  const fill = panel.getByRole('button', { name: 'Rellenar la ficha' })
  await fill.click()
  await expect(panel.getByRole('status')).toContainText('Falta: Motivo de la consulta')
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
  await reviewFirst(panel)
  await box(chart, 'motivo').evaluate((el) => el.addEventListener('change', () => (el.value = '')))
  await field(panel, 'Motivo de la consulta').fill('Dolor')
  await panel.getByRole('button', { name: 'Rellenar la ficha' }).click()
  await expect(panel.getByText('No quedó igual')).toBeVisible()
})

test('en consultas anteriores no se puede rellenar', async ({ chart, panel }) => {
  await reviewFirst(panel)
  await field(panel, 'Motivo de la consulta').fill('Dolor')
  await chart.getByRole('button', { name: 'Consultas Anteriores' }).click()
  await expect(panel.getByRole('heading', { level: 1 })).toHaveText('Abre una consulta nueva')
  await expect(panel.getByRole('button', { name: 'Rellenar la ficha' })).toBeDisabled()
})

test('el borrador de un paciente no entra en la ficha de otro', async ({ chart, panel }) => {
  await expect(panel.getByRole('heading', { level: 1 })).toHaveText('Paciente Ficticia Uno')
  await reviewFirst(panel)
  await field(panel, 'Motivo de la consulta').fill('Dolor')
  await chart.getByRole('button', { name: 'Otro paciente' }).click()
  await expect(panel.getByRole('alert')).toContainText('Esta grabación es de Paciente Ficticia Uno')
  await panel.screenshot({ path: 'test-results/otro-paciente.png' })
  await expect(panel.getByRole('button', { name: 'Rellenar la ficha' })).toBeHidden()
  await panel.getByRole('button', { name: 'Usar en esta ficha' }).click()
  await panel.getByRole('button', { name: 'Rellenar la ficha' }).click()
  await expect(box(chart, 'motivo')).toHaveValue('Dolor')
})

test('sin Philaxmed abierto se graba igual y el borrador sobrevive al cerrar', async ({ chart, panel }) => {
  await chart.goto('about:blank')
  await expect(panel.getByRole('heading', { level: 1 })).toHaveText('Abre Philaxmed')
  await answer(panel, { examenes: 'Audiometría' })
  await record(panel, 'hágase una audiometría')
  await expect(field(panel, 'Exámenes')).toHaveValue('Audiometría.')
  await panel.reload()
  await expect(field(panel, 'Exámenes')).toHaveValue('Audiometría.')
})

test('sigue escuchando tras un silencio y explica los errores', async ({ panel }) => {
  await panel.getByRole('button', { name: 'Grabar' }).click()
  await expect(panel.getByRole('button', { name: 'Detener' })).toBeVisible()
  await panel.evaluate(() => globalThis.silence())
  expect(await panel.evaluate(() => globalThis.starts)).toBe(2)
  await panel.evaluate(() => globalThis.fail('audio-capture'))
  await expect(panel.getByText('No se encontró un micrófono conectado.')).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Grabar' })).toBeVisible()
})

test('le da vocabulario médico a la voz, y sigue sin él si Chrome no lo acepta', async ({ panel }) => {
  await panel.getByRole('button', { name: 'Grabar' }).click()
  await expect(panel.getByRole('button', { name: 'Detener' })).toBeVisible()
  expect(await panel.evaluate(() => globalThis.hints)).toBeGreaterThan(100)
  await panel.evaluate(() => globalThis.fail('phrases-not-supported'))
  expect(await panel.evaluate(() => [globalThis.starts, globalThis.hints])).toEqual([2, 0])
  await say(panel, 'me duele el oído')
  await expect(panel.getByText('me duele el oído')).toBeVisible()
})

/** Deja la voz precisa como descargada, con un modelo de mentira que transcribe `heard`, un tramo cada vez. */
const installPreciseVoice = async (panel, heard, model = 'COHERE') => {
  await panel.addInitScript(() =>
    Object.defineProperty(navigator, 'deviceMemory', { value: 16, configurable: true }),
  )
  await panel.evaluate(async (name) => {
    const { [name]: model, keyOf } = await import('/voice/model.js')
    const cache = await caches.open(model.cache)
    for (const file of Object.values(model.files)) await cache.put(keyOf(file), new Response('x'))
  }, model)
  await panel.addInitScript((lines) => {
    globalThis.Worker = class {
      constructor() {
        setTimeout(() => this.onmessage({ data: { ready: true } }))
      }
      postMessage({ id }) {
        setTimeout(() => this.onmessage({ data: { id, ...lines[id] } }), 300)
      }
      terminate() {
        globalThis.workersClosed = (globalThis.workersClosed ?? 0) + 1
      }
    }
  }, heard)
  await panel.reload()
}

test('ofrece la voz precisa, y si la descarga falla se sigue con la de Chrome', async ({
  context,
  panel,
}) => {
  await context.route('https://huggingface.co/**', (route) => route.fulfill({ body: 'cortado' }))
  await expect(panel.locator('#precise')).toContainText('Voz más precisa')
  await panel.screenshot({ path: 'test-results/voz-precisa.png' })
  await panel.getByRole('button', { name: 'Descargar' }).click()
  await expect(panel.locator('#precise')).toContainText('No se pudo descargar')
  await startRecording(panel, 'me duele la garganta')
  await expect(panel.locator('#talk-lines')).toHaveText('me duele la garganta')
})

test('con la voz liviana ya descargada la usa, y ofrece la mejor si el computador puede', async ({
  panel,
}) => {
  await installPreciseVoice(panel, [], 'PARAKEET')
  await expect(panel.locator('#check-voice')).toHaveText('Precisa, lista y sin internet')
  await expect(panel.locator('#precise')).toContainText('Voz más precisa (4,3 GB)')
  await panel.addInitScript(() => Object.defineProperty(navigator, 'deviceMemory', { value: 8 }))
  await panel.reload()
  await expect(panel.locator('#check-voice')).toHaveText('Precisa, lista y sin internet')
  await expect(panel.locator('#precise')).toBeHidden()
})

test('con la voz precisa descargada transcribe con ella y espera el último tramo', async ({ panel }) => {
  await installPreciseVoice(panel, [{ text: '¿Qué le pasa? Me duele la garganta.' }, { error: 'x' }])
  await expect(panel.locator('#precise')).toBeHidden()
  await answer(panel, { motivo: 'Dolor de garganta' })
  await reviewFirst(panel)
  await panel.getByRole('button', { name: 'Grabar' }).click()
  // El micrófono de mentira de Chrome suena con un pito cada segundo.
  await panel.waitForTimeout(3000)
  await panel.getByRole('button', { name: 'Detener' }).click()
  await expect(panel.locator('#live')).toContainText('Terminando de transcribir')
  await expect(field(panel, 'Motivo de la consulta')).toHaveValue('Odinofagia.')
  await expect(panel.locator('#talk-lines p').first()).toHaveText('¿Qué le pasa?')
  expect(await panel.evaluate(() => [globalThis.workersClosed, globalThis.starts])).toEqual([1, undefined])

  await openSettings(panel)
  await expect(panel.locator('#check-voice')).toHaveText('Precisa, lista y sin internet')
  await panel.getByLabel('Usar la voz precisa').uncheck()
  await expect(panel.locator('#check-voice')).toHaveText('Lista, sin internet. Nivel dictado')
})

test('si la mejor voz no se puede descargar, usa la siguiente', async ({ panel }) => {
  await panel.addInitScript(() => (globalThis.bestVoice = 'downloadable'))
  await panel.reload()
  await expect(panel.locator('#check-voice')).toHaveText('Se descarga al grabar')
  await panel.getByRole('button', { name: 'Grabar' }).click()
  await expect(panel.getByRole('button', { name: 'Detener' })).toBeVisible()
  await expect(panel.locator('#check-voice')).toHaveText('Lista, sin internet. Nivel dictado')
})

test('copia la prueba completa en una imagen o como texto', async ({ context, panel }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await answer(panel, { motivo: 'Nariz tapada', alergias: 'Látex' })
  await reviewFirst(panel)
  await record(panel, 'hace una semana no mentira dos semanas ando con la nariz tapada', 'es alérgico a algo')
  await openSettings(panel)
  await panel.getByText('Developer Settings').click()
  await panel.getByRole('button', { name: 'Copiar como texto' }).click()
  await expect(panel.locator('#dev-done')).toContainText('Texto copiado')
  const text = await panel.evaluate(() => navigator.clipboard.readText())
  for (const part of [
    'FichaVoz 0.',
    'Tardó',
    'Obstrucción nasal.',
    'No escribí “Látex”',
    '› hace dos semanas ando',
  ])
    expect(text).toContain(part)
  expect(text).not.toContain('Paciente Ficticia Uno')
  await panel.getByRole('button', { name: 'Copiar imagen' }).click()
  await expect(panel.locator('#dev-done')).toContainText('Imagen copiada')
  const image = await panel.evaluate(async () => {
    const [item] = await navigator.clipboard.read()
    const bytes = new Uint8Array(await (await item.getType('image/png')).arrayBuffer())
    return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))
  })
  await writeFile('test-results/prueba.png', Buffer.from(image, 'base64'))
})

test('no pierde lo último que se oyó si Chrome corta antes de confirmarlo', async ({ panel }) => {
  await startRecording(panel)
  await say(panel, 'me duele el oído', false)
  await panel.evaluate(() => globalThis.silence())
  await expect(panel.locator('#talk-lines p')).toHaveText(['me duele el oído'])
})

test('el diagnóstico no incluye nada de lo escrito', async ({ chart, context, panel }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await box(chart, 'motivo').fill('SECRETO')
  await openSettings(panel)
  await panel.getByText('Developer Settings').click()
  await panel.bringToFront()
  await panel.screenshot({ path: 'test-results/comprobar.png' })
  await panel.getByRole('button', { name: 'Copiar diagnóstico' }).click()
  await expect(panel.locator('#dev-done')).toContainText('Diagnóstico copiado')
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
  await expect(panel.locator('#check-voice')).toHaveText('Lista, sin internet. Nivel dictado')
})

/** Enchufa micrófonos de mentira; el de mentira de Chrome suena con un pito cada segundo. */
const plugMicrophones = (panel, ...names) =>
  panel.evaluate((labels) => {
    navigator.mediaDevices.enumerateDevices = async () =>
      ['default', ...labels].map((label) => ({ kind: 'audioinput', deviceId: `id-${label}`, label }))
    const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = ({ audio }) => {
      globalThis.asked = audio.deviceId?.exact
      return globalThis.muted
        ? new AudioContext().createMediaStreamDestination().stream
        : open({ audio: true })
    }
    navigator.mediaDevices.dispatchEvent(new Event('devicechange'))
  }, names)

test('graba con el micrófono elegido, y con otro si ese no está conectado', async ({ panel }) => {
  await plugMicrophones(panel, 'Yeti (046d:0ab7)', 'Webcam')
  await expect(panel.locator('#mic-notice')).toBeHidden()
  await openSettings(panel)
  await panel.getByLabel('Micrófono', { exact: true }).selectOption('Yeti')
  await closeSettings(panel)
  await startRecording(panel, 'me duele el oído')
  expect(await panel.evaluate(() => globalThis.asked)).toBe('id-Yeti (046d:0ab7)')
  await panel.reload()
  await plugMicrophones(panel, 'Webcam')
  await expect(panel.locator('#mic-name')).toHaveText('Yeti no está conectado')
  await panel.getByRole('button', { name: 'Grabar' }).click()
  await expect(panel.getByRole('button', { name: 'Detener' })).toBeVisible()
  expect(await panel.evaluate(() => globalThis.asked)).toBeUndefined()
})

test('prueba el micrófono: muestra lo que entendió, o que no llega sonido', async ({ panel }) => {
  await plugMicrophones(panel, 'Yeti')
  await panel.evaluate(() => (globalThis.muted = true))
  await record(panel)
  await panel.getByRole('button', { name: 'Probar micrófono' }).click()
  await panel.getByRole('button', { name: 'Terminar' }).click()
  await panel.evaluate(() => {
    globalThis.muted = false
    delete globalThis.say
  })
  await panel.getByRole('button', { name: 'Probar', exact: true }).click()
  await expect(panel.locator('#mic-result')).toContainText('Di una frase')
  await expect.poll(() => panel.evaluate(() => typeof globalThis.say)).toBe('function')
  await say(panel, 'me duele el oído hace tres días')
  await panel.getByRole('button', { name: 'Terminar' }).click()
  await expect(panel.locator('#mic-result')).toHaveText('Funciona. Oí “me duele el oído hace tres días”')
  await panel.evaluate(() => (globalThis.muted = true))
  await panel.getByRole('button', { name: 'Probar', exact: true }).click()
  await expect(panel.locator('#mic-result')).toContainText('No llega sonido', { timeout: 20_000 })
  await closeSettings(panel)
  await expect(panel.locator('#talk')).toBeHidden()
})

test('guarda lo conversado en la carpeta elegida y lo muestra en el historial', async ({
  context,
  panel,
}) => {
  await answer(panel, { motivo: 'Nariz tapada' })
  await record(panel, 'vengo por la nariz tapada')
  await expect(panel.getByRole('alert')).toBeVisible(SLOW)
  await expect(panel.locator('#history-state')).toHaveText('Falta elegir la carpeta')

  const history = await context.newPage()
  // El selector de carpetas no se puede manejar desde una prueba: se usa la carpeta privada del navegador.
  await history.addInitScript(() => {
    globalThis.showDirectoryPicker = () => navigator.storage.getDirectory()
  })
  await history.goto(panel.url().replace('panel.html', 'history.html'))
  await history.getByRole('button', { name: 'Elegir carpeta' }).click()
  await expect(history.getByRole('status')).toContainText('Se guarda en')
  const files = () =>
    history.evaluate(async () =>
      (await Array.fromAsync((await navigator.storage.getDirectory()).keys())).sort(),
    )
  expect(await files()).toHaveLength(1)

  await history.getByText('Paciente Ficticia Uno').click()
  await expect(history.getByText('vengo por la nariz tapada')).toBeVisible()
  await expect(history.getByText('Obstrucción nasal.')).toBeVisible()
  await history.screenshot({ path: 'test-results/historial.png' })
  await history.getByLabel('Buscar paciente').fill('nadie')
  await expect(history.getByText('Ningún paciente con ese nombre.')).toBeVisible()
  await history.getByLabel('Buscar paciente').fill('')

  await history.getByText('Paciente Ficticia Uno').click()
  await history.getByRole('button', { name: 'Borrar' }).click()
  await history.getByRole('button', { name: 'Confirmar: borrar para siempre' }).click()
  await expect(history.getByText('Todavía no hay transcripciones guardadas.')).toBeVisible()
  expect(await files()).toEqual([])
})

test('las dudas se responden arriba: elegir, corregir, descartar y deshacer', async ({ chart, panel }) => {
  await answer(panel, { motivo: 'Dolor de oído', tratamiento: 'Amoxisilna de 500', alergias: 'Látex' })
  await record(panel, 'me duele el oído', 'tome amoxisilna de 500', 'es alérgico a algo')
  const doubts = panel.locator('#doubts > li')
  await expect(doubts).toHaveCount(2, SLOW)
  await expect(panel.getByRole('alert')).toBeVisible(SLOW)
  const [allergy, drug] = [doubts.nth(0), doubts.nth(1)]
  await expect(drug).toContainText('¿Dijiste “amoxicilina” o “amoxisilna”?')
  await panel.screenshot({ path: 'test-results/dudas.png' })

  await allergy.getByRole('button', { name: 'No', exact: true }).click()
  await expect(allergy).toContainText('No se agregó “Látex”')
  await allergy.getByRole('button', { name: 'Deshacer' }).click()
  // Se responden las dos seguidas, sin esperar a que se escriba la primera.
  await drug.getByRole('button', { name: 'Amoxicilina de 500' }).click()
  await panel.locator('#doubts').getByRole('button', { name: 'Corregir', exact: true }).click()
  await panel.getByLabel('Alergias: escribe lo correcto').fill('Látex, ronchas')
  await panel.getByRole('button', { name: 'Agregar', exact: true }).click()
  await expect(box(chart, 'tratamiento')).toHaveValue('Amoxicilina de 500', SLOW)
  await expect(items(chart, 'allergies')).toHaveText(['• Látex, ronchas'], SLOW)
  await expect(panel.locator('#doubts')).toBeHidden()
})

test('la hipótesis usa el código de Philaxmed y las indicaciones sus frases', async ({ chart, panel }) => {
  await reviewFirst(panel)
  const fill = panel.getByRole('button', { name: 'Rellenar la ficha' })
  await field(panel, 'Hipótesis diagnóstica').fill(
    'Hiperplasia prostática benigna\nCálculo ureteral derecho\nOtorrea\nSinusitis\nDescartar cáncer de próstata',
  )
  await field(panel, 'Indicaciones').fill('Control en una semana\nTomar mucha agua\nNo mojarse el oído')
  await fill.click()
  await expect(box(chart, 'indicaciones')).toHaveAttribute(
    'title',
    'No mojarse el oído | Con abundante líquido | Control en 1 semana',
    SLOW,
  )
  await expect(box(chart, 'hipotesis')).toHaveText(
    '• N40 - HIPERPLASIA DE LA PROSTATA • N201 - CALCULO DEL URETER: Cálculo ureteral derecho • H921 - OTORREA • Sinusitis • Descartar cáncer de próstata',
  )
})

/** Dicta una corrección; `answer` es lo que entendió la IA. */
const fix = async (panel, said, understood) => {
  await panel.evaluate((text) => (globalThis.aiFixes = [text]), understood)
  await panel.getByRole('button', { name: 'Agregar o corregir' }).click()
  await expect(panel.getByRole('button', { name: 'Detener' })).toBeVisible()
  await say(panel, said)
  await panel.getByRole('button', { name: 'Detener' }).click()
}

test('corrige varias cosas de una frase en la ficha, y cada una se puede deshacer', async ({
  chart,
  panel,
}) => {
  await answer(panel, {
    motivo: 'Dolor de oído',
    hipotesis: 'Sinusitis',
    tratamiento: 'Amoxicilina de 500 cada 8 horas por 7 días',
    alergias: 'Penicilina',
    enfermedades: 'Diabetes',
  })
  await record(
    panel,
    'me duele el oído soy alérgico a la penicilina y tengo diabetes',
    'es una sinusitis le dejo amoxicilina de 500 cada 8 horas por 7 días',
  )
  await expect(panel.getByRole('alert')).toBeVisible(SLOW)
  await expect(items(chart, 'seriousDiseases')).toHaveText(['• Diabetes'], SLOW)
  // El médico agregó algo a mano en Philaxmed: no se pierde.
  await box(chart, 'tratamiento').fill('Amoxicilina de 500 cada 8 horas por 7 días. Reposo de voz.')

  await fix(
    panel,
    'la amoxicilina es por 10 días no es diabético la alergia es al látex y es una otorrea no una sinusitis',
    `cambiar | Tratamiento | Amoxicilina de 500 cada 8 horas por 7 días | Amoxicilina de 500 cada 8 horas por 10 días
borrar | Enfermedades | Diabetes
cambiar | Alergias | Penicilina | Látex
cambiar | Diagnóstico | Sinusitis | Otorrea`,
  )
  await expect(panel.locator('.fix')).toHaveCount(4)
  await expect(panel.getByRole('alert')).toContainText('Ficha escrita', SLOW)
  await expect(box(chart, 'tratamiento')).toHaveValue(
    'Amoxicilina de 500 cada 8 horas por 10 días. Reposo de voz.',
  )
  await expect(box(chart, 'anamnesis')).toHaveValue('Plan: Amoxicilina de 500 cada 8 horas por 10 días.')
  await expect(box(chart, 'hipotesis')).toHaveText('• H921 - OTORREA', SLOW)
  await expect(items(chart, 'allergies')).toHaveText(['• Látex'], SLOW)
  await expect(items(chart, 'seriousDiseases')).toHaveCount(0)
  await panel.evaluate(() => scrollTo(0, 0))
  await panel.screenshot({ path: 'test-results/corregido.png' })

  await panel
    .getByRole('listitem')
    .filter({ hasText: 'Diabetes' })
    .getByRole('button', { name: 'Deshacer' })
    .click()
  await expect(items(chart, 'seriousDiseases')).toHaveText(['• Diabetes'], SLOW)
  await expect(items(chart, 'allergies')).toHaveText(['• Látex'])
  expect(await chart.evaluate(() => window.clicks)).not.toContain('finish')
})

test('una corrección no borra lo que ya estaba en las listas del paciente', async ({ chart, panel }) => {
  await chart.evaluate(() => {
    saved.allergies = ['Penicilina']
    drawList('allergies')
  })
  await answer(panel, { alergias: 'Penicilina' })
  await record(panel, 'soy alérgico a la penicilina')
  await expect(panel.getByRole('alert')).toBeVisible(SLOW)
  await fix(panel, 'no es alérgico a la penicilina', 'borrar | Alergias | Penicilina')
  await expect(panel.locator('#pending').getByText('Alergias')).toBeVisible(SLOW)
  await expect(items(chart, 'allergies')).toHaveText(['• Penicilina'])
})

test('lo que la IA inventa al corregir se pregunta, y lo que no entendió se dice', async ({
  chart,
  panel,
}) => {
  await answer(panel, { motivo: 'Dolor de oído' })
  await record(panel, 'me duele el oído')
  await expect(panel.getByRole('alert')).toBeVisible(SLOW)
  await panel.screenshot({ path: 'test-results/antes-de-corregir.png' })
  await panel.evaluate(() => (globalThis.aiFixes = []))
  await fix(
    panel,
    'agrega que ronca. y lo del hermano con marcapasos',
    'agregar | Alergias | Penicilina\nagregar | Anamnesis | Ronca',
  )
  await expect(panel.getByText('¿Agrego “Penicilina” a Alergias?')).toBeVisible()
  await expect(panel.getByText('No entendí “y lo del hermano con marcapasos”')).toBeVisible()
  await expect(box(chart, 'anamnesis')).toHaveValue('Ronca.')
  await panel.screenshot({ path: 'test-results/pregunta.png' })
  await panel.getByRole('button', { name: 'No', exact: true }).click()
  await expect(items(chart, 'allergies')).toHaveCount(0)
})

test('si la IA falla al corregir, no se pierde lo dictado ni cambia la ficha', async ({ chart, panel }) => {
  await answer(panel, { motivo: 'Dolor de oído' })
  await record(panel, 'me duele el oído')
  await expect(panel.getByRole('alert')).toBeVisible(SLOW)
  await panel.evaluate(() => (globalThis.aiFails = true))
  await fix(panel, 'es el oído izquierdo', '')
  await expect(panel.getByText('“es el oído izquierdo”')).toBeVisible()
  await expect(box(chart, 'motivo')).toHaveValue('Otalgia.')
})

test('la IA para corregir se carga una sola vez, apenas termina de ordenar', async ({ panel }) => {
  await answer(panel, { motivo: 'Dolor de oído', alergias: 'Penicilina' })
  await panel.evaluate(() => {
    const create = LanguageModel.create
    globalThis.loads = 0
    LanguageModel.create = async (options) => {
      globalThis.loads++
      return create(options)
    }
  })
  await record(panel, 'me duele el oído soy alérgico a la penicilina')
  await expect(panel.getByRole('alert')).toBeVisible(SLOW)
  expect(await panel.evaluate(() => globalThis.loads)).toBe(2)
  await fix(
    panel,
    'no es alérgico a la penicilina es a la dipirona',
    'cambiar | Alergias | Penicilina | Dipirona',
  )
  await expect(panel.locator('.fix')).toHaveCount(1, SLOW)
  expect(await panel.evaluate(() => globalThis.loads)).toBe(2)
})

test('los exámenes con código van a su orden, sin imprimir ni tocar lo que pidió el médico', async ({
  chart,
  panel,
}) => {
  await reviewFirst(panel)
  const fill = panel.getByRole('button', { name: 'Rellenar la ficha' })
  const exams = field(panel, 'Exámenes')
  await exams.fill('Urocultivo y creatinina. Ecografía testicular izquierda. Audiometría.')
  await fill.click()
  await expect(panel.getByText('Completa tú la orden')).toBeVisible(SLOW)
  await expect(box(chart, 'examenes')).toHaveText(
    '• ECOGRAFIA TESTICULAR (0404014) • UROCULTIVO, RECUENTO DE COLONIAS Y ANTIBIOGRAMA (0306011) • CREATININA EN SANGRE (0302023)',
  )
  expect(await chart.evaluate(() => window.orders.imaging.notes)).toBe('Ecografía testicular izquierda')

  // Al corregir, saca solo lo suyo.
  await exams.fill('Urocultivo. Orina completa. Ecografía testicular.')
  await fill.click()
  await expect(panel.getByText('Falta imprimir la orden')).toBeVisible(SLOW)
  await expect(box(chart, 'examenes')).toHaveText(
    '• ECOGRAFIA TESTICULAR (0404014) • UROCULTIVO, RECUENTO DE COLONIAS Y ANTIBIOGRAMA (0306011) • ORINA COMPLETA (0309022)',
  )
  expect(await chart.evaluate(() => window.orders.imaging.notes)).toBe('')
  expect(await chart.evaluate(() => window.clicks)).not.toContain('Imprimir órdenes')
})

test('no agrega exámenes a una orden que hizo el médico', async ({ chart, panel }) => {
  await reviewFirst(panel)
  await chart.evaluate(() => {
    window.orders.lab.exams.push(['', '', 'EXAMEN DEL MEDICO'])
  })
  await field(panel, 'Exámenes').fill('Urocultivo')
  await panel.getByRole('button', { name: 'Rellenar la ficha' }).click()
  await expect(panel.getByText('La ficha ya tiene texto')).toBeVisible(SLOW)
  await expect(box(chart, 'examenes')).not.toContainText('UROCULTIVO')
})

test('usa las órdenes y los diagnósticos favoritos del médico', async ({ chart, panel }) => {
  await reviewFirst(panel)
  const fill = panel.getByRole('button', { name: 'Rellenar la ficha' })
  await field(panel, 'Hipótesis diagnóstica').fill('Quiste preauricular izquierdo')
  await field(panel, 'Exámenes').fill('Exámenes preoperatorios. Urocultivo.')
  await fill.click()
  await expect(panel.getByText('Falta imprimir la orden')).toBeVisible(SLOW)
  await expect(box(chart, 'examenes')).toHaveText(
    '• HEMOGRAMA (0301045) • ORINA COMPLETA (0309022) • UROCULTIVO, RECUENTO DE COLONIAS Y ANTIBIOGRAMA (0306011)',
  )
  await expect(box(chart, 'hipotesis')).toHaveText(
    '• Q181 - FISTULA Y QUISTE PREAURICULAR: Quiste preauricular izquierdo',
  )

  await field(panel, 'Exámenes').fill('Urocultivo.')
  await fill.click()
  await expect(box(chart, 'examenes')).toHaveText(
    '• UROCULTIVO, RECUENTO DE COLONIAS Y ANTIBIOGRAMA (0306011)',
    SLOW,
  )
  expect(await chart.evaluate(() => window.clicks)).not.toContain('Imprimir órdenes')
})

test('receta solo los favoritos del médico, sin imprimir ni tocar una receta suya', async ({
  chart,
  panel,
}) => {
  await reviewFirst(panel)
  const fill = panel.getByRole('button', { name: 'Rellenar la ficha' })
  const treatment = field(panel, 'Tratamiento')
  const names = () => chart.evaluate(() => window.recipe.map(([name]) => name.split(' ')[0]))
  await treatment.fill('Ibuprofeno 400 mg cada 8 horas. Calmazol. Invental en las noches por 1 mes.')
  await fill.click()
  await expect(panel.getByText('Completa tú la receta')).toBeVisible(SLOW)
  expect(await names()).toEqual(['IBUPROFENO', 'CALMAZOL'])
  await expect(box(chart, 'receta')).toContainText('Dosis: 1 comprimido(s) cada 6 hora(s) durante 2 día(s)')

  // Al corregir, saca solo lo suyo.
  await treatment.fill('Calmazol. Invental en las noches por 2 meses.')
  await fill.click()
  await expect(panel.getByText('Falta imprimir la receta')).toBeVisible(SLOW)
  expect(await names()).toEqual(['CALMAZOL', 'INVENTAL'])

  await chart.evaluate(() => {
    window.recipe.push(['REMEDIO DEL MEDICO', '', ''])
    drawRecipe()
  })
  await treatment.fill('Calmazol. Ibuprofeno.')
  await fill.click()
  await expect(panel.getByText('Completa tú la receta')).toBeVisible(SLOW)
  expect(await names()).toEqual(['CALMAZOL', 'INVENTAL', 'REMEDIO'])
  expect(await chart.evaluate(() => window.clicks)).not.toContain('Imprimir recetas')
})

/** Una consulta que el médico ya escribió a mano, sin la extensión. */
const writeByHand = (chart) =>
  chart.evaluate(() => {
    document.querySelector('[data-test=motivo]').value = 'Ardor al orinar'
    document.querySelector('[data-test=anamnesis]').value =
      'Hombre de 60 años.\n\nEX FISICO: abdomen blando.\n\nPlan: Control en una semana.'
    document.querySelector('[data-test=hipotesis]').textContent = '• N309 - CISTITIS, NO ESPECIFICADA'
    window.orders.lab.exams.push(['0306011', 'X', 'UROCULTIVO, RECUENTO DE COLONIAS Y ANTIBIOGRAMA'])
    drawOrders()
    saved.allergies = ['Penicilina', 'Látex']
    drawList('allergies')
    saved.medicineConsumption = ['LOSARTÁN: .']
    drawList('medicineConsumption')
  })

test('edita hablando una consulta que ya estaba escrita, sin tocar lo que no se nombra', async ({
  chart,
  panel,
}) => {
  const edit = panel.getByRole('button', { name: 'Agregar o corregir' })
  await expect(panel.getByRole('button', { name: 'Grabar' })).toBeEnabled()
  await expect(edit).toBeHidden()
  await writeByHand(chart)
  await expect(edit).toBeVisible()
  await panel.screenshot({ path: 'test-results/editar.png' })

  await fix(
    panel,
    'agrega que tiene fiebre pide una creatinina no es cistitis es una otorrea y saca la penicilina',
    `agregar | Anamnesis | Tiene fiebre
agregar | Exámenes pedidos | Creatinina
cambiar | Diagnóstico | Cistitis, no especificada | Otorrea
borrar | Alergias | Penicilina`,
  )
  await expect(panel.locator('.fix')).toHaveCount(3, SLOW)
  // Lo que ya estaba no se borra sin confirmarlo.
  await expect(panel.getByText('¿Borro “Penicilina” de Alergias?')).toBeVisible()
  await expect(box(chart, 'hipotesis')).toHaveText('• H921 - OTORREA', SLOW)
  await expect(box(chart, 'examenes')).toHaveText(
    '• UROCULTIVO, RECUENTO DE COLONIAS Y ANTIBIOGRAMA (0306011) • CREATININA EN SANGRE (0302023)',
    SLOW,
  )
  await expect(box(chart, 'anamnesis')).toHaveValue(
    'Hombre de 60 años. Tiene fiebre.\n\nEX FISICO: abdomen blando.\n\nPlan: Control en una semana.',
  )
  await expect(box(chart, 'motivo')).toHaveValue('Ardor al orinar')
  await expect(items(chart, 'allergies')).toHaveText(['• Penicilina', '• Látex'])
  await expect(items(chart, 'medicineConsumption')).toHaveText(['• LOSARTÁN: .'])
  await panel.evaluate(() => scrollTo(0, 0))
  await panel.screenshot({ path: 'test-results/editado.png' })

  await panel.getByRole('button', { name: 'Sí', exact: true }).click()
  await expect(items(chart, 'allergies')).toHaveText(['• Látex'], SLOW)
  await panel
    .getByRole('listitem')
    .filter({ hasText: 'Creatinina' })
    .getByRole('button', { name: 'Deshacer' })
    .click()
  await expect(box(chart, 'examenes')).toHaveText(
    '• UROCULTIVO, RECUENTO DE COLONIAS Y ANTIBIOGRAMA (0306011)',
    SLOW,
  )
  expect(await chart.evaluate(() => window.clicks)).not.toContain('finish')
})

test('al editar, una indicación ya guardada queda para el médico y grabar empieza de cero', async ({
  chart,
  panel,
}) => {
  await writeByHand(chart)
  await chart.evaluate(() => windows.indications.save(['Tomar agua', '', '', '', 'Control en 1 semana']))
  await fix(
    panel,
    'el control es en dos semanas',
    'cambiar | Indicaciones | Control en 1 semana | Control en 2 semanas',
  )
  await expect(panel.locator('#pending').getByText('Cámbialo tú')).toBeVisible(SLOW)
  await expect(box(chart, 'indicaciones')).toHaveAttribute('title', 'Tomar agua | Control en 1 semana')
  await expect(box(chart, 'anamnesis')).toHaveValue(/Plan: Control en 2 semanas\.$/)

  await answer(panel, { motivo: 'Otra cosa' })
  await record(panel, 'vengo por otra cosa')
  await expect(field(panel, 'Motivo de la consulta')).toHaveValue('Otra cosa.', SLOW)
  await expect(box(chart, 'motivo')).toHaveValue('Ardor al orinar')
})

test('si no se dicta nada al editar, el panel vuelve a quedar vacío', async ({ chart, panel }) => {
  await writeByHand(chart)
  await panel.getByRole('button', { name: 'Agregar o corregir' }).click()
  await panel.getByRole('button', { name: 'Detener' }).click()
  await expect(panel.getByRole('button', { name: 'Agregar o corregir' })).toBeVisible()
  await expect(panel.locator('#fields')).not.toContainText('Ardor')
  await expect(box(chart, 'motivo')).toHaveValue('Ardor al orinar')
})

const wav = (seconds) => {
  const data = Buffer.alloc(seconds * 16000 * 2)
  const header = Buffer.from('RIFF....WAVEfmt ....................data....')
  header.writeUInt32LE(36 + data.length, 4)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(16000, 24)
  header.writeUInt32LE(32000, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.writeUInt32LE(data.length, 40)
  return Buffer.concat([header, data])
}

const openDev = async (panel) => {
  await openSettings(panel)
  await panel.getByText('Developer Settings').click()
}

test('un audio subido hace de micrófono y deja los tiempos', async ({ chart, panel }) => {
  await answer(panel, { motivo: 'Nariz tapada' })
  await openDev(panel)
  await panel
    .locator('#dev-file')
    .setInputFiles({ name: 'consulta.wav', mimeType: 'audio/wav', buffer: wav(3) })
  await expect(panel.getByRole('button', { name: 'Detener' })).toBeVisible()
  await say(panel, 'ando con la nariz tapada')
  await expect(box(chart, 'motivo')).toHaveValue('Obstrucción nasal.', SLOW)
  await openDev(panel)
  await expect(panel.locator('#timings')).toContainText('Escuchar el audio subido')
  await expect(panel.locator('#timings')).toContainText('Total desde que paraste hasta la ficha')
})

test('un texto pegado se ordena como una consulta', async ({ chart, panel }) => {
  await answer(panel, { motivo: 'Nariz tapada' })
  await openDev(panel)
  await panel.getByLabel('Texto de prueba').fill('ando con la nariz tapada')
  await panel.getByRole('button', { name: 'Usar como consulta' }).click()
  await expect(box(chart, 'motivo')).toHaveValue('Obstrucción nasal.', SLOW)
})

test('la ficha de prueba se abre desde Developer Settings y se llena', async ({ context, panel }) => {
  await answer(panel, { motivo: 'Nariz tapada' })
  // El panel lee la pestaña de la ficha de prueba: sin el permiso "tabs", solo ve las direcciones propias.
  await panel.evaluate(() => {
    chrome.tabs.query = async () =>
      (await globalThis.realQuery({})).filter(({ url }) => url?.includes('/demo/ficha.html'))
  })
  await openDev(panel)
  const opened = context.waitForEvent('page')
  await panel.getByRole('button', { name: 'Abrir ficha de prueba' }).click()
  const practice = await opened
  await expect(panel.getByRole('heading', { level: 1 })).toContainText('Ficticia')
  // Developer Settings quedó abierto de antes.
  await openSettings(panel)
  await panel.getByLabel('Texto de prueba').fill('ando con la nariz tapada')
  await panel.getByRole('button', { name: 'Usar como consulta' }).click()
  await expect(box(practice, 'motivo')).toHaveValue('Obstrucción nasal.', SLOW)
})
