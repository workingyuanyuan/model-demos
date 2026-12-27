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
  function split(parts, count, material) {
    const n = parts.length
    const bounds = new T.Box3()
    for (const p of parts) bounds.expandByPoint(p.center)
    const extent = bounds.getSize(new T.Vector3())
    const axis = extent.x > extent.z ? 'x' : 'z'
    if (count <= limit || n < 2 || extent[axis] < 0.62) {
      packets.push({ items: parts.map((o) => o.item), material })
      return
    }
    const divider = (bounds.max[axis] + bounds.min[axis]) * 0.5
    const a = [],
      b = []
    let first = 0
    for (const p of parts) {
      if (p.center[axis] < divider) {
        a.push(p)
        first += indices(p.item)
      } else b.push(p)
    }
    split(a, first, material)
    split(b, count - first, material)
  }
  for (const group of groups) {
    const { items, material } = group
    const size = items.reduce((total, o) => total + indices(o), 0)
    if (!divide || size <= limit || items.length < 2) {
      packets.push(group)
      continue
    }
    const parts = items.map((item) => {
      const g = item.geometry
      if (!g.boundingBox) g.computeBoundingBox()
      const center = g.boundingBox.getCenter(new T.Vector3()).applyMatrix4(item.matrixWorld)
      return { item, center }
    })
    split(parts, size, material)
  }
  return packets
}
