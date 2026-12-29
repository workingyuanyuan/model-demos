import assert from 'node:assert/strict'
import { contactAtlas } from './src/visibility-map.js'

// A wall covers the right half of a 2 m patch. Its contact shadow should
// approach half the hemisphere at the boundary. The section underneath
// the wall is fully occluded, the distant floor sees the whole hemisphere.
for (const size of [192, 384]) {
  const width = size * 2
  const box = (x, y, z, w, h, d) => ({
    min: { x, y, z },
    max: { x: x + w, y: y + h, z: z + d },
  })
  const wall = box(0, 0, -1, 1, 1, 2)
  const tiles = [[wall], [wall, wall], [box(0, 0, -1, 1, 0.018, 2)], [box(-1, 0.55, -1, 2, 1, 2)]].map(
    (boxes, i) => ({ left: (i % 2) * size, top: Math.floor(i / 2) * size, span: 2, boxes }),
  )
  const { pixels } = contactAtlas({ tiles, size, width })
  const sample = (i, x) => {
    const { top, left } = tiles[i]
    return pixels[(top + size / 2) * width + left + Math.floor(size * (0.5 + x * 0.5))]
  }
  for (let y = 0; y < size; y++)
    assert.deepEqual(
      pixels.subarray(y * width, y * width + size),
      pixels.subarray(y * width + size, (y + 1) * width),
    )
  assert.equal(sample(0, -0.6), 255)
  assert.ok(sample(0, -0.25) > sample(0, -0.05))
  assert.ok(sample(0, -0.01) > 100 && sample(0, -0.01) < 180)
  assert.equal(sample(0, 0.6), 0)
  assert.ok(sample(2, -0.04) > sample(0, -0.04))
  assert.equal(sample(3, 0), 255)
}
console.log('Contact shadow falloff, step height, duplicate surfaces and atlas isolation passed.')
