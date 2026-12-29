import assert from 'node:assert/strict'
import { openPage, manualFrames } from './test-page.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'

// A reflected camera may be behind a partition that is clipped out of its
// virtual view. Compare the final framebuffer with all visibility shortcuts
// disabled, without advancing the animation clock or changing exposure.
const { browser, page, errors } = await openPage({
  viewport: { width: 512, height: 288 },
  reducedMotion: 'reduce',
})
try {
  await manualFrames(page)
  await page.goto(process.argv[2] || 'http://localhost:5173/')
  await page.waitForFunction(() => window.studio && window.nextFrame)
  await page.keyboard.press('a')
  await page.waitForFunction(() => studio.sound.buffers.size === 19)
  await page.evaluate(() => {
    const { renderer, scene, player, solids } = studio
    renderer.info.autoReset = false
    const gl = renderer.getContext()
    const w = gl.drawingBufferWidth,
      h = gl.drawingBufferHeight
    const { onBeforeRender, onAfterRender } = scene
    const time = performance.now()
    const frame = () => {
      renderer.info.reset()
      nextFrame(time)
      const pixels = new Uint8Array(w * h * 4)
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      const { calls, triangles } = renderer.info.render
      const image = renderer.domElement.toDataURL('image/png').split(',')[1]
      return { pixels, calls, triangles, image }
    }
    window.compareAt = ([x, z, yaw, pitch, elapsed = 0]) => {
      studio.sound.elapsed = elapsed
      if (
        studio.blocks.some(([l, r, b, f]) => x > l - 0.215 && x < r + 0.215 && z > b - 0.215 && z < f + 0.215)
      )
        throw Error('Test pose intersects a solid at ' + [x, z])
      Object.assign(player, { x, z, yaw, pitch })
      nextFrame(time)
      // Force both paths to rebuild the map even on the train's clearing frame.
      if (elapsed) renderer.shadowMap.needsUpdate = true
      const optimized = frame()
      scene.onBeforeRender = scene.onAfterRender = () => {}
      const { hidden, interior } = solids
      solids.interior = () => null
      solids.hidden = () => false
      if (elapsed) renderer.shadowMap.needsUpdate = true
      const reference = frame()
      Object.assign(solids, { hidden, interior })
      Object.assign(scene, { onBeforeRender, onAfterRender })
      let changed = 0,
        max = 0
      for (let i = 0; i < optimized.pixels.length; i += 4) {
        let d = 0
        for (let j = i; j < i + 3; j++) d = Math.max(d, Math.abs(optimized.pixels[j] - reference.pixels[j]))
        max = Math.max(max, d)
        if (d > 2) changed++
      }
      return {
        changed,
        max,
        saved: reference.triangles - optimized.triangles,
        calls: reference.calls - optimized.calls,
        images: changed ? [optimized.image, reference.image] : [],
      }
    }
  })
  let saved = 0
  const bad = []
  const poses = {
    salon: [-8.7, 15.5, 0, 0.05],
    salonLeft: [-6.7, 15.5, 0.64, 0.08],
    salonRight: [-10.75, 15.5, -0.64, -0.12],
    puddles: [0.82, 12.48, -0.55, -0.72],
    indoorTrain: [21, 28.27, 0, -0.035, 17.5],
    indoorClear: [21, 28.27, 0, -0.035, 26],
    trainCast: [0.82, 12.48, 0.086, -0.047, 17.5],
    trainGone: [0.82, 12.48, 0.086, -0.047, 26],
    street: [0.82, 12.48, 0.086, -0.047],
    alley: [0.49, 10.89, 0.18, -0.051],
    bookshop: [-8.71, -12.09, Math.PI, -0.03],
    avenue: [-87, 32.6, -1.54, 0],
    records: [2.42, 14.6, -1.22, -0.08],
    counter: [9.48, 11.75, 1.55, -0.18],
    sidewalk: [19.4, 31.94, -1.24, -0.312],
    glass: [18.19, 32.16, -0.24, -0.045],
    inside: [21, 28.27, Math.PI, -0.068],
    pan: [22.12, 28.63, 2.38, -0.079],
    inward: [21, 28.27, 0, -0.035],
    low: [21.01, 29.73, -0.013, -1.21],
    reverse: [21, 28.26, Math.PI, -0.05],
    eastDeck: [76.05, 28.25, -0.26, -0.08],
    lanterns: [-87.18, 28.48, 2.95, -0.2],
    bins: [6.86, 11.7, -1.57, -0.21],
    food: [7.28, 19.25, 1.53, -0.175],
    dryers: [-7.2, -22.25, -1.57, -0.038],
    west: [-71, -4.5, 1.5, -0.04],
    east: [61, 15, 0, -0.045],
  }
  for (const [name, pose] of Object.entries(poses)) {
    const { images, ...delta } = await page.evaluate((p) => compareAt(p), pose)
    console.log(name, delta)
    if (images.length) {
      mkdirSync('shots', { recursive: true })
      images.forEach((s, i) =>
        writeFileSync('shots/visibility-' + name + '-' + i + '.png', Buffer.from(s, 'base64')),
      )
      bad.push(name)
    }
    saved += delta.saved
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(bad, [])
  assert.ok(saved > 0)
} finally {
  await browser.close()
}
