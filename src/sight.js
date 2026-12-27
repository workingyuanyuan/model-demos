import * as T from 'three'

// Extract the large, continuous faces of opaque axis-aligned boxes before
// batching. Leave animated parts, panes, signs and trees out of the occluders.
export function walls(scene) {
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
    const a = new T.Box3().setFromObject(o)
    const low = a.min.toArray(),
      high = a.max.toArray()
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3,
        k = (i + 2) % 3
      if (high[j] - low[j] < 2.4 || high[k] - low[k] < 2.4) continue
      planes.push({ i, j, k, low, high })
    }
  })
  return planes
}

// Project an entire AABB back to the nearer face of a wall. Discard only
// when *both* ends of the projected interval are inside on both axes.
function covered(lo, hi, axis, eye, near, far, min, max) {
  const a = lo[axis] - eye,
    b = hi[axis] - eye
  return eye + a * (a < 0 ? near : far) > min + 0.025 && eye + b * (b < 0 ? far : near) < max - 0.025
}
function hidden(lo, hi, eye, wall) {
  const { i, j, k, low, high } = wall
  const v = eye[i]
  let near, far
  if (v < low[i] && lo[i] > high[i]) {
    near = (low[i] - v) / (lo[i] - v)
    far = (low[i] - v) / (hi[i] - v)
  } else if (v > high[i] && hi[i] < low[i]) {
    near = (v - high[i]) / (v - hi[i])
    far = (v - high[i]) / (v - lo[i])
  } else return false
  return (
    covered(lo, hi, j, eye[j], near, far, low[j], high[j]) &&
    covered(lo, hi, k, eye[k], near, far, low[k], high[k])
  )
}

export function sight(scene, planes) {
  const staticParts = []
  scene.updateMatrixWorld(true)
  scene.traverseVisible((o) => {
    if (!o.isMesh || o.material.transparent || o.userData.moving || o.isInstancedMesh || !o.frustumCulled)
      return
    const box = new T.Box3().setFromObject(o)
    staticParts.push({ o, box, lo: box.min.toArray(), hi: box.max.toArray() })
  })
  const frustum = new T.Frustum(),
    matrix = new T.Matrix4()
  const stack = []
  const enclosed = []
  scene.onBeforeRender = (renderer, _, camera) => {
    const skipped = []
    stack.push(skipped)
    // Shadows aren't clipped to the player's view. No nested changes while
    // rendering the salon, whose mirror can look behind the player.
    if (renderer.shadowMap.needsUpdate || camera.layers.isEnabled(2) || stack.length > 1) return
    // Opaque shutters can hide an entire animated interior. Keep its real
    // visibility in the story state and restore it after each render pass.
    for (const { object, closed } of enclosed) {
      if (object.visible && closed()) {
        object.visible = false
        skipped.push(object)
      }
    }
    const eye = camera.position.toArray()
    frustum.setFromProjectionMatrix(
      matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    const local = planes.filter(({ low, high }) => eye.every((x, i) => x > low[i] - 14 && x < high[i] + 14))
    for (const { o, box, lo, hi } of staticParts) {
      if (!o.visible) continue
      if (!frustum.intersectsBox(box) || local.some((w) => hidden(lo, hi, eye, w))) {
        o.visible = false
        skipped.push(o)
      }
    }
  }
  scene.onAfterRender = () => {
    for (const o of stack.pop()) o.visible = true
  }
  return (object, closed) => enclosed.push({ object, closed })
}
