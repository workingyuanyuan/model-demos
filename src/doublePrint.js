import { canvasTexture } from './canvas'

// The brass sight, the two colour separations and the wayfinding signs all
// use the same marks. Shape and position carry the clue without colour.
export const inks = ['#d84b36', '#d9942a', '#168795']
export const shops = ['西ノ灯', '雨音写真機店', '東映写室']
export const marks = ['↔', '↻', '↕']
const paper = '#f4e6c9',
  dark = '#172c30'

export function type(g, text, x, y, size, colour = dark, width = 2000) {
  g.fillStyle = colour
  g.font = 'bold ' + size + 'px "Noto Sans CJK JP", sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, x, y, width)
}

function ring(g, x, y, r, colour, width = 5) {
  g.strokeStyle = colour
  g.lineWidth = width
  g.beginPath()
  g.arc(x, y, r, 0, Math.PI * 2)
  g.stroke()
}

// Round shop stamps distinguish the control axes from rectangular
// arrows that describe a turn on the pavement.
export function stamp(g, i, x, y, r) {
  g.fillStyle = inks[i]
  g.beginPath()
  g.arc(x, y, r, 0, Math.PI * 2)
  g.fill()
  ring(g, x, y, r * 0.88, '#fff9d4', r * 0.038)
  type(g, marks[i], x, y - r * 0.045, r * 1.41, '#fff', r * 1.69)
}

// Printed route plates are always laid out in the order seen from the bus
// pavement looking into the shops (west on the left).
export function directions(current) {
  return canvasTexture(1024, 400, (g, w, h) => {
    g.fillStyle = paper
    g.fillRect(0, 0, w, h)
    g.fillStyle = dark
    g.fillRect(0, 0, w, 87)
    type(g, '二重露光', 129, 44, 48, paper)
    type(g, '↑ レコード前', 410, 44, 46, current === -1 ? '#ffd36a' : paper)
    type(g, 'バ ス 通 り', 815, 44, 51, paper)
    g.fillRect(78, 177, 868, 10)
    g.fillRect(329, 85, 10, 100)
    for (const [i, x] of [145, 522, 862].entries()) {
      stamp(g, i, x, 182, 58)
      type(g, shops[i], x, 285, 52, dark, 320)
      type(g, ['西 87 m', '東 21 m', '東 76 m'][i], x, 354, 50, dark)
      if (i === current) ring(g, x, 182, 71, inks[i], 9)
    }
  })
}

export function contactPrint() {
  // Never keep the WebGL drawing buffer alive. Each click releases a single
  // print and the next exposure photographs the image already in the frame.
  function sheet() {
    const c = document.createElement('canvas')
    c.width = 640
    c.height = 360
    return c
  }
  const frame = sheet(),
    layers = [sheet(), sheet()]
  const image = canvasTexture(800, 560, () => {}, 2)
  const g = image.image.getContext('2d')
  const strip = canvasTexture(704, 460, () => {}, 4)
  const photo = strip.image.getContext('2d')

  function expose(screen, number) {
    const f = frame.getContext('2d')
    const ratio = Math.min(screen.width / 16, screen.height / 9)
    const w = ratio * 16,
      h = ratio * 9
    f.drawImage(screen, (screen.width - w) / 2, (screen.height - h) / 2, w, h, 0, 0, 640, 360)
    for (const [i, layer] of layers.entries()) {
      const l = layer.getContext('2d')
      l.drawImage(frame, 0, 0)
      l.globalCompositeOperation = 'multiply'
      l.fillStyle = i ? '#00ffff' : '#ff0000'
      l.fillRect(0, 0, 640, 360)
      l.globalCompositeOperation = 'source-over'
    }
    photo.fillStyle = '#fff5df'
    photo.fillRect(0, 0, 704, 460)
    photo.drawImage(frame, 32, 26)
    type(photo, '雨音    35mm     ◆     No. ' + String(number).padStart(3, '0'), 352, 420, 27)
    strip.needsUpdate = true
  }

  function develop(values, ready, printed) {
    const [x, angle, y] = values
    g.fillStyle = '#132326'
    g.fillRect(0, 0, 800, 560)
    g.save()
    g.beginPath()
    g.rect(24, 17, 752, 416)
    g.clip()
    g.translate(400, 225)
    g.rotate(angle * 0.145)
    // Black is the neutral point for additive colour registration.
    g.fillStyle = '#000'
    g.fillRect(-530, -420, 1060, 840)
    g.globalCompositeOperation = 'lighter'
    g.drawImage(layers[0], -320 + x * 80, -180)
    g.drawImage(layers[1], -320, -180 + y * 49)
    g.restore()
    // Two registration marks travel with the separations. The top notch
    // follows the camera carrier, which rotates both negatives together.
    g.save()
    g.translate(400, 225)
    g.rotate(angle * 0.145)
    g.fillStyle = '#ffcc54'
    g.fillRect(-6, -208, 12, 46)
    if (!ready) {
      for (const [u, v, col] of [
        [x * 80, 0, '#ff6957'],
        [0, y * 49, '#5bfff7'],
      ]) {
        ring(g, u, v, 30, dark, 13)
        ring(g, u, v, 30, col, 8)
      }
    }
    g.restore()
    if (!ready) {
      ring(g, 400, 225, 40, '#fff9d0', 4)
      g.fillStyle = '#fff9d0'
      for (const i of [-1, 1]) {
        g.fillRect(400 + i * 48 - 10, 223, 20, 4)
        g.fillRect(398, 225 + i * 48 - 10, 4, 20)
        g.fillRect(400 + i * 11 - 2, 8, 4, 40)
      }
    }
    g.fillStyle = paper
    g.fillRect(0, 442, 800, 118)
    if (ready) {
      type(g, printed ? '現像済    /    再 撮 影' : '受取口   →   レコード前', 400, 501, 53)
    } else {
      for (const [i, x] of [138, 400, 662].entries()) {
        stamp(g, i, x - 84, 500, 45)
        for (let j = -2; j <= 2; j++) {
          g.fillStyle = '#bcae96'
          g.fillRect(x + 40 + j * 34 - 14, 495, 28, 12)
        }
        if (!values[i]) {
          g.fillStyle = inks[i]
          g.fillRect(x + 17, 471, 46, 61)
        }
        g.strokeStyle = values[i] ? dark : '#fffff3'
        g.lineWidth = 5
        g.strokeRect(x + 23, 479, 34, 44)
        g.fillStyle = inks[i]
        g.fillRect(x + 29 + values[i] * 34, 484, 22, 34)
      }
    }
    image.needsUpdate = true
  }
  return { image, strip, expose, develop }
}
