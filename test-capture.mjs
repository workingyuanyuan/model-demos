// Fixed steps through the development build. Read back the actual display canvas
// synchronously after each frame (WebGL discards it when control returns to RAF).
import { openPage } from './test-page.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const [url = 'http://localhost:5173/', tag = 'run', mode = 'bench'] = process.argv.slice(2)
const out = 'shots/' + tag
mkdirSync(out, { recursive: true })
const width = Number(process.env.WIDTH || 864)
const { browser, page, errors } = await openPage({
  viewport: { width, height: Math.round((width * 9) / 16) },
})
try {
  page.on('pageerror', console.error)
  await page.addInitScript(() => {
    const schedule = window.requestAnimationFrame
    window.requestAnimationFrame = (callback) => {
      if (callback.name !== 'draw') return schedule(callback)
      window.nextFrame = callback
      return 1
    }
  })
  await page.goto(url)
  await page.waitForFunction(() => window.studio && window.nextFrame, null, { timeout: 180000 })
  await page.keyboard.press('a')
  await page.waitForFunction(() => studio.sound.buffers.size === 19)
  await page.evaluate(() => {
    window.now = performance.now()
    const { renderer } = studio
    renderer.info.autoReset = false
    window.advance = (dt, pose) => {
      const { player, camera } = studio
      if (pose) {
        const [x, z, yaw, pitch] = pose
        Object.assign(player, { x, z, yaw, pitch })
      }
      renderer.info.reset()
      const t = performance.now()
      nextFrame((window.now += dt))
      // Include the GPU fence, exclude JPEG compression and file I/O.
      const gl = renderer.getContext()
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
      const ms = performance.now() - t
      const { calls, triangles } = renderer.info.render
      const image = renderer.domElement.toDataURL('image/jpeg', 0.96).split(',')[1]
      return { ms, calls, triangles, image, at: camera.position.toArray() }
    }
  })
  const results = []
  async function frame(name, pose, dt = 100) {
    const { image, ...sample } = await page.evaluate(([dt, pose]) => advance(dt, pose), [dt, pose])
    writeFileSync(out + '/' + name + '.jpg', Buffer.from(image, 'base64'))
    results.push({ name, ...sample })
    console.log(
      name,
      Math.round(sample.ms),
      sample.calls,
      sample.triangles,
      sample.at.map((v) => v.toFixed(2)).join(','),
    )
  }
  if (mode === 'bench') {
    const route = [
      ['street', 0.82, 12.48, 0.086, -0.047],
      ['records', 2.42, 14.6, -1.22, -0.08],
      ['threshold', 4.75, 11.75, -1.57, -1.07],
      ['counter', 9.48, 11.75, 1.55, -0.18],
      ['east', 61, 15, 0, -0.045],
      ['west', -71, -4.5, 1.5, -0.04],
      ['boulevard', 21, 33.6, 0, -0.03],
    ]
    for (let i = 0; i < 3; i++) {
      for (const [id, ...pose] of route) await frame(id + i, pose)
    }
  }
  writeFileSync(out + '/metrics.json', JSON.stringify({ width, results }, null, 2))
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
