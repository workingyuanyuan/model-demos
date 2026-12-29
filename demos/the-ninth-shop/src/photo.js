import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { canvasTexture } from './canvas'
import { asset } from './assets'

// Street coordinates are in metres. The shop datum is the middle of the open door.
import { darkrooms } from './layout'
export async function photoShop({ scene, block }) {
  const [, X, Z, w, d] = darkrooms[0]
  const root = new T.Group()
  root.position.set(X, 0, Z)
  scene.add(root)
  const cube = new T.BoxGeometry(),
    plane = new T.PlaneGeometry()
  const rolled = new RoundedBoxGeometry(1, 1, 1, 1, 0.052)
  const round = new T.CylinderGeometry(1, 1, 1, 20)
  function finish(color, surface = 'paint', metalness = 0, roughness = 0.58) {
    const m = new T.MeshStandardMaterial({ color, roughness, metalness })
    m.userData = { surface, indoor: true }
    return m
  }
  const black = finish(0x16191c),
    leather = finish(0x313234),
    steel = finish(0xb2b4b1, 'metal', 0.67, 0.26),
    dark = finish(0x454846, 'metal', 0.55, 0.36),
    ivory = finish(0xf1e9d4),
    cyan = finish(0x195358),
    oak = finish(0x9c6336, 'wood'),
    wall = finish(0xd7cbbb, 'plaster'),
    tile = finish(0xc7c1ae, 'stone'),
    rubber = finish(0x363731),
    red = finish(0xb22415),
    glass = finish(0x234644, 'metal', 0.42, 0.135),
    tube = finish(0xfff6de)
  tube.emissive.set(0xffedcc)
  tube.emissiveIntensity = 3
  const pane = new T.MeshBasicMaterial({ transparent: true, opacity: 0.1, depthWrite: false })
  pane.userData.glazing = true
  function mesh(g, m, x, y, z, a, b, c) {
    const o = new T.Mesh(g, m)
    o.position.set(x, y, z)
    o.scale.set(a, b, c)
    o.castShadow = g !== plane && m !== tube
    o.receiveShadow = true
    root.add(o)
    return o
  }
  const box = (...args) => mesh(cube, ...args)
  const uvPlanes = new Map()
  function subPlane(ox, oy, rx, ry) {
    const key = `${ox},${oy},${rx},${ry}`
    let g = uvPlanes.get(key)
    if (!g) {
      g = plane.clone()
      const uv = g.attributes.uv
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rx + ox, uv.getY(i) * ry + oy)
      uvPlanes.set(key, g)
    }
    return g
  }
  const panel = (m, x, y, z, a, b, angle = 0) => {
    const o = mesh(m.uv ? subPlane(...m.uv) : plane, m.material || m, x, y, z, a, b, 1)
    o.rotation.y = angle
    return o
  }
  const solid = (m, x, y, z, a, b, c) => {
    block(X + x, Z + z, a, c)
    return box(m, x, y, z, a, b, c)
  }
  function paint(map, light = 0.05) {
    const m = new T.MeshStandardMaterial({
      map,
      emissiveMap: map,
      emissive: 0xfff2dc,
      emissiveIntensity: light,
    })
    m.userData.indoor = true
    return m
  }
  const cardPad = 4,
    cardCW = 768 + cardPad * 2,
    cardCH = 296 + cardPad * 2,
    cardCols = 4,
    cardRows = 5
  const cardCanvas = document.createElement('canvas')
  cardCanvas.width = cardCols * cardCW
  cardCanvas.height = cardRows * cardCH
  const cardCtx = cardCanvas.getContext('2d')
  const cardMap = new T.CanvasTexture(cardCanvas)
  cardMap.colorSpace = T.SRGBColorSpace
  cardMap.anisotropy = 8
  const cardMats = new Map(),
    cardCache = new Map()
  let cardCount = 0
  function card(bg, fg, a, b, emission = 0.09) {
    const key = `${bg}\0${fg}\0${a}\0${b}\0${emission}`
    if (cardCache.has(key)) return cardCache.get(key)
    const idx = cardCount++
    const col = idx % cardCols,
      row = Math.floor(idx / cardCols)
    const x0 = col * cardCW,
      y0 = row * cardCH
    cardCtx.save()
    cardCtx.fillStyle = bg
    cardCtx.fillRect(x0, y0, cardCW, cardCH)
    cardCtx.translate(x0 + cardPad, y0 + cardPad)
    cardCtx.beginPath()
    cardCtx.rect(0, 0, 768, 296)
    cardCtx.clip()
    cardCtx.fillStyle = fg
    cardCtx.textAlign = 'center'
    cardCtx.font = 'bold 112px "Noto Sans CJK JP",sans-serif'
    cardCtx.fillText(a, 384, 150, 696)
    cardCtx.fillRect(33, 184, 702, 3)
    cardCtx.font = 'bold 51px monospace'
    cardCtx.fillText(b, 384, 256, 695)
    cardCtx.restore()
    cardMap.needsUpdate = true
    if (!cardMats.has(emission)) cardMats.set(emission, paint(cardMap, emission))
    const entry = {
      material: cardMats.get(emission),
      uv: [
        (x0 + cardPad) / cardCanvas.width,
        1 - (y0 + cardPad + 296) / cardCanvas.height,
        768 / cardCanvas.width,
        296 / cardCanvas.height,
      ],
    }
    cardCache.set(key, entry)
    return entry
  }
  // Different numbers on each slip and price card, batched as one
  // material per sheet. Leave a gutter for the smaller mip levels.
  function sheet(cols, rows, w, h, draw) {
    const stock = paint(
      canvasTexture(cols * w, rows * h, (g) => {
        for (let i = 0; i < rows * cols; i++) {
          g.save()
          g.translate((i % cols) * w, Math.floor(i / cols) * h)
          draw(g, i)
          g.restore()
        }
      }),
    )
    return (i, ...args) => {
      const tag = panel(stock, ...args)
      tag.geometry = plane.clone()
      const uv = tag.geometry.attributes.uv
      for (let j = 0; j < uv.count; j++)
        uv.setXY(
          j,
          ((i % cols) + 0.02 + 0.96 * uv.getX(j)) / cols,
          1 - (Math.floor(i / cols) + 0.98 - 0.96 * uv.getY(j)) / rows,
        )
      return tag
    }
  }
  const film = card('#ecc353', '#9c2921', 'COLOR  400', '135  •  36 EXP.')
  const prices = [
    12800, 18500, 20800, 9400, 26500, 8800, 11300, 16700, 34700, 29900, 31200, 15700, 19700, 9800,
  ]
  const label = sheet(4, 8, 256, 128, (g, i) => {
    const sale = i < prices.length
    g.fillStyle = sale ? '#ede6ca' : '#f6e6cf'
    g.fillRect(0, 0, 256, 128)
    g.fillStyle = i % 5 === 0 ? '#8e241a' : '#263530'
    g.textAlign = 'center'
    g.font = 'bold 34px "Noto Sans CJK JP",sans-serif'
    g.fillText(sale ? ['中古保証付', '整備済', '委託品'][i % 3] : '現像済', 128, 44)
    g.fillRect(14, 56, 228, 2)
    g.font = 'bold 37px monospace'
    g.fillText(sale ? '¥' + prices[i].toLocaleString('ja-JP') : 'No. 0' + (618 + i), 128, 103)
  })
  let priceIndex = 0
  const back = card('#1c4344', '#feecc5', 'フィルム現像', 'D E V E L O P  /  P R I N T', 0.46)
  const service = card('#8b2a1e', '#f7eac3', '証明写真', '最短 10 分仕上げ')
  const photos = await Promise.all(
    ['shrine', 'wheel', 'stage'].map(async (name) => {
      const map = await new T.TextureLoader().loadAsync(asset('film/' + name + '.webp'))
      map.colorSpace = T.SRGBColorSpace
      return paint(map, 0.17)
    }),
  )
  const notes = [
    card('#d6c8a8', '#183d41', '修理受付', 'CAMERA REPAIR'),
    card('#adbdb2', '#1b3935', '同時プリント', 'L サイズ  39 円'),
    card('#ebe1cd', '#992e21', '本日特価', '中古カメラ・レンズ'),
  ]
  const pi = Math.PI
  const stockTags = [
    card('#eadfbe', '#251f20', 'レンズ', 'A-23  50mm'),
    card('#8d2f21', '#e6e3ce', '要修理', 'お預かり'),
    card('#d0cabc', '#313325', '雨音', '35 mm'),
    card('#d8c9af', '#123839', '現像済', 'L  /  24枚'),
  ]
  const catalogue = card('#d4cfb8', '#3e3431', '雨音写真機店　品番', '11  ││┃││┃┃│  24')
  const repair = sheet(3, 2, 256, 352, (g, n) => {
    g.scale(0.5, 0.5)
    g.fillStyle = '#ddccac'
    g.fillRect(0, 0, 512, 704)
    g.fillStyle = '#2f4647'
    g.font = 'bold 52px "Noto Sans CJK JP",sans-serif'
    g.fillText('修理お預り票', 32, 96)
    g.font = '24px monospace'
    g.fillText('No. ' + (1136 + n), 362, 54)
    g.fillRect(28, 120, 454, 5)
    for (const [i, t] of ['お名前', 'お電話', '機種', '故障内容', 'お見積り', 'お渡し日'].entries()) {
      g.fillText(t, 35, 180 + 69 * i)
      g.fillRect(34, 193 + 69 * i, 437, 2)
    }
    g.font = 'italic 39px serif'
    g.fillText(['AM − 7  ／ 1.8', '28 mm', 'AM − 2', '50 mm', 'AM − 5', '135 mm'][n], 192, 315)
    g.fillText(['露出計', 'くもり', '巻上げ', '絞り', 'シャッター', '清掃'][n], 192, 386)
    g.fillStyle = '#9c301d'
    g.font = 'bold 36px serif'
    g.fillText('雨音写真機店', 40, 636)
    g.strokeStyle = '#9c301d'
    g.lineWidth = 6
    g.beginPath()
    g.arc(392, 597, 59, 0, 2 * pi)
    g.stroke()
    g.fillText('受付', 357, 610)
  })
  const sign = paint(
    canvasTexture(2048, 240, (g) => {
      g.fillStyle = '#133d45'
      g.fillRect(0, 0, 2048, 240)
      for (const x of [0, 2016]) {
        g.fillStyle = '#ba3923'
        g.fillRect(x, 0, 32, 240)
      }
      g.fillStyle = '#ffeacd'
      g.font = 'bold 146px "Noto Sans CJK JP",sans-serif'
      g.fillText('雨 音 写 真 機 店', 319, 172, 1100)
      g.font = 'bold 57px serif'
      g.fillText('AMAOTO', 1510, 105)
      g.font = 'bold 28px monospace'
      g.fillText('CAMERA    •    since 1964', 1512, 167)
      for (const [r, c] of [
        [89, '#f2e0b5'],
        [78, '#1c4950'],
        [58, '#f2e0b5'],
        [45, '#bd3020'],
      ]) {
        g.fillStyle = c
        g.beginPath()
        g.arc(176, 120, r, 0, Math.PI * 2)
        g.fill()
      }
      const fade = g.createLinearGradient(0, 0, 0, 240)
      fade.addColorStop(0, '#10110988')
      fade.addColorStop(0.52, '#fffce000')
      fade.addColorStop(1, '#100b0466')
      g.fillStyle = fade
      g.fillRect(0, 0, 2048, 240)
      for (let i = 0; i < 53; i++) {
        g.fillStyle = '#100c0611'
        g.fillRect((i * 827) % 2048, 0, 1 + (i % 4), (i * 251) % 187)
      }
    }),
    0.68,
  )
  // Groundwork, open centre bay, fixed sidelights and a recessed rolling shutter.
  box(rubber, 0, 0.008, -d / 2, w, 0.058, d)
  for (let row = 0; row < 12; row++)
    for (let col = 0; col < 15; col++)
      box(tile, (col - 7) * 0.48, 0.04, -0.2375 - row * 0.47, 0.478, 0.01, 0.468)
  solid(wall, 0, 1.79, -d + 0.08, w, 3.58, 0.16)
  box(ivory, 0, 3.25, -d / 2, w, 0.17, d)
  box(dark, 0, 3.62, -d / 2, w + 0.19, 0.13, d + 0.26)
  box(wall, 0, 3.43, -d / 2, w, 0.25, d)
  box(black, 0, 2.95, -0.07, w, 0.81, 0.31)
  box(steel, 0, 3.03, 0.21, w, 0.81, 0.29)
  panel(sign, 0, 3.03, 0.358, w - 0.045, 0.769)
  box(dark, 0, 3.5, 0.27, w + 0.14, 0.075, 1.13)
  box(cyan, 0, 3.46, 0.827, w + 0.17, 0.135, 0.06)
  for (let i = -3; i <= 3; i++) {
    box(dark, i, 3.41, 0.29, 0.026, 0.062, 1.06)
    box(dark, i, 2.54, 0.084, 0.994, 0.037, 0.036)
    if (i % 2 === 0) box(tube, i, 3.416, 0.66, 0.78, 0.026, 0.076)
  }
  const speed = card('#18403f', '#f9e6b8', 'ネガフィルム', 'ISO 100  ／  400')
  const pickup = card('#f4ead9', '#722919', 'お渡し口', 'お預り票をご用意ください')
  const plate = card('#173b42', '#fce6b1', '営 業 中', '10:00   —   19:00', 0.31)
  for (const s of [-1, 1]) {
    solid(wall, s * 3.51, 1.73, -d / 2, 0.18, 3.46, d)
    box(dark, s * 3.39, 0.117, -d / 2, 0.058, 0.15, d)
    solid(cyan, s * 2.21, 0.25, -0.11, 2.68, 0.5, 0.22)
    for (let i = 0; i < 12; i++) box(dark, s * (1 + i * 0.217), 0.24, 0.01, 0.015, 0.47, 0.02)
    for (const y of [0.5, 2.3, 2.53]) box(steel, s * 2.2, y, 0, 2.66, 0.05, 0.085)
    for (let j = 0; j <= 2; j++) {
      const x = s * (0.87 + j * 1.31)
      box(dark, x, 1.29, 0, 0.05, 2.58, 0.07)
      box(steel, x, 1.31, 0.034, 0.029, 2.53, 0.012)
      for (const a of [-1, 1]) box(black, x + a * 0.026, 1.39, 0.005, 0.009, 1.78, 0.028)
      if (j < 2) panel(pane, x + s * 0.655, 1.514, 0, 1.27, 2.01)
    }
    box(dark, s * 0.833, 1.28, -0.034, 0.029, 2.56, 0.23)
    box(steel, s * 0.83, 1.28, 0.072, 0.062, 2.56, 0.031)
    solid(oak, s * 2.18, 0.404, -0.5, 2.4, 0.72, 0.69)
    box(black, s * 2.18, 0.77, -0.5, 2.46, 0.038, 0.71)
    for (const x of [1.09, 3.26]) box(steel, s * x, 1.34, -0.716, 0.022, 1.13, 0.037)
    for (const y of [1.15, 1.55, 1.94]) {
      box(dark, s * 2.18, y, -0.509, 2.34, 0.021, 0.44)
      // A lip cuts direct glare at eye level. The tube remains visible
      // from below, so it never draws a white line across the bus windows.
      box(tube, s * 2.18, y - 0.022, -0.34, 2.26, 0.016, 0.012)
      box(dark, s * 2.18, y - 0.014, -0.31, 2.34, 0.046, 0.013)
      box(steel, s * 2.18, y - 0.036, -0.313, 2.34, 0.004, 0.021)
    }
    // Three local sample prints for the second-hand case. From inside,
    // only the clipped backing board of each frame should be visible.
    if (s < 0) {
      for (const [i, photo] of photos.entries()) {
        const x = -1.43 - 0.74 * i
        box(ivory, x, 1.752, -0.522, 0.55, 0.354, 0.026)
        panel(photo, x, 1.756, -0.508, 0.526, 0.321)
        box(oak, x, 1.751, -0.536, 0.52, 0.325, 0.009)
        panel(catalogue, x, 1.704, -0.542, 0.172, 0.064, pi)
        for (const j of [-1, 1]) {
          box(dark, x + j * 0.169, 1.573, -0.512, 0.021, 0.026, 0.121)
          box(steel, x + j * 0.222, 1.89, -0.544, 0.022, 0.064, 0.007)
        }
      }
    } else {
      // Bulk packs and canisters above the film counter. The stack
      // stops at the mullion, with a narrow gap to read the stock card.
      for (let i = 0; i < 4; i++) {
        const x = 1.18 + 0.237 * i
        for (let j = 0; j < (i === 1 ? 3 : 2); j++) {
          const y = 1.616 + 0.112 * j
          box(i % 2 ? red : ivory, x, y, -0.498, 0.218, 0.11, 0.247)
          panel(film, x, y, -0.373, 0.201, 0.095)
          panel(catalogue, x, y, -0.624, 0.188, 0.081, pi)
        }
      }
      box(cyan, 2.535, 1.716, -0.54, 0.596, 0.302, 0.014)
      panel(speed, 2.535, 1.716, -0.53, 0.569, 0.268)
      for (const x of [2.277, 2.789]) box(steel, x, 1.574, -0.551, 0.022, 0.027, 0.145)
      for (let i = 0; i < 5; i++) {
        const x = 2.942 + (i % 3) * 0.12
        const z = i > 2 ? -0.551 : -0.416
        mesh(round, i % 2 ? black : steel, x, 1.654, z, 0.054, 0.187, 0.054)
        mesh(round, rubber, x, 1.75, z, 0.057, 0.023, 0.057)
      }
    }
    // Low bookcases with the backs of the shop windows as headers.
    solid(oak, s * 3.12, 0.372, -3.03, 0.545, 0.65, 3.59)
    // Film envelopes, slip cases and returned lenses. All stock fits
    // between the uprights, including the exposed end by the doorway.
    for (let i = 0; i < 6; i++) {
      const edge = -1.28 - i * 0.702
      box(oak, s * 3.13, 1.56, edge, 0.52, 2.18, 0.042)
      if (i === 5) continue
      for (let row = 0; row < 4; row++) {
        const y = 0.723 + row * 0.43,
          z = edge - 0.351
        const type = (i * 7 + row * 3 + s + 2) % 6
        if (type === 1) {
          for (let a = -1; a <= 1; a++) {
            const x = s * 3.021,
              u = z + 0.174 * a
            const h = 0.125 + 0.038 * (a + 1)
            mesh(round, black, x, y + h / 2, u, 0.068, h, 0.068)
            for (const off of [0.014, h * 0.66, h - 0.008])
              mesh(round, off === 0.014 ? steel : leather, x, y + off, u, 0.073, 0.015, 0.073)
            mesh(round, glass, x, y + h + 0.001, u, 0.061, 0.002, 0.061)
          }
        } else if (type === 4) {
          for (let j = 0; j < 3; j++) {
            const u = z + 0.006 * Math.cos(j * 2 + i)
            box(j === 1 ? cyan : ivory, s * 3.109, y + 0.037 + j * 0.077, u, 0.362, 0.074, 0.457)
            box(dark, s * 2.924, y + 0.04 + j * 0.077, u, 0.012, 0.031, 0.091)
            panel(stockTags[(j + i) % 4], s * 2.916, y + 0.04 + j * 0.077, u, 0.088, 0.028, (-s * pi) / 2)
          }
        } else {
          const count = type === 3 ? 6 : 4
          const step = 0.621 / count
          for (let j = 0; j < count; j++) {
            if (j === count - 1 && (row + i) % 4 === 2) continue
            const h = type === 3 ? 0.343 - 0.024 * ((i + 3 * j) % 4) : 0.153 + 0.033 * ((i + 3 * j) % 5)
            const u = z + (j - (count - 1) / 2) * step
            const x = 2.909 + 0.012 * Math.sin(7 * j + 3 * row + i)
            const c = [black, cyan, leather, ivory, rubber][(i + row + Math.floor(j / 2)) % 5]
            box(c, s * (x + 0.177), y + h * 0.5, u, 0.354, h, step - 0.008)
            box(steel, s * (x - 0.003), y + h * 0.86, u, 0.009, 0.004, step - 0.009)
            panel(
              stockTags[(i + j + row) % 4],
              s * (x - 0.008),
              y + h * 0.415,
              u,
              step * 0.76,
              step * 0.42,
              (-s * pi) / 2,
            )
            if (count === 6) box(black, s * (x - 0.004), y + h * 0.72, u, 0.011, 0.021, 0.021)
          }
        }
        if ((row * 3 + i) % 4 !== 3)
          panel(catalogue, s * 2.854, y - 0.023, z + 0.061, 0.16, 0.035, (-s * pi) / 2)
      }
    }
    for (const y of [0.7, 1.13, 1.56, 1.99, 2.42]) {
      box(oak, s * 3.14, y, -3.03, 0.553, 0.046, 3.6)
      box(steel, s * 2.862, y, -3.03, 0.012, 0.037, 3.6)
    }
    // Rolled aluminium frame and two adjustable ceiling hangers. Keep
    // the enamel face just forward of the trim, clear of the stock.
    box(dark, s * 2.865, 2.765, -2.85, 0.046, 0.556, 1.485)
    panel(s < 0 ? service : back, s * 2.84, 2.765, -2.85, 1.46, 0.53, (-s * Math.PI) / 2)
    for (const off of [-0.532, 0.532]) {
      const z = -2.85 + off
      box(steel, s * 2.865, 3.099, z, 0.015, 0.15, 0.016)
      box(dark, s * 2.865, 3.152, z, 0.076, 0.031, 0.075)
      box(steel, s * 2.865, 3.043, z, 0.057, 0.035, 0.048)
    }
    for (const z of [-0.98, -2.85, -4.74]) {
      box(dark, s * 1.69, 3.112, z, 1.42, 0.095, 0.235)
      for (const off of [-0.065, 0.065]) box(tube, s * 1.69, 3.042, z + off, 1.28, 0.048, 0.04)
    }
    box(oak, s * 1.77, 1.61, -5.49, 2.62, 2.77, 0.044)
    if (s > 0) {
      for (let k = 0; k < 3; k++) {
        box(ivory, 1.996, 0.84 + k * 0.68, -5.427, 1.52, 0.612, 0.058)
        panel(notes[k], 1.996, 0.84 + k * 0.68, -5.395, 1.46, 0.555)
      }
    }
  }
  // A wall sorter for numbered print envelopes. Two open pockets
  // and the returned receipts make this wall distinct from the displays.
  box(ivory, -1.996, 2.333, -5.427, 1.38, 0.466, 0.058)
  panel(pickup, -1.996, 2.333, -5.395, 1.36, 0.432)
  for (let row = 0; row < 3; row++) {
    const y = 1.004 + row * 0.358
    box(dark, -1.996, y, -5.335, 1.532, 0.031, 0.28)
    box(cyan, -1.996, y + 0.058, -5.192, 1.532, 0.124, 0.032)
    for (let j = 0; j <= 5; j++) {
      const x = -2.746 + j * 0.3
      box(dark, x, y + 0.142, -5.335, 0.018, 0.277, 0.241)
      if (j === 5 || (j + 2 * row) % 7 === 1) continue
      const h = 0.29 + 0.029 * Math.cos(4 * j + row)
      for (let k = 0; k < 2; k++) {
        const u = x + 0.15 + 0.017 * Math.sin(3 * j + 5 * k + row)
        const v = y + 0.017 + h / 2 - k * 0.019
        const z = -5.366 + k * 0.066
        box(k ? ivory : wall, u, v, z, 0.226, h, 0.035)
        if (k) {
          box((j + row) % 3 ? cyan : red, u, v + 0.097, z + 0.019, 0.223, 0.019, 0.004)
          label(prices.length + 5 * row + j, u, v + 0.043, z + 0.022, 0.172, 0.066)
        }
      }
    }
  }
  // The sunshade of the second-hand case also holds the repair slips.
  // Its width leaves the glass beside the door transparent in both directions.
  box(black, -2.6, 1.36, -0.747, 1.395, 1.145, 0.029)
  for (const x of [-3.186, -2.6, -2.014]) box(dark, x, 1.375, -0.77, 0.019, 1.106, 0.027)
  for (let j = 0; j < 2; j++) {
    const x = -2.61 + j * 0.046
    box(oak, x, 1.166 + j * 0.476, -0.797, 0.892, 0.052, 0.072)
    for (let i = -1; i <= 1; i++) {
      const height = 1.303 + j * 0.476 + 0.019 * i
      repair(j * 3 + i + 1, x + 0.256 * i, height, -0.829, 0.209, 0.279, pi).rotation.z =
        0.058 * i - 0.023 * j
      box(steel, x + 0.256 * i, height + 0.101, -0.842, 0.039, 0.069, 0.012)
    }
  }
  // Perforated ceiling joints, threshold and twin tracks.
  for (let i = -5; i <= 5; i++) box(dark, i * 0.6, 3.164, -2.78, 0.006, 0.005, 5.4)
  for (let i = 1; i < 10; i++) box(dark, 0, 3.164, -i * 0.56, 6.82, 0.005, 0.006)
  for (const z of [0.02, 0.071]) box(steel, 0, 0.044, z, 1.65, 0.014, 0.035)
  box(dark, -1.424, 2.103, 0.036, 0.57, 0.225, 0.014)
  panel(plate, -1.424, 2.103, 0.045, 0.56, 0.215)
  for (const x of [-1.65, -1.2]) {
    box(black, x, 2.244, 0.045, 0.007, 0.122, 0.008)
    for (const y of [2.19, 2.3]) box(steel, x, y, 0.049, 0.018, 0.018, 0.014)
  }
  box(black, 0, 2.79, -5.397, 2.92, 0.765, 0.09)
  panel(card('#163e3b', '#edddbf', 'フィルム現像', '', 0.34), 0, 2.79, -5.347, 2.88, 0.732)
  // Glass-fronted repair desk. Leave the middle free for the contact printer.
  solid(oak, 0, 0.484, -3.733, 4.27, 0.878, 0.747)
  box(dark, 0, 0.916, -3.733, 4.35, 0.048, 0.799)
  box(black, 0, 0.18, -3.346, 4.22, 0.184, 0.034)
  for (let j = -12; j <= 12; j++) box(cyan, j * 0.166, 0.583, -3.353, 0.157, 0.591, 0.026)
  box(steel, 0, 0.836, -3.332, 4.24, 0.017, 0.012)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++)
      box(i % 2 ? ivory : tile, s * 1.48, 0.952 + i * 0.015, -3.74, 0.267, 0.014, 0.348).rotation.y =
        i * 0.021
    for (let j = 0; j < 4; j++) {
      const x = s * (1.74 + j * 0.081)
      box(red, x, 1.018, -3.75, 0.072, 0.156, 0.09)
      panel(film, x, 1.024, -3.704, 0.072, 0.047)
    }
  }
  // A film advance lever, seam around the rear door and a little
  // exposure table are visible when facing back toward the stop.
  const speeds = card('#1c2021', '#ded5bd', '125   250   500', 'F  4   5.6   8   11')
  const logo = card('#0b0e0e', '#ece5d1', '雨 音', 'A M - 7')
  function camera(x, y, z, i) {
    const begin = root.children.length
    const shell = i % 3 === 1 ? black : steel
    mesh(rolled, [leather, black, oak, rubber][i % 4], x, y + 0.067, z, 0.202, 0.119, 0.097)
    box(black, x, y + 0.065, z - 0.05, 0.174, 0.078, 0.006)
    panel(speeds, x, y + 0.069, z - 0.054, 0.088, 0.035, Math.PI)
    box(dark, x - 0.045, y + 0.161, z - 0.022, 0.067, 0.009, 0.017).rotation.y = 0.19
    box(black, x, y + 0.137, z - 0.049, 0.041, 0.027, 0.018)
    mesh(rolled, shell, x, y + 0.122, z, 0.21, 0.04, 0.104)
    box(dark, x, y + 0.018, z, 0.205, 0.018, 0.105)
    box(shell, x, y + 0.149, z, 0.086, 0.033, 0.074)
    box(black, x, y + 0.136, z + 0.046, 0.075, 0.04, 0.022)
    panel(logo, x, y + 0.136, z + 0.058, 0.071, 0.032)
    for (const a of [-1, 1]) mesh(round, dark, x + a * 0.073, y + 0.151, z, 0.022, 0.017, 0.022)
    for (const [r, t, m] of [
      [0.056, 0.061, steel],
      [0.052, 0.078, black],
      [0.049, 0.095, dark],
      [0.052, 0.11, leather],
      [0.05, 0.122, black],
      [0.044, 0.128, steel],
      [0.041, 0.132, black],
      [0.035, 0.135, glass],
    ]) {
      mesh(round, m, x, y + 0.073, z + t, r, t > 0.12 ? 0.005 : 0.019, r).rotation.x = Math.PI / 2
    }
    box(red, x + 0.061, y + 0.09, z + 0.051, 0.009, 0.009, 0.005)
    // A few compact rangefinders among the SLRs. The viewfinder and
    // optical coating catch a different sliver of light on each body.
    if (i % 3 === 2) box(glass, x - 0.069, y + 0.124, z + 0.054, 0.041, 0.03, 0.006)
    else mesh(round, ivory, x + 0.073, y + 0.164, z, 0.009, 0.01, 0.009)
    const mount = new T.Group()
    const lensScale = [0.79, 0.93, 0.71, 1][i % 4]
    for (const o of root.children.slice(begin)) {
      o.position.sub(new T.Vector3(x, y, z))
      mount.add(o)
    }
    mount.position.set(x, y - 0.006 * lensScale, z)
    mount.rotation.y = 0.243 * Math.cos(1.83 * i)
    mount.scale.set(lensScale, lensScale, i % 3 === 0 ? 1.12 : lensScale)
    root.add(mount)
    box(ivory, x + 0.151, y + 0.027, z + 0.159, 0.114, 0.056, 0.008).rotation.x = -0.3
    label(priceIndex++, x + 0.151, y + 0.029, z + 0.164, 0.109, 0.052).rotation.x = -0.3
  }
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 5; i++) {
      if (i === 2 && !j) {
        box(black, -2.25, 0.873, -0.49, 0.29, 0.16, 0.153)
        panel(notes[2], -2.25, 0.881, -0.41, 0.278, 0.109)
      } else camera(-3.166 + i * 0.452, 0.79 + 0.376 * j, -0.516, j * 2 + i)
      if (j) camera(1.164 + i * 0.448, 1.166, -0.533, 4 - i)
      else
        for (let k = 0; k < 3; k++)
          for (let l = 0; l < 3 - ((i + k) % 2); l++) {
            const x = 1.157 + i * 0.46 + k * 0.103,
              y = 0.833 + l * 0.087
            box((k + i) % 2 ? red : ivory, x, y, -0.426, 0.1, 0.084, 0.121)
            panel(film, x, y, -0.364, 0.1, 0.074)
          }
    }
  // From the crossing this is the first wall to come into view.
  for (const s of [-1, 1]) {
    const x = s * (w / 2 + 0.066)
    box(dark, s * (w / 2 + 0.012), 0.143, -d / 2, 0.035, 0.286, d)
    mesh(round, dark, x, 1.842, -0.48, 0.046, 3.437, 0.046)
    for (const y of [0.217, 1.643, 3.161]) {
      mesh(round, steel, x, y, -0.48, 0.053, 0.033, 0.053)
      box(steel, x - s * 0.042, y, -0.48, 0.068, 0.039, 0.033)
    }
    mesh(round, dark, x, 0.115, -0.441, 0.047, 0.115, 0.047).rotation.x = 0.816
    box(dark, x, 3.509, -0.205, 0.094, 0.097, 0.632)
    box(dark, x - s * 0.018, 1.619, -4.12, 0.105, 0.456, 0.323)
    box(steel, x + s * 0.038, 1.62, -4.12, 0.023, 0.428, 0.31)
    box(black, x + s * 0.052, 1.7, -4.12, 0.01, 0.093, 0.174)
    panel(
      card('#efe5cd', '#17393c', '点 検 済', '24  •  06'),
      x + s * 0.053,
      1.488,
      -4.12,
      0.099,
      0.052,
      (s * pi) / 2,
    )
    for (const z of [-4.05, -4.177]) {
      mesh(round, dark, x - s * 0.029, 2.72, z, 0.015, 1.76, 0.015)
      for (const y of [2.16, 3.371]) box(steel, x - s * 0.04, y, z, 0.071, 0.02, 0.056)
    }
  }
  box(cyan, -3.621, 1.84, -2.05, 0.057, 0.705, 1.652)
  panel(
    card('#e5dac1', '#164345', '証明写真 →', 'フィルム現像・受付'),
    -3.651,
    1.84,
    -2.05,
    1.61,
    0.66,
    -pi / 2,
  )
}
