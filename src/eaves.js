import * as T from 'three'
import { darkrooms } from './layout.js'

// One imperfect joint in each canopy. Keep drops away from the umbrella
// stands. The very same impact drives the wet patch, the ring and the sound.
export const eaves = darkrooms.map(([name, cx, z, width], i) => {
  const x = cx + (i === 1 ? 1 : -1) * (width / 2 - (i === 0 ? 0.842 : 0.46))
  const y = name === 'photo' ? 3.397 : 3.036
  return { x, y, z: z + (i === 0 ? 0.83 : 0.458), fall: Math.sqrt((2 * (y - 0.04)) / 9.81) }
})

// The drip interval is longer than the flight, even in the closest pairs.
// Evaluate the height directly so a dropped frame cannot stretch a fall.
const hits = [0, 1.42, 4.11, 5.2, 8.72, 11.25, 12.94, 16.09, 17.41, 20.34]
const period = hits.at(-1)
export function dropAt(i, time) {
  const t = (time + [0.36, 5.91, 10.71][i]) % period
  const n = hits.findIndex((at) => at > t)
  const age = t - hits[n - 1]
  const falling = Math.max(0, eaves[i].fall - (hits[n] - t))
  return { age, falling, y: eaves[i].y - 4.905 * falling * falling, sound: (n + i) % 5 }
}

export function dripLine(scene, sound) {
  const shape = new T.SphereGeometry(1, 8, 6)
  const material = new T.MeshBasicMaterial({
    color: 0xe1f2ff,
    transparent: true,
    depthWrite: false,
    opacity: 0.61,
  })
  const centres = eaves.map(({ x, z }, i) => new T.Vector3(x, z, dropAt(i, 0).age))
  const beads = eaves.map(({ x, y, z }) => {
    const drop = new T.Mesh(shape, material)
    drop.position.set(x, y, z)
    scene.add(drop)
    return drop
  })
  function update(time, dt, camera) {
    eaves.forEach(({ x, z }, i) => {
      const bead = beads[i]
      const { age, falling, y, sound: variant } = dropAt(i, time)
      // A first-frame age comparison alone double triggers when the hit
      // and a refresh boundary coincide within floating-point precision.
      const landed = age < centres[i].z && age <= dt + 1e-6
      centres[i].z = age
      bead.visible = falling > 0
      if (bead.visible) {
        bead.position.y = y
        // A short shutter streak follows the downward speed.
        bead.scale.set(0.0039, 0.005 + (9.81 * falling) / 380, 0.0039)
      }
      const ear = camera.position
      if (landed && dt > 0 && (ear.x - x) ** 2 + (ear.y - 0.04) ** 2 + (ear.z - z) ** 2 < 81) {
        sound.dripAt(x, z, variant)
      }
    })
  }
  return { centres, update }
}
