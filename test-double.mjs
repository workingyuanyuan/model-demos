import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { openPage, manualFrames } from './test-page.mjs'

// The route uses the same input handlers, geometry, collision and optical
// registration as the game. Keep the real frames separate from the
// fast-forwarded walking loop so even a software renderer can run this test.
const { browser, page, errors } = await openPage({
  viewport: { width: 768, height: 432 },
  hasTouch: true,
})
try {
  page.on('pageerror', console.error)
  await manualFrames(page)
  await page.goto(process.argv[2] || 'http://localhost:5173/')
  await page.waitForFunction(() => window.studio && window.nextFrame, null, { timeout: 180000 })
  await page.tap('canvas', { position: { x: 550, y: 200 } })
  await page.waitForFunction(() => studio.sound.buffers.size === 19)
  const result = await page.evaluate(() => {
    const { camera, player: p, double: d, sound, scene, renderer, blocks, story } = studio
    if (!d.exposed || d.ready || d.copies) throw Error('Unexpected first print')
    const frames = {},
      events = [],
      steps = []
    sound.oneShot = (name, options) => {
      events.push([name, options.rate, options.position])
    }
    sound.step = (surface) => steps.push(surface)
    const tick = 0.025
    let time = 0,
      now = performance.now()
    function advance(n = 1) {
      for (let i = 0; i < n; i++) {
        time += tick
        p.tick(tick, time)
        d.update(tick, time, p, camera, story)
        story.update(tick, time, p, camera, blocks)
      }
    }
    function frame(name) {
      nextFrame((now += 100))
      frames[name] = renderer.domElement.toDataURL('image/jpeg', 0.93).split(',')[1]
    }
    const key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }))
    function walk(x, z) {
      p.yaw = Math.atan2(p.x - x, p.z - z)
      const delta = () => Math.hypot(p.x - x, p.z - z)
      key('KeyW', true)
      for (let n = 0; n < 4900 && delta() > 0.13; n++) advance()
      key('KeyW', false)
      advance(24)
      if (delta() > 0.22) throw Error(JSON.stringify({ destination: [x, z], blocked: [p.x, p.z] }))
    }
    function look(x, y, z) {
      p.yaw = Math.atan2(p.x - x, p.z - z)
      p.pitch = Math.atan2(y - 1.56, Math.hypot(x - p.x, z - p.z))
      advance(18)
    }
    function shoot(touch = false) {
      if (touch) document.querySelector('#shoot').click()
      else {
        key('KeyE', true)
        key('KeyE', false)
      }
      advance(3)
    }
    function check(values) {
      if (d.positions.join() !== values.join()) throw Error('Expected ' + values + ', saw ' + d.positions)
      if (d.ready !== values.every((n) => n === 0)) throw Error('Bad registration')
      if (story.phase !== 'sleeve' || story.count) throw Error('Changed the original ending path')
    }
    function visit(x, floor) {
      walk(x, 33.4)
      walk(x, 28.28)
      if (steps.at(-1) !== floor) throw Error('Bad floor at ' + x + ' ' + steps.at(-1))
      look(x, 1.36, 27)
      if (!d.aimed || d.progress < 1) throw Error('Not aimed at ' + x)
    }
    walk(1.93, 11.74)
    look(3.08, 1.21, 9.96)
    advance(40)
    shoot()
    if (d.copies || !d.mapOpen) throw Error('Expected a route plate, not a print')
    shoot()
    if (d.mapOpen) throw Error('Route plate stuck open')
    walk(0, 12.48)
    walk(0, 33.4)
    visit(21, 'tile')
    for (const [x, y] of [
      [20.88, 1.003],
      [21.11, 1.124],
      [21, 1.86],
    ]) {
      look(x, y, 27.02)
      if (d.aimed) throw Error('An indicator or sign was treated as a knob')
      shoot()
      check([-2, 1, 2])
    }
    look(21, 1.3, 30)
    shoot()
    check([-2, 1, 2])
    look(20.414, 1.335, 27)
    shoot(true)
    check([-2, 0, 2])
    walk(21, 33.4)
    visit(76, 'tile')
    frame('projector')
    const eastSound = () => events.findLast(([name, , pos]) => name === 'gears' && pos?.[0] === 76)?.[1]
    const before = eastSound()
    shoot()
    check([-2, 0, -2])
    shoot()
    shoot()
    check([-2, 0, 0])
    walk(76, 33.4)
    walk(-87, 33.4)
    look(-87, 1.38, 29.8)
    frame('west')
    const windows = []
    scene.traverse((mesh) => {
      if (!mesh.isMesh || !mesh.layers.isEnabled(3) || mesh.position.x > -82) return
      windows.push(mesh.material.uniforms.live.value)
    })
    if (!windows.some((live) => live > 0)) throw Error('The western glazing missed the camera')
    walk(-87, 28.28)
    if (steps.at(-1) !== 'wood') throw Error('Lantern workshop flooring')
    look(-87, 1.36, 27)
    shoot(true)
    shoot()
    check([0, 0, 0])
    // Deliberately overshoot. The wrong setting must propagate too.
    shoot()
    check([1, 0, 0])
    look(-87.586, 1.335, 27)
    shoot()
    check([0, 0, 0])
    look(-87.586, 1.335, 27)
    shoot()
    walk(-87, 33.4)
    visit(76, 'tile')
    const after = eastSound()
    if (!before || !after || before === after)
      throw Error('Western carrier did not change the eastern transport')
    walk(76, 33.4)
    visit(-87, 'wood')
    shoot()
    check([0, 0, 0])
    walk(-87, 33.4)
    walk(0, 33.4)
    walk(0, 11.74)
    walk(1.93, 11.74)
    look(3.08, 1.21, 9.96)
    if (!d.aimed) throw Error('The easel did not wake up')
    shoot()
    if (d.exposed || d.copies !== 1) throw Error('No shutter release')
    shoot()
    if (d.copies !== 1) throw Error('Double charge')
    frame('return')
    if (!d.exposed) throw Error('No image developed')
    advance(60)
    frame('print')
    const ring = document.querySelector('#focus')
    const album = document.querySelector('#album')
    const hints = document.querySelector('#hints')
    if (ring.hidden || !ring.textContent.endsWith('重拍') || !album.classList.contains('unseen'))
      throw Error('The first print needs distinct review and retake controls')
    hints.checked = false
    studio.showHint(p, story, d)
    if (!ring.hidden || album.classList.contains('unseen')) throw Error('Hints ignored')
    hints.checked = true
    key('KeyH', true)
    key('KeyH', false)
    studio.showHint(p, story, d)
    if (d.latest.hidden || !d.latest.isConnected || !document.querySelector('#guide.raised img'))
      throw Error('Review should show both the latest copy and the original sleeve')
    const first = d.latest.toDataURL()
    document.querySelector('#album').click()
    studio.showHint(p, story, d)
    if (!d.latest.hidden || album.classList.contains('unseen'))
      throw Error('Touch album did not put the print away')
    look(0, 1.5, 13)
    studio.showHint(p, story, d)
    if (!ring.hidden) throw Error('Retake is only available in front of the easel')
    look(3.08, 1.21, 9.96)
    studio.showHint(p, story, d)
    if (ring.hidden || !ring.textContent.endsWith('重拍'))
      throw Error('Cannot find retake after looking away')
    shoot(true)
    if (d.copies !== 2) throw Error('The second print was not released')
    frame('recursive')
    if (first === d.latest.toDataURL()) throw Error('Repeated copy missed its own image')
    check([0, 0, 0])
    return { frames, before, after, steps: steps.length }
  })
  assert.deepEqual(errors.slice(0, 1), [])
  mkdirSync('shots', { recursive: true })
  for (const [name, data] of Object.entries(result.frames))
    writeFileSync('shots/double-' + name + '.jpg', Buffer.from(data, 'base64'))
  console.log(
    'Double exposure passed',
    result.steps,
    'steps, projector rate',
    result.before,
    '→',
    result.after,
  )
} finally {
  await browser.close()
}
