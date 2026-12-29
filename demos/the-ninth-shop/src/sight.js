import * as T from 'three'
import { darkrooms, lots } from './layout'

// Only shells with a continuous floor, roof, two sides and back qualify.
// The corner cafe has two glazed elevations and the barber has a moving
// second view, so neither can use the single-opening assumption.
const shopShells = [
  ...darkrooms,
  ...lots.filter(([name]) => name === 'records' || name === 'ramen' || name === 'laundry'),
].map(([, x, z, width, depth]) => {
  const south = typeof width === 'number'
  const span = south ? width : 7.5
  const length = south ? depth : 7
  const center = new T.Vector3(x, 1.7, z)
  const size = (d) => (south ? new T.Vector3(span, 3.6, d) : new T.Vector3(d, 3.6, span))
  const opening = new T.Box3().setFromCenterAndSize(center, size(0.45))
  if (south) center.z -= length / 2
  else center.x += (Math.sign(x) * length) / 2
  const walls = new T.Box3().setFromCenterAndSize(center, size(length))
  return { opening, walls, interior: walls.clone().expandByScalar(-0.24) }
})

function interior(camera) {
  return shopShells.find((room) => room.interior.containsPoint(camera.position))
}

// Extract the large, continuous faces of opaque axis-aligned boxes before
// batching. Leave animated parts, panes, signs and trees out of the occluders.
export function occluders(scene) {
  const planes = []
  scene.updateMatrixWorld(true)
  scene.traverseVisible((o) => {
    if (
      !o.isMesh ||
      o.geometry.type !== 'BoxGeometry' ||
      o.material.transparent ||
      o.material.alphaTest ||
      o.userData.moving ||
      o.isInstancedMesh
    )
      return
    const m = o.matrixWorld.elements
    if ([0, 4, 8].some((i) => [m[i], m[i + 1], m[i + 2]].filter((v) => Math.abs(v) > 0.00001).length !== 1))
      return
    const size = o.geometry.parameters
    if (!size) return
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox()
    const a = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)
    const low = a.min.toArray(),
      high = a.max.toArray()
    for (let i = 0; i < 3; i++) {
      const j = i === 0 ? 2 : 0,
        k = i === 1 ? 2 : 1
      if (high[j] - low[j] < 1.6 || high[k] - low[k] < 1.7) continue
      planes.push({ i, j, k, low, high })
    }
  })
  return makeOccluders(planes)
}

// Project opaque faces onto six unit planes centred on the current eye. In
// slope space each face is a rectangle. For a given object we only join
// intervals from faces that (1) are nearer than its closest point and
// (2) cover its full projected height. Gaps in a row remain visible.
// The reflected eye can sit behind a solid wall on the clipped side of
// the window. Such a wall is not an occluder for that view.
function makeOccluders(planes) {
  const bins = Array.from({ length: 6 }, () => [])
  const eye = [0, 0, 0]
  const corner = new T.Vector3()
  const sort = (a, b) => a.left - b.left
  let cachedEx = NaN,
    cachedEy = NaN,
    cachedEz = NaN,
    cachedNear = NaN,
    cachedClip = false,
    cachedNx = 0,
    cachedNy = 0,
    cachedNz = 0,
    cachedNc = 0,
    cachedRoad = false
  function prepare(camera, clip) {
    const ex = camera.position.x,
      ey = camera.position.y,
      ez = camera.position.z
    const near =
      camera.near *
      Math.hypot(1, 1 / camera.projectionMatrix.elements[0], 1 / camera.projectionMatrix.elements[5])
    const hasClip = !!clip
    const roadMirror = !!camera.userData.roadMirror
    if (
      ex === cachedEx &&
      ey === cachedEy &&
      ez === cachedEz &&
      near === cachedNear &&
      roadMirror === cachedRoad &&
      hasClip === cachedClip &&
      (!hasClip ||
        (clip.normal.x === cachedNx &&
          clip.normal.y === cachedNy &&
          clip.normal.z === cachedNz &&
          clip.constant === cachedNc))
    )
      return
    cachedEx = ex
    cachedEy = ey
    cachedEz = ez
    cachedNear = near
    cachedRoad = roadMirror
    cachedClip = hasClip
    if (hasClip) {
      cachedNx = clip.normal.x
      cachedNy = clip.normal.y
      cachedNz = clip.normal.z
      cachedNc = clip.constant
    }
    eye[0] = ex
    eye[1] = ey
    eye[2] = ez
    for (const bin of bins) bin.length = 0
    for (const face of planes) {
      const { i, j, k, low, high } = face
      const side = eye[i] < low[i] ? 1 : -1
      const distance = side === 1 ? low[i] - eye[i] : eye[i] - high[i]
      // On the long avenue, buildings across the next intersection
      // screen entire furnished shops beyond the first few lots.
      if (distance < near || distance > 80) continue
      if (clip) {
        const n = clip.normal
        corner.set(n.x > 0 ? low[0] : high[0], n.y > 0 ? low[1] : high[1], n.z > 0 ? low[2] : high[2])
        if (clip.distanceToPoint(corner) < 0.002) continue
      }
      const scale = 1 / distance
      face.distance = distance
      face.left = (low[j] - eye[j] + 0.001) * scale
      face.right = (high[j] - eye[j] - 0.001) * scale
      // In the road reflection (eye below y=0), a ground-touching wall taller
      // than the player blocks both the real eye-to-puddle ray and the reflected
      // ray up to face.top, so its lower bound cannot be passed underneath.
      face.bottom =
        roadMirror && i !== 1 && low[1] <= 0.01 && high[1] >= -eye[1] + 0.05
          ? -Infinity
          : (low[k] - eye[k] + 0.001) * scale
      face.top = (high[k] - eye[k] - 0.001) * scale
      bins[2 * i + (side > 0 ? 0 : 1)].push(face)
    }
    for (const bin of bins) bin.sort(sort)
  }
  function hidden(lo, hi) {
    for (let i = 0; i < 3; i++) {
      const side = eye[i] < lo[i] ? 1 : -1
      const d = side > 0 ? lo[i] - eye[i] : eye[i] - hi[i]
      if (d < 0.01) continue
      const j = i === 0 ? 2 : 0
      const k = i === 1 ? 2 : 1
      const near = 1 / d
      const far = 1 / (side > 0 ? hi[i] - eye[i] : eye[i] - lo[i])
      const a = lo[j] - eye[j],
        b = hi[j] - eye[j]
      const c = lo[k] - eye[k],
        e = hi[k] - eye[k]
      let left = a * (a < 0 ? near : far)
      const right = b * (b < 0 ? far : near)
      const bottom = c * (c < 0 ? near : far)
      const top = e * (e < 0 ? far : near)
      for (const face of bins[2 * i + (side > 0 ? 0 : 1)]) {
        if (face.left > left) break
        if (face.distance + 0.004 >= d || face.bottom > bottom || face.top < top) continue
        if (face.right >= right) return true
        if (face.right > left) left = face.right
      }
    }
    return false
  }
  return { prepare, hidden, interior }
}

export function sight(scene, occlusion) {
  const staticParts = []
  scene.updateMatrixWorld(true)
  scene.traverseVisible((o) => {
    if (!o.isMesh || o.userData.moving || !o.frustumCulled) return
    const box = new T.Box3().setFromObject(o)
    staticParts.push({ o, box, lo: box.min.toArray(), hi: box.max.toArray() })
  })
  const frustum = new T.Frustum(),
    matrix = new T.Matrix4()
  const crop = new T.Matrix4()
  const stack = []
  const enclosed = []
  function hideEnclosed(list) {
    for (const { object, closed } of enclosed) {
      if (object.visible && closed()) {
        object.visible = false
        list.push(object)
      }
    }
    return list
  }
  scene.onBeforeRender = (renderer, _, camera) => {
    const skipped = []
    stack.push(skipped)
    // Shadows aren't clipped to the player's view. Salon mirrors pre-render
    // before the main pass, so only guard against unexpected nested passes.
    if (renderer.shadowMap.needsUpdate || stack.length > 1) return
    // Opaque shutters can hide an entire animated interior. Keep its real
    // visibility in the story state and restore it after each render pass.
    hideEnclosed(skipped)
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    const target = renderer.getRenderTarget()
    // Match the padded pixel footprint used by the glass pass. The actual
    // projection remains unchanged for texture lookup and shadow mapping.
    if (camera.userData.glazing && target?.scissorTest) {
      const { x, y, z: w, w: h } = target.scissor
      const sx = target.width / w,
        sy = target.height / h
      crop.makeScale(sx, sy, 1).setPosition(sx - 1 - (2 * x) / w, sy - 1 - (2 * y) / h, 0)
      matrix.premultiply(crop)
    }
    frustum.setFromProjectionMatrix(matrix)
    occlusion.prepare(camera, (camera.userData.glazing || camera.userData.clipped) && frustum.planes[5])
    // A ray reflected from the room side of a front window must end
    // inside its shell. This bound applies only to that secondary view.
    const bounds = camera.userData.reflectionBounds
    for (const { o, box, lo, hi } of staticParts) {
      if (!o.visible || !camera.layers.test(o.layers)) continue
      if ((bounds && !bounds.intersectsBox(box)) || !frustum.intersectsBox(box) || occlusion.hidden(lo, hi)) {
        o.visible = false
        skipped.push(o)
      }
    }
  }
  scene.onAfterRender = () => {
    for (const o of stack.pop()) o.visible = true
  }
  const add = (object, closed) => enclosed.push({ object, closed })
  add.hide = () => hideEnclosed([])
  return add
}
