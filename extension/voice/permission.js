const $ = (id) => document.getElementById(id)

async function ask() {
  $('retry').hidden = true
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    stream.getTracks().forEach((track) => track.stop())
    $('title').textContent = 'Listo, ya puedes dictar'
    $('detail').textContent = 'Cierra esta pestaña, vuelve a Philaxmed y aprieta Grabar.'
  } catch (error) {
    const noMic = error.name === 'NotFoundError'
    $('title').textContent = noMic ? 'No hay un micrófono conectado' : 'Chrome bloqueó el micrófono'
    $('detail').textContent = noMic
      ? 'Conecta uno y pregunta de nuevo.'
      : 'Haz clic en el ícono a la izquierda de la dirección, activa Micrófono y pregunta de nuevo.'
    $('retry').hidden = false
  }
}

$('retry').addEventListener('click', ask)
ask()
