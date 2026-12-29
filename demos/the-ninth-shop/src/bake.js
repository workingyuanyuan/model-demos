import { darkrooms } from './layout'
import BakeWorker from './bake-worker?worker&inline'
import * as THREE from 'three'

function collectGeometry(scene) {
  scene.updateMatrixWorld(true)
  const geometryCache = new Map()
  const materialCache = new Map()
  const colors = []
  const meshes = []
  const instanceMatrix = new THREE.Matrix4()
  const worldMatrix = new THREE.Matrix4()

  function colorIndex(material) {
    if (!material || !material.visible || material.transparent || material.opacity < 0.99) return -1
    if (!materialCache.has(material)) {
      const diffuse = material.color
      const emissive = material.emissive
      const diffuseWeight = 1 - (material.metalness ?? 0)
      const emission = material.emissiveIntensity ?? 0
      materialCache.set(material, colors.length / 6)
      colors.push(
        (diffuse?.r ?? 0.5) * diffuseWeight,
        (diffuse?.g ?? 0.5) * diffuseWeight,
        (diffuse?.b ?? 0.5) * diffuseWeight,
        (emissive?.r ?? 0) * emission,
        (emissive?.g ?? 0) * emission,
        (emissive?.b ?? 0) * emission,
      )
    }
    return materialCache.get(material)
  }

  scene.traverseVisible((mesh) => {
    if (!mesh.isMesh || mesh.isSkinnedMesh || mesh.userData.skipGI) return
    const geometry = mesh.geometry
    const position = geometry.getAttribute('position')
    const color = colorIndex(mesh.material)
    if (color < 0) return
    const parts = mesh.userData.bakeRanges?.map(({ start, end, material }) => ({
      start,
      end,
      color: colorIndex(material),
    })) ?? [{ start: 0, end: geometry.index?.count ?? position.count, color }]
    delete mesh.userData.bakeRanges

    if (!geometryCache.has(geometry)) {
      const positions = new Float32Array(position.count * 3)
      let lx0 = Infinity,
        ly0 = Infinity,
        lz0 = Infinity
      let lx1 = -Infinity,
        ly1 = -Infinity,
        lz1 = -Infinity
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i)
        const y = position.getY(i)
        const z = position.getZ(i)
        positions[i * 3] = x
        positions[i * 3 + 1] = y
        positions[i * 3 + 2] = z
        if (x < lx0) lx0 = x
        if (y < ly0) ly0 = y
        if (z < lz0) lz0 = z
        if (x > lx1) lx1 = x
        if (y > ly1) ly1 = y
        if (z > lz1) lz1 = z
      }
      const indices = geometry.index?.array.slice()
      geometryCache.set(geometry, {
        source: { positions, indices },
        localBounds: [lx0, ly0, lz0, lx1, ly1, lz1],
      })
    }

    const { source, localBounds } = geometryCache.get(geometry)
    const [lx0, ly0, lz0, lx1, ly1, lz1] = localBounds
    const count = mesh.isInstancedMesh ? mesh.count : 1
    const transforms = new Float32Array(count * 16)
    const bounds = new Float32Array(count * 6)

    for (let instance = 0; instance < count; instance++) {
      let e
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(instance, instanceMatrix)
        worldMatrix.multiplyMatrices(mesh.matrixWorld, instanceMatrix)
        e = worldMatrix.elements
      } else {
        e = mesh.matrixWorld.elements
      }
      transforms.set(e, instance * 16)
      // Transform local AABB into tight world AABB using Arvo's method.
      const m0 = e[0],
        m1 = e[1],
        m2 = e[2]
      const m4 = e[4],
        m5 = e[5],
        m6 = e[6]
      const m8 = e[8],
        m9 = e[9],
        m10 = e[10]
      let wx0 = e[12],
        wy0 = e[13],
        wz0 = e[14]
      let wx1 = wx0,
        wy1 = wy0,
        wz1 = wz0
      let a = m0 * lx0,
        b = m0 * lx1
      wx0 += a < b ? a : b
      wx1 += a < b ? b : a
      a = m4 * ly0
      b = m4 * ly1
      wx0 += a < b ? a : b
      wx1 += a < b ? b : a
      a = m8 * lz0
      b = m8 * lz1
      wx0 += a < b ? a : b
      wx1 += a < b ? b : a

      a = m1 * lx0
      b = m1 * lx1
      wy0 += a < b ? a : b
      wy1 += a < b ? b : a
      a = m5 * ly0
      b = m5 * ly1
      wy0 += a < b ? a : b
      wy1 += a < b ? b : a
      a = m9 * lz0
      b = m9 * lz1
      wy0 += a < b ? a : b
      wy1 += a < b ? b : a

      a = m2 * lx0
      b = m2 * lx1
      wz0 += a < b ? a : b
      wz1 += a < b ? b : a
      a = m6 * ly0
      b = m6 * ly1
      wz0 += a < b ? a : b
      wz1 += a < b ? b : a
      a = m10 * lz0
      b = m10 * lz1
      wz0 += a < b ? a : b
      wz1 += a < b ? b : a

      const bo = instance * 6
      bounds[bo] = wx0
      bounds[bo + 1] = wy0
      bounds[bo + 2] = wz0
      bounds[bo + 3] = wx1
      bounds[bo + 4] = wy1
      bounds[bo + 5] = wz1
    }
    meshes.push({ source, transforms, bounds, parts })
  })

  return { meshes, colors }
}

function filterMeshesForSpec(meshes, spec) {
  const [MIN_X, MIN_Z, WIDTH, HEIGHT, DEPTH, VOXELS_PER_METER] = spec
  const MAX_X = MIN_X + WIDTH / VOXELS_PER_METER
  const MAX_Y = HEIGHT / VOXELS_PER_METER
  const MAX_Z = MIN_Z + DEPTH / VOXELS_PER_METER
  const EPS = 0.01
  const MIN_EXTENT = 1.2 / VOXELS_PER_METER - EPS
  const out = []
  for (let i = 0; i < meshes.length; i++) {
    const m = meshes[i]
    const b = m.bounds
    const count = b.length / 6
    let hit = false
    for (let k = 0; k < count; k++) {
      const o = k * 6
      const wx0 = b[o], wy0 = b[o + 1], wz0 = b[o + 2]
      const wx1 = b[o + 3], wy1 = b[o + 4], wz1 = b[o + 5]
      if (wx1 <= MIN_X - EPS || wy1 <= -EPS || wz1 <= MIN_Z - EPS || wx0 >= MAX_X + EPS || wy0 >= MAX_Y + EPS || wz0 >= MAX_Z + EPS)
        continue
      if (Math.max(wx1 - wx0, wy1 - wy0, wz1 - wz0) < MIN_EXTENT) continue
      hit = true
      break
    }
    if (hit) out.push(m)
  }
  return out
}

export async function bake(scene, contacts, onProgress) {
  const { meshes, colors } = collectGeometry(scene)
  const shops = darkrooms.map((r) => r[1])
  const grids = [
    [-14, -30, 112, 48, 216, 4, 56],
    [-148, -52, 296, 16, 100, 1, 32],
    ...shops.map((x) => [x - 6, 22, 48, 24, 48, 4, 48]),
  ]

  const concurrency = Math.max(1, Math.min(6, globalThis.navigator?.hardwareConcurrency || 4))
  const workers = Array.from({ length: concurrency }, () => new BakeWorker())

  try {
    const job = contacts.job
    const { tiles, size, width: atlasWidth } = job
    const inner = size - 2
    const atlasPixels = new Uint8Array(atlasWidth * atlasWidth).fill(255)

    // Pre-allocate volume output buffers.
    const outputs = grids.map(([, , W, H, D]) => {
      const w = W >> 1
      const h = H >> 1
      const d = D >> 1
      return { pixels: new Uint8Array(w * h * d * 4), width: w, height: h, depth: d }
    })

    // Track weighted progress across all slices + contact tiles.
    const totalWork =
      grids.reduce((sum, [, , , , D]) => sum + (D >> 1), 0) + Math.max(1, tiles.length)
    let completedWork = 0
    let lastReported = 0
    const taskProgress = new Map()
    function report(taskId, delta) {
      const prev = taskProgress.get(taskId) || 0
      if (delta <= prev) return
      taskProgress.set(taskId, delta)
      completedWork += delta - prev
      const frac = Math.min(0.99, completedWork / totalWork)
      if (frac > lastReported + 0.01) {
        lastReported = frac
        onProgress(frac)
      }
    }

    // Build dynamic work queue.
    const queue = []
    let nextId = 1
    let activeTasks = 0
    let failed = false
    const workerHasVol = workers.map(() => new Set())
    const volumes = new Map()

    // Street volume (0) is heaviest: prepare on worker 0, then fan out Z-slice chunks.
    // City (1) and shops (2..4) can bake in parallel on other workers, along with contact tiles.
    const streetSpec = grids[0]
    const streetDepth = streetSpec[4] >> 1
    const chunkSlices = Math.max(4, Math.ceil(streetDepth / (concurrency * 2)))

    if (concurrency === 1) {
      for (let vi = 0; vi < grids.length; vi++) {
        queue.push({ kind: 'bakeVolume', volKey: vi, spec: grids[vi], weight: grids[vi][4] >> 1 })
      }
      if (tiles.length) {
        queue.push({ kind: 'contacts', tiles, size, weight: tiles.length })
      }
    } else {
      // Prepare street first (highest priority so fan-out begins immediately).
      queue.push({ kind: 'prepare', volKey: 0, spec: streetSpec, keepOnly: false, weight: 0 })
      // Bake city and interior volumes in parallel.
      for (let vi = 1; vi < grids.length; vi++) {
        queue.push({ kind: 'bakeVolume', volKey: vi, spec: grids[vi], weight: grids[vi][4] >> 1 })
      }
      // Split contact shadow tiles into small batches for load balancing.
      const tileBatch = Math.max(1, Math.ceil(tiles.length / concurrency))
      for (let i = 0; i < tiles.length; i += tileBatch) {
        const slice = tiles.slice(i, i + tileBatch)
        queue.push({ kind: 'contacts', tiles: slice, size, weight: slice.length })
      }
    }

    await new Promise((resolve, reject) => {
      const idle = workers.map((_, i) => i)
      const pending = new Map()

      function fail(err) {
        if (failed) return
        failed = true
        reject(err)
      }

      function dispatch() {
        if (failed) return
        while (idle.length > 0 && queue.length > 0) {
          const wi = idle.shift()
          const task = queue.shift()
          const id = nextId++
          activeTasks++
          pending.set(id, { wi, task })
          const w = workers[wi]
          if (task.kind === 'prepare') {
            w.postMessage({
              type: 'prepare',
              id,
              volKey: task.volKey,
              spec: task.spec,
              meshes: filterMeshesForSpec(meshes, task.spec),
              colors,
              keepOnly: task.keepOnly,
            })
          } else if (task.kind === 'sample') {
            const hasVol = workerHasVol[wi].has(task.volKey)
            const msg = {
              type: 'sample',
              id,
              volKey: task.volKey,
              zStart: task.zStart,
              zEnd: task.zEnd,
            }
            if (!hasVol) {
              msg.volume = volumes.get(task.volKey)
              workerHasVol[wi].add(task.volKey)
            }
            w.postMessage(msg)
          } else if (task.kind === 'bakeVolume') {
            w.postMessage({
              type: 'bakeVolume',
              id,
              volKey: task.volKey,
              spec: task.spec,
              meshes: filterMeshesForSpec(meshes, task.spec),
              colors,
            })
          } else if (task.kind === 'contacts') {
            w.postMessage({
              type: 'contacts',
              id,
              tiles: task.tiles,
              size: task.size,
            })
          }
        }
        if (activeTasks === 0 && queue.length === 0) {
          onProgress(1)
          resolve()
        }
      }

      workers.forEach((w, wi) => {
        w.onerror = ({ message }) => fail(new Error(message || 'Bake worker error'))
        w.onmessageerror = () => fail(new Error('Could not read the baked lighting texture'))
        w.onmessage = ({ data }) => {
          if (failed) return
          const entry = pending.get(data.id)
          if (!entry) return
          if (data.type === 'progress') {
            report(data.id, data.done)
            return
          }
          pending.delete(data.id)
          activeTasks--
          const { task } = entry
          if (task.weight > 0) report(data.id, task.weight)

          if (data.type === 'prepared') {
            workerHasVol[wi].add(data.volKey)
            if (data.volume) volumes.set(data.volKey, data.volume)
            // Enqueue all Z-slice sample chunks at the front of the queue so all workers help finish street.
            const chunks = []
            for (let z = 0; z < streetDepth; z += chunkSlices) {
              const zEnd = Math.min(streetDepth, z + chunkSlices)
              chunks.push({ kind: 'sample', volKey: data.volKey, zStart: z, zEnd, weight: zEnd - z })
            }
            queue.unshift(...chunks)
          } else if (data.type === 'sampled') {
            const out = outputs[data.volKey]
            const sliceBytes = out.width * out.height * 4
            out.pixels.set(data.pixels, data.zStart * sliceBytes)
          } else if (data.type === 'bakedVolume') {
            outputs[data.volKey].pixels.set(data.pixels)
          } else if (data.type === 'contactsDone') {
            for (const { left, top, pixels } of data.results) {
              for (let v = 0; v < inner; v++) {
                atlasPixels.set(
                  pixels.subarray(v * inner, (v + 1) * inner),
                  (top + v + 1) * atlasWidth + left + 1,
                )
              }
            }
          }

          idle.push(wi)
          dispatch()
        }
      })

      dispatch()
    })

    contacts.texture.image.data = atlasPixels
    contacts.texture.needsUpdate = true

    function field({ pixels, width, height, depth }) {
      const texture = new THREE.Data3DTexture(pixels, width, height, depth)
      texture.format = THREE.RGBAFormat
      texture.type = THREE.UnsignedByteType
      texture.minFilter = THREE.LinearFilter
      texture.magFilter = THREE.LinearFilter
      texture.needsUpdate = true
      return texture
    }

    const [street, city, ...interiors] = outputs
    const tile = interiors[0]
    const tileLen = tile.pixels.length
    const pixels = new Uint8Array(tileLen * interiors.length)
    interiors.forEach((p, i) => pixels.set(p.pixels, i * tileLen))
    return {
      street: field(street),
      city: field(city),
      interiors: field({ ...tile, pixels, depth: tile.depth * interiors.length }),
    }
  } finally {
    for (const w of workers) w.terminate()
  }
}
