import * as T from 'three'

export function canvasTexture(w, h, draw, anisotropy = 8, willReadFrequently = false) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(willReadFrequently ? c.getContext('2d', { willReadFrequently: true }) : c.getContext('2d'), w, h)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = anisotropy
  return map
}

// Lettering is centred. Without a base colour the canvas starts clear, and only a
// noise above 0 draws from rand, whose sequence also places the shop's props.
export function noisyTexture(rand, w, h, base, draw, noise) {
  return canvasTexture(
    w,
    h,
    (g) => {
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      if (base) {
        g.fillStyle = base
        g.fillRect(0, 0, w, h)
      }
      draw(g, w, h)
      if (!noise) return
      const pixels = g.getImageData(0, 0, w, h)
      const data = pixels.data
      for (let i = 0, len = data.length; i < len; i += 4) {
        const v = noise * (rand() - 0.5)
        data[i] += v
        data[i + 1] += v
        data[i + 2] += v
      }
      g.putImageData(pixels, 0, 0)
    },
    8,
    !!noise,
  )
}
