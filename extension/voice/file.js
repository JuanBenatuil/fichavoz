/** Un audio guardado que hace de micrófono: suena a velocidad normal, también por los parlantes. */

/** Lo que se espera antes y después, para que la voz alcance a partir y oiga el final. */
const MARGIN = 1

export async function openAudioFile(file) {
  const context = new AudioContext()
  try {
    const buffer = await context.decodeAudioData(await file.arrayBuffer())
    const source = new AudioBufferSourceNode(context, { buffer })
    const destination = new MediaStreamAudioDestinationNode(context, { channelCount: 1 })
    source.connect(destination)
    // Y se oye, para seguir lo que se va transcribiendo.
    source.connect(context.destination)
    let timer = null
    return {
      stream: destination.stream,
      play(onEnd) {
        source.onended = () => (timer = setTimeout(onEnd, MARGIN * 1000))
        source.start(context.currentTime + MARGIN)
      },
      close() {
        clearTimeout(timer)
        source.onended = null
        if (context.state !== 'closed') context.close()
      },
    }
  } catch (error) {
    context.close()
    throw error
  }
}
