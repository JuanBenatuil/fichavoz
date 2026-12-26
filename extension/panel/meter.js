import { QUIETEST } from '../voice/microphone.js'

const BAR = 3
const GAP = 2

/** Dibuja lo que va sonando: una barra por medición, la última a la derecha. */
export function createMeter(canvas) {
  let levels = []
  const draw = () => {
    const { clientWidth: width, clientHeight: height } = canvas
    const scale = devicePixelRatio
    canvas.width = width * scale
    canvas.height = height * scale
    const paint = canvas.getContext('2d')
    paint.scale(scale, scale)
    const style = getComputedStyle(canvas)
    const count = Math.floor(width / (BAR + GAP))
    levels = levels.slice(-count)
    for (let i = 0; i < count; i++) {
      const level = levels[levels.length - count + i] ?? 0
      // En decibeles, que es como se oye: de un susurro (-54) a hablar fuerte (-14).
      const size = Math.min(1, Math.max(0, (20 * Math.log10(level || 1e-6) + 54) / 40))
      const bar = Math.max(2, size * height)
      paint.fillStyle = style.getPropertyValue(level > QUIETEST ? '--primary' : '--field-border')
      paint.fillRect(i * (BAR + GAP), (height - bar) / 2, BAR, bar)
    }
  }
  return {
    push(level) {
      levels.push(level)
      draw()
    },
    clear() {
      levels = []
      draw()
    },
  }
}
