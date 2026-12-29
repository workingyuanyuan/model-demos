import * as T from 'three'
import { finishOf } from './surfaces'

// Painted stock has hundreds of individual tints and slightly different
// roughnesses. Untextured pieces of the same finish can share a draw. Keep
// the exact piece boundaries and albedo for the indirect-light bake.
export function palette() {
  const materials = new Map()
  return (object) => {
    const m = object.material
    if (
      !m.isMeshStandardMaterial ||
      m.isMeshPhysicalMaterial ||
      // A photographed landmark changes colour and can recover at the
      // second ending. Static vertex tints would disconnect the animation.
      m.userData.animatedTint ||
      m.color.r > 1 ||
      m.color.g > 1 ||
      m.color.b > 1 ||
      m.map ||
      m.roughnessMap ||
      m.metalnessMap ||
      m.normalMap ||
      m.bumpMap ||
      m.alphaMap ||
      m.aoMap ||
      m.lightMap ||
      m.envMap ||
      m.opacity !== 1 ||
      m.flatShading ||
      m.polygonOffset ||
      m.wireframe ||
      object.userData.skipGI ||
      !object.geometry.attributes.uv ||
      object.geometry.attributes.color
    )
      return m
    const kind = finishOf(m)
    if (!kind) return m
    const key = [kind, m.side, !!m.userData.indoor].join('/')
    if (!materials.has(key)) {
      const shared = new T.MeshStandardMaterial({ vertexColors: true, side: m.side })
      shared.userData = { palette: kind, indoor: !!m.userData.indoor }
      materials.set(key, shared)
    }
    return materials.get(key)
  }
}

// UV is free on this path. Keep colour linear to avoid encoding and
// decoding sRGB in every vertex. 16-bit normalized preserves dark paints.
export function tint(geometry, m) {
  const { uv } = geometry.attributes
  const rgb = new Uint16Array(uv.count * 3)
  const r = Math.round(m.color.r * 65535),
    g = Math.round(m.color.g * 65535),
    b = Math.round(m.color.b * 65535)
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, m.roughness, m.metalness)
    rgb[i * 3] = r
    rgb[i * 3 + 1] = g
    rgb[i * 3 + 2] = b
  }
  geometry.setAttribute('color', new T.BufferAttribute(rgb, 3, true))
}

export function applyPalette(shader) {
  const vars = 'varying vec2 paintFinish;\n'
  shader.vertexShader = vars + shader.vertexShader.replace('#include <uv_vertex>', 'paintFinish=uv;')
  shader.fragmentShader =
    vars +
    shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=paintFinish.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=paintFinish.y;')
}

// Split high-density groups by their actual world-space centres. Many
// cables, tableware and reels have coordinates baked into the geometry
// and an identity object transform. A material's origin is not its extent.
export function packets(groups, divide) {
  const packets = []
  const limit = 3 * 5200
  const indices = (o) => o.geometry.index?.count ?? o.geometry.attributes.position.count
  for (const group of groups) {
    const { items, material } = group
    const n = items.length
    let size = 0
    for (let i = 0; i < n; i++) size += indices(items[i])
    if (!divide || size <= limit || n < 2) {
      packets.push(group)
      continue
    }
    const xs = new Float64Array(n)
    const zs = new Float64Array(n)
    const counts = new Uint32Array(n)
    const order = new Uint32Array(n)
    for (let i = 0; i < n; i++) {
      const item = items[i]
      const g = item.geometry
      if (!g.boundingBox) g.computeBoundingBox()
      const { min, max } = g.boundingBox
      const empty = min.x > max.x || min.y > max.y || min.z > max.z
      const cx = empty ? 0 : (min.x + max.x) * 0.5
      const cy = empty ? 0 : (min.y + max.y) * 0.5
      const cz = empty ? 0 : (min.z + max.z) * 0.5
      const e = item.matrixWorld.elements
      const w = 1 / (e[3] * cx + e[7] * cy + e[11] * cz + e[15])
      xs[i] = (e[0] * cx + e[4] * cy + e[8] * cz + e[12]) * w
      zs[i] = (e[2] * cx + e[6] * cy + e[10] * cz + e[14]) * w
      counts[i] = indices(item)
      order[i] = i
    }
    const split = (idxs, len, count) => {
      let minX = Infinity,
        maxX = -Infinity,
        minZ = Infinity,
        maxZ = -Infinity
      for (let i = 0; i < len; i++) {
        const k = idxs[i]
        const x = xs[k],
          z = zs[k]
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (z < minZ) minZ = z
        if (z > maxZ) maxZ = z
      }
      const extX = maxX - minX,
        extZ = maxZ - minZ
      const useX = extX > extZ
      const extent = useX ? extX : extZ
      if (count <= limit || len < 2 || extent < 0.62) {
        const out = new Array(len)
        for (let i = 0; i < len; i++) out[i] = items[idxs[i]]
        packets.push({ items: out, material })
        return
      }
      const coords = useX ? xs : zs
      const divider = (useX ? maxX + minX : maxZ + minZ) * 0.5
      const a = [],
        b = []
      let first = 0
      for (let i = 0; i < len; i++) {
        const k = idxs[i]
        if (coords[k] < divider) {
          a.push(k)
          first += counts[k]
        } else b.push(k)
      }
      split(a, a.length, first)
      split(b, b.length, count - first)
    }
    split(order, n, size)
  }
  return packets
}
