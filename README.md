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
- **Conoce el vocabulario.** La voz recibe una lista de remedios, diagnósticos y exámenes de urología y otorrino, y usa el mejor nivel de reconocimiento que ofrezca el computador.
- **Llena también las listas.** Alergias, enfermedades, antecedentes familiares y medicamentos se agregan sin repetir lo que ya estaba.
- **Muestra de dónde salió.** Bajo cada campo está la frase original, y en la conversación se destaca lo que no quedó en ningún campo.
- **Muestra la prueba completa.** Un botón copia una sola imagen, o un texto, con los campos, las dudas y la conversación. Queda en el portapapeles del computador.
- **Transcribe en el equipo.** Usa el reconocimiento de voz local de Chrome. Si el computador no puede, lo dice y no escucha: nunca recurre a la nube.
- **Escribe al terminar de grabar.** Quien prefiera revisar antes puede desmarcar esa opción y pasar el borrador con un botón.
- **Funciona sin internet.** El borrador queda guardado en el computador hasta que se borra, y se pasa a la ficha cuando esta vuelva a cargar.

## Cómo evita errores

Escribir en la ficha equivocada es peor que no escribir. Por eso FichaVoz:

- escribe solo en una consulta nueva, no en las anteriores;
- ata el borrador al paciente que estaba en pantalla y se detiene si cambia;
- llena solo campos vacíos, y relee cada uno para confirmar que quedó;
- ofrece copiar el texto cuando un campo está bloqueado o no aparece;
- después de escribir, muestra el borrador completo y pide revisarlo antes de terminar la consulta;
- solo aprieta los botones que abren y guardan esos campos: recetas, órdenes y terminar la consulta son del médico.

## Cómo encuentra los campos

La ficha está hecha con Google Web Toolkit y sus campos no tienen `id` ni `name`. FichaVoz parte de cada cuadro de
texto y sube por la página hasta el rótulo más cercano que lo anteceda. Si ese rótulo es de otro campo, o si dos
cuadros empatan, no escribe. Los rótulos están en [`extension/fields.js`](extension/fields.js).

## Instalar

1. Descomprime el zip en una carpeta fija, por ejemplo `Documentos\FichaVoz`.
2. Abre `chrome://extensions` y activa **Modo de desarrollador**, arriba a la derecha.
3. Aprieta **Cargar descomprimida** y elige la carpeta `FichaVoz` (la que contiene `manifest.json`).

Para actualizar, reemplaza el contenido de esa carpeta y aprieta **Recargar la extensión** en el panel, dentro de “Comprobar que todo funciona”. Necesita Chrome 150 o posterior.

## Desarrollo

```bash
npm install
npm test           # revisión de lo que responde la IA
npm run test:e2e   # extensión en Chrome con la ficha de ejemplo
npm run demo       # probarla a mano, sin Philaxmed
npm run zip        # dist/fichavoz-<versión>.zip
```

JavaScript sin compilar ni dependencias en la extensión. Las pruebas usan una voz y una IA
simuladas: la calidad real depende del computador y del micrófono. Las consultas inventadas para probar la IA de
verdad están en [`tests/consultas.js`](tests/consultas.js).

---

Proyecto independiente, sin relación con Philaxmed. La letra es
[Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next), con licencia
[OFL](extension/fonts/LICENSE.txt).
