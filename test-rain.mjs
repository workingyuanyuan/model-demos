import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { openPage, manualFrames } from './test-page.mjs'

// Look toward the glass with the bus behind the camera. The only optical
// path from the bus to the centre of this frame is via the reflected view.
const { browser, page, errors } = await openPage({
  viewport: { width: 640, height: 360 },
  reducedMotion: 'reduce',
})
try {
  await manualFrames(page)
  await page.goto(process.argv[2] || 'http://localhost:5173/')
  await page.waitForFunction(() => window.studio && window.nextFrame)
  await page.keyboard.press('a')
  await page.waitForFunction(() => studio.sound.buffers.size === 19)
  const result = await page.evaluate(() => {
    const { player: p, tracks, renderer, traffic, blocks, scene } = studio
    const canvas = renderer.domElement
    const images = {}
    const clock = performance.now()
    const runTraffic = traffic.update
    traffic.update = () => runTraffic(4.04)
    if (!blocks.some(([l, r, b, f]) => l < 68 && r > 68 && b < 27.8 && f > 27.8))
      throw Error('A view from inside the solid apartment building is accessible')
    function frame(name) {
      nextFrame(clock)
      images[name] = canvas.toDataURL('image/jpeg', 0.96).split(',')[1]
    }
    function centre() {
      const gl = renderer.getContext()
      const pixels = new Uint8Array(160 * 72 * 4)
      gl.readPixels(canvas.width / 2 - 80, canvas.height / 2 - 36, 160, 72, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      return pixels
    }
    Object.assign(p, { x: 18.19, z: 32.16, yaw: -0.24, pitch: -0.045 })
    frame('bus')
    const on = centre()
    traffic.bus.visible = false
    frame('empty')
    const off = centre()
    traffic.bus.visible = true
    function difference(before, after, threshold = 5) {
      let changed = 0
      for (let i = 1; i < before.length; i += 4) if (Math.abs(before[i] - after[i]) > threshold) changed++
      return changed
    }
    const changed = difference(on, off)
    // Walk in from the pavement. Nothing in the test writes to the mark pool.
    Object.assign(p, { x: 21, z: 32.24, yaw: 0, pitch: -0.1 })
    const key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }))
    let t = 0
    // Do not wind back the wet transfer when drawing a frozen frame
    // after walking with independent input ticks.
    const walk = p.tick
    p.tick = (dt, elapsed) => walk(dt, Math.max(elapsed, t))
    const steps = []
    const playStep = studio.sound.step.bind(studio.sound)
    studio.sound.step = (...args) => {
      steps.push(args)
      playStep(...args)
    }
    key('KeyW', true)
    for (let i = 0; i < 150 && p.z > 30.04; i++) p.tick(0.025, (t += 0.025))
    key('KeyW', false)
    for (let i = 0; i < 30; i++) p.tick(0.025, (t += 0.025))
    const onMat = tracks.marks.filter((o) => o.visible && o.userData.mat)
    if (onMat.length !== 2 || onMat[0].scale.x === onMat[1].scale.x)
      throw Error('Missing second foot on the mat')
    if (steps.filter(([, mat]) => mat).length !== 2 || !(steps.at(-1)[2] < steps.at(-2)[2]))
      throw Error('Missing soft second step')
    const [front, back] = onMat
    if (back.userData.time - front.userData.time < 0.31 || front.position.z + 0.03 >= back.position.z)
      throw Error('Trailing shoe missed its own contact time or place')
    if (front.userData.amount <= back.userData.amount || back.material.uniforms.age.value < 0.23)
      throw Error('Expected a lighter, developed trailing imprint')
    const stopped = steps.length
    p.pitch = -1.37
    frame('stopped')
    // Eleven floors, three worktops and both walls behind the photo
    // shelves share one atlas. Check the geometry after scene batching.
    const mapped = new Map(),
      tiles = new Set()
    scene.traverse((o) => {
      if (o.material?.aoMap?.name !== 'shop contacts') return
      const uv = o.geometry.attributes.uv1
      for (let j = 0; j < uv.count; j++) {
        const x = uv.getX(j),
          y = uv.getY(j)
        if (x || y) tiles.add(Math.floor(x * 4) + 4 * Math.floor(y * 4))
      }
      mapped.set(o.material, o.material.aoMapIntensity)
    })
    if (tiles.size !== 16) throw Error('Missing receiver in the contact atlas: ' + [...tiles])
    const readFloor = () => {
      const gl = renderer.getContext()
      const a = new Uint8Array(640 * 360 * 4)
      gl.readPixels(0, 0, 640, 360, gl.RGBA, gl.UNSIGNED_BYTE, a)
      return a
    }
    const shaded = readFloor()
    for (const material of mapped.keys()) material.aoMapIntensity = 0
    frame('bare')
    const shade = difference(shaded, readFloor())
    if (shade < 500) throw Error('No shadow under the cabinets: ' + shade)
    for (const [material, strength] of mapped) material.aoMapIntensity = strength
    for (let i = 0; i < 160; i++) {
      p.yaw = (2 * Math.PI * i) / 160
      p.tick(0.025, (t += 0.025))
    }
    if (steps.length !== stopped || tracks.marks.filter((o) => o.visible).length !== 2)
      throw Error('Turning in place produced another contact')
    Object.assign(p, { yaw: 0, pitch: -0.1 })
    key('KeyW', true)
    for (let i = 0; i < 220 && p.z > 28.33; i++) p.tick(0.025, (t += 0.025))
    key('KeyW', false)
    for (let i = 0; i < 20; i++) p.tick(0.025, (t += 0.025))
    if (p.z > 28.5) throw Error('Door blocked')
    const marks = tracks.marks.filter((o) => o.visible)
    if (!marks.some((o) => o.userData.mat && o.position.y > 0.062)) throw Error('Dry mat')
    if (!marks.some((o) => o.scale.x < 0) || !marks.some((o) => o.scale.x > 0)) throw Error('Missing foot')
    const mat = marks.find((o) => o.userData.mat)
    const first = mat.material.opacity
    p.yaw = Math.PI - 0.13
    p.pitch = -0.79
    frame('reverse-mat')
    p.pitch = -0.05
    frame('reverse-street')
    let reverse = false
    scene.traverse((o) => {
      if (o.isMesh && o.layers.isEnabled(3) && o.material.uniforms.live.value > 0) reverse = true
    })
    if (!reverse) throw Error('Glass not reflecting from inside')
    // Look back through the door. The two deliveries share a lane
    // but move in the opposite direction to the bus.
    const { body: van } = traffic.vehicles.find((v) => v.body.name === 'florist')
    p.yaw = Math.PI
    traffic.update = () => runTraffic(14.07)
    frame('delivery')
    const passing = centre()
    van.visible = false
    frame('clear')
    const delivery = difference(passing, centre())
    van.visible = true
    if (studio.sound.engines.size !== 4) throw Error('Missing moving emitter')
    tracks.update(t + 25)
    if (mat.material.opacity >= first || !mat.visible) throw Error('Abrupt evaporation')
    tracks.update(t + 50)
    if (tracks.marks.some((o) => o.visible)) throw Error('Permanent footprints')
    // Exact mid-turn pose from the first 24 Hz survey. A 333 m pavement
    // edge used to pierce the opaque wooden cabinet at this angle.
    traffic.update = () => runTraffic(4.04)
    const tick = p.tick
    Object.assign(p, { x: 21.0192, z: 28.34957, yaw: 1.9260496, pitch: -0.013569 })
    p.tick = (dt, t) => {
      const room = tick(dt, t)
      studio.camera.position.y = 1.5592475
      studio.camera.rotation.z = 0.0162754
      return room
    }
    frame('turn')
    p.tick = tick
    const gl = renderer.getContext()
    const pixels = new Uint8Array(640 * 360 * 4)
    gl.readPixels(0, 0, 640, 360, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    let lit = 0
    for (let x = 155; x < 260; x++) {
      const y = Math.round(442.6 - 0.629 * x)
      for (let dy = -3; dy <= 3; dy++) {
        const i = 4 * ((359 - y + dy) * 640 + x)
        if (pixels[i] > 148 && pixels[i + 1] > 125) {
          lit++
          break
        }
      }
    }
    if (lit > 12) throw Error('Light through the cabinet at mid-turn: ' + lit)
    // Keep the traffic, sky and shadows fixed. Switch only the moving
    // diffuse lamp footprints on the wet road, separate from reflection.
    Object.assign(p, { x: 25.6, z: 33.84, yaw: Math.PI, pitch: -0.36 })
    frame('road-lit')
    const light = centre()
    traffic.update = () => {
      runTraffic(4.04)
      for (const beam of traffic.lamps) beam.x = -990
    }
    frame('road-unlit')
    const lamps = difference(light, centre(), 1)
    return { images, changed, delivery, lamps, shade, contacts: marks.length }
  })
  // Read the two halves of a real sole at three instants in isolation.
  // WebGL readback starts at the bottom of the image, where the heel is.
  const pressure = await page.evaluate(() => {
    const { THREE: T, tracks, renderer } = studio
    const foot = tracks.marks.find((o) => o.userData.mat).clone()
    foot.visible = true
    foot.rotation.y = 0
    foot.material = foot.material.clone()
    foot.material.uniforms.moisture.value = 1
    const { x, z } = foot.position
    const camera = new T.OrthographicCamera(-0.072, 0.072, 0.16, -0.16, 0.1, 2)
    camera.position.set(x, 1, z)
    camera.up.set(0, 0, -1)
    camera.lookAt(x, 0, z)
    const probe = new T.Scene()
    probe.background = new T.Color(0xffffff)
    probe.add(foot)
    const target = new T.WebGLRenderTarget(72, 160)
    const pixels = new Uint8Array(72 * 160 * 4)
    const previous = renderer.getRenderTarget()
    renderer.setRenderTarget(target)
    const result = [0, 0.095, 0.32].map((age) => {
      foot.material.uniforms.age.value = age
      renderer.render(probe, camera)
      renderer.readRenderTargetPixels(target, 0, 0, 72, 160, pixels)
      const halves = [0, 0]
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i] < 235) halves[Number(i >= pixels.length / 2)]++
      return halves
    })
    renderer.setRenderTarget(previous)
    target.dispose()
    foot.material.dispose()
    return result
  })
  console.log('Heel and toe at 0, 95 and 320 ms', pressure)
  assert.deepEqual(pressure[0], [0, 0])
  assert.ok(pressure[1][0] > 100 && pressure[1][1] < pressure[1][0] / 10)
  assert.ok(pressure[2][0] >= pressure[1][0] && pressure[2][1] > 500)
  // Drive the actual luminance pyramid with a grey card. Always read the
  // same neutral frame with zero elapsed time so direct light, scatter and
  // the card itself stay identical. Only the previous light can change it.
  const meter = await page.evaluate(async () => {
    const { post } = await import('/src/post.js')
    const { THREE: T, renderer, camera, scene } = studio
    const key = scene.children.find((o) => o.isDirectionalLight && o.castShadow)
    const gl = renderer.getContext()
    const target = new T.WebGLRenderTarget(64, 36, {
      type: T.HalfFloatType,
      depthTexture: new T.DepthTexture(64, 36),
    })
    renderer.setSize(64, 36, false)
    const card = new T.Scene()
    card.background = new T.Color()
    const finish = post(renderer, target, key)
    const value = new Uint8Array(4)
    function expose(light, dt, archive = false) {
      card.background.setScalar(light)
      renderer.setRenderTarget(target)
      renderer.render(card, camera)
      finish(camera, 1, false, archive, dt)
      gl.readPixels(32, 18, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, value)
      return value[1]
    }
    const read = () => expose(0.11, 0)
    const start = read()
    expose(0.002, 0.1)
    const rising = read()
    for (let n = 0; n < 12; n++) expose(0.002, 0.1)
    const dark = read()
    expose(3, 0)
    const held = read()
    expose(3, 0.1)
    const falling = read()
    for (let n = 0; n < 12; n++) expose(3, 0.1)
    const sun = read()
    expose(3, 0.1, true)
    const cut = read()
    target.dispose()
    return { start, rising, dark, held, falling, sun, cut }
  })
  console.log('Grey card response', meter)
  assert.ok(meter.start > 0 && meter.rising > meter.start && meter.dark > meter.rising)
  assert.equal(meter.held, meter.dark)
  assert.ok(meter.dark - meter.falling > meter.rising - meter.start)
  assert.ok(meter.falling > meter.sun && meter.sun < meter.start)
  assert.equal(meter.cut, meter.start)
  mkdirSync('shots', { recursive: true })
  for (const [name, jpg] of Object.entries(result.images))
    writeFileSync('shots/rain-' + name + '.jpg', Buffer.from(jpg, 'base64'))
  assert.deepEqual(errors, [])
  console.log('Contact atlas covered all sixteen surfaces. Floor samples:', result.shade)
  console.log('Van and headlamp samples', result.delivery, result.lamps)
  assert.ok(result.delivery > 100, 'Missing delivery at the counter')
  assert.ok(result.lamps > 40, 'No diffuse headlamp response on the road')
  assert.ok(result.changed > 500, 'Missing bus in the glass: ' + result.changed)
  console.log('Bus changed', result.changed, 'of 11520 green samples. Wet contacts:', result.contacts)
} finally {
  await browser.close()
}
