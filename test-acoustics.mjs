import assert from 'node:assert/strict'
import { firstReturns, roomField, viaDoor } from './src/acoustics.js'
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
