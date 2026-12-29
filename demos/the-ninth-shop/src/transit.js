import { lanes } from './layout'
import { canvasTexture } from './canvas'
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export function transit() {
  const root = new T.Group()
  const traffic = []
  const pi = Math.PI
  const metal = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.308, metalness: 0.34 })
  const matte = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.79 })
  const glass = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.212,
    metalness: 0.22,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
    side: T.DoubleSide,
  })
  const lamp = new Map()
  const ivory = 0xf9edd0,
    mint = 0x369988,
    navy = 0x18384b,
    black = 0x101619,
    silver = 0xd2d7d8,
    red = 0xff2511,
    amber = 0xffab31
  const canvas = (w, h, draw) => canvasTexture(w, h, draw, 4)
  const shadow = new T.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    map: canvas(128, 64, (g, w, h) => {
      g.scale(w, h)
      const grad = g.createRadialGradient(0.5, 0.5, 0.21, 0.5, 0.5, 0.5)
      grad.addColorStop(0, '#090604eb')
      grad.addColorStop(1, '#09060400')
      g.fillStyle = grad
      g.fillRect(0, 0, 1, 1)
    }),
  })
  const labelPad = 4,
    labelCW = 512 + labelPad * 2,
    labelCH = 128 + labelPad * 2,
    labelCols = 4,
    labelRows = 4
  const labelCanvas = document.createElement('canvas')
  labelCanvas.width = labelCols * labelCW
  labelCanvas.height = labelRows * labelCH
  const labelCtx = labelCanvas.getContext('2d')
  const labelMap = new T.CanvasTexture(labelCanvas)
  labelMap.colorSpace = T.SRGBColorSpace
  labelMap.anisotropy = 4
  const labelMats = new Map(),
    labelCache = new Map()
  let labelCount = 0
  function label(str, bg, fg, shine = 0) {
    const key = `${str}\0${bg}\0${fg}\0${shine}`
    if (labelCache.has(key)) return labelCache.get(key)
    const idx = labelCount++
    const col = idx % labelCols,
      row = Math.floor(idx / labelCols)
    const x0 = col * labelCW,
      y0 = row * labelCH
    labelCtx.save()
    labelCtx.fillStyle = bg
    labelCtx.fillRect(x0, y0, labelCW, labelCH)
    labelCtx.translate(x0 + labelPad, y0 + labelPad)
    labelCtx.font = 'bold 88px "Noto Sans CJK JP", sans-serif'
    labelCtx.textAlign = 'center'
    labelCtx.textBaseline = 'middle'
    labelCtx.fillStyle = fg
    labelCtx.fillText(str, 256, 64, 498)
    labelCtx.restore()
    labelMap.needsUpdate = true
    if (!labelMats.has(shine))
      labelMats.set(
        shine,
        new T.MeshStandardMaterial({
          map: labelMap,
          emissiveMap: labelMap,
          emissive: 0xffecd8,
          emissiveIntensity: shine,
        }),
      )
    const entry = {
      material: labelMats.get(shine),
      uv: [
        (x0 + labelPad) / labelCanvas.width,
        1 - (y0 + labelPad + 128) / labelCanvas.height,
        512 / labelCanvas.width,
        128 / labelCanvas.height,
      ],
    }
    labelCache.set(key, entry)
    return entry
  }
  function vehicle(type, length, width, radius, axles, lane, sign, phase) {
    const bus = type === 'bus',
      truck = type === 'truck',
      van = type === 'florist',
      taxi = type === 'taxi'
    const body = new T.Group(),
      wheels = []
    body.name = type
    const l = length / 2,
      b = width / 2
    const paint = bus ? mint : truck ? ivory : van ? 0x205855 : black
    const bins = new Map()
    function add(geometry, color, x, y, z, material = metal, rz = 0, rx = 0, ry = 0) {
      let geo = geometry.index ? geometry.toNonIndexed() : geometry
      geo.rotateZ(rz)
      geo.rotateX(rx)
      geo.rotateY(ry)
      geo.translate(x, y, z)
      if (material === lamp) {
        if (!lamp.has(color))
          lamp.set(color, new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 3 }))
        material = lamp.get(color)
      }
      if (material.vertexColors) {
        const c = new T.Color(color),
          a = new Float32Array(geo.attributes.position.count * 3)
        for (let i = 0; i < a.length; i += 3) c.toArray(a, i)
        geo.setAttribute('color', new T.BufferAttribute(a, 3))
      }
      if (!bins.has(material)) bins.set(material, [])
      bins.get(material).push(geo)
    }
    const box = (c, x, y, z, w, h, d, m = metal, round = 0, angle = 0) =>
      add(
        round ? new RoundedBoxGeometry(w, h, d, 1, round) : new T.BoxGeometry(w, h, d),
        c,
        x,
        y,
        z,
        m,
        angle,
      )
    const oval = (c, x, y, z, w, h, d, m = matte) =>
      add(new T.SphereGeometry(1, 12, 8).scale(w, h, d), c, x, y, z, m)
    function flush(group) {
      for (const [m, list] of bins) {
        const mesh = new T.Mesh(mergeGeometries(list), m)
        group.add(mesh)
      }
      bins.clear()
    }
    function decal(m, x, y, z, w, h, angle) {
      const geo = new T.PlaneGeometry(w, h)
      if (m.uv) {
        const [ox, oy, rx, ry] = m.uv
        const uv = geo.attributes.uv
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rx + ox, uv.getY(i) * ry + oy)
      }
      add(geo, 0xffffff, x, y, z, m.material || m, 0, 0, angle)
    }
    // Build both tyres on an axle in local coordinates so they rotate as one.
    for (const x of axles) {
      const axle = new T.Group()
      axle.position.set(x, radius, 0)
      for (const s of [-1, 1]) {
        const rim = (c, r, d, offset, mat = metal) =>
          add(new T.CylinderGeometry(r, r, d, 28), c, 0, 0, s * (b + offset), mat, 0, pi / 2)
        rim(0x151516, radius, 0.21, -0.068, matte)
        rim(0x272423, radius * 0.89, 0.025, 0.03, matte)
        // Aluminium collects brake dust. The hub and rim no longer read
        // like two luminous discs level with a display shelf in reflection.
        const alloy = bus || van ? 0x767b7a : silver
        rim(alloy, radius * 0.65, 0.04, 0.043)
        rim(black, radius * 0.54, 0.03, 0.053)
        rim(alloy, radius * 0.28, 0.045, 0.071)
        for (let j = 0; j < 9; j++) {
          const a = (2 * pi * j) / 9
          add(
            new T.CylinderGeometry(0.013, 0.013, 0.018, 6),
            black,
            Math.cos(a) * radius * 0.194,
            Math.sin(a) * radius * 0.194,
            s * (b + 0.095),
            metal,
            0,
            pi / 2,
          )
          box(
            alloy,
            Math.cos(a) * radius * 0.38,
            Math.sin(a) * radius * 0.38,
            s * (b + 0.074),
            radius * 0.34,
            radius * 0.099,
            0.018,
            metal,
            0,
            a,
          )
        }
      }
      flush(axle)
      body.add(axle)
      wheels.push(axle)
    }
    add(new T.PlaneGeometry(length * 1.49, width * 1.67), 0, 0, 0.019, 0, shadow, 0, -pi / 2)
    const sill = bus ? 1.36 : truck ? 1.15 : van ? 1.058 : 0.89
    box(black, 0, 0.36, 0, length - 0.32, 0.23, width - 0.35, matte, 0.07)
    box(paint, 0, (sill + 0.34) / 2, 0, length, sill - 0.34, width, metal, 0.098)
    const plate = label(
      bus ? '練馬  12-58' : truck ? '足立  63-42' : van ? '足立  39-83' : '品川  18-06',
      truck || van ? '#f5bb38' : '#154637',
      truck || van ? '#17181b' : '#fffce5',
      0.32,
    )
    for (const s of [-1, 1]) {
      box(taxi ? silver : black, s * l, 0.409, 0, 0.114, 0.13, width - 0.09, metal, 0.033)
      decal(plate, s * (l + 0.067), 0.484, 0, 0.395, 0.177, (s * pi) / 2)
      for (const x of axles) {
        oval(black, x, radius, s * (b - 0.018), radius * 1.09, radius * 1.09, 0.043)
      }
      const y = bus ? 0.87 : 0.662
      box(ivory, l + 0.02, y, s * (b - 0.29), 0.075, 0.16, 0.324, lamp, 0.036)
      box(red, -l - 0.02, y, s * (b - 0.27), 0.063, 0.174, 0.299, lamp, 0.035)
      for (const t of [-1, 1]) box(amber, t * (l - 0.02), y, s * (b - 0.09), 0.118, 0.147, 0.123, lamp, 0.024)
      box(silver, 0, sill - 0.113, s * b, length - 0.16, 0.026, 0.023)
      box(black, l - 0.273, sill + 0.041, s * (b - 0.043), 0.045, 0.21, 0.034)
      box(black, l - 0.273, sill + 0.14, s * (b + 0.076), 0.051, 0.047, 0.26)
      box(black, l - 0.265, sill + 0.212, s * (b + 0.198), 0.097, bus ? 0.341 : 0.136, 0.148, metal, 0.038)
    }
    for (let j = 0; j < 5; j++) box(black, l + 0.008, 0.583 + 0.056 * j, 0, 0.031, 0.032, width - 0.976)
    // Dashboard, rubber windscreen seals and paired wipers.
    const dash = taxi ? 1.09 : truck ? 1.442 : van ? 1.236 : l - 0.216
    box(0x28282b, dash, sill + 0.048, 0, taxi ? 0.475 : 0.36, 0.111, width - 0.199, matte, 0.039)
    const slope = taxi ? 0.719 : truck ? 0.21 : van ? 0.662 : 0
    const base = taxi ? 1.349 : truck ? 1.664 : van ? 1.51 : l + 0.028
    for (const s of [-1, 1]) {
      const z = s * b * 0.409
      add(
        new T.BoxGeometry(0.021, 0.026, b * 0.61),
        black,
        base - 0.115 * Math.sin(slope),
        sill + 0.137,
        z,
        matte,
        0,
        0.19,
      )
      add(
        new T.BoxGeometry(0.022, 0.018, b * 0.36),
        black,
        base - 0.071 * Math.sin(slope),
        sill + 0.081,
        z - 0.098,
        matte,
        0,
        0.31,
      )
      box(silver, l + 0.002, bus ? 0.87 : 0.662, s * (b - 0.288), 0.062, 0.217, 0.375, metal, 0.027)
      box(0x6b1715, -l - 0.001, bus ? 0.87 : 0.662, s * (b - 0.27), 0.047, 0.242, 0.357, metal, 0.019)
      box(0x576675, l - 0.318, sill + 0.212, s * (b + 0.198), 0.019, bus ? 0.294 : 0.109, 0.126, metal, 0.009)
      for (const x of axles) {
        box(black, x - radius * 1.12, radius * 0.71, s * (b - 0.089), 0.03, radius * 0.78, 0.178, matte)
        add(new T.TorusGeometry(radius * 1.057, 0.019, 6, 24, pi), paint, x, radius, s * (b + 0.027))
      }
    }
    add(
      new T.CylinderGeometry(0.038, 0.038, 0.38, 12),
      0x5b5551,
      -l + 0.128,
      0.273,
      b * 0.49,
      metal,
      0,
      0,
      pi / 2,
    )
    for (const x of axles)
      add(new T.CylinderGeometry(0.076, 0.076, width - 0.22, 12), black, x, radius, 0, matte, 0, pi / 2)
    function seat(x, z, y, driver = false) {
      box(navy, x - 0.159, y - 0.316, z, 0.11, 0.464, 0.437, matte, 0.052)
      box(0x667377, x - 0.159, y - 0.101, z, 0.112, 0.132, 0.276, matte, 0.038)
      box(navy, x, y - 0.516, z, 0.402, 0.111, 0.437, matte, 0.034)
      if (driver) {
        add(new T.TorusGeometry(0.149, 0.016, 6, 24), black, x + 0.337, y - 0.283, z, matte, 0, -0.59, pi / 2)
        box(black, x + 0.394, y - 0.369, z, 0.18, 0.058, 0.067, matte, 0, -0.74)
      }
    }
    if (bus) {
      const dest = label('東 ０８　中央駅北口', '#201c17', '#ffc76b', 1.6)
      const badge = label('都 市 交 通', '#369988', '#fff7d2')
      box(ivory, 0, 2.76, 0, length, 0.388, width, metal, 0.092)
      box(ivory, -0.82, 2.996, 0, 4.84, 0.218, 1.84, metal, 0.107)
      box(black, 0, 1.37, 0, length - 0.1, 0.134, width - 0.132, matte)
      const entrance = label('入 口  →', '#155648', '#fff9d9', 0.32)
      const exit = label('←  出 口', '#984621', '#fff4d4', 0.24)
      // Boarding notices on the curb side. The lettering really reverses
      // when seen in a display window.
      decal(entrance, 3.669, 1.652, -b - 0.027, 0.736, 0.254, pi)
      decal(exit, 1.421, 1.652, -b - 0.027, 0.667, 0.254, pi)
      for (const s of [-1, 1]) {
        // Handrails, strap handles and the interior ceiling liner.
        box(0xe9b659, 0, 2.418, s * 0.492, 9.2, 0.034, 0.034)
        for (let j = 0; j < 10; j++) {
          const x = j * 0.924 - 4.32
          box(ivory, x, 2.346, s * 0.492, 0.026, 0.164, 0.014, matte)
          add(new T.TorusGeometry(0.058, 0.012, 5, 14), ivory, x, 2.222, s * 0.492, matte)
          if (j % 3 === 0) box(amber, x + 0.188, 1.898, s * 0.492, 0.038, 1.33, 0.038)
        }
        for (let j = 0; j < 5; j++) {
          const x = j * 0.719 - 2.145
          box(navy, x, 0.646, s * (b + 0.006), 0.011, 0.565, 0.014)
          box(silver, x + 0.345, 0.831, s * (b + 0.009), 0.087, 0.026, 0.016)
        }
        for (const x of [-4.784, -2.21, 2.32, 4.83])
          box(amber, x, 0.69, s * (b + 0.019), 0.117, 0.053, 0.028, lamp)
        box(black, 0, 2.54, s * b, length - 0.164, 0.06, 0.048)
        box(0x36534e, 0, 2.947, s * b * 0.87, 9.68, 0.024, 0.027)
        box(ivory, 0, 1.166, s * b, length - 0.127, 0.31, 0.036)
        box(navy, 0, 0.95, s * b, length - 0.12, 0.062, 0.033)
        box(black, 0, 1.417, s * b, length - 0.06, 0.13, 0.035)
        box(0x527781, 0, 2.012, s * (b - 0.037), length - 0.138, 1.123, 0.028, glass)
        box(black, 0, 2.314, s * b, length - 0.088, 0.033, 0.037)
        for (let j = 0; j <= 10; j++) {
          const x = (length - 0.146) * (j / 10 - 0.5)
          box(black, x, 2.01, s * b, 0.1, 1.19, 0.044)
          if (j === 10) continue
          if ((j === 5 || j === 9) && s === -1) {
            for (const t of [0.257, 0.771]) {
              box(black, x + t, 0.993, s * (b + 0.03), 0.506, 1.289, 0.037)
              box(0x344348, x + t, 1.188, s * (b + 0.058), 0.407, 0.828, 0.021)
              box(silver, x + t, 0.554, s * (b + 0.059), 0.39, 0.05, 0.022)
            }
            box(black, x + 0.5, 2, s * b, 0.057, 1.166, 0.065)
          } else if (j % 3 !== 1 && j !== 9) seat(x + 0.45, s * 0.798, 1.856 + (j % 4) * 0.035)
        }
        box(0x507279, s * (l - 0.026), 2, 0, 0.028, 1.144, width - 0.059, glass)
        box(black, s * l, 2, 0, 0.024, 1.206, 0.052)
        decal(dest, s * (l + 0.006), 2.755, 0, 1.943, 0.284, (s * pi) / 2)
        decal(dest, 3.07, 2.766, s * (b + 0.005), 1.73, 0.24, s < 0 ? pi : 0)
        decal(badge, -1.412, 0.745, s * (b + 0.011), 1.57, 0.28, s < 0 ? pi : 0)
        box(ivory, 0, 2.589, s * 0.64, 8.7, 0.067, 0.082, lamp)
        for (let j = 0; j < 7; j++) box(black, -4.36, 0.542 + j * 0.063, s * (b + 0.005), 0.836, 0.027, 0.022)
        for (let j = 0; j < 11; j++) box(silver, -2.36 + j * 0.32, 3.006, s * 0.924, 0.073, 0.132, 0.021)
      }
      seat(l - 0.637, 0.63, 1.989, true)
    }
    if (truck) {
      const badge = label('朝 市　青 果 便', '#f7eddb', '#194838')
      box(ivory, -0.631, 1.376, 0, 2.081, 1.664, width + 0.029, metal, 0.055)
      box(ivory, 1.043, 1.817, 0, 1.103, 0.132, width, metal, 0.065)
      box(0x587686, 1.571, 1.44, 0, 0.027, 0.712, width - 0.068, glass, 0, 0.21)
      for (const s of [-1, 1]) {
        for (let j = 0; j < 18; j++) {
          const x = -1.504 + j * 0.102
          for (const y of [1.147, 1.897])
            box(0xd8cfba, x, y, s * (b + 0.016), 0.029, y < 1.2 ? 0.166 : 0.413, 0.008)
        }
        box(black, 0.656, 0.806, s * (b + 0.008), 0.009, 0.644, 0.02)
        box(black, 1.501, 0.958, s * (b + 0.009), 0.012, 0.22, 0.02)
        box(black, 1.068, 1.153, s * (b - 0.01), 1.013, 0.044, 0.047)
        box(silver, -1.719, 1.047, s * 0.232, 0.052, 0.062, 0.311, metal, 0.014)
        for (const y of [0.795, 1.892]) box(black, -1.709, y, s * 0.335, 0.042, 0.076, 0.096)
        for (let j = 0; j < 4; j++)
          box(amber, -1.363 + j * 0.471, 2.161, s * (b + 0.046), 0.074, 0.026, 0.014, lamp)
        box(black, 1.571, 1.44, s * (b - 0.034), 0.083, 0.717, 0.068, metal, 0, 0.21)
        box(ivory, 0.563, 1.418, s * (b - 0.048), 0.137, 0.684, 0.089)
        box(0x587686, 1.071, 1.422, s * (b - 0.046), 0.914, 0.657, 0.027, glass)
        box(black, 0.749, 1.009, s * (b + 0.018), 0.135, 0.047, 0.031)
        box(mint, -0.631, 0.968, s * (b + 0.023), 2.036, 0.166, 0.025)
        decal(badge, -0.631, 1.469, s * (b + 0.033), 1.842, 0.426, s < 0 ? pi : 0)
        for (const x of [-1.624, 0.35]) box(silver, x, 1.389, s * (b + 0.018), 0.084, 1.604, 0.046)
        for (const y of [0.674, 2.148]) box(silver, -0.631, y, s * (b + 0.018), 2.056, 0.058, 0.036)
        box(silver, -1.687, 1.398, s * 0.335, 0.047, 1.41, 0.049)
        for (let j = 0; j < 3; j++) box(silver, -1.69, 0.841 + j * 0.548, s * 0.631, 0.057, 0.067, 0.156)
      }
      box(black, -1.676, 1.422, 0, 0.018, 1.48, 0.019)
      seat(0.99, 0.295, 1.514, true)
    }
    if (van) {
      // A small florist's delivery run in the opposing lane. The front
      // doors have a sloping quarter light, the cargo doors slide on rails.
      const mark = label('松風　花の店', '#f0e7c8', '#214548', 0.055)
      const route = label('生 花 配 達', '#1d4f4e', '#fff6e8', 0.13)
      const tint = 0x183134
      box(paint, -0.318, 1.78, 0, 2.731, 0.218, 1.421, metal, 0.095)
      box(paint, -0.666, 1.343, 0, 2.034, 0.672, 1.46, metal, 0.078)
      box(tint, -1.672, 1.388, 0, 0.045, 0.541, 1.34, metal, 0.022)
      box(black, -1.698, 1.139, 0.096, 0.029, 0.025, 0.646)
      box(0x576975, 1.251, 1.377, 0, 0.042, 0.805, 1.347, glass, 0, 0.662)
      box(paint, 1.583, 1.049, 0, 0.204, 0.071, 1.407, metal, 0.029)
      box(black, 1.699, 0.742, 0, 0.025, 0.177, 0.742, matte, 0.012)
      for (const y of [0.707, 0.751, 0.794]) box(silver, 1.716, y, 0, 0.013, 0.014, 0.64)
      for (const s of [-1, 1]) {
        // Uprights and the windscreen slope are separate from the glass.
        box(paint, 1.251, 1.378, s * 0.677, 0.085, 0.827, 0.075, metal, 0.027, 0.662)
        box(paint, 0.327, 1.385, s * 0.684, 0.092, 0.653, 0.068)
        box(0x435c6b, 0.691, 1.369, s * 0.683, 0.678, 0.622, 0.027, glass)
        const corner = new T.BufferGeometry()
        corner.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, 0.456, 0, 0, 0, 0.597, 0], 3))
        corner.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2))
        corner.computeVertexNormals()
        add(corner, 0x435c6b, 1.023, 1.058, s * 0.683, glass)
        for (const x of [-1.167, -0.252]) {
          box(black, x, 1.384, s * 0.726, 0.818, 0.576, 0.028, metal, 0.013)
          box(tint, x, 1.382, s * 0.744, 0.762, 0.511, 0.014, metal)
        }
        box(silver, -0.429, 1.702, s * 0.704, 2.468, 0.023, 0.034)
        box(silver, -1.17, 1.003, s * (b + 0.012), 0.894, 0.04, 0.026)
        box(black, -1.17, 1.002, s * (b + 0.025), 0.86, 0.022, 0.014)
        box(ivory, -0.221, 0.771, s * (b + 0.008), 2.761, 0.151, 0.016)
        for (const x of [-0.679, 0.323, 1.217])
          box(black, x, 0.779, s * (b + 0.018), 0.013, 0.532, 0.009, matte)
        for (const x of [0.168, 0.509])
          box(black, x, 0.934, s * (b + 0.021), 0.149, 0.046, 0.027, matte, 0.011)
        box(red, -1.671, 0.913, s * 0.642, 0.048, 0.26, 0.109, lamp, 0.021)
        box(black, -1.674, 1.023, s * 0.583, 0.067, 0.037, 0.128)
        decal(mark, -1.16, 0.792, s * (b + 0.028), 0.792, 0.18, s < 0 ? pi : 0)
        decal(route, -0.211, 0.768, s * (b + 0.029), 0.588, 0.14, s < 0 ? pi : 0)
        // Petals and an ochre centre continue the fascia motif onto the cab.
        for (let k = 0; k < 6; k++) {
          const a = (k * pi) / 3
          oval(
            0xf5bea7,
            0.781 + 0.066 * Math.cos(a),
            0.773 + 0.066 * Math.sin(a),
            s * (b + 0.025),
            0.047,
            0.047,
            0.007,
          )
        }
        oval(0xd79b31, 0.781, 0.773, s * (b + 0.035), 0.047, 0.047, 0.006)
      }
      for (let i = -2; i < 3; i++) box(paint, -0.458, 1.889, i * 0.224, 2.072, 0.012, 0.043)
      seat(0.71, 0.301, 1.485, true)
      seat(0.71, -0.301, 1.485)
    }
    if (taxi) {
      const badge = label('都 南 タ ク シ ー', '#111517', '#f6d485')
      const sign = label('無 線', '#ffeba2', '#103f52', 1.45)
      box(black, -0.181, 1.444, 0, 2.144, 0.131, 1.578, metal, 0.063)
      box(black, -0.206, 1.56, 0, 0.506, 0.155, 0.468, metal, 0.05)
      box(amber, -0.206, 1.65, 0, 0.462, 0.18, 0.416, lamp, 0.056)
      for (const s of [-1, 1]) {
        for (const x of [-0.939, -0.178, 0.922]) box(0x030304, x, 0.665, s * b, 0.011, 0.389, 0.006, matte)
        box(silver, 0, 0.437, s * b, 4.41, 0.028, 0.033)
        box(silver, -0.172, 1.374, s * 0.792, 2.131, 0.018, 0.025)
        box(0x272827, -0.168, 0.806, s * b, 4.14, 0.019, 0.012)
        box(black, 1.814, 0.894, s * 0.608, 0.806, 0.021, 0.018)
        box(black, -1.939, 0.894, s * 0.678, 0.52, 0.023, 0.021)
        box(silver, -1.743, 0.746, s * b, 0.258, 0.021, 0.012)
        box(silver, l + 0.025, 0.686, s * 0.292, 0.032, 0.214, 0.028)
        box(black, 0.012, 0.966, s * 0.568, 0.171, 0.071, 0.162, matte, 0.031)
        decal(sign, -0.206, 1.65, s * 0.212, 0.397, 0.136, s < 0 ? pi : 0)
        box(0x446574, -0.171, 1.136, s * 0.776, 2.082, 0.525, 0.036, glass)
        box(silver, -0.184, 0.91, s * 0.798, 2.976, 0.038, 0.05)
        box(black, -0.179, 1.13, s * 0.792, 0.112, 0.555, 0.071)
        box(0x446574, -0.182 + s * 1.29, 1.143, 0, 0.037, 0.716, 1.551, glass, 0, s * 0.719)
        for (const t of [-1, 1]) {
          box(black, -0.182 + t * 1.29, 1.143, s * 0.781, 0.093, 0.762, 0.081, metal, 0, t * 0.719)
          box(silver, -0.528 + t * 0.589, 0.72, s * (b + 0.016), 0.172, 0.032, 0.032)
          const wedge = new T.BufferGeometry()
          wedge.setAttribute(
            'position',
            new T.Float32BufferAttribute([0, 0, 0, t * 0.463, 0, 0, 0, 0.523, 0], 3),
          )
          wedge.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2))
          wedge.computeVertexNormals()
          add(wedge, 0x446574, -0.182 + t * 1.034, 0.891, s * 0.776, glass)
        }
        box(0xc7a348, 0, 0.576, s * b, length - 0.183, 0.026, 0.017)
        decal(badge, 0.585, 0.696, s * (b + 0.014), 0.749, 0.145, s < 0 ? pi : 0)
      }
      const meter = label('賃 走', '#290a04', '#ff381b', 1.7)
      box(black, 1.017, 1.013, -0.412, 0.113, 0.132, 0.294, matte, 0.011)
      decal(meter, 1.077, 1.017, -0.412, 0.248, 0.09, pi / 2)
      seat(0.304, 0.367, 1.174, true)
      seat(-0.782, -0.418, 1.183)
    }
    flush(body)
    body.rotation.y = sign === 1 ? 0 : pi
    body.position.z = lane
    root.add(body)
    const speed = sign > 0 ? 8.9 : -10.41
    // Front axle direction and lamp spacing feed the wet-road shader.
    const beams = new T.Vector4(0, lane, sign, b - 0.29)
    traffic.push({ body, wheels, radius, sign, phase, speed, l, beams })
  }
  // Nominal ERGA N5 body envelope and 5.30 m wheelbase, excluding mirrors.
  vehicle('bus', 10.43, 2.485, 0.467, [-2.405, 2.895], lanes.near, 1, 161)
  vehicle('truck', 3.36, 1.46, 0.282, [-1.064, 1.141], lanes.far, -1, 140)
  vehicle('taxi', 4.64, 1.714, 0.328, [-1.396, 1.346], lanes.near, 1, 231)
  // Kei van proportions, 2.43 m between axle centres.
  vehicle('florist', 3.395, 1.475, 0.269, [-1.104, 1.326], lanes.far, -1, 10.5)
  function update(timeSeconds) {
    for (const { body, wheels, radius, sign, phase, speed, l, beams } of traffic) {
      const distance = timeSeconds * Math.abs(speed)
      body.position.x = sign * (((distance + phase) % 356) - 178)
      beams.x = body.position.x + sign * l
      for (const axle of wheels) axle.rotation.z = -distance / radius
    }
  }
  return { root, update, bus: traffic[0].body, vehicles: traffic, lamps: traffic.map((o) => o.beams) }
}
