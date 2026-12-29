import * as T from 'three'

const batchNormalMatrix = new T.Matrix3()

export function mergePacket(items, isPalette, ranges) {
  const g0 = items[0].geometry
  const a0Map = g0.attributes
  const attrNames = Object.keys(a0Map)
  const attrCount = attrNames.length
  if (!a0Map.position) return null
  if (isPalette && !a0Map.uv) return null
  const specs = new Array(attrCount)
  for (let j = 0; j < attrCount; j++) {
    const name = attrNames[j]
    const a0 = a0Map[name]
    if (a0.isInterleavedBufferAttribute) return null
    // Raw arithmetic below assumes unpacked, floating-point attributes.
    const width = { position: 3, normal: 3, tangent: 4, uv: isPalette ? 2 : 0 }[name]
    if (width && (a0.itemSize !== width || !(a0.array instanceof Float32Array) || a0.normalized)) return null
    specs[j] = {
      name,
      Ctor: a0.array.constructor,
      itemSize: a0.itemSize,
      normalized: a0.normalized,
      gpuType: a0.gpuType,
      out: null,
    }
  }
  let totalVerts = 0,
    totalIndices = 0
  for (let i = 0; i < items.length; i++) {
    const g = items[i].geometry
    const attrs = g.attributes
    let count = 0
    for (const _ in attrs) count++
    if (count !== attrCount) return null
    if (!attrs.position) return null
    for (const _ in g.morphAttributes) return null
    for (let j = 0; j < attrCount; j++) {
      const s = specs[j]
      const a = attrs[s.name]
      if (
        !a ||
        a.count !== attrs.position.count ||
        a.isInterleavedBufferAttribute ||
        a.array.constructor !== s.Ctor ||
        a.itemSize !== s.itemSize ||
        a.normalized !== s.normalized ||
        a.gpuType !== s.gpuType
      )
        return null
    }
    const vCount = attrs.position.count
    totalVerts += vCount
    totalIndices += g.index ? g.index.count : vCount
  }

  const outIndex = totalVerts > 65535 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices)
  let outPos = null,
    outNorm = null,
    outTan = null,
    outUv = null
  const copySpecs = []
  for (let j = 0; j < attrCount; j++) {
    const s = specs[j]
    const arr = new s.Ctor(totalVerts * s.itemSize)
    s.out = arr
    if (s.name === 'position') outPos = arr
    else if (s.name === 'normal') outNorm = arr
    else if (s.name === 'tangent') outTan = arr
    else if (isPalette && s.name === 'uv') outUv = arr
    else copySpecs.push(s)
  }
  const outColor = isPalette ? new Uint16Array(totalVerts * 3) : null

  let vertOffset = 0,
    idxOffset = 0
  for (let i = 0; i < items.length; i++) {
    const o = items[i]
    const g = o.geometry
    const attrs = g.attributes
    const posAttr = attrs.position
    const vCount = posAttr.count
    const srcIndex = g.index
    let iCount
    if (srcIndex) {
      iCount = srcIndex.count
      const src = srcIndex.array
      for (let k = 0; k < iCount; k++) outIndex[idxOffset + k] = src[k] + vertOffset
    } else {
      iCount = vCount
      for (let k = 0; k < iCount; k++) outIndex[idxOffset + k] = vertOffset + k
    }
    if (isPalette) {
      const end = idxOffset + iCount
      const last = ranges.length ? ranges[ranges.length - 1] : null
      if (last && last.material === o.material) last.end = end
      else ranges.push({ start: idxOffset, end, material: o.material })
    }
    idxOffset += iCount

    const e = o.matrixWorld.elements
    const m0 = e[0],
      m1 = e[1],
      m2 = e[2],
      m3 = e[3]
    const m4 = e[4],
      m5 = e[5],
      m6 = e[6],
      m7 = e[7]
    const m8 = e[8],
      m9 = e[9],
      m10 = e[10],
      m11 = e[11]
    const m12 = e[12],
      m13 = e[13],
      m14 = e[14],
      m15 = e[15]
    const srcPos = posAttr.array
    const posLen = vCount * 3
    const dst3 = vertOffset * 3
    if (m3 === 0 && m7 === 0 && m11 === 0 && m15 === 1) {
      for (let k = 0; k < posLen; k += 3) {
        const x = srcPos[k],
          y = srcPos[k + 1],
          z = srcPos[k + 2]
        outPos[dst3 + k] = m0 * x + m4 * y + m8 * z + m12
        outPos[dst3 + k + 1] = m1 * x + m5 * y + m9 * z + m13
        outPos[dst3 + k + 2] = m2 * x + m6 * y + m10 * z + m14
      }
    } else {
      for (let k = 0; k < posLen; k += 3) {
        const x = srcPos[k],
          y = srcPos[k + 1],
          z = srcPos[k + 2]
        const w = 1 / (m3 * x + m7 * y + m11 * z + m15)
        outPos[dst3 + k] = (m0 * x + m4 * y + m8 * z + m12) * w
        outPos[dst3 + k + 1] = (m1 * x + m5 * y + m9 * z + m13) * w
        outPos[dst3 + k + 2] = (m2 * x + m6 * y + m10 * z + m14) * w
      }
    }

    if (outNorm) {
      batchNormalMatrix.getNormalMatrix(o.matrixWorld)
      const ne = batchNormalMatrix.elements
      const n0 = ne[0],
        n1 = ne[1],
        n2 = ne[2]
      const n3 = ne[3],
        n4 = ne[4],
        n5 = ne[5]
      const n6 = ne[6],
        n7 = ne[7],
        n8 = ne[8]
      const srcNorm = attrs.normal.array
      for (let k = 0; k < posLen; k += 3) {
        const x = srcNorm[k],
          y = srcNorm[k + 1],
          z = srcNorm[k + 2]
        const nx = n0 * x + n3 * y + n6 * z
        const ny = n1 * x + n4 * y + n7 * z
        const nz = n2 * x + n5 * y + n8 * z
        const lenSq = nx * nx + ny * ny + nz * nz
        const inv = lenSq > 0 ? 1 / Math.sqrt(lenSq) : 1
        outNorm[dst3 + k] = nx * inv
        outNorm[dst3 + k + 1] = ny * inv
        outNorm[dst3 + k + 2] = nz * inv
      }
    }

    if (outTan) {
      const tanAttr = attrs.tangent
      const stride = tanAttr.itemSize
      const srcTan = tanAttr.array
      const dstT = vertOffset * stride
      for (let k = 0, len = vCount * stride; k < len; k += stride) {
        const x = srcTan[k],
          y = srcTan[k + 1],
          z = srcTan[k + 2]
        const tx = m0 * x + m4 * y + m8 * z
        const ty = m1 * x + m5 * y + m9 * z
        const tz = m2 * x + m6 * y + m10 * z
        const lenSq = tx * tx + ty * ty + tz * tz
        const inv = lenSq > 0 ? 1 / Math.sqrt(lenSq) : 1
        outTan[dstT + k] = tx * inv
        outTan[dstT + k + 1] = ty * inv
        outTan[dstT + k + 2] = tz * inv
        if (stride === 4) outTan[dstT + k + 3] = srcTan[k + 3]
      }
    }

    if (isPalette) {
      const om = o.material
      const rough = om.roughness,
        metal = om.metalness
      const r = Math.round(om.color.r * 65535),
        gg = Math.round(om.color.g * 65535),
        b = Math.round(om.color.b * 65535)
      for (let k = 0, d2 = vertOffset * 2, d3 = dst3; k < vCount; k++, d2 += 2, d3 += 3) {
        outUv[d2] = rough
        outUv[d2 + 1] = metal
        outColor[d3] = r
        outColor[d3 + 1] = gg
        outColor[d3 + 2] = b
      }
    }

    for (let j = 0; j < copySpecs.length; j++) {
      const s = copySpecs[j]
      const src = attrs[s.name].array
      const len = vCount * s.itemSize
      s.out.set(src.length === len ? src : src.subarray(0, len), vertOffset * s.itemSize)
    }

    vertOffset += vCount
  }

  const merged = new T.BufferGeometry()
  merged.setIndex(new T.BufferAttribute(outIndex, 1))
  for (let j = 0; j < attrCount; j++) {
    const s = specs[j]
    const attr = new T.BufferAttribute(s.out, s.itemSize, s.normalized)
    attr.gpuType = s.gpuType
    merged.setAttribute(s.name, attr)
  }
  if (outColor) merged.setAttribute('color', new T.BufferAttribute(outColor, 3, true))
  return merged
}
