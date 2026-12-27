// Centimetre-scale visibility for floors, counters and back walls. The room's
// diffuse-light volume is much coarser. In particular it can't see the
// narrow shadow cast by an overhanging cabinet onto the threshold.
function visibility({ boxes, span }, size) {
  const scale = size / span
  const heights = [0.014, 0.058, 0.16, 0.33]
  const reach = 0.46
  const pad = Math.ceil(reach * scale) + 1
  const width = size + 2 * pad
  const layer = width * width
  const field = new Uint8Array(layer * 5)
  const cell = (a) => Math.min(width, Math.max(0, pad + Math.round(a * scale + size / 2)))
  for (const { min, max } of boxes) {
    const l = cell(min.x),
      r = cell(max.x)
    const b = cell(min.z),
      f = cell(max.z)
    if (r <= l || f <= b) continue
    for (const [i, h] of heights.entries()) {
      if (min.y > h || max.y <= h) continue
      const base = (i + 1) * layer
      for (let z = b; z < f; z++) field.fill(1, base + z * width + l, base + z * width + r)
    }
  }
  // Golden-angle samples on a cosine-weighted hemisphere. A ray hitting
  // several height slices is blocked only once. Beyond the local radius
  // let the existing volume handle occlusion. Layer zero is always empty.
  const count = 32
  const rays = new Int32Array(count * 4)
  for (let k = 0; k < count; k++) {
    const v = (k + 0.5) / count,
      slope = Math.sqrt(v / (1 - v)),
      a = k * 2.399963
    for (const [i, h] of heights.entries()) {
      const t = slope * h
      if (t <= reach)
        rays[k * 4 + i] =
          (i + 1) * layer + Math.round(Math.sin(a) * t * scale) * width + Math.round(Math.cos(a) * t * scale)
    }
  }
  const shadow = new Uint8Array(size * size)
  for (let z = 0; z < size; z++) {
    let j = (z + pad) * width + pad
    for (let x = 0; x < size; x++, j++) {
      let n = 0
      for (let r = 0; r < rays.length; r += 4)
        n += field[j + rays[r]] | field[j + rays[r + 1]] | field[j + rays[r + 2]] | field[j + rays[r + 3]]
      shadow[z * size + x] = Math.round(255 * (1 - n / count))
    }
  }
  return shadow
}

// One-channel irradiance multiplier, shared by all the static receivers.
// Filter once in surface space. Keep a bright gutter for the other faces.
export function contactAtlas({ tiles, size, width }) {
  const data = new Uint8Array(width * width).fill(255)
  for (const tile of tiles) {
    const { left, top } = tile
    const mask = visibility(tile, size)
    for (let v = 1; v < size - 1; v++) {
      for (let u = 1; u < size - 1; u++) {
        const j = v * size + u
        data[(top + v) * width + left + u] = Math.round(
          (4 * mask[j] + mask[j + 1] + mask[j - 1] + mask[j + size] + mask[j - size]) / 8,
        )
      }
    }
  }
  return { pixels: data, width }
}
