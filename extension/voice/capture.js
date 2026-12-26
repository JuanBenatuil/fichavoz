/** Corre junto al micrófono y va entregando lo que suena. */
class Capture extends AudioWorkletProcessor {
  process([[samples]]) {
    if (samples) this.port.postMessage(samples)
    return true
  }
}
registerProcessor('capture', Capture)
