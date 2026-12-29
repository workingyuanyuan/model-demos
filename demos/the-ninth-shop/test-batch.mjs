import assert from 'node:assert/strict'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { mergePacket } from './src/merge-packet.js'

const box = new T.BoxGeometry()
box.computeTangents()
const material = new T.MeshStandardMaterial({ color: 0x902113, roughness: 0.7, metalness: 0.2 })
const items = [box, box.toNonIndexed(), box].map((geometry, i) => {
  const mesh = new T.Mesh(geometry, i < 2 ? material : material.clone())
  mesh.rotation.set(0.3, i, -0.2)
  mesh.position.set(i * 1.2, 2, -5)
  mesh.scale.set(0.3, 0.7, 1.5)
  mesh.updateMatrixWorld()
  return mesh
})
const reference = mergeGeometries(items.map((mesh) => {
  const g = mesh.geometry.clone()
  if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i))
  return g.applyMatrix4(mesh.matrixWorld)
}))
for (const palette of [false, true]) {
  const ranges = []
  const merged = mergePacket(items, palette, ranges)
  assert.deepEqual(merged.index.array, reference.index.array)
  for (const [name, attr] of Object.entries(reference.attributes)) {
    if (palette && name === 'uv') continue
    assert.deepEqual(merged.attributes[name].array, attr.array)
  }
  if (palette) {
    assert.deepEqual(ranges.map(({ start, end }) => [start, end]), [[0, 72], [72, 108]])
    assert.deepEqual([...merged.attributes.uv.array.slice(0, 2)], [0.7, 0.2].map(Math.fround))
    assert.deepEqual([...merged.attributes.color.array.slice(0, 3)], material.color.toArray().map(c => Math.round(c * 65535)))
  }
}
assert.equal(mergePacket([items[0], new T.Mesh(new T.PlaneGeometry())], false, []), null)
