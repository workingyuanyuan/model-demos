import * as T from 'three'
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
  const panel = (m, x, y, z, a, b, angle = 0) => {
    const o = mesh(plane, m, x, y, z, a, b, 1)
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
  function card(bg, fg, a, b, emission = 0.09) {
    return paint(
      canvasTexture(768, 296, (g) => {
        g.fillStyle = bg
        g.fillRect(0, 0, 768, 296)
        g.fillStyle = fg
        g.textAlign = 'center'
        g.font = 'bold 112px "Noto Sans CJK JP",sans-serif'
        g.fillText(a, 384, 150, 696)
        g.fillRect(33, 184, 702, 3)
        g.font = 'bold 51px monospace'
        g.fillText(b, 384, 256, 695)
      }),
      emission,
    )
  }
  const film = card('#ecc353', '#9c2921', 'COLOR  400', '135  •  36 EXP.')
  const label = card('#ede6ca', '#312631', '中古保証付', '税込  ¥ 12,800')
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
      box(tube, s * 2.18, y - 0.022, -0.34, 2.26, 0.016, 0.012)
    }
    for (let i = 0; i < 3; i++) {
      const x = s * (1.43 + 0.74 * i)
      box(ivory, x, 1.752, -0.522, 0.55, 0.354, 0.026)
      panel(photos[(i + (s > 0 ? 1 : 0)) % 3], x, 1.756, -0.508, 0.526, 0.321)
      panel(s > 0 ? notes[i] : photos[i], x, 1.756, -0.536, 0.526, 0.321, Math.PI)
      for (const j of [-1, 1]) box(dark, x + j * 0.169, 1.573, -0.512, 0.021, 0.026, 0.121)
    }
    // Low bookcases with the backs of the shop windows as headers.
    solid(oak, s * 3.12, 0.372, -3.03, 0.545, 0.65, 3.59)
    for (let i = 0; i < 6; i++) {
      box(oak, s * 3.13, 1.56, -1.28 - i * 0.702, 0.52, 2.18, 0.042)
      for (const h of [0.88, 1.31, 1.74, 2.17]) {
        const z = -1.582 - i * 0.702
        if (i === 5) break
        for (let j = 0; j < 4; j++) {
          const b = 0.124 + 0.025 * ((j + i) % 3)
          box(
            [black, cyan, leather, ivory][(j + 2 * i + Math.round(3 * h)) % 4],
            s * 3.087,
            h + b * 0.5 - 0.16,
            z + 0.15 * j,
            0.386,
            b,
            0.139,
          )
          box(steel, s * 2.891, h - 0.119, z + 0.15 * j, 0.01, 0.024, 0.093)
        }
      }
    }
    for (const y of [0.7, 1.13, 1.56, 1.99, 2.42]) {
      box(oak, s * 3.14, y, -3.03, 0.553, 0.046, 3.6)
      box(steel, s * 2.862, y, -3.03, 0.012, 0.037, 3.6)
    }
    panel(s < 0 ? service : back, s * 2.84, 2.765, -2.85, 1.46, 0.53, (-s * Math.PI) / 2)
    for (const z of [-0.98, -2.85, -4.74]) {
      box(dark, s * 1.69, 3.112, z, 1.42, 0.095, 0.235)
      for (const off of [-0.065, 0.065]) box(tube, s * 1.69, 3.042, z + off, 1.28, 0.048, 0.04)
    }
    box(oak, s * 1.77, 1.61, -5.49, 2.62, 2.77, 0.044)
    for (let k = 0; k < 3; k++) {
      box(ivory, s * 1.996, 0.84 + k * 0.68, -5.427, 1.52, 0.612, 0.058)
      panel(s > 0 ? notes[k] : photos[2 - k], s * 1.996, 0.84 + k * 0.68, -5.395, 1.46, 0.555)
    }
  }
  // Perforated ceiling joints, threshold and twin tracks.
  for (let i = -5; i <= 5; i++) box(dark, i * 0.6, 3.164, -2.78, 0.006, 0.005, 5.4)
  for (let i = 1; i < 10; i++) box(dark, 0, 3.164, -i * 0.56, 6.82, 0.005, 0.006)
  for (const z of [0.02, 0.071]) box(steel, 0, 0.044, z, 1.65, 0.014, 0.035)
  panel(plate, -1.424, 2.103, 0.045, 0.56, 0.215)
  for (const x of [-1.65, -1.2]) box(black, x, 2.26, 0.045, 0.007, 0.267, 0.008)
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
    const shell = i % 3 === 1 ? black : steel
    box(leather, x, y + 0.067, z, 0.202, 0.119, 0.097)
    box(black, x, y + 0.065, z - 0.05, 0.174, 0.078, 0.006)
    panel(speeds, x, y + 0.069, z - 0.054, 0.088, 0.035, Math.PI)
    box(dark, x - 0.045, y + 0.161, z - 0.022, 0.067, 0.009, 0.017).rotation.y = 0.19
    box(black, x, y + 0.137, z - 0.049, 0.041, 0.027, 0.018)
    box(shell, x, y + 0.122, z, 0.21, 0.04, 0.104)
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
    panel(label, x + 0.187, y + 0.033, z + 0.166, 0.113, 0.052).rotation.x = -0.3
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
}
