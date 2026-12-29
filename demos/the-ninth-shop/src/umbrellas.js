import * as T from 'three'
import { darkrooms } from './layout'

// Folded canopies have a spiral seam along each rib. The fabric bunches
// above and below the snap strap. A folded umbrella is under 8 cm wide.
function canopy() {
  const p = [],
    uv = [],
    indices = []
  const rings = [
    [0, 0.006],
    [0.16, 0.018],
    [0.47, 0.033],
    [0.54, 0.023],
    [0.57, 0.024],
    [0.79, 0.039],
    [1, 0.036],
  ]
  for (const [i, [h, r]] of rings.entries()) {
    for (let j = 0; j <= 32; j++) {
      const a = (j * Math.PI) / 16 + 0.79 * h
      const radius = r * [0.74, 0.93, 1, 0.86][j % 4]
      const y = h * 0.551 - (i === rings.length - 1 ? 0.032 * Math.sin((j * Math.PI) / 4) ** 2 : 0)
      p.push(radius * Math.sin(a), y, radius * Math.cos(a))
      uv.push(j / 32, h)
      const k = i * 33 + j
      if (i && j) indices.push(k - 34, k - 33, k, k - 34, k, k - 1)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

export function umbrellas({ scene, block, box, panel, steel, ink, wood, cream, mat, label }) {
  const cover = canopy()
  const pole = new T.CylinderGeometry(1, 1, 1, 9)
  const hook = new T.TorusGeometry(0.047, 0.01, 7, 19, Math.PI)
  const colours = [
    mat(0xd9e6e0, { roughness: 0.29, metalness: 0.21 }),
    mat(0x983329),
    mat(0x334367),
    mat(0xbe965f),
  ]
  const loan = label('貸し傘', '#164a4b', '#fff3df', 0.11, false)
  const handles = [cream, ink, wood, cream]
  for (const [i, [, cx, z, w]] of darkrooms.entries()) {
    const x = cx + (i === 1 ? -1 : 1) * (i === 0 ? 1.334 : w / 2 - 0.475)
    const front = z + 0.298
    // A shallow enamel tray and two rows of dividers. The doorway
    // and the full band of tactile paving are kept clear.
    block(x, front, 0.561, 0.288)
    box(x, 0.092, front, 0.561, 0.054, 0.288, steel)
    box(x, 0.12, front, 0.536, 0.012, 0.264, ink)
    for (const s of [-1, 1]) {
      for (const k of [-1, 1]) {
        box(x + s * 0.265, 0.305, front + k * 0.13, 0.018, 0.489, 0.019, steel)
        box(x + s * 0.265, 0.056, front + k * 0.13, 0.026, 0.034, 0.027, ink)
      }
      for (const y of [0.164, 0.444]) box(x, 0.04 + y, front + 0.13 * s, 0.56, 0.04, 0.019, steel)
    }
    for (let j = -2; j <= 2; j++) box(x + j * 0.132, 0.486, front, 0.009, 0.011, 0.267, steel)
    box(x, 0.486, front, 0.55, 0.011, 0.008, steel)
    box(x, 0.437, front + 0.146, 0.282, 0.093, 0.016, cream)
    panel(x, 0.437, front + 0.156, 0.271, 0.081, loan)
    for (let j = 0; j < 8; j++) {
      if ((j + 2 * i) % 5 === 3 || j === i) continue
      const type = (j + 2 * i) % 4
      const handle = handles[type]
      const group = new T.Group()
      group.position.set(x + ((j % 4) - 1.5) * 0.132, 0.122, front + (j < 4 ? 0.061 : -0.061))
      group.rotation.set(0.072 * Math.cos(7 * j + i), j * 2.402 + i, 0.073 * Math.sin(3 * j + i))
      group.scale.y = 1 + Math.sin(j * 11.4 + i) * 0.065
      scene.add(group)
      function part(shape, m, x, y, r = 1, h = 1) {
        const o = new T.Mesh(shape, m)
        o.position.set(x, y, 0)
        o.scale.set(r, h, r)
        o.castShadow = o.receiveShadow = true
        group.add(o)
      }
      part(pole, steel, 0, 0.376, 0.006, 0.752)
      part(cover, colours[type], 0, 0.071)
      part(pole, handle, 0, 0.657, 0.011, 0.177)
      part(hook, handle, 0.047, 0.742)
      part(pole, handle, 0.094, 0.717, 0.01, 0.054)
      part(pole, ink, 0, 0.374, 0.024, 0.023)
      part(pole, steel, 0, 0.068, 0.012, 0.026)
      part(pole, steel, 0, 0.617, 0.013, 0.036)
    }
  }
}
