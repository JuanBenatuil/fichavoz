# AGENTS.md: guía para quien trabaje en FichaVoz

FichaVoz es una extensión de Chrome (Manifest V3) que llena la ficha clínica de Philaxmed escuchando la consulta.
La usan médicos en consulta. Es una herramienta aparte de [SisMed](https://github.com/JuanBenatuil/sismed-v3).

## Reglas sin excepción

1. **El repositorio es público.** Nada de datos de pacientes, capturas de Philaxmed ni HTML copiado de ahí. Para probar está `demo/index.html`, con datos inventados.
2. **Ni la voz ni el texto salen del computador.** La voz precisa corre en `voice/worker.js` y la de Chrome siempre lleva `processLocally: true`; la IA es la local de Chrome (`LanguageModel`). Si el equipo no puede, se avisa. Lo único que se baja de internet es el modelo de voz, cuando el médico aprieta el botón. El historial (solo texto) va a la carpeta que elige el médico; si la pone en su nube, sube por decisión suya, no porque la extensión lo envíe.
3. **La extensión nunca aprieta “Terminar Consulta”, ni recetas ni órdenes.** Los únicos botones que toca son los que abren y guardan Hipótesis, Indicaciones y las listas permanentes (en `page/ficha.js`). Solo escribe cuando el médico detiene la grabación o aprieta "Rellenar la ficha" o "Agregar". Philaxmed guarda la consulta por su cuenta, así que lo escrito se trata como guardado: después de escribir, siempre se pide revisar. Terminar la consulta es del médico.
4. **Ante la duda, no escribe.** Solo en una consulta nueva, del paciente esperado, en campos vacíos (o que escribió ella misma), y releyendo después.
5. **La IA no se cree sola.** Todo lo que responde pasa por `ai/check.js`, y toda negación necesita una frase que la respalde. El médico siempre revisa, así que solo se frena lo peligroso: negaciones sin respaldo y remedios, dosis, alergias o diagnósticos inventados. Lo demás pasa, y lo frenado se muestra con “Agregar”.
6. **No es un producto de Philaxmed** y no se presenta como tal.

## Estructura

| Carpeta               | Qué hay                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `extension/fields.js` | Campos: rótulo en la página y pregunta para la IA. Si Philaxmed cambia un rótulo, se corrige aquí                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `extension/page/`     | Lo que se inyecta en la ficha. `ficha.js` la reconoce, escribe y relee; `catalog.js` dice qué código de Philaxmed le toca a cada diagnóstico y con qué frase va cada indicación. Los códigos se comprueban en la lista "Todos" antes de agregarlos, y si hay más de uno posible no se pone ninguno                                                                                                                                                                                                                                                                    |
| `extension/ai/`       | `repair.js` deja lo último cuando alguien se corrige y quita lo que es de otra persona; `organizer.js` le pregunta a la IA, y va adelantando mientras se graba; `changes.js` decide qué adelantado hay que volver a preguntar al terminar; `check.js` descarta lo que no calza con lo que se dijo; `rescue.js` suma lo que se saltó; `words.js` compara palabras y corrige lo mal oído; `numbers.js` pasa a cifras los números dichos en palabras; `vocabulary.js` tiene los remedios, diagnósticos y palabras de urología y otorrino, que también se le dan a la voz |
| `extension/voice/`    | Las dos voces. La precisa: `segments.js` corta el audio en las pausas, `mel.js` y `parakeet.js` lo transcriben, `english.js` evita que se pase al inglés, `boost.js` la inclina hacia el vocabulario, `model.js` baja y comprueba el modelo, `worker.js` lo corre aparte y `local.js` la une al panel. La de Chrome: `recorder.js`. `microphone.js` abre el micrófono elegido y mide el volumen. `runtime/` es ONNX Runtime Web tal cual, no se edita                                                                                                                 |
| `extension/history/`  | El historial: qué se guarda de cada consulta, la carpeta y el borrado a los 12 meses                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `extension/panel/`    | El panel lateral. Cada momento (antes de grabar, grabando, ordenando, revisando) muestra solo lo suyo, con una clase en `body`; lo técnico va en Ajustes. `doubts.js` muestra las dudas arriba, como preguntas; `mic.js` elige y prueba el micrófono, `meter.js` dibuja el volumen, y `history.*` es la página del historial                                                                                                                                                                                                                                          |
| `demo/`, `tests/`     | Ficha de ejemplo y pruebas                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

La extensión es JavaScript sin compilar: la carpeta `extension/` se carga tal cual en Chrome.
Los colores y la letra son los de la guía de diseño de SisMed.

La extensión se mide con la consulta `medicion` de `tests/consultas.js`, y `medicion-voz` es la misma leída en voz alta. No ajustes el código solo a ella: las
demás consultas se corrigen de otras maneras y tienen que seguir bien.

## Comandos

`npm test`, `npm run test:e2e` (Chrome real con la ficha de ejemplo), `npm run lint`, `npm run format`,
`npm run demo` y `npm run zip`.

Para publicar una versión: sube `version` en `extension/manifest.json` y `package.json`, haz commit y `npm run zip`.

Textos, documentación y commits en español; nombres en el código en inglés.
