import * as T from 'three'
import { darkrooms, floorHeight, lots, roomAt } from './layout.js'

// A tile is centred on a receiving surface, its local Y pointing into
// the room. Thus a wall behind the shelves can use the same integral as
// a horizontal floor. All dimensions and offsets here are in metres.
function surfaces() {
  const rooms = new Map()
  for (const [id, x, z, w, d] of [...lots, ...darkrooms]) {
    const planes = []
    rooms.set(id, planes)
    function face(cx, y, cz, span, angle = 0) {
      const frame = new T.Matrix4()
        .makeRotationZ(angle)
        .multiply(new T.Matrix4().makeTranslation(-cx, -y, -cz))
      planes.push({ frame, span, receivers: [], boxes: [] })
    }
    if (typeof w !== 'number') {
      face(x + Math.sign(x) * 3.5, floorHeight(id), z, id === 'cafe' ? 8.8 : 8.3)
      continue
    }
    face(x, floorHeight(id), z - d / 2, Math.max(w, d) + 0.8)
    face(x, 0.94, 26.73, id === 'photo' ? 4.8 : 3.2)
    if (id === 'photo')
      for (const side of [-1, 1])
        face(x + side * (w / 2 - 0.18), 1.73, z - d / 2, d + 0.6, (-side * Math.PI) / 2)
  }
  return rooms
}

// Run before batching. Copy only the geometry that needs an extra UV set.
// Material copies share their original finish and a single red-channel atlas.
export function contactShadows(scene, low) {
  const rooms = surfaces()
  const size = low ? 192 : 384
  const planes = [...rooms.values()].flat()
  const side = Math.ceil(Math.sqrt(planes.length)),
    width = side * size
  const texture = new T.DataTexture(null, width, width, T.RedFormat)
  texture.name = 'shop contacts'
  texture.channel = 1
  texture.generateMipmaps = true
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  const mapped = new Map()
  const point = new T.Vector3(),
    matrix = new T.Matrix4()
  scene.updateMatrixWorld(true)
  scene.traverseVisible((o) => {
    if (
      !o.isMesh ||
      o.isInstancedMesh ||
      o.geometry.type !== 'BoxGeometry' ||
      o.material.transparent ||
      o.userData.moving ||
      o.userData.skipGI
    )
      return
    point.setFromMatrixPosition(o.matrixWorld)
    const local = rooms.get(roomAt(point.x, point.z)?.[0])
    if (!local || point.y > 4) return
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox()
    for (const plane of local) {
      const bounds = o.geometry.boundingBox
        .clone()
        .applyMatrix4(matrix.multiplyMatrices(plane.frame, o.matrixWorld))
      const { min, max } = bounds
      if (
        Math.abs(max.y) < 0.001 &&
        o.material.isMeshStandardMaterial &&
        max.x - min.x > 0.14 &&
        max.z - min.z > 0.14
      )
        plane.receivers.push(o)
      if (min.y < 0.35 && max.y > 0.01) plane.boxes.push(bounds)
    }
  })
  const tiles = planes.map(({ frame, span, receivers, boxes }, i) => {
    const left = (i % side) * size,
      top = Math.floor(i / side) * size
    for (const o of receivers) {
      if (!mapped.has(o.material)) {
        const m = o.material.clone()
        m.aoMap = texture
        m.aoMapIntensity = 0.86
        mapped.set(o.material, m)
      }
      o.material = mapped.get(o.material)
      const g = (o.geometry = o.geometry.clone())
      matrix.multiplyMatrices(frame, o.matrixWorld)
      const uv = new T.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)
      for (let j = 0; j < uv.count; j++) {
        point.fromBufferAttribute(g.attributes.normal, j).transformDirection(matrix)
        if (point.y < 0.99) continue
        point.fromBufferAttribute(g.attributes.position, j).applyMatrix4(matrix)
        uv.setXY(
          j,
          (left + (0.5 + point.x / span) * size) / width,
          (top + (0.5 + point.z / span) * size) / width,
        )
      }
      g.setAttribute('uv1', uv)
    }
    return { left, top, span, boxes }
  })
  return { texture, job: { tiles, size, width } }
}
