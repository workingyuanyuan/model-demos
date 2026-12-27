import * as T from 'three'
import { ac, bike, plant } from './props'

// Opposite the photo counter, on a pavement only 1.95 m deep. The passage
// behind the arcade columns remains clear. The flowers and leaves are solids
// so their silhouettes still change in the windows on the other side.
export function florist(
  { scene, mat, box, panel, post, line, label, steel, wood, ink, cream, glow, dark },
  stock,
) {
  const pi = Math.PI
  let seed = 3483
  const sample = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const transform = new T.Object3D()
  const sprigs = []
  const tin = mat(0x51594e, { roughness: 0.33, metalness: 0.48 })
  const clay = mat(0x965736)
  const mint = mat(0x277366)
  const colours = [0xffccd1, 0xe39f46, 0xf7e0db, 0xcf2737, 0x8c89de, 0xf1c557]
  function spray(x, y, z, r, h, tilt, colour) {
    transform.position.set(x, y, z)
    transform.rotation.set(0.31 * sample(), sample() * pi, tilt)
    transform.scale.set(r, h, 0.7 * r)
    transform.updateMatrix()
    sprigs.push([transform.matrix.clone(), colour])
  }
  function bouquet(x, y, z, k) {
    const container = k % 5 ? tin : clay
    post(x, y + 0.095, z, 0.102, 0.19, container, 9)
    post(x, y + 0.196, z, 0.113, 0.022, container, 9)
    const height = 0.37 + sample() * 0.22
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4,
        r = 0.105 * Math.sqrt(i / 12)
      const u = x + Math.sin(a) * r,
        v = z + Math.cos(a) * r
      const h = y + height - (0.065 * r) / 0.105 + 0.05 * sample()
      spray(u, h * 0.5 + (y + 0.168) * 0.5, v, 0.024, (h - y - 0.168) * 0.56, 0.17 * Math.cos(a), 0x315132)
      spray(u, h - 0.075, v, 0.042, 0.089, 0.9 * Math.sin(a), i % 3 ? 0x617733 : 0x428050)
      if (k % 7) spray(u, h, v, 0.052, 0.042, 0.35 * Math.sin(a), colours[k % colours.length])
    }
  }
  for (const [i, centre] of [17.26, 22.84].entries()) {
    for (const sign of [-1, 1]) {
      for (const z of [43.27, 43.77]) box(centre + sign * 1.03, 0.35, z, 0.035, 0.59, 0.035, steel)
      box(centre + sign * 1.03, 0.35, 43.53, 0.041, 0.032, 0.53, steel)
    }
    for (let row = 0; row < 2; row++) {
      const z = 43.32 + row * 0.37,
        y = 0.32 + row * 0.35
      box(centre, y - 0.03, z, 2.19, 0.062, 0.38, wood)
      for (let pot = 0; pot < 7; pot++) bouquet(centre - 0.94 + pot * 0.31, y, z, i * 11 + row * 5 + pot)
    }
    // Tags along the edge are offset from the bulbs illuminating the plants.
    const price = label(i ? 'あじさい　¥ 680' : '季節の花　¥ 380', '#efe3c8', '#503836', 0.29, false)
    panel(centre, 0.284, 43.123, 0.83, 0.169, price, pi)
    box(centre, 2.42, 43.72, 1.82, 0.044, 0.076, glow)
    for (const sign of [-1, 1]) {
      box(centre + sign * 0.76, 2.56, 43.72, 0.02, 0.27, 0.021, steel)
      plant(scene, centre + sign * 1.32, 0.06, 43.58, pi, 39 + i + sign)
    }
  }
  const leaves = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), mat(0xffffff), sprigs.length)
  const c = new T.Color()
  sprigs.forEach(([transform, colour], i) => {
    leaves.setMatrixAt(i, transform)
    leaves.setColorAt(i, c.setHex(colour).multiplyScalar(0.67 + sample() * 0.48))
  })
  leaves.receiveShadow = leaves.castShadow = true
  leaves.userData.skipGI = true
  scene.add(leaves)
  // A small order board, street-side banner and a delivery bicycle.
  box(20, 0.94, 42.65, 0.339, 1.22, 0.06, ink)
  panel(20, 0.94, 42.617, 0.304, 1.17, label('花束承ります', '#103f3d', '#fff2e7', 0.45), pi)
  post(24.58, 1.19, 43.16, 0.022, 2.26, steel)
  box(24.58, 0.104, 43.16, 0.38, 0.09, 0.33, dark)
  box(24.245, 2.29, 43.16, 0.72, 0.024, 0.024, steel)
  const banner = label('切り花', '#792039', '#fff3cc', 0.5)
  panel(24.25, 1.432, 43.16, 0.526, 1.641, banner, pi)
  for (let j = 0; j < 4; j++) box(24.533, 0.68 + j * 0.497, 43.16, 0.12, 0.05, 0.018, cream)
  bike(scene, 15.35, 0.06, 43.22, pi - 0.2, '#7c4851')
  // Conditioning units, rainwater stack, service cable and blinds on the
  // office floors. Keep the lit slits at different heights after closing.
  for (const x of [0, 20, 30]) {
    const roof = stock.find((o) => o.position.x === x && o.position.z === 49 && o.scale.x === 9.94).scale.y
    for (const sign of [-1, 1]) {
      const u = x + 4.67 * sign
      post(u, roof / 2, 44.16, 0.062, roof, steel)
      for (let y = 0.95; y < roof; y += 1.94) box(u, y, 44.223, 0.18, 0.05, 0.44, steel)
      for (const offset of [-3.46, -1.54, 1.46, 3.46]) {
        const cx = x + offset
        const h = 0.33 + 0.84 * sample(),
          y = 4.71 + (sign === 1 ? 3.13 : 0)
        if (y + 0.83 > roof) continue
        box(cx, y + 0.77 - h / 2, 44.324, 1.75, h, 0.041, sign > 0 ? tin : mint)
        // Head boxes are carried by the two reveals of the existing window.
        box(cx, y + 0.803, 44.334, 1.83, 0.074, 0.284, steel)
        for (const end of [-1, 1])
          box(cx + end * 0.872, y + 0.758 - h * 0.5, 44.329, 0.032, h + 0.057, 0.158, dark)
        const strips = Math.floor(h / 0.121)
        for (let j = 1; j <= strips; j++) box(cx, y + 0.77 - 0.121 * j, 44.29, 1.76, 0.021, 0.031, steel)
      }
    }
    if (x === 20 || x === 0) {
      // The adjacent lot is a gap. Its fire wall and waste stack are
      // visible obliquely from the stools and straight on from the kerb.
      const face = x === 20 ? -1 : 1
      const wall = x + 4.98 * face
      const height = Math.min(roof - 1, 7.7)
      post(wall + face * 0.122, height * 0.5, 45.08, 0.065, height, steel)
      for (let y = 1; y < height; y += 1.53) box(wall + face * 0.07, y, 45.08, 0.23, 0.05, 0.16, steel)
      for (let level = 1.54; level < height - 0.4; level += 3.1) {
        for (const z of [46.42, 49.76, 52.2]) {
          box(wall, level, z, 0.084, 1.15, 1.8, ink)
          for (const j of [-1, 1])
            box(wall + face * 0.052, level, z + j * 0.419, 0.028, 1.01, 0.804, level > 2 ? tin : dark)
          box(wall + face * 0.096, level - 0.608, z, 0.213, 0.074, 1.9, steel)
        }
      }
    }
    if (x === 0 || x === 30) {
      ac(scene, x - 3.8, 3.52, 43.92, pi)
      ac(scene, x - 2.88, 3.52, 43.92, pi)
      box(x - 3.34, 3.49, 43.92, 1.97, 0.052, 0.47, dark)
      for (const anchor of [x - 4.042, x - 2.628]) {
        box(anchor, 3.47, 44.06, 0.049, 0.082, 0.859, steel)
        box(anchor, 3.721, 44.438, 0.071, 0.56, 0.15, steel)
        line([anchor, 3.449, 43.707], [anchor, 3.966, 44.404], 0.022, steel)
      }
      line([x - 4.6, 4.72, 44.14], [x - 4.6, 3.74, 44.14], 0.026, cream)
      line([x - 4.6, 3.74, 44.14], [x - 4.02, 3.74, 44.05], 0.026, cream)
    }
  }
}
