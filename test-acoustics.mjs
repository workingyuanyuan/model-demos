import assert from 'node:assert/strict'
import * as T from 'three'
import { dripLine, eaves, dropAt } from './src/eaves.js'
import { firstReturns, passingSource, roomField, viaDoor, SOUND_SPEED } from './src/acoustics.js'
import { lots, darkrooms } from './src/layout.js'

for (const room of [...lots, ...darkrooms, ['ninth', 4, -3.65]]) {
  const [, x, z, width] = room
  const south = typeof width === 'number'
  const nx = south ? 0 : Math.sign(x)
  const nz = south ? -1 : 0
  const field = roomField(room, x + nx * 2, 1.56, z + nz * 2, 1)
  const clear = viaDoor(field, x - nx * 6, 1, z - nz * 6)
  const blocked = viaDoor(field, x - nx * 6 - nz * 15, 1, z - nz * 6 + nx * 15)
  assert.ok(clear.gain > blocked.gain * 3)
  assert.ok(clear.cutoff > blocked.cutoff * 10)
  assert.ok(Math.abs(Math.hypot(blocked.x - x, blocked.z - z) - field.opening) < 1e-6)
  const returns = firstReturns(field, 0)
  assert.equal(returns[3].gain, 0) // no solid wall at the centre of the opening
  const reversed = firstReturns(field, Math.PI)
  returns.forEach(({ gain, pan, delay }, i) => {
    assert.ok(gain >= 0 && gain < 1 && Math.abs(pan) <= 1 && delay > 0 && delay < 0.1)
    assert.ok(Math.abs(pan + reversed[i].pan) < 1e-6)
    assert.equal(delay, reversed[i].delay)
  })
}
console.log('Door attenuation, direction and reflection timing passed.')

for (const speed of [8.9, -10.41]) {
  for (const side of [-1, 1]) {
    const dx = side * 12
    const { d, offset, pitch } = passingSource(dx, 1, 6, speed)
    assert.ok(Math.abs((dx - offset) / speed - d / SOUND_SPEED) < 1e-9)
    assert.ok(Math.abs(Math.hypot(offset, 1, 6) - d) < 1e-9)
    assert.equal(pitch > 1, dx * speed < 0)
    assert.ok(Math.abs(pitch - 1) < 0.035)
  }
}
console.log('Propagation delay and Doppler direction passed for both traffic lanes.')

// A droplet should strike when it reaches the pavement. Count over five
// drainage cycles, including exact alignments with frame boundaries.
for (const [i, { x, y, z, fall }] of eaves.entries()) {
  assert.ok(Math.abs(y - 4.905 * fall * fall - 0.04) < 1e-6)
  for (const fps of [24, 25, 30, 40, 50, 60, 90, 120, 144]) {
    const scene = new T.Scene()
    const camera = { position: new T.Vector3(x, 1.56, z) }
    let count = 0
    const line = dripLine(scene, {
      dripAt(u, v, variant) {
        assert.deepEqual([u, v], [x, z])
        assert.ok(variant >= 0 && variant < 5)
        count++
      },
    })
    const dt = 1 / fps
    for (let n = 0; n <= 20.34 * 5 * fps; n++) {
      const time = n / fps
      line.update(time, dt, camera)
      if (n % 30 === 0) line.update(time, 0, camera)
      if (scene.children[i].visible) {
        const p = scene.children[i].position
        assert.ok(p.y > 0.04 && p.y <= y)
        assert.equal(p.y, dropAt(i, time).y)
      }
    }
    assert.equal(count, 45, 'Rain pulse count at ' + fps + ' Hz')
  }
}
console.log('Synchronous rain contacts passed at all nine refresh rates.')
