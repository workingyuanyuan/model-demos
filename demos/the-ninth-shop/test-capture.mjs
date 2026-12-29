// Fixed steps through the development build. Read back the actual display canvas
// synchronously after each frame (WebGL discards it when control returns to RAF).
import { openPage, manualFrames } from './test-page.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const [url = 'http://localhost:5173/', tag = 'run', mode = 'bench'] = process.argv.slice(2)
const out = 'shots/' + tag
assert.ok(['bench', 'tour', 'survey'].includes(mode))
const fps = Number(process.env.FPS || 30)
if (mode !== 'bench') assert.ok(Number.isInteger(fps) && fps >= 10 && fps <= 60)
mkdirSync(out, { recursive: true })
const width = Number(process.env.WIDTH || 864)
const { browser, page, errors } = await openPage({
  viewport: { width, height: Math.round((width * 9) / 16) },
})
try {
  page.on('pageerror', console.error)
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().slice(0, 400))
  })
  await manualFrames(page)
  await page.goto(url)
  await page.waitForFunction(() => window.studio && window.nextFrame, null, { timeout: 180000 })
  const readyMs = await page.evaluate(() => performance.now())
  await page.keyboard.press('a')
  await page.waitForFunction(() => studio.sound.buffers.size === 19)
  const environment = await page.evaluate(() => {
    const context = studio.renderer.getContext()
    const info = context.getExtension('WEBGL_debug_renderer_info')
    return {
      renderer: context.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : context.RENDERER),
      height: context.drawingBufferHeight,
      width: context.drawingBufferWidth,
    }
  })
  environment.browser = browser.version()
  assert.equal(environment.width, width)
  assert.equal(environment.height, Math.round((width * 9) / 16))
  await page.evaluate(() => {
    window.now = performance.now()
    const { renderer } = studio
    renderer.info.autoReset = false
    window.advance = (dt, pose, render = true) => {
      const { player, camera } = studio
      if (pose) {
        const [x, z, yaw, pitch] = pose
        if (
          studio.blocks.some(
            ([l, r, b, f]) => x > l - 0.215 && x < r + 0.215 && z > b - 0.215 && z < f + 0.215,
          )
        )
          throw Error('Tripod would intersect a solid at ' + [x, z])
        Object.assign(player, { x, z, yaw, pitch })
      }
      renderer.info.reset()
      const t = performance.now()
      // In survey mode only, skip rasterisation between inspection frames.
      const draw = renderer.render
      if (!render) renderer.render = () => {}
      nextFrame((window.now += dt))
      renderer.render = draw
      if (!render) return {}
      // Include the GPU fence, exclude JPEG compression and file I/O.
      const gl = renderer.getContext()
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
      const ms = performance.now() - t
      const { calls, triangles } = renderer.info.render
      const image = renderer.domElement.toDataURL('image/jpeg', 0.96).split(',')[1]
      return {
        ms,
        calls,
        triangles,
        image,
        at: camera.position.toArray(),
        orientation: camera.quaternion.toArray(),
        fov: camera.fov,
      }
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
    // The baseline has no turn-induced roll. These instantaneous changes
    // between tripod poses are not player turns. Preserve the same idle bob.
    await page.evaluate(() => {
      const { player, camera } = studio
      const tick = player.tick
      player.tick = (dt, t) => {
        const inside = tick(dt, t)
        camera.rotation.z = 0
        return inside
      }
    })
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
  if (mode === 'tour' || mode === 'survey') {
    const count = Math.round(fps * 19.5)
    // The only spawn override. Move using normal keyboard events thereafter.
    await page.evaluate(
      async ([fps, count]) => {
        const { player: p, sound } = studio
        Object.assign(p, { x: 16.92, z: 32.35, yaw: -1.13, pitch: 0.04 })
        const on = new Set()
        const key = (code, press) => {
          if (press === on.has(code)) return
          if (press) on.add(code)
          else on.delete(code)
          window.dispatchEvent(new KeyboardEvent(press ? 'keydown' : 'keyup', { code }))
        }
        const ease = (t, a, b) => {
          const x = Math.max(0, Math.min(1, (t - a) / (b - a)))
          return x * x * (3 - 2 * x)
        }
        window.input = (i) => {
          const t = i / fps
          key('KeyD', t >= 2.66 && p.x < 20.9 && t < 5.86)
          key(
            'KeyW',
            (t >= 5.78 && t < 8.08 && p.z > 30.07) ||
              (t >= 8.5 && t < 10.15 && p.z > 28.47) ||
              (t >= 14.66 && t < 18.13 && p.z < 33.16),
          )
          p.yaw =
            -1.13 +
            1.13 * ease(t, 0.14, 3.13) +
            0.156 * (ease(t, 3.32, 4.38) - ease(t, 4.43, 5.72)) +
            Math.PI * ease(t, 10.62, 13.45) +
            0.085 * (ease(t, 13.53, 14.12) - ease(t, 14.23, 14.68)) -
            1.48 * ease(t, 16.93, 19.45)
          p.pitch =
            0.078 -
            0.162 * ease(t, 0.65, 2.95) -
            1.296 * ease(t, 5.72, 7.45) +
            1.33 * ease(t, 8.34, 9.92) +
            0.058 * (ease(t, 10.84, 11.47) - ease(t, 11.47, 13.26)) -
            0.548 * (ease(t, 14.31, 15.44) - ease(t, 15.59, 16.67)) -
            0.096 * ease(t, 14.23, 16.56) +
            0.155 * ease(t, 16.69, 19.34)
        }
        // Keep Web Audio on the same sample clock as the game even on a host
        // where a single software WebGL frame takes longer than the chosen dt.
        const rate = 48000
        await sound.ctx.close()
        const mix = new OfflineAudioContext(2, Math.ceil((count * rate) / fps), rate)
        sound.loops.clear()
        sound.setup(mix)
        for (const [id, buffer] of sound.buffers) sound.beginLoops(id, buffer)
        // Offline contexts pause at quantum boundaries for input. Audio logic
        // normally runs only in a live, resumed context.
        Object.defineProperty(mix, 'state', { get: () => 'running' })
        const wait = mix.suspend(0)
        const result = mix.startRendering()
        await wait
        window.audioStep = async (i) => {
          if (i < count - 1) {
            const next = mix.suspend((i + 1) / fps)
            await mix.resume()
            await next
          } else {
            await mix.resume()
            const buffer = await result
            const l = buffer.getChannelData(0),
              r = buffer.getChannelData(1)
            const samples = new Int16Array(buffer.length * 2)
            for (let j = 0; j < buffer.length; j++) {
              samples[2 * j] = Math.max(-1, Math.min(1, l[j])) * 32767
              samples[2 * j + 1] = Math.max(-1, Math.min(1, r[j])) * 32767
            }
            const bytes = new Uint8Array(samples.buffer)
            let data = ''
            for (let i = 0; i < bytes.length; i += 16384)
              data += String.fromCharCode(...bytes.subarray(i, i + 16384))
            return btoa(data)
          }
        }
      },
      [fps, count],
    )
    for (let i = 0; i < count; i++) {
      const render = mode === 'tour' || i % Math.round(fps * 0.6) === 0
      const { audio, ...sample } = await page.evaluate(
        async ([i, dt, render]) => {
          input(i)
          const sample = advance(dt, null, render)
          if (render) {
            const { tracks, player, traffic, story } = studio
            if (story.cut) throw Error('Unexpected cut')
            sample.tick = i
            const wet = tracks.marks.filter((o) => o.visible && o.userData.mat)
            sample.mat = wet.filter((o) => o.material.uniforms.age.value > 0.02).length
            const plant = wet.find((o) => o.material.uniforms.age.value === 0)
            if (plant) sample.contact = { at: plant.position.toArray(), water: plant.userData.amount }
            sample.aim = [player.yaw, player.pitch]
            sample.bus = traffic.bus.position.x
            sample.delivery = traffic.vehicles.find((v) => v.body.name === 'florist').body.position.x
          }
          return { ...sample, audio: await audioStep(i) }
        },
        [i, 1000 / fps, render],
      )
      if (audio) writeFileSync(out + '/sound.s16', Buffer.from(audio, 'base64'))
      if (!render) continue
      const { image, ...data } = sample
      const name = String(results.length).padStart(4, '0')
      results.push({ name, ...data })
      writeFileSync(out + '/' + name + '.jpg', Buffer.from(image, 'base64'))
      console.log(
        name,
        i,
        Math.round(data.ms),
        data.calls,
        data.triangles,
        data.at.map((v) => v.toFixed(2)).join(','),
      )
    }
    assert.ok(
      results.some((s) => s.at[2] < 28.55),
      'Did not reach the counter',
    )
    assert.ok(
      results.some((s) => s.mat >= 2 && s.aim[1] < -1.2),
      'Both wet feet should be visible on the mat while looking down',
    )
    assert.ok(
      results.some((s) => s.at[2] < 28.55 && s.aim[0] > 3),
      'No return view',
    )
    assert.ok(results.at(-1).at[2] > 33, 'Did not return to the pavement')
    if (mode === 'tour') {
      assert.equal(results.length, count)
      const feet = results.filter((s) => s.contact && s.aim[1] < -1.2)
      assert.equal(feet.length, 2, 'Expected two wet contacts while stopping')
      const [first, second] = feet
      assert.ok((second.tick - first.tick) / fps > 0.3)
      assert.ok(first.contact.water > second.contact.water, 'Expected a lighter second mark')
      assert.ok(results.some((s) => s.tick > first.tick && s.tick < second.tick && s.mat === 1))
      assert.ok(
        results.some((s) => s.at[2] > 31 && s.aim[1] > -0.3 && Math.abs(s.bus - s.at[0]) < 0.4),
        'No bus crossing while walking by the display',
      )
      assert.ok(
        results.some((s) => s.at[2] < 28.55 && s.aim[0] > 3 && Math.abs(s.delivery - s.at[0]) < 0.6),
        'No delivery visible on the return',
      )
      for (const [i, s] of results.entries()) {
        assert.equal(s.tick, i)
        assert.ok(s.calls > 0 && s.triangles > 0, 'Empty frame')
        if (i === 0) continue
        const a = results[i - 1].at
        // Limit displacement to walking speed plus eye sway and bob.
        assert.ok(Math.hypot(...a.map((v, j) => v - s.at[j])) < 2.2 / fps, 'Camera jump at ' + i)
      }
    }
  }
  const resources = await page.evaluate(() => {
    const { memory, programs } = studio.renderer.info
    return { ...memory, programs: programs.length }
  })
  const metadata = mode === 'bench' ? { readyMs, resources } : { mode, fps, sampleRate: 48000 }
  writeFileSync(out + '/metrics.json', JSON.stringify({ width, environment, ...metadata, results }, null, 2))
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
