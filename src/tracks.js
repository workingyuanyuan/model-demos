import * as T from 'three'
import { canvasTexture } from './canvas'
import { lots, darkrooms, inward } from './layout'

const matHeight = 0.062
const floorHeight = (id) =>
  ({ cafe: 0.025, photo: 0.045, westPrint: 0.044, eastPrint: 0.044, ninth: 0.058 })[id] || 0.04

// Pigment and roughness share the same loop-pile pattern.
function fibres() {
  return canvasTexture(768, 460, (g, w, h) => {
    let seed = 718
    const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
    g.fillStyle = '#272729'
    g.fillRect(0, 0, w, h)
    for (let y = 10; y < h - 10; y += 2)
      for (let x = 10; x < w - 10; x += 2) {
        const edge = Math.min(x, w - x, y, h - y)
        const worn = Math.exp(-(((x - w / 2) / 170) ** 2))
        const v = Math.floor(
          112 + 55 * random() + 18 * Math.cos(y * 0.42) + 23 * Math.cos(x * 1.45) - worn * 24,
        )
        g.fillStyle = edge < 15 ? '#454444' : 'rgb(' + v + ',' + v + ',' + v + ')'
        g.fillRect(x, y, 2.3, 2.3)
      }
    for (let i = 0; i < 520; i++) {
      g.fillStyle = i % 2 ? '#e2d8ad9a' : '#120c0a77'
      g.fillRect(w * random(), h * random(), 1 + random() * 2, 1.3)
    }
  })
}
function sole() {
  return canvasTexture(144, 320, (g) => {
    g.fillStyle = '#fff'
    g.beginPath()
    g.moveTo(46, 18)
    g.bezierCurveTo(102, -9, 144, 59, 122, 135)
    g.bezierCurveTo(90, 194, 120, 255, 104, 288)
    g.bezierCurveTo(90, 323, 35, 306, 29, 279)
    g.bezierCurveTo(21, 223, 59, 201, 30, 136)
    g.bezierCurveTo(2, 73, 16, 37, 46, 18)
    g.fill()
    g.globalCompositeOperation = 'destination-out'
    g.fillRect(0, 164, 144, 37)
    g.fillRect(59, 195, 5, 70)
    g.lineWidth = 5
    for (let y = 20; y < 293; y += 16) {
      g.beginPath()
      g.moveTo(0, y - 9)
      g.lineTo(62, y + 9)
      g.lineTo(144, y - 8)
      g.stroke()
    }
    g.lineWidth = 3
    for (const x of [37, 101]) g.strokeRect(x, 24, 9, 144)
    for (let j = 0; j < 920; j++) g.fillRect((j * 73) % 144, (j * j * 137) % 319, 1 + (j % 4), 1 + (j % 3))
  })
}

export function rainTracks(scene) {
  const map = fibres(),
    rubber = new T.MeshStandardMaterial({ color: 0x242122, roughness: 0.61 })
  rubber.userData.indoor = true
  const fabric = new T.BoxGeometry(1.5, 0.01, 0.9)
  const rim = new T.BoxGeometry(1.525, 0.014, 0.924)
  for (const [i, room] of [...lots, ...darkrooms].entries()) {
    const [, x, z, w] = room,
      south = typeof w === 'number'
    const m = new T.MeshStandardMaterial({
      color: [0xe1dccd, 0x909594, 0xb77c63, 0x798f94][i % 4],
      map,
      roughness: 0.92,
      bumpMap: map,
      bumpScale: 0.0007,
    })
    m.userData.indoor = true
    for (const o of [new T.Mesh(rim, rubber), new T.Mesh(fabric, m)]) {
      o.position.set(
        south ? x : x + Math.sign(x) * 0.58,
        matHeight - (o.material === m ? 0.005 : 0.016),
        south ? z - 0.58 : z,
      )
      if (!south) o.rotation.y = Math.PI / 2
      o.receiveShadow = true
      scene.add(o)
    }
  }

  // Bounded ring. Only a real contact can leave a mark. Mats absorb much
  // more on the first transfer than tile, and are dark even at grazing angles.
  const imprint = sole(),
    plane = new T.PlaneGeometry(0.144, 0.32)
  plane.rotateX(-Math.PI / 2)
  const marks = Array.from({ length: 24 }, () => {
    const m = new T.MeshBasicMaterial({
      color: 0x100e09,
      map: imprint,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
    })
    const o = new T.Mesh(plane, m)
    o.visible = false
    o.renderOrder = 1
    scene.add(o)
    return o
  })
  let next = 0,
    left = 1
  const water = [0.86, 0.86]
  return {
    marks,
    contact(t, room, x, z, yaw, wet) {
      left = 1 - left
      const s = left ? 1 : -1
      if (!room || inward(room, x, z) < 0.08) {
        water[left] = wet ? 1 : 0.93
        return false
      }
      const south = typeof room[3] === 'number'
      x += 0.102 * s * Math.cos(yaw)
      z -= 0.102 * s * Math.sin(yaw)
      const depth = inward(room, x, z)
      const across = south ? x - room[1] : z - room[2]
      const mat = room[0] !== 'ninth' && depth >= 0.13 && depth <= 1.03 && Math.abs(across) < 0.75
      if (water[left] > 0.075) {
        const o = marks[next++ % marks.length]
        o.position.set(x, (mat ? matHeight : floorHeight(room[0])) + 0.001, z)
        o.rotation.y = yaw - s * 0.083
        o.scale.x = s
        o.userData = { time: t, amount: water[left] * (mat ? 0.97 : 0.65), mat }
        o.material.opacity = o.userData.amount
        o.visible = true
        water[left] *= mat ? 0.42 : 0.69
      }
      return mat
    },
    update(t) {
      for (const o of marks)
        if (o.visible) {
          o.material.opacity = o.userData.amount * (1 - T.MathUtils.smoothstep(t - o.userData.time, 3, 49))
          o.visible = o.material.opacity > 0
        }
    },
  }
}
