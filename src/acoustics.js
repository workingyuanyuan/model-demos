import { flooring } from './layout.js'

export const SOUND_SPEED = 343
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))

// With the listener at the origin, the source was at dx - v*d/c
// when the sound travelled distance d. Solve for that positive distance
// before evaluating radial velocity. The two lanes have opposite signs.
export function passingSource(dx, dy, dz, velocity) {
  const v = velocity / SOUND_SPEED
  const q = 1 - v * v
  const d = (Math.sqrt(dx * dx + q * (dy * dy + dz * dz)) - v * dx) / q
  const offset = dx - v * d
  return { d, offset, pitch: 1 / (1 + (v * offset) / Math.max(d, 0.01)) }
}

// Coordinates are relative to the door centre. "in" points into the shop,
// "across" runs parallel to the window. Old lots carry sign text in slot 3.
export function roomField(room, x, y, z, inside) {
  if (!room || !inside) return null
  const [id, frontX, frontZ, w, d] = room
  const south = typeof w === 'number'
  const nx = south ? 0 : Math.sign(frontX)
  const nz = south ? -1 : 0
  const width = south ? w : id === 'ninth' ? 5.52 : id === 'cafe' ? 8 : 7.5
  const depth = south ? d : 7
  const hard = flooring(id) === 'tile'
  return {
    id,
    frontX,
    frontZ,
    nx,
    nz,
    width,
    depth,
    inside,
    y,
    opening: south ? 0.85 : id === 'ninth' ? 0.83 : 0.93,
    height: id === 'cafe' ? 3.5 : south && id !== 'photo' ? 2.98 : 3.2,
    inward: Math.max(0, (x - frontX) * nx + (z - frontZ) * nz),
    across: (x - frontX) * -nz + (z - frontZ) * nx,
    // Effective high-frequency reflectivity, including shelves and stock.
    reflectivity: hard ? 0.83 : id === 'books' || id === 'records' ? 0.46 : 0.62,
  }
}

// Intersect the source-to-ear segment with the front wall. A grazing path
// bends toward the nearest jamb and loses treble. Transition over a narrow
// band so a moving bus doesn't switch the filter abruptly at a door edge.
export function viaDoor(field, x, y, z) {
  if (!field) return { x, y, z, gain: 1, cutoff: 16000 }
  const { frontX, frontZ, nx, nz, inward, across, inside, opening } = field
  const dx = x - frontX,
    dz = z - frontZ
  const outside = -(dx * nx + dz * nz)
  const t = inward / Math.max(0.001, inward + Math.max(outside, 0))
  const cross = across + t * (-nz * dx + nx * dz - across)
  const high = field.y + t * (y - field.y)
  const miss = Math.max(Math.abs(cross) - opening, high - 2.32, -outside - 0.25)
  const blocked = inside * clamp(0.5 + miss / 0.5, 0, 1)
  const edge = clamp(cross, -opening, opening)
  return {
    x: x + blocked * (frontX - edge * nz - x),
    y: y + blocked * (clamp(high, 0.2, 2.32) - y),
    z: z + blocked * (frontZ + edge * nx - z),
    gain: (1 - 0.69 * blocked) / (1 + 0.12 * inward * inside),
    cutoff: 16000 * Math.pow(0.067, blocked),
  }
}

// Shared first-order image paths for nearby sounds. Approximate the source
// at the listener's feet. Subtract the direct path to get the excess delay.
// Subsequent scattered returns are handled by the single diffuse convolver.
export function firstReturns(field, yaw) {
  const { nx, nz, inward, across, width, depth, height, y, opening, reflectivity } = field
  const forward = nx * Math.cos(yaw) - nz * Math.sin(yaw)
  const side = -nz * Math.cos(yaw) - nx * Math.sin(yaw)
  function wall(distance, pan, weight = 1, ceiling = false) {
    const extra = ceiling ? 2 * distance : Math.hypot(2 * distance, y) - y
    return {
      delay: Math.max(0.0005, extra / SOUND_SPEED),
      pan: clamp(0.83 * pan, -1, 1),
      gain: (weight * 0.31 * reflectivity) / (1 + 0.29 * extra),
    }
  }
  return [
    wall(width / 2 - across, side),
    wall(width / 2 + across, -side),
    wall(depth - inward, forward),
    wall(inward, -forward, clamp((Math.abs(across) - opening) / 0.32, 0, 1)),
    wall(height - y, 0, 0.68, true),
  ]
}
