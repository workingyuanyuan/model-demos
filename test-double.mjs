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
  // Mix a real projector clip on the audio clock. Verify that its ongoing
  // signal moves to the doorway, loses treble and dies away on exit.
  const transport = await page.evaluate(async () => {
    const { asset } = await import('/src/assets.js')
    const Soundscape = studio.sound.constructor
    const rate = 48000
    const mix = new OfflineAudioContext(2, 3 * rate, rate)
    const response = await fetch(asset('sfx/gears.mp3'))
    const buffer = await mix.decodeAudioData(await response.arrayBuffer())
    const sound = new Soundscape()
    sound.setup(mix)
    sound.buffers.set('gears', buffer)
    Object.defineProperty(mix, 'state', { get: () => 'running' })
    const position = [76, 1.64, 26.8]
    sound.update(0, 76, 1.56, 28.28, 0, 1, ['eastPrint', 76, 30.45, 3.6, 5.3])
    sound.oneShot('gears', { position, volume: 0.168, rate: 0.68, cue: 'transport' })
    const voice = sound.cues.get('transport')
    const sample = () => [voice.gain.gain.value, voice.tone.frequency.value, voice.pan.positionZ.value]
    const first = mix.suspend(0.82)
    const done = mix.startRendering()
    await first
    const close = sample()
    sound.update(0.025, 76, 1.56, 33.7, 0, 0, null)
    const second = mix.suspend(1.7)
    await mix.resume()
    await second
    const sidewalk = sample()
    sound.fadeCue('transport')
    await mix.resume()
    const track = await done
    function peak(start, end) {
      let max = 0
      for (let c = 0; c < 2; c++) {
        const channel = track.getChannelData(c)
        for (let i = Math.floor(start * rate); i < end * rate; i++) max = Math.max(max, Math.abs(channel[i]))
      }
      return max
    }
    return { close, sidewalk, playing: peak(0.05, 0.78), tail: peak(2.6, 3), live: sound.cues.size }
  })
  const { close, sidewalk, playing, tail, live } = transport
  assert.ok(close[0] > 0.1 && sidewalk[0] < close[0] / 10)
  assert.ok(close[1] > 12000 && sidewalk[1] < 2500)
  assert.ok(Math.abs(close[2] - 26.8) < 0.02 && Math.abs(sidewalk[2] - 30.45) < 0.02)
  assert.ok(playing > 0.001 && tail < 0.00001 && live === 0)
  console.log('Projector transport', transport)
  await page.tap('canvas', { position: { x: 550, y: 200 } })
  await page.waitForFunction(() => studio.sound.buffers.size === 19)
  const result = await page.evaluate(() => {
    const { camera, player: p, double: d, sound, scene, renderer, blocks, story } = studio
    if (!d.exposed || d.ready || d.copies) throw Error('Unexpected first print')
    const frames = {},
      events = [],
      steps = []
    const play = sound.oneShot.bind(sound)
    sound.oneShot = (name, options) => {
      events.push([name, options.rate, options.position])
      if (options.cue) return play(name, options)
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
    const gears = () => events.filter(([name, , pos]) => name === 'gears' && pos?.[0] === 76).length
    const initial = gears()
    // Four complete cycles over ten seconds. The 10 s sample plays for
    // almost 15 s at the initial rate. Local clicks must not restart it.
    for (let i = 0; i < 20; i++) {
      shoot(i % 2 === 1)
      advance(17)
    }
    check([-2, 0, 2])
    if (gears() - initial > 2 || !sound.cues.has('transport') || sound.cues.size > 3)
      throw Error('Layered projector voices')
    shoot()
    check([-2, 0, -2])
    shoot()
    shoot()
    check([-2, 0, 0])
    walk(76, 33.4)
    walk(66, 33.4)
    if (sound.cues.has('transport')) throw Error('Projector followed the player down the street')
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
