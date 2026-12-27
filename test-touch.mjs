import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { manualFrames, openPage } from './test-page.mjs'

// Start the original hunt, keep a developed clue and finish a parallel
// exposure. No teleports, key events, direct changes to aim, or puzzle writes.
const { browser, page, errors } = await openPage({
  viewport: { width: 844, height: 390 },
  isMobile: true,
  hasTouch: true,
  reducedMotion: 'reduce',
})
try {
  await manualFrames(page)
  await page.goto(process.argv[2] || 'http://localhost:5173/')
  await page.waitForFunction(() => window.studio && window.nextFrame)
  await page.tap('canvas', { position: { x: 470, y: 200 } })
  await page.waitForFunction(() => studio.sound.buffers.size === 19)
  await page.evaluate(() => {
    const { player: p, camera, renderer, sound, showHint, double, story, blocks } = studio
    const surface = renderer.domElement
    if (!matchMedia('(pointer: coarse)').matches) throw Error('Not in touch mode')
    if (document.querySelector('#motion').value !== '0') throw Error('Reduced motion preference lost')
    sound.step = sound.oneShot = () => {}
    let t = 0
    const dt = 0.025
    function step(n) {
      for (let i = 0; i < n; i++) {
        p.tick(dt, (t += dt))
        double.update(dt, t, p, camera, story)
        story.update(dt, t, p, camera, blocks)
      }
      showHint(p, story, double)
    }
    function finger(phase, id, x, y) {
      surface.dispatchEvent(
        new PointerEvent('pointer' + phase, {
          bubbles: true,
          pointerType: 'touch',
          pointerId: id,
          clientX: x,
          clientY: y,
          button: 0,
        }),
      )
    }
    // Split a large turn into drags that fit on the right of the screen.
    function look(yaw, pitch = 0) {
      const dx = Math.atan2(Math.sin(p.yaw - yaw), Math.cos(p.yaw - yaw)) / 0.004
      const dy = (p.pitch - pitch) / 0.004
      const n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 150)
      for (let i = 0; i < n; i++) {
        finger('down', 5, 588, 186)
        finger('move', 5, 588 + dx / n, 186 + dy / n)
        finger('up', 5, 588 + dx / n, 186 + dy / n)
      }
      step(15)
    }
    window.follow = (points) => {
      for (const [x, z] of points) {
        const distance = () => Math.hypot(p.x - x, p.z - z)
        look(Math.atan2(p.x - x, p.z - z))
        finger('down', 4, 144, 231)
        finger('move', 4, 144, 183)
        for (let i = 0; i < 4800 && distance() > 0.13; i++) step(1)
        finger('up', 4, 144, 183)
        step(22)
        if (distance() > 0.2) throw Error('Blocked approaching ' + [x, z] + ' at ' + [p.x, p.z])
      }
    }
    window.aimAt = (x, y, z) =>
      look(Math.atan2(p.x - x, p.z - z), Math.atan2(y - 1.56, Math.hypot(p.x - x, p.z - z)))
    window.look = look
    window.rest = step
    step(12)
  })
  const follow = (...points) => page.evaluate((points) => window.follow(points), points)
  const tap = async (id = 'shoot') => {
    await page.locator('#' + id).tap()
    await page.evaluate(() => {
      window.rest(4)
      if (studio.story.pending >= 0 || !studio.double.exposed) nextFrame(performance.now())
    })
  }

  await follow([0, 13.87], [2.3, 13.87])
  await page.evaluate(() => window.look(-Math.PI / 2, -0.16))
  await tap()
  assert.equal(await page.evaluate(() => studio.story.phase), 'hunt')
  const path = [
    [0, 13.87],
    [0, -6.86],
    [12, -6.86],
    [12, -3.67],
  ]
  await follow(...path, [17.65, -3.67])
  await page.evaluate(() => window.look(0, 0.12))
  await tap()
  const clue = await page.evaluate(() => studio.story.prints[0].toDataURL())
  assert.equal(await page.evaluate(() => studio.story.count), 1)
  await follow(...path.reverse(), [0, 33.4])

  // A different order and a different set of controls from test-double.
  for (const [x, delta] of [
    [-87, 2],
    [76, -2],
    [21, -1],
  ]) {
    await follow([x, 33.4], [x, 28.28])
    await page.evaluate(([x, delta]) => window.aimAt(x + Math.sign(delta) * 0.586, 1.335, 27), [x, delta])
    assert.equal(await page.evaluate(() => studio.double.side), Math.sign(delta))
    for (let i = 0; i < Math.abs(delta); i++) await tap()
    await follow([x, 33.4])
  }
  assert.equal(await page.evaluate(() => studio.double.ready), true)
  await follow([0, 33.4], [0, 11.74], [1.93, 11.74])
  await page.evaluate(() => window.aimAt(3.08, 1.21, 9.96))
  await tap()
  await tap('album')
  await page.evaluate(() => {
    window.rest(60)
    nextFrame(performance.now())
  })
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll('#guide img')).every((im) => im.naturalWidth > 0),
  )
  const state = await page.evaluate(() => {
    const { double, story } = studio
    const sheet = document.querySelector('#contact')
    const { bottom, top } = sheet.getBoundingClientRect()
    const cards = Array.from(document.querySelectorAll('#guide > div'), (el) => el.getBoundingClientRect())
    const gap = Math.min(...cards.map((r) => r.top)) - bottom
    return {
      phase: story.phase,
      count: story.count,
      copies: double.copies,
      attached: sheet === double.latest && !sheet.hidden && top > 0,
      gap,
      cards: cards.length,
      developed: story.prints[0].toDataURL(),
    }
  })
  mkdirSync('shots', { recursive: true })
  await page.screenshot({ path: 'shots/touch-review.png' })
  assert.equal(state.phase, 'hunt')
  assert.equal(state.count, 1)
  assert.equal(state.copies, 1)
  assert.equal(state.cards, 4)
  assert.ok(state.attached)
  assert.equal(await page.locator('#focus').isVisible(), false, 'Reticle covers a photograph')
  assert.ok(state.developed === clue, 'Original print was replaced')
  assert.ok(state.gap > 0, 'Sheets overlap by ' + -state.gap + ' px')
  await tap('album')
  assert.equal(await page.locator('#contact').isVisible(), false)
  assert.equal(await page.locator('#focus').isVisible(), true, 'Reticle did not return after review')
  assert.deepEqual(errors, [])
  console.log(
    'Touch-only route, original negative, new print and album passed. Sheet gap',
    state.gap.toFixed(1),
    'CSS px.',
  )
} finally {
  await browser.close()
}
