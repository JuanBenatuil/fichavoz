# FichaVoz

Extensión de Chrome para llenar la ficha clínica de Philaxmed conversando, pensada para consultas de urología y otorrino. Escucha la consulta, reparte lo que se
dijo en los campos con una IA que corre en el mismo computador y lo pasa a la ficha para que el médico lo revise.

![Panel de FichaVoz junto a una ficha de ejemplo](docs/fichavoz.png)

_La imagen usa la ficha de ejemplo de este repositorio, con datos inventados._

**Estado:** prueba de concepto. Se prueba con conversaciones inventadas. La IA todavía se equivoca, así que no
conviene usarla con pacientes reales.

## Qué hace

- **Entiende una conversación.** Nadie nombra los campos: la IA de Chrome (Gemini Nano) responde una pregunta corta por dato, como “¿qué remedios recetó hoy el médico?”.
- **Desconfía de la IA.** Cada dato se compara con lo que se dijo. Las negaciones, remedios, dosis, alergias o diagnósticos que nadie dijo no se escriben: quedan como duda, y el médico los agrega con un botón si son correctos.
- **Entiende a quien se corrige.** De “dos veces, más bien cinco” queda cinco, se diga como se diga, y lo que toma o tiene otra persona no se le anota al paciente.
- **Corrige lo mal oído.** “Nasofiroscopia” pasa a ser nasofibroscopía. Un remedio que no reconoce no se escribe: propone el más parecido y pide confirmarlo.
- **Conoce el vocabulario.** La voz de Chrome y Parakeet reciben una lista de remedios, diagnósticos y exámenes de urología y otorrino, para inclinarse hacia esas palabras.
- **Llena también las listas.** Alergias, enfermedades, antecedentes familiares y medicamentos se agregan sin repetir lo que ya estaba.
- **Pregunta lo que no entendió.** Las dudas salen arriba del panel, como “¿Dijiste “amoxicilina” o “amoxisilna”?”, y se responden, se corrigen o se descartan ahí mismo.
- **Muestra de dónde salió.** Con un botón se ve la frase original bajo cada campo, y en la conversación se destaca lo que no quedó en ningún campo.
- **Muestra la prueba completa.** Un botón copia una sola imagen, o un texto, con los campos, las dudas y la conversación. Queda en el portapapeles del computador.
- **Transcribe en el equipo.** Tiene dos voces, y ninguna envía el audio. La precisa pone comas y signos de pregunta, y se descarga una sola vez con un botón (4,3 GB, o 660 MB en computadores con menos memoria). Mientras no esté, usa el reconocimiento local de Chrome. Si el computador no puede con ninguna, lo dice y no escucha.
- **Deja elegir y probar el micrófono.** En Ajustes, la prueba escucha una frase y muestra lo que entendió. Al grabar se ve el volumen, y avisa si no llega sonido.
- **Guarda lo conversado.** La transcripción y lo escrito quedan 12 meses, solo texto, en una carpeta que se elige en Ajustes > Historial, con una versión nueva cada vez que se vuelve a ordenar. Se ven por fecha o por paciente, y se pueden borrar. Si esa carpeta está dentro de OneDrive o Google Drive, se respalda sola en esa cuenta. Son datos de salud: conviene avisar al paciente.
- **Se corrige hablando.** Con la ficha ya escrita, “Agregar o corregir” recibe varias correcciones en una frase (“el antibiótico es por 10 días, y falta que es alérgico al látex”), las pasa a Philaxmed y muestra qué cambió, con un “Deshacer” por cada una. Lo que no entendió lo pregunta o lo dice.
- **También edita lo que ya estaba escrito.** En una consulta nueva que ya tiene datos, “Agregar o corregir” hace lo mismo sin haber grabado antes. Lo que no se nombra no se toca, y antes de borrar algo que ya estaba, pregunta. Una indicación ya guardada todavía se cambia a mano.
- **Pasa a la siguiente con un botón.** “Terminar y empezar otra” guarda la consulta en el historial y deja el panel limpio. No termina la consulta en Philaxmed: eso lo hace el médico allá.
- **Escribe al terminar de grabar.** Quien prefiera revisar antes puede desmarcar esa opción en Ajustes y pasar el borrador con un botón.
- **Funciona sin internet.** El borrador queda guardado en el computador hasta que se borra, y se pasa a la ficha cuando esta vuelva a cargar.

## Cómo evita errores

Escribir en la ficha equivocada es peor que no escribir. Por eso FichaVoz:

- escribe solo en una consulta nueva, no en las anteriores;
- ata el borrador al paciente que estaba en pantalla y se detiene si cambia;
- llena solo campos vacíos, y relee cada uno para confirmar que quedó;
- ofrece copiar el texto cuando un campo está bloqueado o no aparece;
- después de escribir, muestra el borrador completo y pide revisarlo antes de terminar la consulta;
- solo aprieta los botones que abren y guardan esos campos: imprimir las órdenes y la receta, y terminar la consulta, son del médico. En la receta solo pone remedios que él tiene en sus favoritos, con la dosis que guardó.

## Cómo encuentra los campos

La ficha está hecha con Google Web Toolkit y sus campos no tienen `id` ni `name`. FichaVoz parte de cada cuadro de
texto y sube por la página hasta el rótulo más cercano que lo anteceda. Si ese rótulo es de otro campo, o si dos
cuadros empatan, no escribe. Los rótulos están en [`extension/fields.js`](extension/fields.js).

## Instalar

1. Descomprime el zip en una carpeta fija, por ejemplo `Documentos\FichaVoz`.
2. Abre `chrome://extensions` y activa **Modo de desarrollador**, arriba a la derecha.
3. Aprieta **Cargar descomprimida** y elige la carpeta `FichaVoz` (la que contiene `manifest.json`).

Para actualizar, reemplaza el contenido de esa carpeta y aprieta **Recargar la extensión** en Ajustes, dentro del panel. Necesita Chrome 150 o posterior.

## La voz precisa

Hay dos, y cada computador usa la mejor que puede. Ambas corren en el procesador con ONNX Runtime Web, sin tarjeta gráfica.

| Memoria      | Modelo                                                                                                                                                                                                 | Descarga                     | Cargado |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------- | ------- |
| 16 GB o más  | [Cohere Transcribe 2](https://huggingface.co/CohereLabs/cohere-transcribe-2.0), de Cohere Labs (Apache 2.0)                                                                                            | 4,3 GB, que quedan en 2,2 GB | 2,9 GB  |
| De 8 a 15 GB | [Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3), de NVIDIA (CC BY 4.0), en la [versión comprimida de istupakov](https://huggingface.co/istupakov/parakeet-tdt-0.6b-v3-onnx) | 660 MB                       | 1 GB    |

En 16 consultas de prueba con guión, Cohere se equivocó en 3,3 % de las palabras y Parakeet en 7,8 %, y Cohere no se pasó
nunca al inglés. A cambio es unas 5 veces más lenta: en 4 núcleos demora 0,55 a 0,85 veces lo que dura el audio, y unos 25
segundos en cargar. Con Parakeet ya descargada, se sigue usando mientras la otra no esté o si no logra partir.

De Cohere se baja el modelo original, y la extensión lo aligera en el mismo computador, de 16 bits por peso a 8, de a
pedazos de 64 MB. Si la descarga se corta, sigue desde el último pedazo. La estructura del modelo y la huella de cada
pedazo vienen con la extensión, y se generan con [`scripts/cohere/`](scripts/cohere/LEEME.md).

La extensión corta el audio en las pausas y transcribe cada tramo apenas termina. Con Parakeet sigue además varias
versiones de cada frase a la vez, para preferir las que tienen palabras del vocabulario médico. Los modelos se comprueban
con su huella SHA-256 antes de guardarlos. La voz se cierra al detener la grabación, porque la IA que ordena también
necesita memoria.

Con 16 GB o más, las dos están cargadas a la vez: la consulta se va ordenando mientras se graba y las correcciones no
esperan a que cargue la IA. Con 8 GB la IA se carga al detener; en Ajustes > Developer Settings se puede cambiar con **Ir
ordenando mientras se graba**.

## Desarrollo

```bash
npm install
npm test           # revisión de lo que responde la IA
npm run test:e2e   # extensión en Chrome con la ficha de ejemplo
# A mano, sin Philaxmed: carga extension/ en Chrome y aprieta Ajustes > Developer Settings > Abrir ficha de prueba
npm run zip        # dist/fichavoz-<versión>.zip
```

JavaScript sin compilar. La única dependencia de la extensión es ONNX Runtime Web, incluida en `extension/voice/runtime/`. Las pruebas usan una voz y una IA
simuladas: la calidad real depende del computador y del micrófono. Las consultas inventadas para probar la IA de
verdad están en [`tests/consultas.js`](tests/consultas.js).

---

Proyecto independiente, sin relación con Philaxmed. La letra es
[Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next), con licencia
[OFL](extension/fonts/LICENSE.txt). El modelo de voz es de NVIDIA, con licencia
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), y [ONNX Runtime](https://github.com/microsoft/onnxruntime)
es de Microsoft, con licencia [MIT](extension/voice/runtime/LICENSE.txt).
