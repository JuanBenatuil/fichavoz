# De dónde sale `extension/voice/cohere/`

La versión de 8 bits de Cohere Transcribe 2 que mejor transcribió no está publicada: se hace aquí. Solo hay que repetirlo
si cambia el modelo. Se necesita Python con `numpy` y `onnx`, y unos 15 GB de disco.

1. Bajar `model.safetensors` de `CohereLabs/cohere-transcribe-2.0`, en la revisión que dice `extension/voice/model.js`, y la
   exportación sin comprimir de `onnx-community/cohere-transcribe-2.0-ONNX`.
2. `python cuantizar.py <onnx> <8bits> encoder_model enc8` y `python cuantizar.py <onnx> <8bits> decoder_model_merged dec8`:
   pasan los pesos a 8 bits. Cada cuadro de audio se escala por separado; sin eso, las palabras mal suben de 3,6 a 11 %.
3. `python estructura.py <8bits> <model.safetensors> <salida>`: separa la estructura y anota de qué parte del modelo oficial
   sale cada peso.
4. `node huellas.mjs <salida>/chunks.json <model.safetensors>`: aligera cada pedazo igual que la extensión y anota su huella.
5. Copiar `enc8.onnx.gz`, `dec8.onnx.gz` y `chunks.json` a `extension/voice/cohere/`.

`vocab.txt` es el vocabulario del modelo, un pedazo de palabra por línea.
