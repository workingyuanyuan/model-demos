import { florist } from './florist'
import * as T from 'three'
import { canvasTexture } from './canvas'
import { lots } from './layout'

// A second use for the room interiors in the existing facade sheet. Only cut
// out the glass: the sash, sill, hardware and shades have their own depth.
const panes = [
  [54, 65, 70, 92],
  [271, 68, 70, 90],
  [351, 68, 71, 90],
  [1108, 909, 62, 94],
  [52, 275, 71, 89],
  [980, 75, 69, 87],
  [762, 78, 72, 86],
  [981, 286, 63, 84],
]
const foods = [
  ['りんご飴', '一個', 400, '#942c1c'],
  ['かき氷', '一杯', 350, '#145b6b'],
  ['焼き鳥', '二本', 300, '#1a2a3b'],
  ['三色団子', '一本', 150, '#92441c'],
  ['綿あめ', '一本', 300, '#6d2d44'],
  ['たこ焼き', '六個', 500, '#9b2017'],
]

function printShop({ upper, mat, add }, rand) {
  const size = 2048
  const windows = [],
    menus = [],
    hems = [],
    towels = [],
    plates = []
  const map = canvasTexture(
    size,
    size,
    (g) => {
      function fill(color, x, y, w, h) {
        g.fillStyle = color
        g.fillRect(x, y, w, h)
      }
      function type(text, x, y, pt, color, width, serif = false) {
        g.textAlign = 'center'
        g.fillStyle = color
        g.font = 'bold ' + pt + 'px "Noto ' + (serif ? 'Serif' : 'Sans') + ' CJK JP", sans-serif'
        g.fillText(text, x, y, width)
      }
      function tile(x, y, w, h, draw) {
        g.save()
        g.translate(x, y)
        g.beginPath()
        g.rect(0, 0, w, h)
        g.clip()
        draw(w, h)
        // Spray and capillary staining at the hem. Leave a gutter at each
        // edge of the UVs so the next tile doesn't bleed through at an angle.
        const drips = g.createLinearGradient(0, 0, 0, h)
        drips.addColorStop(0, '#100d0c5e')
        drips.addColorStop(0.1, '#261c1708')
        drips.addColorStop(0.71, '#331e0900')
        drips.addColorStop(1, '#210d0347')
        fill(drips, 0, 0, w, h)
        for (let k = 0; k < 930; k++) {
          const u = rand() * w,
            v = h * (1 - rand() ** 2)
          fill(
            k % 2 ? '#251c1326' : '#ffedc723',
            u,
            v,
            1 + rand() * 3,
            k % 27 ? rand() * 3 : h * rand() * 0.26,
          )
        }
        g.restore()
        return { x, y, w, h }
      }

      panes.forEach((crop, i) => {
        windows.push(
          tile(256 * i, 0, 256, 384, (w, h) => {
            g.drawImage(upper[0].map.image, ...crop, 0, 0, w, h)
            // In some rooms a partly raised blind and pull cord obscure the
            // light. A dusty lower track catches the last rain off the panes.
            if (i === 2 || i === 7) {
              const bottom = i === 2 ? 189 : 126
              for (let y = 0; y < bottom; y += 9) {
                fill('#161721bc', 0, y, w, 8)
                fill(i === 2 ? '#636767' : '#95816d', 0, y + 1, w, 4)
              }
              for (const x of [37, 212]) fill('#d8cbb176', x, 0, 2, bottom)
              fill('#1e1b1a', 223, 0, 2, bottom + 84)
              fill('#b9946b', 219, bottom + 80, 9, 17)
            }
            const edges = g.createLinearGradient(0, 0, w, 0)
            edges.addColorStop(0, '#0f161dc4')
            edges.addColorStop(0.11, '#28353526')
            edges.addColorStop(0.84, '#39434512')
            edges.addColorStop(1, '#1c150e80')
            fill(edges, 0, 0, w, h)
            for (let j = 0; j < 130; j++) {
              const x = rand() * w,
                y = h * (1 - rand() ** 3)
              fill('#d8f9ff35', x, y, 1.3, 1.3 + rand() * 4)
              fill('#11142024', x + 1.4, y + 2, 1.3, 2)
            }
            for (const y of [13, 366, 369]) fill('#111719b3', 0, y, w, 3)
          }),
        )
      })

      foods.forEach(([name, unit, price, ink], i) => {
        menus.push(
          tile(320 * i, 384, 320, 448, (w, h) => {
            fill('#d7c9a1', 0, 0, w, h)
            fill('#f6eac4', 13, 13, w - 26, h - 26)
            fill(ink, 19, 21, 282, 63)
            type('宵 市 名 物', 160, 68, 40, '#fff4d8', 260, true)
            g.save()
            g.rotate(-0.035)
            type(name, 152, 211, 86, ink, 260, true)
            g.restore()
            for (let j = 0; j < 4; j++) fill(ink + 'ae', 35 + rand() * 8, 224 + rand() * 6, 231, 1.8)
            type(unit + '　税込', 159, 277, 31, '#462c1a', 245)
            type('' + price, 138, 383, 121, '#a62b1d', 196)
            type('円', 254, 377, 45, '#a62b1d', 51)
            for (const x of [48, 272]) fill('#a98b596b', x - 16, 0, 32, 38)
          }),
        )
      })

      for (let i = 0; i < 4; i++) {
        hems.push(
          tile(i * 512, 832, 512, 256, (w, h) => {
            // Reed screen bound at uneven intervals with weathered dark cord.
            fill(['#996636', '#543524', '#985632', '#4c382b'][i], 0, 0, w, h)
            for (let x = 0; x < w; x += 5) {
              fill(rand() > 0.5 ? '#fdd08b4d' : '#4a34226a', x, 0, 5, h)
              fill('#ffe5ad73', x, 0, 1, h)
              fill('#20150eaa', x + 4, 0, 1, h)
              fill('#46322064', x, rand() * h, 4, 2.5)
            }
            for (const y of [17, 23, 139, 229, 235]) {
              fill('#332a22bb', 0, y, w, 3)
              for (let x = 0; x < w; x += 10) fill('#c0955e', x, y, 5, 1)
            }
          }),
        )
        towels.push(
          tile(i * 256, 1088, 256, 320, (w, h) => {
            fill(['#d4c5a3', '#6b8f9c', '#a14531', '#303e4f'][i], 0, 0, w, h)
            for (let x = 0; x < w; x++) {
              const wave = Math.sin(x * 0.105) + Math.sin(x * 0.31) * 0.34
              fill(wave > 0 ? '#e7d7bf16' : '#1c120923', x, 0, 1, h)
            }
            for (let y = 0; y < h; y += 2) fill('#faf3d615', 0, y, w, 1)
            for (const y of [259, 270, 274, 301]) fill(i === 0 ? '#3f5c65' : '#e5d3b6', 0, y, w, 4)
            if (i === 0) type('ゆ う な ぎ 湯', 128, 245, 23, '#3b5058', 190, true)
            if (i === 3) {
              g.strokeStyle = '#dbbd86a6'
              for (let y = 8; y < 257; y += 16)
                for (let x = y % 32; x < w; x += 32) {
                  g.beginPath()
                  for (let r = 5; r <= 15; r += 4) {
                    g.moveTo(x + r, y)
                    g.arc(x, y, r, 0, Math.PI, true)
                  }
                  g.stroke()
                }
            }
          }),
        )
      }
      // Landmarks, equipment and shop notices share the same plate stock.
      const signs = [
        ['増水注意', '大雨のときは川に近づかないでください', '#a9361b'],
        ['のりもの券', 'おとな ５００円　こども ３００円', '#226069'],
        ['乗り場', '小学生未満は保護者とご一緒に', '#1f425d'],
        ['本日終了', 'またのお越しをお待ちしております', '#7c3222'],
        ['資源ごみ', '古紙・びん・缶　毎週水曜日', '#235950'],
        ['回覧板', '町内一斉清掃　毎月第一日曜日', '#275065'],
        ['高圧注意', '関係者以外 立入禁止', '#9f3314'],
        ['従業員専用', '搬入口につき駐車ご遠慮ください', '#3e555e'],
      ]
      signs.forEach(([title, note, ink], i) => {
        plates.push(
          tile(512 * (i % 4), 1408 + Math.floor(i / 4) * 256, 512, 256, (w, h) => {
            fill(i === 0 || i === 6 ? '#ffcf55' : '#ede9d8', 0, 0, w, h)
            fill(ink, 17, 166, 478, 73)
            type(title, 256, 134, 109, ink, 425)
            type(note, 256, 217, 40, '#fffbea', 436)
            for (const x of [29, 483]) {
              fill('#60392150', x - 1, 31, 5, 20)
              fill('#514a43', x - 4, 26, 9, 9)
              fill('#c3bda6', x - 2, 28, 5, 2)
            }
          }),
        )
      })
      for (const [i, name] of ['東町', '西町', '松風', '川岸'].entries()) {
        plates.push(
          tile(1024 + i * 256, 1088, 256, 320, (w, h) => {
            fill('#183e58', 0, 0, w, h)
            type(name, 128, 108, 72, '#efefdf', 205)
            type('二丁目', 128, 161, 40, '#c9e1df', 205)
            fill('#f5eeda', 28, 186, 200, 4)
            type(['14', '７', '３', '１'][i], 128, 276, 85, '#edecdd', 188)
          }),
        )
      }
      for (let i = 0; i < 8; i++) {
        plates.push(
          tile(i * 256, 1920, 256, 128, (w, h) => {
            fill(i % 2 ? '#d1c9ae' : '#e0ded2', 0, 0, w, h)
            type(i % 2 ? '配電設備' : '点検済', 128, 52, 31, '#263c43', 188)
            type('№  ' + (1376 + i * 283), 128, 97, 35, '#263c43', 190)
          }),
        )
      }
    },
    4,
  )
  const paper = mat(0xffffff, { map, roughness: 0.75 })
  const glass = mat(0xffffff, { map, roughness: 0.21, metalness: 0.17 })
  const warm = mat(0xffffff, {
    map,
    roughness: 0.23,
    emissiveMap: map,
    emissive: 0xffe4c4,
    emissiveIntensity: 0.87,
  })
  function uv(geo, { x, y, w, h }) {
    const attr = geo.attributes.uv
    for (let i = 0; i < attr.count; i++) {
      attr.setXY(
        i,
        (x + 8 + (w - 16) * attr.getX(i)) / size,
        1 - (y + 8 + (h - 16) * (1 - attr.getY(i))) / size,
      )
    }
    return geo
  }

  function card(tile, x, y, z, w, h, yaw = 0) {
    tile.panel ??= uv(new T.PlaneGeometry(), tile)
    const o = add(tile.panel, paper, x, y, z, yaw)
    o.scale.set(w, h, 1)
    o.castShadow = false
    return o
  }
  function curtain(mesh, lit) {
    const i = Math.floor(rand() * 4) + (lit ? 4 : 0)
    const wide = mesh.scale.x > 1.9
    const tile = windows[wide ? i - (i % 2) : i]
    if (wide) tile.pair ??= uv(new T.BoxGeometry(), { ...tile, w: 2 * tile.w })
    else tile.box ??= uv(new T.BoxGeometry(), tile)
    mesh.geometry = wide ? tile.pair : tile.box
    mesh.material = lit ? warm : glass
  }
  return { card, curtain, uv, paper, menus, hems, towels, plates }
}

const pi = Math.PI
const sides = [-1, 1]

// Local u follows the frontage. Positive v is toward the pedestrian.
function frontage(x, z, yaw, { box, card }) {
  const c = Math.round(Math.cos(yaw)),
    s = Math.round(Math.sin(yaw))
  const point = (u, y, v) => [x + c * u + s * v, y, z - s * u + c * v]
  return {
    point,
    yaw,
    piece: (u, y, v, w, h, d, m) => box(...point(u, y, v), w, h, d, m, yaw),
    label: (tile, u, y, v, w, h) => card(tile, ...point(u, y, v), w, h, yaw),
  }
}

function festival(tools, signs, rand) {
  const { ink, steel, wood, cream, red, post, line, add, paper, uv, menus, hems } = tools
  const iron = ink.clone()
  iron.userData.surface = 'metal'
  // Derive the stall positions from their actual fascia, including the random
  // setbacks west of the covered arcade. Keep the side passages free.
  for (const side of sides) {
    const row = signs.filter((o) => Math.sign(Math.cos(o.rotation.y)) === side)
    row.sort((a, b) => b.position.x - a.position.x)
    row.forEach(({ position: { x, z }, rotation }, i) => {
      const kind = (i + (side > 0 ? 0 : 3)) % foods.length
      const { piece, label, point, yaw } = frontage(x, z - side * 0.3, rotation.y, tools)
      // Rush screens hang from two clips and bow slightly in the middle.
      // Keep a gap between the screen and the slats behind it.
      const screen = new T.PlaneGeometry(1, 1, 24, 2)
      const p = screen.attributes.position
      const width = i % 3 ? 3.7 : 2.52
      for (let j = 0; j < p.count; j++) {
        const u = p.getX(j),
          v = p.getY(j)
        p.setXYZ(
          j,
          u * width,
          v * 0.78 - 0.035 * (1 - 4 * u * u),
          0.009 * Math.sin(36 * u) + 0.024 * (0.5 - v),
        )
      }
      screen.computeVertexNormals()
      add(uv(screen, hems[(i + side + 1) % 4]), paper, ...point(0, 0.46, 0.052), yaw)
      piece(0, 0.862, 0.048, width + 0.035, 0.033, 0.036, wood)
      for (const s of sides) piece(s * (width / 2 - 0.13), 0.872, 0.048, 0.041, 0.091, 0.051, iron)
      // A lacquered menu board hung just clear of the serving tray.
      const sign = (i % 3 === 1 ? -1 : 1) * side
      const u = sign * (1.37 + rand() * 0.2)
      for (const t of sides) {
        const a = u + t * 0.153
        line(point(a, 1.74, 0.082), point(sign * 1.183 + t * 0.153, 1.934, 0.235), 0.006, cream)
      }
      piece(u, 1.47, 0.082, 0.414, 0.575, 0.025, wood)
      label(menus[kind], u, 1.47, 0.096, 0.39, 0.551)
      // Reused tea tins with chopsticks, syrup bottles or stacked cups.
      const tin = (x, y, radius, height, color) => post(...point(x, y, -0.42), radius, height, color, 8)
      if (kind === 2 || kind === 3 || kind === 5) {
        tin(-sign * 1.7, 1.077, 0.079, 0.174, steel)
        tin(-sign * 1.7, 1.164, 0.071, 0.004, ink)
        for (let j = 0; j < 8; j++) {
          const q = -sign * 1.7 + 0.011 * (j - 4)
          line(
            point(q, 1.16, -0.43),
            point(q + (j - 4) * 0.009, 1.27 + rand() * 0.041, -0.46 + rand() * 0.08),
            0.005,
            cream,
            4,
          )
        }
      } else if (kind === 1) {
        for (let j = 0; j < 9; j++) tin(-sign * 1.72, 1.038 + j * 0.017, 0.069, j ? 0.012 : 0.096, cream)
      } else {
        for (const t of sides) {
          const q = -sign * 1.71 + t * 0.079
          tin(q, 1.083, 0.058, 0.186, t === -1 ? red : cream)
          tin(q, 1.202, 0.026, 0.056, ink)
        }
      }
    })
  }
}

// A towel doubles back over the balcony rail. The outer hem is heavier,
// with less gathering than the damp folds just under the rail.
function drying(tools, face, center, y, depth, index, length) {
  const { uv, towels, add, paper, steel } = tools
  const shape = new T.PlaneGeometry(1, 1, 14, 5)
  const p = shape.attributes.position
  const profile = [
    [-0.22, -0.079],
    [0, -0.071],
    [0.052, -0.032],
    [0.052, 0.038],
    [0.008, 0.075],
    [-length, 0.106],
  ]
  for (let i = 0; i < p.count; i++) {
    const row = Math.floor(i / 15)
    const [rise, along] = profile[row]
    const a = p.getX(i),
      wave = Math.sin(29 * a + index)
    p.setXYZ(i, a * 0.56, rise + (row === 5 ? 0.03 * a : 0), along + (row === 5 ? 0.025 : 0.009) * wave)
  }
  shape.computeVertexNormals()
  add(uv(shape, towels[index]), paper, ...face.point(center, y, depth), face.yaw)
  for (const s of sides) face.piece(center + 0.22 * s, y + 0.06, depth + 0.01, 0.023, 0.039, 0.126, steel)
}

function residences(tools, stock, rand) {
  const { ink, steel, red, cream, curtain, plates, line } = tools
  const vents = stock.filter((o) => o.scale.y === 0.027 && o.position.x > 47 && o.position.x < 75)
  for (const mesh of stock) {
    const { x, y, z } = mesh.position
    const { x: w, y: h, z: d } = mesh.scale
    const east = x > 47 && x < 75
    const west = x < -48
    // Reuse the original panes and maintain the distinction between unlit
    // and illuminated rooms, including the upper floors in the service lanes.
    const pane =
      (east && (w === 0.036 || d === 0.036) && h > 1 && h < 2) ||
      (Math.abs(x) > 30 && Math.abs(x) < 42 && w === 0.057 && h === 1.62) ||
      (west && ((w === 2.05 && h === 1.62) || (w === 0.89 && h === 1.89) || (w === 0.934 && h === 0.62)))
    if (pane) curtain(mesh, mesh.material.emissiveIntensity > 0 && mesh.material.emissive.getHex() !== 0)

    // East residences have a 1.08 m deep balcony. Use the cap's actual
    // elevation, including the higher floors above the two entry lanes.
    if (east && h === 0.067 && (w === 0.089 || d === 0.089) && Math.max(w, d) > 5) {
      const yaw = w < d ? (Math.sign(x - (x < 61 ? 53 : 69)) * pi) / 2 : z < 0 ? 0 : pi
      const face = frontage(x, z, yaw, tools)
      if (rand() > 0.31) {
        const start = (rand() - 0.5) * (Math.max(w, d) - 2.6)
        const i = Math.floor(rand() * 4)
        drying(tools, face, start, y, 0, i, 0.62)
        if (rand() > 0.43) drying(tools, face, start + 0.67, y, 0, (i + 1) % 4, 0.78)
      }
    }
    // Outdoor units at kitchen windows: drain hose, supply run, clamped
    // pipe and the inspection seal on the right end of the compressor.
    if (east && h === 0.67 && (w === 0.94 || d === 0.94)) {
      const vent = vents.find((o) => Math.abs(x - o.position.x) + Math.abs(z - o.position.z) < 0.23)
      if (!vent) continue
      const yaw = Math.atan2(vent.position.x - x, vent.position.z - z)
      const { label, piece, point } = frontage(x, z, yaw, tools)
      for (const t of sides) {
        piece(0.318 * t, 0.326, 0, 0.068, 0.039, 0.449, steel)
        piece(0.318 * t, 0.183, -0.213, 0.068, 0.347, 0.045, steel)
        line(point(t * 0.318, 0.039, -0.212), point(t * 0.318, 0.323, 0.181), 0.019, steel)
      }
      piece(0.412, 0.68, 0.213, 0.007, 0.601, 0.009, steel)
      label(plates[12], 0, 0.956, 0.211, 0.156, 0.075)
      line(point(-0.42, 0.76, 0), point(-0.555, 0.76, -0.119), 0.031, cream)
      line(point(-0.555, 0.76, -0.119), point(-0.555, 1.047, -0.119), 0.03, cream)
      line(point(-0.555, 1.047, -0.119), point(-0.555, 1.047, -0.21), 0.03, cream)
      line(point(-0.38, 0.36, 0), point(-0.38, 0.04, -0.127), 0.018, steel)
    }
    // Side-lane homes already have a low wall by each landing. A slot,
    // newspaper and collection notice belong on its street-facing edge.
    if (Math.abs(x) > 27 && Math.abs(x) < 37 && w === 0.29 && h === 0.98) {
      const face = frontage(x, z, (-Math.sign(x) * pi) / 2, tools)
      const offset = d / 2 - 0.34
      face.piece(offset, 0.747, 0.18, 0.458, 0.268, 0.085, red)
      face.piece(offset, 0.798, 0.228, 0.371, 0.041, 0.016, ink)
      if (rand() < 0.65) face.piece(offset, 0.79, 0.247, 0.263, 0.019, 0.076, cream).rotateX(0.17)
      face.piece(offset, 0.824, 0.239, 0.414, 0.021, 0.046, steel)
      face.label(plates[x > 0 ? 4 : 5], -offset, 0.66, 0.147, 0.51, 0.255)
    }
  }
}

function shoppingStreet(tools, rand) {
  const { steel, ink, plates, line, add, mat, card } = tools
  lots.forEach(([name, x, z], i) => {
    const side = Math.sign(x)
    const front = frontage(x, z, (-side * pi) / 2, tools)
    const base = name === 'cafe' ? 3.65 : 3.35
    const pipe = side * ((name === 'cafe' ? 4 : 3.75) - 0.183)
    // The electrician's seal is on the side of the existing junction box.
    card(plates[12 + i], ...front.point(pipe - side * 0.123, base - 1.423, 0.104), 0.133, 0.067, pi)
    if (name === 'books' || name === 'records' || name === 'barber') {
      const v = name === 'records' ? 0.19 : 0.68
      drying(tools, front, -0.69, base + 1.22, v, (i + 2) % 4, 0.665)
      if (name === 'barber') drying(tools, front, 0.08, base + 1.22, v, 0, 0.63)
    }
    // Delivery entrances along the alley. Bend the feed from the rear
    // distribution cabinet into a metal-capped push bell.
    const rear = frontage(x + side * 7, z, (side * pi) / 2, tools)
    rear.label(plates[12 + i], -side * 1.04, 1.79, 0.153, 0.18, 0.09)
    rear.label(plates[7], side * 0.68, 1.55, 0.143, 0.48, 0.24)
    rear.piece(-side * 0.073, 1.297, 0.042, 0.107, 0.185, 0.074, steel)
    rear.piece(-side * 0.073, 1.286, 0.087, 0.079, 0.063, 0.027, ink)
    line(rear.point(-side * 0.073, 1.38, 0.036), rear.point(-side * 0.073, 1.97, 0.036), 0.013, steel)
    line(rear.point(-side * 0.073, 1.97, 0.036), rear.point(-side * 1.04, 1.97, 0.036), 0.013, steel)
  })
  // Rain carries leaves to the leading edge of the existing gratings.
  // The curled blade and its central ridge catch light at different angles.
  const leaves = [0x9a581a, 0x693623, 0x61542d].map((c) => mat(c, { side: T.DoubleSide, roughness: 0.28 }))
  const blade = new T.PlaneGeometry(1, 1, 2, 4)
  const p = blade.attributes.position
  for (let j = 0; j < p.count; j++) {
    const a = p.getX(j),
      b = p.getY(j)
    p.setXYZ(j, a * (1.05 - 4 * b * b), (a === 0 ? 0 : 0.004) + b * b * 0.017, -b)
  }
  blade.computeVertexNormals()
  for (const s of sides) {
    for (const z of s > 0 ? [0, 4, 8, 12, 16, 20] : [-24, -20, -16, -12, 0, 4, 8, 12, 16]) {
      const count = Math.round(rand() ** 2 * 10) + 2
      for (let j = 0; j < count; j++) {
        const leaf = add(
          blade,
          leaves[j % 3],
          s * (2.502 + 0.09 * rand()),
          0.0345 + 0.0004 * j,
          z + 0.237 + (rand() - 0.5) * 0.195,
          rand() * pi,
        )
        leaf.scale.set(0.019 + 0.026 * rand(), 1, 0.048 + 0.049 * rand())
        leaf.castShadow = false
      }
    }
  }
  // The kerb collects water and debris. Keep the narrow cast-iron bars
  // and the leaf litter just roadward of the walking line.
  const { box } = tools
  for (let j = -11; j <= 11; j++) {
    const x = j * 12 + 8.76,
      z = 34.093
    box(x, 0.0415, z, 0.539, 0.007, 0.234, ink)
    for (const s of sides) {
      box(x, 0.048, z + 0.117 * s, 0.565, 0.009, 0.014, steel)
      box(x + 0.273 * s, 0.048, z, 0.017, 0.01, 0.241, steel)
      for (const a of sides) box(x + 0.269 * s, 0.054, z + 0.077 * a, 0.012, 0.003, 0.012, ink)
    }
    for (let k = -8; k <= 8; k++) box(x + k * 0.031, 0.046, z, 0.013, 0.009, 0.229, steel)
    for (let i = 0; i < 4 + ((j * j) % 9); i++) {
      const leaf = add(
        blade,
        leaves[i % 3],
        x + (rand() - 0.5) * 0.617,
        0.052 + i * 0.00042,
        z - 0.112 + rand() * 0.127,
        rand() * pi,
      )
      leaf.scale.set(0.021 + rand() * 0.029, 1, 0.058 + rand() * 0.049)
      leaf.castShadow = false
    }
  }
}

function publicWorks(tools) {
  const { box, card, plates, steel, ink, line, post, cream } = tools
  // Enamel boards are clamped to the horizontal rails. Their centres
  // are between the uprights, below the sightline to the wheel and stage.
  function board(x, y, z, w, tile, yaw = 0) {
    const { piece, label } = frontage(x, z, yaw, tools)
    piece(0, y, 0, w + 0.034, w / 2 + 0.034, 0.042, steel)
    label(plates[tile], 0, y, 0.023, w, w / 2)
  }
  board(114.25, 0.82, -13.945, 1.218, 2)
  board(84.85, 0.82, 7.895, 1.0, 2, pi)
  board(100.85, 0.82, 7.895, 1.0, 2, pi)
  for (let i = 0; i < 5; i++) {
    const x = 114.8 + i * 4.26
    if (i === 0 || i === 3) board(x, 1.638, -22.972, 1.73, i ? 3 : 1)
    card(plates[12 + i], x + 1.53, 0.698, -22.986, 0.147, 0.074)
  }

  for (const x of [-114.5, -52.5, -4.5, 25.5, 83.5, 125.5]) {
    board(x, 0.876, -45.68, 0.896, 0)
    for (const t of sides) box(x + t * 0.315, 0.952, -45.735, 0.036, 0.4, 0.085, steel)
  }
  // At the viaduct, drain pipes discharge below the track structure.
  // All offsets are landward of the railing, below the train's swept box.
  for (let k = -9; k <= 10; k++) {
    const x = k * 14 - 6
    const a = x - 0.4
    post(a, 1.21, -36.615, 0.074, 2.38, steel, 8)
    line([a, 2.38, -36.615], [a, 2.61, -36.84], 0.074, steel)
    for (const y of [0.295, 1.918]) {
      post(a, y, -36.615, 0.086, 0.048, ink, 8)
      box(a, y, -36.528, 0.244, 0.035, 0.089, steel)
    }
    box(x + 0.301, 1.56, -36.517, 0.311, 0.146, 0.043, cream)
    card(plates[12 + ((k + 9) % 8)], x + 0.301, 1.56, -36.541, 0.289, 0.125, pi)
    if (k % 3 === 0) board(x, 1.375, -33.477, 0.75, 6)
  }

  for (const [x, z, i] of [
    [59.65, -9, 0],
    [-76, -28.84, 1],
    [-3.77, 4.8, 2],
  ]) {
    const v = [0.135, 0.132, 0.155][i]
    const s = Math.sign(-x)
    box(x + s * v, 1.918, z, 0.038, 0.385, 0.306, ink)
    card(plates[8 + i], x + s * (v + 0.021), 1.918, z, 0.289, 0.362, (s * pi) / 2)
    for (const y of [1.832, 2.0]) post(x, y, z, v + 0.006, 0.019, steel)
  }
  const x = 8
  board(x, 1.21, -36.519, 0.4, 0, pi)
  card(plates[11], x, 1.937, -36.503, 0.208, 0.26, pi)
}

export function neighborhood(tools) {
  let seed = 1337
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const stock = [],
    signs = []
  for (const o of tools.scene.children) {
    if (o.geometry?.type === 'BoxGeometry') stock.push(o)
    if (
      o.geometry?.type === 'PlaneGeometry' &&
      o.position.x < -50 &&
      o.scale.x === 2.74 &&
      o.scale.y === 0.66
    )
      signs.push(o)
  }
  const shared = { ...tools, ...printShop(tools, rand) }
  residences(shared, stock, rand)
  festival(shared, signs, rand)
  shoppingStreet(shared, rand)
  publicWorks(shared)
  florist(shared, stock)
  // The opposite kerb is eye level from the repair bench. Dress the blank
  // bays inside the arcade, leaving its columns and bus clearances intact.
  const tenants = [
    '小川青果',
    '薬　局',
    '文具・印刷',
    '靴修理',
    'さくらクリーニング',
    '自家焙煎　珈琲',
    '花の店',
    'そば処',
    '自転車',
  ]
  const colours = [0x526349, 0x61423a, 0x314751]
  const fascia = colours.map((c) => tools.mat(c))
  for (const o of stock) {
    const { x, z } = o.position
    if (z === 44.12 && Math.abs(x) < 103 && o.scale.y === 2.54) {
      shared.curtain(o, Math.cos(x * 7) > 0.1)
      tools.box(x, 1.03, 44.023, 1.667, 0.042, 0.06, tools.steel)
      tools.box(x, 0.25, 44.022, 1.667, 0.46, 0.06, tools.dark)
      if (Math.abs(x % 10) < 0.1) {
        for (const s of sides) tools.box(x + s * 0.058, 1.13, 43.949, 0.026, 0.52, 0.07, tools.cream)
      }
    }
    if (z === 43.72 && o.scale.y === 0.34 && Math.abs(x) < 45) {
      const i = Math.round(x / 10) + 4
      tools.box(x, 3.09, 42.68, 9.82, 0.639, 0.167, fascia[i % 3])
      tools.panel(
        x,
        3.09,
        42.58,
        3.93,
        0.572,
        tools.label(tenants[i], ['#354c37', '#713122', '#25424a'][i % 3], '#f5e9cc', 0.51, false),
        pi,
      )
      for (let j = -2; j <= 2; j++) {
        tools.box(x + 1.81 * j, 2.89, 43.48, 1.784, 0.53, 1.12, fascia[i % 3]).rotation.x = 0.32
        tools.box(x + 1.81 * j, 2.65, 42.98, 1.789, 0.14, 0.081, tools.cream)
      }
    }
  }
}
