import * as T from 'three'
import { canvasTexture } from './canvas'
import { darkrooms } from './layout'
import { directions, type, inks, shops, marks, stamp } from './doublePrint'

const rooms = [...darkrooms].sort((a, b) => a[1] - b[1])
export const stations = rooms.map(([, x]) => x)
const front = rooms[1][2]
export const desk = 26.8
const pi = Math.PI

// Each station is a different trade. The only object common to all three
// counters is the old, bakelite colour-separation machine.
export function workshops(tools, print) {
  const { add, box, block, mat, panel, post, line, label, wood, ink, tile, dark, steel, cream } = tools
  const brass = mat(0xb08b5b, { metalness: 0.64, roughness: 0.31 })
  const silver = mat(0xbfc3bf, { metalness: 0.6, roughness: 0.3 })
  const cedar = mat(0x905537)
  cedar.userData.surface = 'wood'
  const indigo = mat(0x243641),
    enamel = mat(0x116873),
    lacquer = mat(0x872c1b)
  const accents = [lacquer, brass, enamel]
  const light = mat(0xfff5dc, { emissive: 0xffdea4, emissiveIntensity: 2.1 })
  const glass = mat(0x8fbfcd, { transparent: true, opacity: 0.12, depthWrite: false })
  glass.userData.glazing = true
  const printMat = (map, strength = 0.4) =>
    mat(0xffffff, { map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: strength })
  const board = (w, h, draw) => printMat(canvasTexture(w, h, draw))
  const maps = new Map()
  function route(i) {
    if (!maps.has(i)) maps.set(i, printMat(directions(i)))
    return maps.get(i)
  }
  // Backlit glass is independent of scene lamps. Keep the dark sight marks black.
  const emulsion = new T.MeshBasicMaterial({ map: print.image })
  const still = printMat(print.strip, 0.61)
  const decks = []
  const moving = (o) => {
    o.userData.moving = o.userData.skipGI = true
    o.castShadow = false
    return o
  }
  const circle = new T.CylinderGeometry(1, 1, 1, 24)
  const disc = (x, y, z, r, d, m) => {
    const o = add(circle, m, x, y, z)
    o.scale.set(r, d, r)
    o.rotation.x = pi / 2
    return o
  }
  const wheel = (x, y, z, r, m) => {
    disc(x, y, z, r, 0.022, m)
    disc(x, y, z + 0.014, r * 0.92, 0.011, ink)
    const o = moving(box(x, y, z + 0.025, r * 1.55, r * 0.17, 0.023, cream))
    disc(x, y, z + 0.035, r * 0.18, 0.016, brass)
    return o
  }
  const lamps = inks.map((colour) => mat(0x171a1a, { emissive: colour }))
  const dial = ['◀', '▶'].map((glyph) =>
    board(128, 128, (g) => {
      g.fillStyle = '#171d1f'
      g.fillRect(0, 0, 128, 128)
      type(g, glyph, 64, 64, 88, '#ffeece')
    }),
  )
  function deck(x, i) {
    const z = desk
    const m = accents[i]
    for (const sign of [-1, 1]) box(x + sign * 0.51, 0.973, z, 0.16, 0.066, 0.39, ink)
    box(x, 1.37, z - 0.04, 1.47, 0.736, 0.42, indigo)
    box(x, 1.37, z + 0.176, 1.43, 0.691, 0.035, m)
    box(x, 1.37, z + 0.197, 0.93, 0.671, 0.027, ink)
    panel(x, 1.37, z + 0.213, 0.882, 0.617, emulsion)
    box(x, 1.75, z - 0.04, 1.49, 0.044, 0.42, steel)
    const legend = label(shops[i] + '  ' + marks[i], i === 1 ? '#804215' : inks[i], '#fff6db', 0.52, false)
    box(x, 1.858, z + 0.099, 0.814, 0.188, 0.14, brass)
    panel(x, 1.858, z + 0.172, 0.797, 0.17, legend)
    const knobs = []
    for (const sign of [-1, 1]) {
      const u = x + sign * 0.586
      const rim = mat(0x463a24, { emissive: 0xffce67, emissiveIntensity: 0 })
      disc(u, 1.335, z + 0.202, 0.116, 0.01, rim)
      knobs.push({ rotor: wheel(u, 1.335, z + 0.21, 0.104, silver), rim, sign })
      panel(u, 1.53, z + 0.196, 0.134, 0.126, dial[sign > 0 ? 1 : 0])
      for (let j = 0; j < 6; j++) box(u, 1.085 + j * 0.016, z + 0.195, 0.144, 0.009, 0.008, ink)
      for (const t of [-1, 1]) disc(u + sign * 0.074, 1.37 + 0.298 * t, z + 0.197, 0.012, 0.009, silver)
      for (let j = 0; j < 5; j++) {
        const u = x + sign * 0.739
        box(u, 1.42 + 0.032 * j, z - 0.062, 0.017, 0.016, 0.19, steel)
      }
    }
    for (let j = 0; j < 3; j++) {
      const u = x + (j - 1) * 0.12
      disc(u, 1.003, z + 0.208, 0.033, 0.032, brass)
      disc(u, 1.003, z + 0.226, 0.026, 0.017, lamps[j])
    }
    decks.push(knobs)
  }

  function facade([id, x, z, w, d]) {
    const west = id === 'westPrint',
      middle = z - d / 2
    const wall = west ? cedar : indigo
    const trim = west ? ink : silver
    const i = west ? 0 : 2
    const accent = accents[i]
    const half = w / 2
    const opening = 0.85
    const width = half - opening
    const part = (dx, y, dz, a, b, c, m) => box(x + dx, y, z + dz, a, b, c, m)
    function barrier(u, v, a, b, c, m) {
      block(x + u, z + v, a, c)
      part(u, b / 2, v, a, b, c, m)
    }
    part(0, 0.012, -d / 2, w, 0.064, d, west ? wood : tile)
    barrier(0, -d + 0.07, w, 3.23, 0.14, wall)
    part(0, 3.066, -d / 2, w + 0.18, 0.18, d + 0.24, trim)
    part(0, 3.21, -d / 2, w + 0.06, 0.15, d + 0.05, tile)
    for (const s of [-1, 1]) {
      const u = s * (half - width / 2)
      barrier(s * (half - 0.06), -d / 2, 0.12, 3, d, wall)
      part(s * (half - 0.14), 0.132, -d / 2, 0.08, 0.184, d, trim)
      part(s * (half + 0.002), 0.132, -d / 2, 0.065, 0.264, d, dark)
      barrier(u, -0.067, width, 0.64, 0.137, wall)
      part(u, 0.639, -0.061, width, 0.055, 0.27, trim)
      part(u, 2.331, -0.054, width, 0.064, 0.14, trim)
      panel(x + u, 1.483, z - 0.063, width - 0.105, 1.661, glass)
      for (const t of [-1, 1]) {
        part(u + t * (width / 2 - 0.04), 1.22, -0.047, 0.085, 2.44, 0.128, trim)
        part(u + t * (width / 2 - 0.072), 1.49, -0.043, 0.036, 1.682, 0.07, accent)
      }
      if (west) {
        part(u, 1.48, -0.047, 0.044, 1.71, 0.09, trim)
        for (let j = 0; j < 15; j++) part(u - 0.98 + j * 0.14, 0.369, 0.011, 0.051, 0.466, 0.06, wood)
      }
      part(u, 0.088, 0.003, width, 0.167, 0.065, dark)
      part(u, 1.952, -0.043, width - 0.1, 0.049, 0.11, trim)
      for (let j = 0; j < 3; j++) {
        const v = -1 - j * 1.75
        part(s * (half - 0.14), 1.56, v, 0.11, 2.8, 0.125, trim)
        part(s * (half + 0.001), 1.12, v, 0.062, 2.24, 0.095, trim)
      }
      // Extruded sill, ventilated upper wall and separate gutter downpipes.
      const pipe = x + s * (half - 0.082)
      post(pipe, 1.64, z + 0.095, 0.039, 3.245, steel)
      for (const h of [0.21, 1.63, 2.89]) post(pipe, h, z + 0.095, 0.054, 0.044, brass)
      line([pipe, 3.06, z + 0.095], [pipe, 3.08, z + 0.385], 0.044, steel)
      const n = west ? 2 : 1
      for (let j = 0; j < n; j++) {
        const v = middle - 0.38 + j * 1.28
        box(x + s * half, 2.47, v, 0.07, 0.54, 1.21, ink)
        for (let k = 0; k < 7; k++) box(x + s * (half + 0.046), 2.26 + k * 0.07, v, 0.064, 0.034, 1.11, steel)
      }
    }
    part(0, 2.695, -0.07, w, 0.69, 0.16, wall)
    part(0, 2.708, 0.07, w - 0.26, 0.635, 0.141, trim)
    const name = board(1440, 240, (g) => {
      g.fillStyle = west ? '#632215' : '#163944'
      g.fillRect(0, 0, 1440, 240)
      g.strokeStyle = '#f4deb3'
      g.lineWidth = 5
      g.strokeRect(16, 16, 1408, 208)
      type(g, west ? '提 燈  工 房    西 ノ 灯' : '東   映 写 室', 628, 126, 152, '#fff4d3', 1060)
      type(g, marks[i], 1284, 114, 174, '#fff4d3')
    })
    panel(x, 2.707, z + 0.143, w - 0.31, 0.59, name)
    part(0, 3.087, 0.22, w + 0.12, 0.118, 0.49, trim)
    part(0, 3.097, 0.456, w + 0.17, 0.131, 0.064, steel)
    for (let j = -1; j <= 1; j++) {
      part(j * 1.59, 3.006, 0.322, 0.65, 0.057, 0.122, trim)
      part(j * 1.59, 2.969, 0.313, 0.61, 0.013, 0.081, light)
      part(0, 2.924, -0.74 - j * 1.55 - 1.55, w - 0.28, 0.11, 0.133, trim)
    }
    for (const u of [-0.91, 0.91]) {
      part(u, 2.795, -2.622, 0.18, 0.11, 2.78, steel)
      part(u, 2.73, -2.622, 0.128, 0.026, 2.721, light)
      for (const v of [-1.55, -3.69]) post(x + u, 2.901, z + v, 0.018, 0.177, steel)
    }
    // Tops of every counter, including the original camera shop, share the
    // same 940 mm work height so knobs can be read from either side.
    const counterWidth = west ? 2.64 : 2
    barrier(0, desk - z - 0.08, counterWidth, 0.886, 0.675, wall)
    box(x, 0.903, desk - 0.069, counterWidth + 0.06, 0.074, 0.736, trim)
    for (let j = -1; j <= 1; j++) {
      box(x + (j * counterWidth) / 3, 0.66, desk + 0.26, counterWidth / 3 - 0.042, 0.247, 0.03, trim)
      box(x + (j * counterWidth) / 3, 0.68, desk + 0.303, 0.19, 0.03, 0.079, brass)
    }
    // Suspend the diagram above the counter. On the back wall the
    // machine's nameplate hides the next stops at reading distance.
    for (const s of [-1, 1]) {
      post(x + s * 0.503, 2.773, desk + 0.125, 0.009, 0.412, steel)
      post(x + s * 0.503, 2.965, desk + 0.125, 0.036, 0.033, trim)
    }
    box(x, 2.291, desk + 0.125, 1.387, 0.565, 0.05, trim)
    panel(x, 2.291, desk + 0.153, 1.349, 0.527, route(i))
    // The route is legible even on approaching the shop from the back lane.
    panel(x, 1.82, z - d - 0.011, 2.17, 0.845, route(i), pi)
    for (const offset of [0, 0.068]) part(0, 0.048, -offset, 1.708, 0.011, 0.027, steel)
  }

  function lampSkin(colour, letters) {
    const surface = board(768, 512, (g) => {
      g.fillStyle = colour
      g.fillRect(0, 0, 768, 512)
      for (let j = 0; j < 4; j++) {
        const u = 96 + 192 * j
        for (const [i, char] of [...letters].entries())
          type(g, char, u, letters.length === 1 ? 256 : 184 + i * 144, 128, '#231917')
      }
      for (let j = 0; j < 512; j += 18) {
        g.fillStyle = '#34170648'
        g.fillRect(0, j, 768, 3)
        g.fillStyle = '#fffbe439'
        g.fillRect(0, j + 3, 768, 2)
      }
      const shade = g.createLinearGradient(0, 0, 0, 512)
      shade.addColorStop(0, '#371307c0')
      shade.addColorStop(0.35, '#ffffd826')
      shade.addColorStop(0.8, '#fffde31b')
      shade.addColorStop(1, '#340804cc')
      g.fillStyle = shade
      g.fillRect(0, 0, 768, 512)
    })
    surface.emissiveIntensity = 1.4
    return surface
  }
  const red = lampSkin('#e3482a', '祭'),
    ivory = lampSkin('#ffca79', '西灯')
  const ribs = new T.LatheGeometry(
    [
      [0.51, -1.14],
      [0.83, -0.89],
      [0.96, -0.53],
      [1, 0],
      [0.96, 0.61],
      [0.79, 0.95],
      [0.51, 1.14],
    ].map(([r, h]) => new T.Vector2(r, h)),
    20,
    -pi / 4,
  )
  function lamp(x, y, z, r, m) {
    add(ribs, m, x, y, z).scale.setScalar(r)
    for (const s of [-1, 1]) post(x, y + s * r * 1.17, z, 0.58 * r, 0.22 * r, ink, 16)
    const len = 2.925 - y - r * 1.21
    if (len > 0) post(x, 2.925 - len / 2, z, 0.008, len, ink, 6)
  }
  const west = stations[0],
    east = stations[2]
  facade(rooms[0])
  for (const s of [-1, 1]) {
    const x = west + s * 2.605
    for (let j = 0; j < 4; j++) {
      const z = 25.34 + j * 1.25
      post(x + 0.197 * s, 1.43, z, 0.055, 2.76, ink)
      for (let i = 0; i < 3; i++) {
        const h = 0.28 + i * 0.596
        box(x, h, z, 0.475, 0.046, 1.24, wood)
        for (let k = 0; k < 3; k++) {
          // Stacks of hand-dyed paper, unlit lanterns and bamboo rolls.
          const offset = z + (k - 1) * 0.376
          if ((i + j + k) % 3 === 0) {
            for (let n = 0; n < 7; n++)
              box(x, h + 0.044 + 0.038 * n, offset, 0.429, 0.036, 0.323, n % 3 ? cream : lacquer)
          } else if ((i + j + k) % 3 === 1) {
            add(ribs, (j + i) % 2 ? lacquer : cream, x, h + 0.231, offset).scale.setScalar(0.171)
            post(x, h + 0.44, offset, 0.1, 0.043, ink)
          } else {
            for (let n = 0; n < 4; n++) {
              post(
                x + 0.115 * (n % 2 ? -1 : 1),
                h + 0.244,
                offset + (n < 2 ? -0.08 : 0.08),
                0.072,
                0.44,
                n % 3 ? cedar : cream,
              )
            }
          }
        }
      }
      lamp(x, 2.285, z, 0.226, j % 2 ? ivory : red)
    }
    block(x, 27.22, 0.49, 4.99)
    for (let j = 0; j < 3; j++)
      lamp(west + s * (1.19 + j * 0.691), 1.35 + j * 0.134, 30.04, 0.258, (s + j + 1) % 3 ? red : ivory)
    box(west + s * 1.89, 0.53, 30.036, 2.11, 0.881, 0.64, cedar)
    block(west + s * 1.89, 30.036, 2.11, 0.64)
    for (let j = 0; j < 5; j++) {
      const z = 26.79 + Math.cos(j * 1.16) * 0.038
      const dx = west + s * (1.04 + Math.sin(j * 1.16) * 0.039)
      post(dx, 1.17 + j * 0.009, z, 0.012, 0.39, cream, 6)
      post(dx, 1.389 + j * 0.009, z, 0.013, 0.067, ink, 6)
    }
    post(west + s * 1.04, 1.039, 26.79, 0.093, 0.21, lacquer)
  }

  facade(rooms[2])
  const projectors = []
  for (const s of [-1, 1]) {
    const x = east + s * 1.263,
      z = 30.103
    box(x, 0.601, z, 0.723, 1.113, 0.484, indigo)
    block(x, z, 0.723, 0.484)
    box(x, 1.169, z, 0.763, 0.042, 0.53, steel)
    box(x, 1.314, z, 0.485, 0.275, 0.31, enamel)
    for (let j = 0; j < 9; j++) box(x - 0.2 + j * 0.024, 1.337, z + 0.158, 0.01, 0.124, 0.01, ink)
    for (const r of [-1, 1]) {
      const u = x + r * 0.176
      box(u, 1.53, z, 0.042, 0.324, 0.11, steel)
      projectors.push(wheel(u, 1.659, z + 0.07, 0.162, silver))
      for (let j = 0; j < 8; j++) {
        const a = (j * pi) / 4
        disc(u + 0.109 * Math.sin(a), 1.659 + 0.109 * Math.cos(a), z + 0.089, 0.033, 0.004, steel)
      }
    }
    disc(x + 0.124, 1.313, z + 0.175, 0.083, 0.097, ink)
    disc(x + 0.124, 1.313, z + 0.228, 0.072, 0.055, silver)
    disc(x + 0.124, 1.313, z + 0.257, 0.055, 0.012, lamps[0])
    const rack = east + s * 1.438
    box(rack + s * 0.207, 1.1, 26.57, 0.043, 2.14, 2.289, ink)
    for (const v of [25.45, 27.69]) box(rack, 1.1, v, 0.489, 2.14, 0.047, steel)
    block(rack, 26.57, 0.49, 2.29)
    for (let j = 0; j < 6; j++) {
      const h = 0.255 + j * 0.356
      box(rack, h, 26.57, 0.489, 0.024, 2.289, steel)
      for (let k = 0; k < 4; k++) {
        const v = 25.81 + 0.49 * k
        for (let n = 0; n < 2 + ((k + j) % 3); n++) {
          const y = h + 0.056 + n * 0.081
          const u = rack - s * (0.02 + Math.cos(j * 5 + k + n) * 0.009)
          post(u, y, v, 0.202, 0.077, j % 3 ? silver : enamel, 18)
          post(u, y + 0.027, v, 0.208, 0.017, steel, 18)
          box(u - s * 0.204, y - 0.01, v, 0.01, 0.037, 0.097, k % 3 ? cream : lacquer)
        }
      }
    }
    const title = label(s > 0 ? '特別上映' : '映写実験', s > 0 ? '#3b1d2c' : '#173c46', '#ffdcb1', 0.32)
    panel(east + s * 1.667, 1.575, 28.803, 0.496, 1.521, title, (-s * pi) / 2)
  }

  stations.forEach(deck)
  // From the counters east is on the player's left. The diagram by the
  // record shop faces the opposite way. Put a small reverse directory at
  // eye height beside each exit so nothing hangs in the walking clearance.
  for (const [i, x] of stations.entries()) {
    const paths = stations.map((u, j) => ({ u, j })).filter((entry) => entry.j !== i)
    paths.sort((a, b) => b.u - a.u)
    paths.push({ u: 0, j: 3 })
    const sign = board(960, 480, (g) => {
      g.fillStyle = '#e2d2af'
      g.fillRect(0, 0, 960, 480)
      for (const [k, { u, j }] of paths.entries()) {
        const y = k * 160 + 80
        g.fillStyle = '#17383c'
        g.fillRect(7, y - 73, 153, 146)
        type(g, u > x ? '←' : '→', 83, y, 129, '#fff5d7', 139)
        if (j !== 3) stamp(g, j, 251, y, 57)
        else {
          g.fillStyle = '#20373c'
          g.beginPath()
          g.arc(251, y, 51, 0, 2 * pi)
          g.fill()
          g.fillStyle = '#da9545'
          g.beginPath()
          g.arc(251, y, 19, 0, 2 * pi)
          g.fill()
        }
        type(g, j === 3 ? 'レコード前' : shops[j], 506, y, 79, '#163336', 369)
        const range = Math.abs(u - x) + ' m'
        if (j === 3) {
          type(g, '交差点まで', 826, y - 37, 39, '#563b29', 194)
          type(g, range, 826, y + 23, 70, '#3c291f', 212)
        } else type(g, range, 826, y, 80, '#3c291f', 225)
        g.fillStyle = '#786d54'
        g.fillRect(164, y + 77, 789, 3)
      }
    })
    const u = x + 1.212,
      z = front - 0.771
    const y = i === 1 ? 1.748 : 1.473
    box(u, y, z, 0.694, 0.366, 0.027, ink)
    panel(u, y, z - 0.017, 0.669, 0.338, sign, pi)
    for (const s of [-1, 1]) {
      if (i === 1) box(u + s * 0.116, y, z + 0.109, 0.022, 0.238, 0.213, steel)
      else {
        const top = y + 0.182
        box(u + s * 0.287, (2.985 + top) / 2, z, 0.009, 2.985 - top, 0.01, steel)
      }
    }
  }
  const streetPlate = route(-1)
  // A-frame exhibition easel in the opening view. The print emerges below
  // the actual bellows. It can photograph itself repeatedly.
  const x = 3.17,
    z = 9.79,
    turn = -0.51
  const stand = new T.Group()
  stand.position.set(x, 0, z)
  stand.rotation.y = turn
  tools.scene.add(stand)
  block(x, z, 1.01, 0.98)
  const part = (u, y, v, w, h, d, m) => box(u, y, v, w, h, d, m, 0, stand)
  const face = (y, v, w, h, material) => {
    const o = add(new T.PlaneGeometry(w, h), material, 0, y, v, 0, stand)
    o.castShadow = false
    return o
  }
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      part(s * 0.412, 0.894, t * 0.145, 0.054, 1.728, 0.046, wood).rotation.x = -t * 0.156
      part(s * 0.412, 0.064, t * 0.271, 0.061, 0.049, 0.059, ink)
    }
    part(s * 0.412, 0.384, 0, 0.028, 0.031, 0.483, brass)
  }
  part(0, 1.15, 0, 0.842, 1.256, 0.077, wood)
  part(0, 1.15, 0.044, 0.811, 1.216, 0.021, cream)
  face(1.554, 0.061, 0.779, 0.316, streetPlate)
  const pointer = board(672, 196, (g) => {
    g.fillStyle = '#163e46'
    g.fillRect(0, 0, 672, 196)
    type(g, '後方   バス通り', 336, 48, 71, '#ffeac1')
    type(g, '↓    22 m    ↓', 336, 142, 86, '#ffcf5b')
  })
  // Project the enamel plate out to the paper slot so the overhanging
  // metal lip cannot obscure the distance when looking down at the easel.
  part(0, 0.698, 0.139, 0.78, 0.283, 0.169, ink)
  face(0.698, 0.228, 0.757, 0.25, pointer)
  part(0, 1.12, 0.117, 0.71, 0.474, 0.126, ink)
  // The preview has its own carrier. Turning over the plate on the
  // pavement must not switch the three remote negative viewers.
  const preview = emulsion.clone()
  const mapInsert = canvasTexture(800, 560, (g) => {
    g.fillStyle = '#163e46'
    g.fillRect(0, 0, 800, 560)
    g.drawImage(streetPlate.map.image, 0, 0, 800, 330)
    type(g, '雨音写真機店   東 21 m', 400, 397, 55, '#ffe3a4')
    type(g, '後方   バス通り 22 m', 400, 495, 62, '#fff4dc')
  })
  face(1.12, 0.182, 0.653, 0.457, preview)
  part(0, 1.806, 0.032, 0.474, 0.138, 0.16, ink)
  part(0, 1.807, 0.115, 0.448, 0.119, 0.024, silver)
  for (let i = 0; i < 4; i++) {
    const lens = add(circle, i === 3 ? lamps[1] : ink, 0, 1.809, 0.131 + 0.025 * i, 0, stand)
    lens.rotation.x = pi / 2
    lens.scale.set(0.074 - 0.011 * i, 0.028, 0.074 - 0.011 * i)
  }
  part(0, 0.863, 0.176, 0.731, 0.042, 0.096, steel)
  part(0, 0.864, 0.227, 0.65, 0.016, 0.012, ink)
  const slip = moving(face(0.86, 0.236, 0.625, 0.407, still))
  slip.geometry.translate(0, -0.2035, 0)
  slip.visible = false

  // Two-sided route board at the junction. Do not mirror the map on the
  // reverse face: the diagram always uses the same cardinal directions.
  post(2.6, 1.31, 25.4, 0.052, 2.62, steel)
  block(2.6, 25.4, 0.13, 0.13)
  box(2.6, 1.854, 25.4, 1.76, 0.748, 0.085, enamel)
  for (const s of [-1, 1]) panel(2.6, 1.854, 25.4 + s * 0.045, 1.717, 0.68, streetPlate, s > 0 ? 0 : pi)
  const arrow = label('写真機店　→', '#143f48', '#fff9c8', 0.55, false)
  for (const s of [-1, 1]) {
    const m = s > 0 ? arrow : label('←　写真機店', '#143f48', '#fff9c8', 0.55, false)
    box(2.6, 2.442, 25.4 + s * 0.034, 1.385, 0.326, 0.062, steel)
    panel(2.6, 2.442, 25.4 + s * 0.067, 1.349, 0.302, m, s > 0 ? 0 : pi)
  }

  // Clamp the two-faced trail signs to the existing odd-metre rail posts.
  // The reverse face points to the next shop in the opposite direction.
  for (const u of [-67, -39, -15, 9, 39, 59]) {
    post(u, 1.994, 34.25, 0.043, 2.45, steel)
    for (const y of [2.6, 3.08]) {
      post(u, y, 34.25, 0.057, 0.05, ink)
      box(u, y, 34.16, 0.049, 0.04, 0.18, steel)
    }
    box(u, 2.84, 33.56, 0.065, 0.57, 1.08, enamel)
    for (const sign of [-1, 1]) {
      const i = sign > 0 ? (u > stations[1] ? 1 : 0) : u < stations[1] ? 1 : 2
      const distance = Math.abs(stations[i] - u)
      const trail = board(512, 256, (g) => {
        g.fillStyle = '#f4e6c9'
        g.fillRect(0, 0, 512, 256)
        stamp(g, i, 63, 59, 52)
        type(g, shops[i], 315, 58, 76, '#163e46', 361)
        g.fillStyle = '#163e46'
        g.fillRect(0, 118, 512, 138)
        type(g, '↑  ' + distance + ' m', 256, 189, 105, '#fff9c8')
      })
      panel(u + sign * 0.035, 2.84, 33.56, 1.038, 0.52, trail, (sign * pi) / 2)
    }
  }

  return function animate(dt, t, state) {
    preview.map = state.mapOpen ? mapInsert : print.image
    for (const [i, offset] of state.positions.entries()) {
      lamps[i].emissiveIntensity = !offset ? 5.2 : 0.04
      for (const { rotor, rim, sign } of decks[i]) {
        rotor.rotation.z = T.MathUtils.damp(rotor.rotation.z, -offset * 0.61, 12, dt)
        const hot = state.selected === i && state.side === sign
        rim.emissiveIntensity = T.MathUtils.damp(
          rim.emissiveIntensity,
          hot ? 1.45 * state.progress : 0,
          24,
          dt,
        )
      }
    }
    // The film transport in the east turns with the west carrier. A
    // misregistered east slit makes a real pair of paper lanterns flutter.
    for (const reel of projectors) reel.rotation.z += dt * (state.positions[0] + 2) * 1.047
    const pulse = Math.sin(t * (2.8 + state.positions[1] * 0.47))
    red.emissiveIntensity = 0.91 + (state.positions[2] + 2) * 0.33 + (state.positions[2] ? 0.23 * pulse : 0)
    ivory.emissiveIntensity = 1.28 + (state.positions[1] ? 0.19 * pulse : 0.29)
    if (state.copies) {
      slip.visible = state.eject > 0.15
      slip.scale.y = T.MathUtils.smoothstep(state.eject, 0.15, 1.25)
      slip.rotation.x = -0.21 - 0.12 * Math.sin(Math.min(1, state.eject) * pi * 2)
    }
  }
}
