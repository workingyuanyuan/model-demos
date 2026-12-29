const HEIGHTS = [0.014, 0.058, 0.16, 0.33]
const REACH = 0.46
const RAY_COUNT = 32
const SHADOW_LUT = Uint8Array.from({ length: RAY_COUNT + 1 }, (_, n) =>
  Math.round(255 * (1 - n / RAY_COUNT)),
)

function sampleVisibility(
  shadow,
  field,
  active,
  size,
  pad,
  numChunks,
  wordsPerRow,
  minAz,
  maxAz,
  rayW,
  rayS,
  rayCounts,
) {
  const n4 = rayCounts[0],
    n3 = rayCounts[1],
    n2 = rayCounts[2],
    n1 = rayCounts[3]
  const w4 = rayW[0],
    s4 = rayS[0],
    w3 = rayW[1],
    s3 = rayS[1],
    w2 = rayW[2],
    s2 = rayS[2],
    w1 = rayW[3],
    s1 = rayS[3]

  for (let z = minAz; z <= maxAz; z++) {
    const activeRow = z * numChunks
    const shadowRow = z * size
    const baseRowWord = (z + pad) * wordsPerRow
    for (let c = 0; c < numChunks; c++) {
      if (!active[activeRow + c]) continue
      const base = baseRowWord + c
      let b0 = 0,
        b1 = 0,
        b2 = 0,
        b3 = 0,
        b4 = 0,
        b5 = 0

      for (let r = 0; r < n4; r += 4) {
        let w = base + w4[r],
          s = s4[r]
        let h = s ? (field[w] >>> s) | (field[w + 1] << (32 - s)) : field[w]
        w = base + w4[r + 1]
        s = s4[r + 1]
        h |= s ? (field[w] >>> s) | (field[w + 1] << (32 - s)) : field[w]
        w = base + w4[r + 2]
        s = s4[r + 2]
        h |= s ? (field[w] >>> s) | (field[w + 1] << (32 - s)) : field[w]
        w = base + w4[r + 3]
        s = s4[r + 3]
        h |= s ? (field[w] >>> s) | (field[w + 1] << (32 - s)) : field[w]
        if (h) {
          let carry = b0 & h
          b0 ^= h
          if (carry) {
            h = b1 & carry
            b1 ^= carry
            if (h) {
              carry = b2 & h
              b2 ^= h
              if (carry) {
                h = b3 & carry
                b3 ^= carry
                if (h) {
                  carry = b4 & h
                  b4 ^= h
                  b5 ^= carry
                }
              }
            }
          }
        }
      }
      for (let r = 0; r < n3; r += 3) {
        let w = base + w3[r],
          s = s3[r]
        let h = s ? (field[w] >>> s) | (field[w + 1] << (32 - s)) : field[w]
        w = base + w3[r + 1]
        s = s3[r + 1]
        h |= s ? (field[w] >>> s) | (field[w + 1] << (32 - s)) : field[w]
        w = base + w3[r + 2]
        s = s3[r + 2]
        h |= s ? (field[w] >>> s) | (field[w + 1] << (32 - s)) : field[w]
        if (h) {
          let carry = b0 & h
          b0 ^= h
          if (carry) {
            h = b1 & carry
            b1 ^= carry
            if (h) {
              carry = b2 & h
              b2 ^= h
              if (carry) {
                h = b3 & carry
                b3 ^= carry
                if (h) {
                  carry = b4 & h
                  b4 ^= h
                  b5 ^= carry
                }
              }
            }
          }
        }
      }
      for (let r = 0; r < n2; r += 2) {
        let w = base + w2[r],
          s = s2[r]
        let h = s ? (field[w] >>> s) | (field[w + 1] << (32 - s)) : field[w]
        w = base + w2[r + 1]
        s = s2[r + 1]
        h |= s ? (field[w] >>> s) | (field[w + 1] << (32 - s)) : field[w]
        if (h) {
          let carry = b0 & h
          b0 ^= h
          if (carry) {
            h = b1 & carry
            b1 ^= carry
            if (h) {
              carry = b2 & h
              b2 ^= h
              if (carry) {
                h = b3 & carry
                b3 ^= carry
                if (h) {
                  carry = b4 & h
                  b4 ^= h
                  b5 ^= carry
                }
              }
            }
          }
        }
      }
      for (let r = 0; r < n1; r++) {
        const w = base + w1[r],
          s = s1[r]
        let h = s ? (field[w] >>> s) | (field[w + 1] << (32 - s)) : field[w]
        if (h) {
          let carry = b0 & h
          b0 ^= h
          if (carry) {
            h = b1 & carry
            b1 ^= carry
            if (h) {
              carry = b2 & h
              b2 ^= h
              if (carry) {
                h = b3 & carry
                b3 ^= carry
                if (h) {
                  carry = b4 & h
                  b4 ^= h
                  b5 ^= carry
                }
              }
            }
          }
        }
      }

      if ((b0 | b1 | b2 | b3 | b4 | b5) === 0) continue
      const x0 = c << 5
      const limit = x0 + 32 <= size ? 32 : size - x0
      const dst = shadowRow + x0
      if (b5 === -1) {
        shadow.fill(0, dst, dst + limit)
        continue
      }
      for (let p = 0; p < limit; p++) {
        const n =
          ((b0 >>> p) & 1) |
          (((b1 >>> p) & 1) << 1) |
          (((b2 >>> p) & 1) << 2) |
          (((b3 >>> p) & 1) << 3) |
          (((b4 >>> p) & 1) << 4) |
          (((b5 >>> p) & 1) << 5)
        if (n) shadow[dst + p] = SHADOW_LUT[n]
      }
    }
  }
}

// Centimetre-scale visibility for floors, counters and back walls. The room's
// diffuse-light volume is much coarser. In particular it can't see the
// narrow shadow cast by an overhanging cabinet onto the threshold.
function visibility({ boxes, span }, size) {
  const shadow = new Uint8Array(size * size).fill(255)
  if (!boxes.length) return shadow

  const scale = size / span
  const pad = Math.ceil(REACH * scale) + 1
  const width = size + 2 * pad
  const numChunks = (size + 31) >>> 5
  // Extra trailing words keep unaligned 32-bit slice reads in-bounds for all sizes.
  const wordsPerRow = ((width + 63) >>> 5) + 1
  const layerWords = width * wordsPerRow

  // Golden-angle samples on a cosine-weighted hemisphere. A ray hitting
  // several height slices is blocked only once. Beyond the local radius
  // let the existing volume handle occlusion.
  const minDx = [Infinity, Infinity, Infinity, Infinity]
  const maxDx = [-Infinity, -Infinity, -Infinity, -Infinity]
  const minDz = [Infinity, Infinity, Infinity, Infinity]
  const maxDz = [-Infinity, -Infinity, -Infinity, -Infinity]

  const r4Row = new Int32Array(RAY_COUNT * 4)
  const r4Dx = new Int32Array(RAY_COUNT * 4)
  const r3Row = new Int32Array(RAY_COUNT * 3)
  const r3Dx = new Int32Array(RAY_COUNT * 3)
  const r2Row = new Int32Array(RAY_COUNT * 2)
  const r2Dx = new Int32Array(RAY_COUNT * 2)
  const r1Row = new Int32Array(RAY_COUNT)
  const r1Dx = new Int32Array(RAY_COUNT)
  let n4 = 0,
    n3 = 0,
    n2 = 0,
    n1 = 0

  for (let k = 0; k < RAY_COUNT; k++) {
    const v = (k + 0.5) / RAY_COUNT
    const slope = Math.sqrt(v / (1 - v))
    const a = k * 2.399963
    const sinA = Math.sin(a)
    const cosA = Math.cos(a)
    let ro0 = 0,
      ro1 = 0,
      ro2 = 0,
      ro3 = 0
    let dx0 = 0,
      dx1 = 0,
      dx2 = 0,
      dx3 = 0
    let activeLayers = 0
    for (let i = 0; i < 4; i++) {
      const t = slope * HEIGHTS[i]
      if (t <= REACH) {
        const dz = Math.round(sinA * t * scale)
        const dx = Math.round(cosA * t * scale)
        if (dx < minDx[i]) minDx[i] = dx
        if (dx > maxDx[i]) maxDx[i] = dx
        if (dz < minDz[i]) minDz[i] = dz
        if (dz > maxDz[i]) maxDz[i] = dz
        const ro = i * layerWords + dz * wordsPerRow
        if (i === 0) {
          ro0 = ro
          dx0 = dx
        } else if (i === 1) {
          ro1 = ro
          dx1 = dx
        } else if (i === 2) {
          ro2 = ro
          dx2 = dx
        } else {
          ro3 = ro
          dx3 = dx
        }
        activeLayers = i + 1
      }
    }
    if (activeLayers === 4) {
      r4Row[n4] = ro0
      r4Dx[n4++] = dx0
      r4Row[n4] = ro1
      r4Dx[n4++] = dx1
      r4Row[n4] = ro2
      r4Dx[n4++] = dx2
      r4Row[n4] = ro3
      r4Dx[n4++] = dx3
    } else if (activeLayers === 3) {
      r3Row[n3] = ro0
      r3Dx[n3++] = dx0
      r3Row[n3] = ro1
      r3Dx[n3++] = dx1
      r3Row[n3] = ro2
      r3Dx[n3++] = dx2
    } else if (activeLayers === 2) {
      r2Row[n2] = ro0
      r2Dx[n2++] = dx0
      r2Row[n2] = ro1
      r2Dx[n2++] = dx1
    } else if (activeLayers === 1) {
      r1Row[n1] = ro0
      r1Dx[n1++] = dx0
    }
  }

  // Bit-packed occupancy bitboards (1 bit per cell, 32 horizontal cells per Uint32)
  // across the 4 height slices, plus a coarse 32x1 chunk activity mask.
  const field = new Uint32Array(layerWords * 4)
  const active = new Uint8Array(size * numChunks)
  const half = size / 2
  let minAz = size
  let maxAz = -1

  for (let bi = 0; bi < boxes.length; bi++) {
    const { min, max } = boxes[bi]
    let mask = 0
    let dMinX = Infinity,
      dMaxX = -Infinity,
      dMinZ = Infinity,
      dMaxZ = -Infinity
    for (let i = 0; i < 4; i++) {
      const h = HEIGHTS[i]
      if (min.y <= h && max.y > h && minDx[i] <= maxDx[i]) {
        mask |= 1 << i
        if (minDx[i] < dMinX) dMinX = minDx[i]
        if (maxDx[i] > dMaxX) dMaxX = maxDx[i]
        if (minDz[i] < dMinZ) dMinZ = minDz[i]
        if (maxDz[i] > dMaxZ) dMaxZ = maxDz[i]
      }
    }
    if (!mask) continue
    let l = pad + Math.round(min.x * scale + half)
    let r = pad + Math.round(max.x * scale + half)
    let b = pad + Math.round(min.z * scale + half)
    let f = pad + Math.round(max.z * scale + half)
    if (l < 0) l = 0
    else if (l > width) l = width
    if (r < 0) r = 0
    else if (r > width) r = width
    if (b < 0) b = 0
    else if (b > width) b = width
    if (f < 0) f = 0
    else if (f > width) f = width
    if (r <= l || f <= b) continue

    const wl = l >>> 5
    const wr = (r - 1) >>> 5
    const startMask = (-1 << (l & 31)) >>> 0
    const endMask = -1 >>> (31 - ((r - 1) & 31))

    for (let i = 0; i < 4; i++) {
      if (!(mask & (1 << i))) continue
      const layerBase = i * layerWords
      if (wl === wr) {
        const wordMask = (startMask & endMask) >>> 0
        for (let z = b; z < f; z++) field[layerBase + z * wordsPerRow + wl] |= wordMask
      } else {
        for (let z = b; z < f; z++) {
          const row = layerBase + z * wordsPerRow
          field[row + wl] |= startMask
          for (let w = wl + 1; w < wr; w++) field[row + w] = 0xffffffff
          field[row + wr] |= endMask
        }
      }
    }

    const ax0 = Math.max(0, l - pad - dMaxX)
    const ax1 = Math.min(size, r - pad - dMinX)
    const az0 = Math.max(0, b - pad - dMaxZ)
    const az1 = Math.min(size, f - pad - dMinZ)
    if (ax0 < ax1 && az0 < az1) {
      if (az0 < minAz) minAz = az0
      if (az1 - 1 > maxAz) maxAz = az1 - 1
      const c0 = ax0 >>> 5
      const c1 = ((ax1 - 1) >>> 5) + 1
      for (let z = az0; z < az1; z++) active.fill(1, z * numChunks + c0, z * numChunks + c1)
    }
  }

  if (maxAz < minAz) return shadow

  const packRays = (rows, dxs, len) => {
    const ws = new Int32Array(len)
    const ss = new Int32Array(len)
    for (let r = 0; r < len; r++) {
      const p = pad + dxs[r]
      ws[r] = rows[r] + (p >>> 5)
      ss[r] = p & 31
    }
    return [ws, ss]
  }
  const [w4, s4] = packRays(r4Row, r4Dx, n4)
  const [w3, s3] = packRays(r3Row, r3Dx, n3)
  const [w2, s2] = packRays(r2Row, r2Dx, n2)
  const [w1, s1] = packRays(r1Row, r1Dx, n1)

  sampleVisibility(
    shadow,
    field,
    active,
    size,
    pad,
    numChunks,
    wordsPerRow,
    minAz,
    maxAz,
    [w4, w3, w2, w1],
    [s4, s3, s2, s1],
    [n4, n3, n2, n1],
  )
  return shadow
}

export function contactTile(tile, size) {
  const mask = visibility(tile, size)
  const inner = size - 2
  const pixels = new Uint8Array(inner * inner)
  for (let v = 1; v < size - 1; v++) {
    const row = v * size
    const dst = (v - 1) * inner
    for (let u = 1; u < size - 1; u++) {
      const j = row + u
      pixels[dst + u - 1] =
        (4 * mask[j] + mask[j + 1] + mask[j - 1] + mask[j + size] + mask[j - size] + 4) >> 3
    }
  }
  return pixels
}

// One-channel irradiance multiplier, shared by all the static receivers.
// Filter once in surface space. Keep a bright gutter for the other faces.
export function contactAtlas({ tiles, size, width }) {
  const data = new Uint8Array(width * width).fill(255)
  const inner = size - 2
  for (const tile of tiles) {
    const { left, top } = tile
    const pixels = contactTile(tile, size)
    for (let v = 0; v < inner; v++) {
      data.set(pixels.subarray(v * inner, (v + 1) * inner), (top + v + 1) * width + left + 1)
    }
  }
  return { pixels: data, width }
}
