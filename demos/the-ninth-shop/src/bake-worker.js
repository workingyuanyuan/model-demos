import { contactTile } from './visibility-map.js'

const SUN_RGB = [12, 5.3, 1.7]
const GROUND_ALBEDO = 0.095
const CAN_SHARE = typeof SharedArrayBuffer !== 'undefined' && self.crossOriginIsolated

function allocBuffer(byteLength) {
  return CAN_SHARE ? new SharedArrayBuffer(byteLength) : new ArrayBuffer(byteLength)
}

function makeRay(x, y, z) {
  const length = Math.hypot(x, y, z)
  x /= length
  y /= length
  z /= length
  return {
    x,
    y,
    z,
    stepX: Math.sign(x),
    stepY: Math.sign(y),
    stepZ: Math.sign(z),
    deltaX: 1 / Math.abs(x),
    deltaY: 1 / Math.abs(y),
    deltaZ: 1 / Math.abs(z),
  }
}

const SUN = makeRay(-0.065, 0.15, -1)

const directionCache = new Map()
function getDirections(sampleCount) {
  let cached = directionCache.get(sampleCount)
  if (cached) return cached
  const dirX = new Float64Array(sampleCount)
  const dirY = new Float64Array(sampleCount)
  const dirZ = new Float64Array(sampleCount)
  const stepX = new Int8Array(sampleCount)
  const stepY = new Int8Array(sampleCount)
  const stepZ = new Int8Array(sampleCount)
  const deltaX = new Float64Array(sampleCount)
  const deltaY = new Float64Array(sampleCount)
  const deltaZ = new Float64Array(sampleCount)
  const skyY = new Float64Array(sampleCount)
  let skyTotal = 0
  for (let i = 0; i < sampleCount; i++) {
    const y = (i + 0.5) * (2 / sampleCount) - 1
    const radius = Math.sqrt(1 - y * y)
    const angle = i * Math.PI * (3 - Math.sqrt(5))
    const r = makeRay(radius * Math.cos(angle), y, radius * Math.sin(angle))
    dirX[i] = r.x
    dirY[i] = r.y
    dirZ[i] = r.z
    stepX[i] = r.stepX
    stepY[i] = r.stepY
    stepZ[i] = r.stepZ
    deltaX[i] = r.deltaX
    deltaY[i] = r.deltaY
    deltaZ[i] = r.deltaZ
    const sy = r.y > 0 ? r.y : 0
    skyY[i] = sy
    skyTotal += sy
  }
  cached = { dirX, dirY, dirZ, stepX, stepY, stepZ, deltaX, deltaY, deltaZ, skyY, skyTotal }
  directionCache.set(sampleCount, cached)
  return cached
}

// Exact 2-level DDA over a 4x4x4 coarse occupancy grid and the 1x1x1 fine voxel grid.
// Steps 4x4x4 empty air blocks in a single iteration and drops into fine 1x1x1 DDA
// only while traversing occupied coarse blocks.
function trace2Level(
  grid,
  coarse,
  WIDTH,
  HEIGHT,
  DEPTH,
  SLICE,
  cW,
  cH,
  cD,
  cSlice,
  maxCY,
  groundBase,
  x,
  y,
  z,
  ix0,
  iy0,
  iz0,
  dx,
  dy,
  dz,
  stepX,
  stepY,
  stepZ,
  deltaX,
  deltaY,
  deltaZ,
) {
  let cx = ix0 >> 2
  let cy = iy0 >> 2
  let cz = iz0 >> 2
  if (stepY > 0 && cy > maxCY) return -1

  let cIdx = cx + cy * cW + cz * cSlice
  const cStepY = stepY * cW
  const cStepZ = stepZ * cSlice
  const stepYWidth = stepY * WIDTH
  const stepZSlice = stepZ * SLICE

  const cDeltaX = deltaX * 4
  const cDeltaY = deltaY * 4
  const cDeltaZ = deltaZ * 4

  let cNextX = stepX > 0 ? deltaX * (((cx + 1) << 2) - x) : stepX < 0 ? deltaX * (x - (cx << 2)) : Infinity
  let cNextY = stepY > 0 ? deltaY * (((cy + 1) << 2) - y) : stepY < 0 ? deltaY * (y - (cy << 2)) : Infinity
  let cNextZ = stepZ > 0 ? deltaZ * (((cz + 1) << 2) - z) : stepZ < 0 ? deltaZ * (z - (cz << 2)) : Infinity

  let tEnter = 0
  let enterAxis = -1

  for (;;) {
    if (!coarse[cIdx]) {
      if (cNextX < cNextY && cNextX < cNextZ) {
        tEnter = cNextX
        cx += stepX
        if (cx < 0 || cx >= cW) return -1
        cIdx += stepX
        cNextX += cDeltaX
        enterAxis = 0
      } else if (cNextY < cNextZ) {
        tEnter = cNextY
        cy += stepY
        if (cy < 0) {
          let gx = Math.floor(x + tEnter * dx)
          const bx0 = cx << 2
          if (gx < bx0) gx = bx0
          else if (gx > bx0 + 3) gx = bx0 + 3
          let gz = Math.floor(z + tEnter * dz)
          const bz0 = cz << 2
          if (gz < bz0) gz = bz0
          else if (gz > bz0 + 3) gz = bz0 + 3
          return groundBase + gx + gz * WIDTH
        }
        if (cy >= cH || (stepY > 0 && cy > maxCY)) return -1
        cIdx += cStepY
        cNextY += cDeltaY
        enterAxis = 1
      } else {
        tEnter = cNextZ
        cz += stepZ
        if (cz < 0 || cz >= cD) return -1
        cIdx += cStepZ
        cNextZ += cDeltaZ
        enterAxis = 2
      }
      continue
    }

    // Entered an occupied 4x4x4 coarse block: initialize fine DDA state.
    let ix, iy, iz
    if (enterAxis < 0) {
      ix = ix0
      iy = iy0
      iz = iz0
    } else {
      const bx0 = cx << 2
      const by0 = cy << 2
      const bz0 = cz << 2
      if (enterAxis === 0) {
        ix = stepX > 0 ? bx0 : bx0 + 3
        iy = Math.floor(y + tEnter * dy)
        if (iy < by0) iy = by0
        else if (iy > by0 + 3) iy = by0 + 3
        iz = Math.floor(z + tEnter * dz)
        if (iz < bz0) iz = bz0
        else if (iz > bz0 + 3) iz = bz0 + 3
      } else if (enterAxis === 1) {
        ix = Math.floor(x + tEnter * dx)
        if (ix < bx0) ix = bx0
        else if (ix > bx0 + 3) ix = bx0 + 3
        iy = stepY > 0 ? by0 : by0 + 3
        iz = Math.floor(z + tEnter * dz)
        if (iz < bz0) iz = bz0
        else if (iz > bz0 + 3) iz = bz0 + 3
      } else {
        ix = Math.floor(x + tEnter * dx)
        if (ix < bx0) ix = bx0
        else if (ix > bx0 + 3) ix = bx0 + 3
        iy = Math.floor(y + tEnter * dy)
        if (iy < by0) iy = by0
        else if (iy > by0 + 3) iy = by0 + 3
        iz = stepZ > 0 ? bz0 : bz0 + 3
      }
    }

    let fNextX = stepX > 0 ? deltaX * (ix + 1 - x) : stepX < 0 ? deltaX * (x - ix) : Infinity
    let fNextY = stepY > 0 ? deltaY * (iy + 1 - y) : stepY < 0 ? deltaY * (y - iy) : Infinity
    let fNextZ = stepZ > 0 ? deltaZ * (iz + 1 - z) : stepZ < 0 ? deltaZ * (z - iz) : Infinity
    let index = ix + iy * WIDTH + iz * SLICE

    // Stay in fine DDA across consecutive occupied coarse blocks without re-initializing.
    for (;;) {
      const cell = grid[index]
      if (cell) return cell
      if (fNextX < fNextY && fNextX < fNextZ) {
        ix += stepX
        if (ix < 0 || ix >= WIDTH) return -1
        index += stepX
        const ncx = ix >> 2
        if (ncx !== cx) {
          cx = ncx
          cIdx += stepX
          cNextX += cDeltaX
          if (!coarse[cIdx]) {
            tEnter = fNextX
            enterAxis = 0
            break
          }
        }
        fNextX += deltaX
      } else if (fNextY < fNextZ) {
        iy += stepY
        if (iy < 0) return groundBase + ix + iz * WIDTH
        if (iy >= HEIGHT) return -1
        index += stepYWidth
        const ncy = iy >> 2
        if (ncy !== cy) {
          cy = ncy
          if (stepY > 0 && cy > maxCY) return -1
          cIdx += cStepY
          cNextY += cDeltaY
          if (!coarse[cIdx]) {
            tEnter = fNextY
            enterAxis = 1
            break
          }
        }
        fNextY += deltaY
      } else {
        iz += stepZ
        if (iz < 0 || iz >= DEPTH) return -1
        index += stepZSlice
        const ncz = iz >> 2
        if (ncz !== cz) {
          cz = ncz
          cIdx += cStepZ
          cNextZ += cDeltaZ
          if (!coarse[cIdx]) {
            tEnter = fNextZ
            enterAxis = 2
            break
          }
        }
        fNextZ += deltaZ
      }
    }
  }
}

function voxelize(spec, meshes, grid) {
  const [MIN_X, MIN_Z, WIDTH, HEIGHT, DEPTH, VOXELS_PER_METER] = spec
  const SLICE = WIDTH * HEIGHT
  const MAX_X_W = MIN_X + WIDTH / VOXELS_PER_METER
  const MAX_Y_W = HEIGHT / VOXELS_PER_METER
  const MAX_Z_W = MIN_Z + DEPTH / VOXELS_PER_METER
  const MIN_EXTENT_W = 1.2 / VOXELS_PER_METER - 1e-4
  const EPS = 1e-4

  const strides0 = 1
  const strides1 = WIDTH
  const strides2 = SLICE
  const sizes0 = WIDTH
  const sizes1 = HEIGHT
  const sizes2 = DEPTH

  let surfCap = 4096
  let surfCount = 1 // slot 0 is empty
  let surfaceNormals = new Float64Array(surfCap * 3)
  let surfaceColors = new Int32Array(surfCap)

  let transformed = new Float32Array(1024)

  for (let mi = 0; mi < meshes.length; mi++) {
    const { source, transforms, bounds, parts } = meshes[mi]
    const { positions, indices } = source
    const posLen = positions.length
    if (posLen > transformed.length) {
      transformed = new Float32Array(posLen)
    }

    const instCount = transforms.length >> 4
    for (let inst = 0; inst < instCount; inst++) {
      if (bounds) {
        const b = inst * 6
        const wx0 = bounds[b]
        const wy0 = bounds[b + 1]
        const wz0 = bounds[b + 2]
        const wx1 = bounds[b + 3]
        const wy1 = bounds[b + 4]
        const wz1 = bounds[b + 5]
        if (
          wx1 <= MIN_X - EPS ||
          wy1 <= -EPS ||
          wz1 <= MIN_Z - EPS ||
          wx0 >= MAX_X_W + EPS ||
          wy0 >= MAX_Y_W + EPS ||
          wz0 >= MAX_Z_W + EPS
        )
          continue
        const ex = wx1 - wx0
        const ey = wy1 - wy0
        const ez = wz1 - wz0
        if ((ex > ey ? (ex > ez ? ex : ez) : ey > ez ? ey : ez) < MIN_EXTENT_W) continue
      }

      const matrix = inst << 4
      const m0 = transforms[matrix],
        m1 = transforms[matrix + 1],
        m2 = transforms[matrix + 2]
      const m4 = transforms[matrix + 4],
        m5 = transforms[matrix + 5],
        m6 = transforms[matrix + 6]
      const m8 = transforms[matrix + 8],
        m9 = transforms[matrix + 9],
        m10 = transforms[matrix + 10]
      const m12 = transforms[matrix + 12],
        m13 = transforms[matrix + 13],
        m14 = transforms[matrix + 14]

      let minX = Infinity,
        minY = Infinity,
        minZ = Infinity
      let maxX = -Infinity,
        maxY = -Infinity,
        maxZ = -Infinity
      for (let i = 0; i < posLen; i += 3) {
        const x = positions[i]
        const y = positions[i + 1]
        const z = positions[i + 2]
        const gx = (m0 * x + m4 * y + m8 * z + m12 - MIN_X) * VOXELS_PER_METER
        const gy = (m1 * x + m5 * y + m9 * z + m13) * VOXELS_PER_METER
        const gz = (m2 * x + m6 * y + m10 * z + m14 - MIN_Z) * VOXELS_PER_METER
        transformed[i] = gx
        transformed[i + 1] = gy
        transformed[i + 2] = gz
        if (gx < minX) minX = gx
        if (gy < minY) minY = gy
        if (gz < minZ) minZ = gz
        if (gx > maxX) maxX = gx
        if (gy > maxY) maxY = gy
        if (gz > maxZ) maxZ = gz
      }
      if (maxX <= 0 || maxY <= 0 || maxZ <= 0 || minX >= WIDTH || minY >= HEIGHT || minZ >= DEPTH) continue
      if (Math.max(maxX - minX, maxY - minY, maxZ - minZ) < 1.2) continue

      const flip =
        m0 * (m5 * m10 - m6 * m9) + m1 * (m6 * m8 - m4 * m10) + m2 * (m4 * m9 - m5 * m8) < 0 ? -1 : 1

      for (let pi = 0; pi < parts.length; pi++) {
        const { start, end, color } = parts[pi]
        const colorOffset = color * 6
        for (let i = start; i + 2 < end; i += 3) {
          const a = (indices ? indices[i] : i) * 3
          const b = (indices ? indices[i + 1] : i + 1) * 3
          const c = (indices ? indices[i + 2] : i + 2) * 3
          const axv = transformed[a],
            ayv = transformed[a + 1],
            azv = transformed[a + 2]
          const bxv = transformed[b],
            byv = transformed[b + 1],
            bzv = transformed[b + 2]
          const cxv = transformed[c],
            cyv = transformed[c + 1],
            czv = transformed[c + 2]
          const abx = bxv - axv
          const aby = byv - ayv
          const abz = bzv - azv
          const acx = cxv - axv
          const acy = cyv - ayv
          const acz = czv - azv
          const nx = aby * acz - abz * acy
          const ny = abz * acx - abx * acz
          const nz = abx * acy - aby * acx
          const area = Math.hypot(nx, ny, nz)
          if (area < 1e-5) continue

          // Project onto the dominant plane, expanding each edge by half a voxel.
          const ax = Math.abs(nx)
          const ay = Math.abs(ny)
          const az = Math.abs(nz)
          let au, av, aw, bu, bv, cu, cv, nw, nu, nv, sizeU, sizeV, sizeW, strideU, strideV, strideW
          if (ax > ay && ax > az) {
            // w = 0, u = 1, v = 2
            aw = axv
            au = ayv
            av = azv
            bu = byv
            bv = bzv
            cu = cyv
            cv = czv
            nw = nx
            nu = ny
            nv = nz
            sizeW = sizes0
            sizeU = sizes1
            sizeV = sizes2
            strideW = strides0
            strideU = strides1
            strideV = strides2
          } else if (ay > az) {
            // w = 1, u = 2, v = 0
            aw = ayv
            au = azv
            av = axv
            bu = bzv
            bv = bxv
            cu = czv
            cv = cxv
            nw = ny
            nu = nz
            nv = nx
            sizeW = sizes1
            sizeU = sizes2
            sizeV = sizes0
            strideW = strides1
            strideU = strides2
            strideV = strides0
          } else {
            // w = 2, u = 0, v = 1
            aw = azv
            au = axv
            av = ayv
            bu = bxv
            bv = byv
            cu = cxv
            cv = cyv
            nw = nz
            nu = nx
            nv = ny
            sizeW = sizes2
            sizeU = sizes0
            sizeV = sizes1
            strideW = strides2
            strideU = strides0
            strideV = strides1
          }

          let minU = Math.floor(Math.min(au, bu, cu))
          let maxU = Math.floor(Math.max(au, bu, cu))
          let minV = Math.floor(Math.min(av, bv, cv))
          let maxV = Math.floor(Math.max(av, bv, cv))
          if (minU < 0) minU = 0
          if (maxU >= sizeU) maxU = sizeU - 1
          if (minV < 0) minV = 0
          if (maxV >= sizeV) maxV = sizeV - 1
          if (minU > maxU || minV > maxV) continue

          const sign = Math.sign(nw)
          const slopeU = -nu / nw
          const slopeV = -nv / nw
          const planeExtent = (Math.abs(slopeU) + Math.abs(slopeV)) * 0.5
          const edgeABU = (bu - au) * sign
          const edgeABV = (bv - av) * sign
          const edgeBCU = (cu - bu) * sign
          const edgeBCV = (cv - bv) * sign
          const edgeCAU = (au - cu) * sign
          const edgeCAV = (av - cv) * sign
          const marginAB = 0.5 * (Math.abs(edgeABU) + Math.abs(edgeABV))
          const marginBC = 0.5 * (Math.abs(edgeBCU) + Math.abs(edgeBCV))
          const marginCA = 0.5 * (Math.abs(edgeCAU) + Math.abs(edgeCAV))

          let surfaceId = 0
          for (let j = minV; j <= maxV; j++) {
            const centerV = j + 0.5
            const dvA = centerV - av
            const dvB = centerV - bv
            const dvC = centerV - cv
            const abV = edgeABU * dvA
            const bcV = edgeBCU * dvB
            const caV = edgeCAU * dvC
            const slopeVTerm = slopeV * dvA
            const jStride = j * strideV
            for (let k = minU; k <= maxU; k++) {
              const centerU = k + 0.5
              if (abV - edgeABV * (centerU - au) < -marginAB) continue
              if (bcV - edgeBCV * (centerU - bu) < -marginBC) continue
              if (caV - edgeCAV * (centerU - cu) < -marginCA) continue
              const centerW = aw + slopeU * (centerU - au) + slopeVTerm
              let minW = Math.floor(centerW - planeExtent)
              let maxW = Math.floor(centerW + planeExtent)
              if (minW < 0) minW = 0
              if (maxW >= sizeW) maxW = sizeW - 1
              if (minW > maxW) continue

              if (!surfaceId) {
                if (surfCount >= surfCap) {
                  surfCap <<= 1
                  const nextNormals = new Float64Array(surfCap * 3)
                  nextNormals.set(surfaceNormals)
                  surfaceNormals = nextNormals
                  const nextColors = new Int32Array(surfCap)
                  nextColors.set(surfaceColors)
                  surfaceColors = nextColors
                }
                surfaceId = surfCount++
                const sOff = surfaceId * 3
                surfaceNormals[sOff] = (nx * flip) / area
                surfaceNormals[sOff + 1] = (ny * flip) / area
                surfaceNormals[sOff + 2] = (nz * flip) / area
                surfaceColors[surfaceId] = colorOffset
              }

              const column = k * strideU + jStride
              for (let layer = minW; layer <= maxW; layer++) {
                grid[column + layer * strideW] = surfaceId
              }
            }
          }
        }
      }
    }
  }

  return {
    surfaceNormals: surfaceNormals.subarray(0, surfCount * 3),
    surfaceColors: surfaceColors.subarray(0, surfCount),
    surfCount,
  }
}

function prepareVolume(spec, meshes, colors) {
  const [, , WIDTH, HEIGHT, DEPTH] = spec
  const SLICE = WIDTH * HEIGHT
  const VOLUME = SLICE * DEPTH
  const GROUND_SIZE = WIDTH * DEPTH
  const cW = (WIDTH + 3) >> 2
  const cH = (HEIGHT + 3) >> 2
  const cD = (DEPTH + 3) >> 2
  const cSlice = cW * cH

  const rawGrid = new Uint32Array(VOLUME)
  const { surfaceNormals, surfaceColors, surfCount } = voxelize(spec, meshes, rawGrid)

  // Pass 1: build 4x4x4 coarse occupancy grid, find max occupied coarse Y,
  // and assign compact 1-based IDs to occupied voxels so radiance storage
  // shrinks ~10x (improving both L2/L3 cache locality and worker transfer cost).
  const coarseBuf = allocBuffer(cW * cH * cD)
  const coarse = new Uint8Array(coarseBuf)
  let occCount = 0
  let maxCY = -1

  for (let z = 0; z < DEPTH; z++) {
    const zSlice = z * SLICE
    const czSlice = (z >> 2) * cSlice
    for (let y = 0; y < HEIGHT; y++) {
      const zyOff = zSlice + y * WIDTH
      const cy = y >> 2
      const czyOff = czSlice + cy * cW
      for (let x = 0; x < WIDTH; x++) {
        if (rawGrid[zyOff + x]) {
          occCount++
          coarse[czyOff + (x >> 2)] = 1
          if (cy > maxCY) maxCY = cy
        }
      }
    }
  }

  const useU16 = occCount < 65535
  const gridBuf = allocBuffer(VOLUME * (useU16 ? 2 : 4))
  const grid = useU16 ? new Uint16Array(gridBuf) : new Uint32Array(gridBuf)

  const occSurfaceBuf = allocBuffer((occCount + 1) * 4)
  const occSurface = new Uint32Array(occSurfaceBuf)
  const occSurfId = new Uint32Array(occCount + 1)
  const occPos = new Uint32Array(occCount + 1)

  let occ = 0
  for (let z = 0; z < DEPTH; z++) {
    const zSlice = z * SLICE
    const czSlice = (z >> 2) * cSlice
    for (let y = 0; y < HEIGHT; y++) {
      const zyOff = zSlice + y * WIDTH
      const czyOff = czSlice + (y >> 2) * cW
      for (let cx = 0; cx < cW; cx++) {
        if (!coarse[czyOff + cx]) continue
        const x0 = cx << 2
        const x1 = x0 + 4 <= WIDTH ? x0 + 4 : WIDTH
        for (let x = x0; x < x1; x++) {
          const idx = zyOff + x
          const surfaceId = rawGrid[idx]
          if (surfaceId) {
            occ++
            grid[idx] = occ
            occSurface[occ] = surfaceId * 3
            occSurfId[occ] = surfaceId
            occPos[occ] = (z << 18) | (y << 9) | x
          }
        }
      }
    }
  }

  const surfacesBuf = allocBuffer(surfCount * 3 * 8)
  const surfaces = new Float64Array(surfacesBuf)
  surfaces.set(surfaceNormals)

  const groundBase = occCount + 1
  const occRadianceBuf = allocBuffer((groundBase + GROUND_SIZE) * 3 * 4)
  const occRadiance = new Float32Array(occRadianceBuf)

  // Light occupied surface voxels.
  const sunX = SUN.x,
    sunY = SUN.y,
    sunZ = SUN.z
  const sunStepX = SUN.stepX,
    sunStepY = SUN.stepY,
    sunStepZ = SUN.stepZ
  const sunDeltaX = SUN.deltaX,
    sunDeltaY = SUN.deltaY,
    sunDeltaZ = SUN.deltaZ
  const sunR = SUN_RGB[0],
    sunG = SUN_RGB[1],
    sunB = SUN_RGB[2]
  const invPI = 1 / Math.PI

  for (let i = 1; i <= occCount; i++) {
    const surfaceId = occSurfId[i]
    const s = surfaceId * 3
    const nx = surfaces[s]
    const ny = surfaces[s + 1]
    const nz = surfaces[s + 2]
    const color = surfaceColors[surfaceId]
    const cosine = nx * sunX + ny * sunY + nz * sunZ
    let light = 0
    if (cosine > 0) {
      const packed = occPos[i]
      const px = (packed & 511) + 0.5 + nx * 1.1
      const py = ((packed >>> 9) & 511) + 0.5 + ny * 1.1
      const pz = (packed >>> 18) + 0.5 + nz * 1.1
      const ix = Math.floor(px)
      const iy = Math.floor(py)
      const iz = Math.floor(pz)
      if (
        ix < 0 ||
        ix >= WIDTH ||
        iy < 0 ||
        iy >= HEIGHT ||
        iz < 0 ||
        iz >= DEPTH ||
        trace2Level(
          grid,
          coarse,
          WIDTH,
          HEIGHT,
          DEPTH,
          SLICE,
          cW,
          cH,
          cD,
          cSlice,
          maxCY,
          groundBase,
          px,
          py,
          pz,
          ix,
          iy,
          iz,
          sunX,
          sunY,
          sunZ,
          sunStepX,
          sunStepY,
          sunStepZ,
          sunDeltaX,
          sunDeltaY,
          sunDeltaZ,
        ) < 0
      ) {
        light = cosine * invPI
      }
    }
    const rOff = i * 3
    occRadiance[rOff] = colors[color + 3] + colors[color] * sunR * light
    occRadiance[rOff + 1] = colors[color + 4] + colors[color + 1] * sunG * light
    occRadiance[rOff + 2] = colors[color + 5] + colors[color + 2] * sunB * light
  }

  // Light the ground plane.
  const groundR = (GROUND_ALBEDO * sunR * sunY) / Math.PI
  const groundG = (GROUND_ALBEDO * sunG * sunY) / Math.PI
  const groundB = (GROUND_ALBEDO * sunB * sunY) / Math.PI
  for (let z = 0; z < DEPTH; z++) {
    const pz = z + 0.5
    const rowBase = groundBase + z * WIDTH
    for (let x = 0; x < WIDTH; x++) {
      if (
        trace2Level(
          grid,
          coarse,
          WIDTH,
          HEIGHT,
          DEPTH,
          SLICE,
          cW,
          cH,
          cD,
          cSlice,
          maxCY,
          groundBase,
          x + 0.5,
          0.01,
          pz,
          x,
          0,
          z,
          sunX,
          sunY,
          sunZ,
          sunStepX,
          sunStepY,
          sunStepZ,
          sunDeltaX,
          sunDeltaY,
          sunDeltaZ,
        ) >= 0
      )
        continue
      const rOff = (rowBase + x) * 3
      occRadiance[rOff] = groundR
      occRadiance[rOff + 1] = groundG
      occRadiance[rOff + 2] = groundB
    }
  }

  return { spec, grid, coarse, occSurface, surfaces, occRadiance, occCount, maxCY }
}

function sampleProbesRange(vol, zStart, zEnd, onProgress) {
  const { spec, grid, coarse, occSurface, surfaces, occRadiance, occCount, maxCY } = vol
  const [, , WIDTH, HEIGHT, DEPTH, , SAMPLE_COUNT] = spec
  const SLICE = WIDTH * HEIGHT
  const cW = (WIDTH + 3) >> 2
  const cH = (HEIGHT + 3) >> 2
  const cD = (DEPTH + 3) >> 2
  const cSlice = cW * cH
  const groundBase = occCount + 1

  const { dirX, dirY, dirZ, stepX, stepY, stepZ, deltaX, deltaY, deltaZ, skyY, skyTotal } =
    getDirections(SAMPLE_COUNT)
  const encode = 255 / (2 * SAMPLE_COUNT)
  const skyEncode = 255 / skyTotal

  const width = WIDTH >> 1
  const height = HEIGHT >> 1
  const sliceCount = zEnd - zStart
  const pixels = new Uint8Array(width * height * sliceCount * 4)
  let pixel = 0

  for (let iz = zStart; iz < zEnd; iz++) {
    if (onProgress && (iz - zStart) % 4 === 0 && iz > zStart) {
      onProgress(iz - zStart)
    }
    const zBase = iz * 2 + 1.001
    const izBase = iz * 2 + 1
    for (let iy = 0; iy < height; iy++) {
      const yBase = iy * 2 + 1.001
      const iyBase = iy * 2 + 1
      for (let ix = 0; ix < width; ix++, pixel += 4) {
        let x = ix * 2 + 1.001
        let y = yBase
        let z = zBase
        let ix0 = ix * 2 + 1
        let iy0 = iyBase
        let iz0 = izBase

        const occ = grid[ix0 + iy0 * WIDTH + iz0 * SLICE]
        if (occ) {
          // Move a probe embedded in a shell just outside its visible face.
          const s = occSurface[occ]
          x = Math.min(WIDTH - 0.001, Math.max(0.001, x + surfaces[s] * 1.25))
          y = Math.min(HEIGHT - 0.001, Math.max(0.001, y + surfaces[s + 1] * 1.25))
          z = Math.min(DEPTH - 0.001, Math.max(0.001, z + surfaces[s + 2] * 1.25))
          ix0 = Math.floor(x)
          iy0 = Math.floor(y)
          iz0 = Math.floor(z)
          if (grid[ix0 + iy0 * WIDTH + iz0 * SLICE]) continue
        }

        let red = 0
        let green = 0
        let blue = 0
        let sky = 0

        for (let d = 0; d < SAMPLE_COUNT; d++) {
          const dx = dirX[d]
          const dy = dirY[d]
          const dz = dirZ[d]
          const hit = trace2Level(
            grid,
            coarse,
            WIDTH,
            HEIGHT,
            DEPTH,
            SLICE,
            cW,
            cH,
            cD,
            cSlice,
            maxCY,
            groundBase,
            x,
            y,
            z,
            ix0,
            iy0,
            iz0,
            dx,
            dy,
            dz,
            stepX[d],
            stepY[d],
            stepZ[d],
            deltaX[d],
            deltaY[d],
            deltaZ[d],
          )
          if (hit < 0) {
            sky += skyY[d]
            continue
          }
          if (hit <= occCount) {
            const s = occSurface[hit]
            if (surfaces[s] * dx + surfaces[s + 1] * dy + surfaces[s + 2] * dz >= 0) continue
          }
          const rOff = hit * 3
          red += occRadiance[rOff]
          green += occRadiance[rOff + 1]
          blue += occRadiance[rOff + 2]
        }

        const rByte = Math.round(red * encode)
        const gByte = Math.round(green * encode)
        const bByte = Math.round(blue * encode)
        const aByte = Math.round(sky * skyEncode)
        pixels[pixel] = rByte < 255 ? rByte : 255
        pixels[pixel + 1] = gByte < 255 ? gByte : 255
        pixels[pixel + 2] = bByte < 255 ? bByte : 255
        pixels[pixel + 3] = aByte < 255 ? aByte : 255
      }
    }
  }
  return pixels
}

const cachedVolumes = new Map()

self.onmessage = ({ data }) => {
  const { type, id } = data
  if (type === 'prepare') {
    const vol = prepareVolume(data.spec, data.meshes, data.colors)
    cachedVolumes.set(data.volKey, vol)
    if (data.keepOnly) {
      self.postMessage({ type: 'prepared', id, volKey: data.volKey })
    } else {
      // Send a copy (or shared views if SharedArrayBuffer) while keeping local cache intact.
      self.postMessage({ type: 'prepared', id, volKey: data.volKey, volume: vol })
    }
  } else if (type === 'loadVolume') {
    cachedVolumes.set(data.volKey, data.volume)
  } else if (type === 'sample') {
    if (data.volume) cachedVolumes.set(data.volKey, data.volume)
    const vol = cachedVolumes.get(data.volKey)
    const pixels = sampleProbesRange(vol, data.zStart, data.zEnd, (done) => {
      self.postMessage({ type: 'progress', id, done })
    })
    self.postMessage({ type: 'sampled', id, volKey: data.volKey, zStart: data.zStart, zEnd: data.zEnd, pixels }, [
      pixels.buffer,
    ])
  } else if (type === 'bakeVolume') {
    const vol = prepareVolume(data.spec, data.meshes, data.colors)
    const [, , WIDTH, HEIGHT, DEPTH] = data.spec
    const depth = DEPTH >> 1
    const pixels = sampleProbesRange(vol, 0, depth, (done) => {
      self.postMessage({ type: 'progress', id, done })
    })
    self.postMessage(
      { type: 'bakedVolume', id, volKey: data.volKey, pixels, width: WIDTH >> 1, height: HEIGHT >> 1, depth },
      [pixels.buffer],
    )
  } else if (type === 'contacts') {
    const { tiles, size } = data
    const results = []
    const transfers = []
    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i]
      const pixels = contactTile(tile, size)
      results.push({ left: tile.left, top: tile.top, pixels })
      transfers.push(pixels.buffer)
    }
    self.postMessage({ type: 'contactsDone', id, results }, transfers)
  }
}
