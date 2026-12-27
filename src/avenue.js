// A continuous arcade does not mean continuous ownership. Fit the tenant's
// fascia, shutters and blinds to the width and roof of its particular bay.
import * as T from 'three'
import { canvasTexture } from './canvas'

const pi = Math.PI
const names = [
  '栄町信金',
  '自転車修理',
  'クリニック',
  '大橋歯科',
  '喫茶　風',
  '文昌堂',
  '田辺米店',
  '日用品',
  '印章・印刷',
  'さかい眼鏡',
  '夕凪亭',
  '小川青果',
  '薬　局',
  '文具・印刷',
  '靴修理',
  'さくらクリーニング',
  '自家焙煎　珈琲',
  '花の店',
  'そば処',
  '自転車',
  '茶舗　よしの',
  '日進堂',
  '東町医院',
  '手芸',
  '倉庫',
  '菓子　田中',
  '食事処',
  '青葉銀行',
  '生鮮市場',
  '吉野青果',
  '和菓子',
]
const swatches = ['#395548', '#7d3026', '#234757', '#8a6436', '#394554', '#385d69', '#934738']
const ink = (i) => swatches[(i * 5 + Math.floor(i / 4)) % swatches.length]

// Thirty-one names share one atlas. Re-use it on the narrower blade
// signs by rotating the face into the mounting frame.
function lettering({ mat, add }) {
  const map = canvasTexture(
    2048,
    1024,
    (g) => {
      names.forEach((name, i) => {
        const x = (i % 4) * 512,
          y = Math.floor(i / 4) * 128
        g.fillStyle = ink(i)
        g.fillRect(x, y, 512, 128)
        g.strokeStyle = '#e7d7ae'
        g.lineWidth = 2
        g.strokeRect(x + 14, y + 13, 484, 102)
        g.textBaseline = 'middle'
        g.textAlign = 'center'
        g.fillStyle = '#fffbe3'
        g.font = 'bold 69px "Noto Serif CJK JP",serif'
        g.fillText(name, x + 256, y + 59, 430)
      })
    },
    4,
  )
  const paint = mat(0xffffff, { map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.46 })
  const tiles = names.map((_, i) => {
    const plane = new T.PlaneGeometry()
    const uv = plane.attributes.uv
    for (let j = 0; j < uv.count; j++) {
      uv.setXY(
        j,
        (512 * (i % 4) + 7 + 498 * uv.getX(j)) / 2048,
        1 - (128 * Math.floor(i / 4) + 6 + 116 * (1 - uv.getY(j))) / 1024,
      )
    }
    return plane
  })
  return (i, x, y, z, w, h, yaw = pi) => {
    const o = add(tiles[i], paint, x, y, z, yaw)
    o.scale.set(w, h, 1)
    o.castShadow = false
    return o
  }
}

export function avenue(tools, stock) {
  const {
    box,
    post,
    line,
    mat,
    card,
    plates,
    steel,
    dark,
    cream,
    ink: iron,
    curtain,
    office,
    panel,
    label,
  } = tools
  const sign = lettering(tools)
  const fabric = swatches.map((c) => mat(new T.Color(c).getHex()))
  const blue = fabric[2]
  const trim = mat(0xa9a390, { metalness: 0.42, roughness: 0.49 })
  const shield = mat(0x627576, { metalness: 0.21, roughness: 0.43 })
  const row = stock.filter((o) => o.userData.arcade)
  const heights = new Map(row.map((o) => [o.position.x, o.scale.y]))
  const closed = new Set([-130, -90, -60, -30, 50, 80, 120])
  for (const o of stock) {
    const { x, z } = o.position
    if (o.userData.offices !== undefined) office(o)
    if (o.userData.tenement) rear(tools, o)
    if (z === 43.94 && o.scale.y === 0.16 && closed.has(Math.round(x / 10) * 10)) o.material = trim
    if (z !== 44.12 || o.scale.y !== 2.54) continue
    curtain(o, Math.cos(x * 7) > 0.1)
    box(x, 1.03, 44.023, 1.667, 0.042, 0.06, steel)
    box(x, 0.25, 44.022, 1.667, 0.46, 0.06, dark)
    if (Math.abs(x % 10) < 0.1)
      for (const s of [-1, 1]) box(x + s * 0.058, 1.13, 43.949, 0.026, 0.52, 0.07, cream)
  }

  for (const building of row) {
    const { x } = building.position
    const h = building.scale.y
    const i = (x + 150) / 10
    const colour = fabric[swatches.indexOf(ink(i))]
    // Alternating projecting signs, broad signboards and retractable canvas.
    const blind = i % 4 !== 2 || x === 20
    const length = i % 3 === 1 ? 7.92 : 9.84
    box(x, 3.09, 42.68, length, 0.639, 0.167, colour)
    sign(i, x, 3.09, 42.586, Math.min(4.05, 1.28 + names[i].length * 0.475), 0.575)
    if (blind) {
      for (let j = -2; j <= 2; j++) {
        const m = i % 3 === 0 && j % 2 ? cream : colour
        box(x + 1.81 * j, 2.89, 43.48, 1.784, 0.53, 1.12, m).rotation.x = 0.32
        box(x + 1.81 * j, 2.65, 42.98, 1.789, 0.14, 0.081, cream)
      }
    }
    // The shutter hangs from the lintel. Its bottom rail casts a narrow
    // stripe across the glazing of shopfronts closing before sunset.
    if (closed.has(x)) {
      const drop = i % 2 ? 2.44 : 1.63
      for (const s of [-1, 1]) {
        const u = x + 2.32 * s
        box(u, 2.67 - drop / 2, 43.813, 4.49, drop, 0.082, trim)
        for (let k = 1; k < drop / 0.123; k++) box(u, 2.67 - k * 0.123, 43.765, 4.489, 0.014, 0.023, steel)
        box(u, 2.67 - drop, 43.759, 4.49, 0.081, 0.074, iron)
        card(plates[7], u, 1.53, 43.714, 0.74, 0.37, pi)
      }
    }
    if (i % 3 !== 0) {
      const u = x + 4.58 * (i % 2 ? 1 : -1)
      const y = Math.min(6.82, h - 1.42)
      for (const dy of [-1.12, 1.12]) box(u, y + dy, 44.015, 0.081, 0.104, 0.984, steel)
      box(u, y, 43.421, 0.169, 2.861, 0.762, colour)
      for (const s of [-1, 1]) sign(i, u + s * 0.092, y, 43.421, 2.764, 0.676, (s * pi) / 2).rotateZ(-pi / 2)
    }
    // Redeveloped parcels expose the stairwell on the taller neighbour.
    for (const s of [-1, 1]) {
      const low = heights.get(x + 10 * s) || 2.9
      if (h - low < 2.5) continue
      const edge = x + s * 4.975
      for (let y = low + 1.49; y < h - 0.61; y += 3.13) {
        for (let j = 0; j < 3; j++) {
          const z = 46.32 + j * 2.26
          box(edge, y, z, 0.094, 1.42, 1.66, iron)
          box(edge + s * 0.052, y, z, 0.028, 1.27, 1.53, shield)
          box(edge + s * 0.117, y - 0.74, z, 0.297, 0.084, 1.78, steel)
        }
      }
    }
    // Caps, rain leaders and a mix of roof equipment interrupt the skyline.
    box(x, h + 0.083, 44.59, 9.99, 0.19, 0.31, trim)
    post(x - 4.53, (h + 3.63) / 2, 44.158, 0.069, h - 3.36, steel)
    if (i % 3 === 2) {
      box(x - 2, h + 1, 48, 2.35, 2, 2.14, cream)
      for (let j = 0; j < 5; j++) box(x - 2, h + 0.44 + j * 0.264, 46.92, 1.91, 0.107, 0.076, steel)
      post(x + 2, h + 2, 45.3, 0.046, 4, steel)
      line([x + 0.94, h + 3.9, 45.3], [x + 3.03, h + 3.9, 45.3], 0.022, steel)
    }
  }
  // A through girder beyond each pedestrian fence. Beams pass above
  // both bus lanes and meet the tunnel roof, with no posts in the road.
  for (const s of [-1, 1]) {
    const x = s * 145.94
    box(x, 6.39, 38.05, 6.76, 1.26, 26.37, blue)
    box(s * 142.48, 5.8, 38.05, 0.48, 0.139, 26.39, trim)
    for (const z of [32.1, 43.85]) {
      box(x, 2.884, z, 5.98, 5.768, 1.27, steel)
      box(x, 5.42, z, 6.37, 0.67, 2.46, steel)
    }
    for (let j = 0; j < 14; j++) {
      const z = 25.36 + j * 1.948
      box(s * 142.51, 6.39, z, 0.26, 1.31, 0.127, steel)
      box(s * 142.865, 7.69, z, 0.15, 1.47, 0.153, cream)
      if (j < 13) box(s * 142.94, 7.544, z + 0.974, 0.108, 0.906, 1.93, shield)
    }
    box(s * 142.91, 8.42, 38.04, 0.167, 0.14, 26.01, steel)
    const title = label(s > 0 ? '松風東ガード' : '夕凪橋ガード', '#13594b', '#fff7cb', 0.23, false)
    box(s * 142.43, 6.413, 38.3, 0.267, 1.052, 4.424, trim)
    panel(s * 142.289, 6.413, 38.3, 4.34, 0.962, title, (-s * pi) / 2)
  }
}

// The rear of each house is exposed to an alley. Kitchen windows and a
// short service duct occupy exterior wall, clear of the front door route.
function rear({ box, post, card, plates, curtain, ink, steel, dark }, body) {
  const { s, floors } = body.userData.tenement
  const { x, z } = body.position
  const d = body.scale.z / 2
  const h = body.scale.y
  for (const end of [-1, 1]) {
    const face = z + end * d
    for (let j = 0; j < floors; j++) {
      const y = 1.58 + j * 3.24
      for (const a of [-1, 1]) {
        const u = x + a * 2.26
        box(u, y, face, 2.17, 1.36, 0.087, ink)
        for (const t of [-1, 1]) {
          const pane = box(u + t * 0.49, y, face + end * 0.053, 0.936, 1.238, 0.035, ink)
          curtain(pane, (j * 3 + Math.floor(z) + t + a) % 7 === 0)
        }
        box(u, y - 0.723, face + end * 0.069, 2.27, 0.076, 0.25, steel)
        box(u, y + 0.744, face + end * 0.146, 2.3, 0.076, 0.417, dark)
      }
    }
    if (end === 1) card(plates[s > 0 ? 8 : 9], x, 1.67, face + 0.024, 0.251, 0.328)
    post(x + 0.33, h / 2, face + end * 0.081, 0.061, h, steel)
  }
  for (let l = 0; l < floors; l++) {
    for (const v of [-1, 1]) {
      const y = 1.571 + l * 3.24
      box(x + 4 * s, y, z + v * 1.22, 0.087, 1.366, 1.78, ink)
      const pane = box(x + s * 4.058, y, z + v * 1.22, 0.047, 1.24, 1.655, dark)
      curtain(pane, l === 1 && v === 1)
      box(x + 4.08 * s, y - 0.728, z + v * 1.22, 0.274, 0.089, 1.9, steel)
    }
  }
}
