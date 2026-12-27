import assert from 'node:assert/strict'
import { openPage, manualFrames } from './test-page.mjs'

const { browser, page, errors } = await openPage()
try {
  await manualFrames(page)
  for (const secret of [false, true]) {
    await page.goto(process.argv[2] || 'http://localhost:5173/')
    await page.waitForFunction(() => window.studio && window.nextFrame, null, { timeout: 180000 })
    assert.equal(await page.locator('#guide').isVisible(), false)
    await page.mouse.click(320, 200)
    await page.evaluate(() => nextFrame(performance.now()))
    await page.locator('#album').waitFor()
    await page.keyboard.press('h')
    await page.evaluate(() => studio.showHint(studio.player, studio.story, studio.double))
    await page.waitForFunction(() => document.querySelector('#guide.raised img')?.naturalWidth > 0)
    await page.keyboard.press('h')
    await page.evaluate(() => studio.showHint(studio.player, studio.story, studio.double))
    await page.waitForFunction(() => !document.querySelector('#guide').classList.contains('raised'))
    await page.waitForFunction(() => studio.sound.buffers.size === 19, null, {
      timeout: 180000,
    })
    const result = await page.evaluate((secret) => {
      const { player: p, story, sound, blocks, camera, showHint } = studio
      let clock = performance.now()
      const render = () => nextFrame((clock += 100))
      const paint = new Map(),
        cabins = []
      studio.scene.traverse((o) => {
        const id = o.material?.userData?.animatedTint
        if (id) paint.set(id, o.material.color)
        if (o.name === 'wheel gondolas') cabins.push([o, o.count])
      })
      function checkLandmarks() {
        const [gate, stage, wheel] = story.taken
        if (paint.get('torii')?.getHex() !== (gate ? 0xd9e9df : 0xc04a21))
          throw Error('The torii lost its animated finish')
        if (paint.get('taiko')?.getHex() !== (stage ? 0x31090a : 0xefe4cd))
          throw Error('The drum skins lost their animated finish')
        if (!cabins.length || cabins.some(([o, n]) => !n || o.count !== (wheel ? 0 : n)))
          throw Error('The gondolas did not follow the print')
      }
      function settleLandmarks() {
        // Run the actual animation callbacks, skipping only the intervening
        // draws. The wheel takes 3.6 s to finish its reversal.
        const draw = studio.renderer.render
        studio.renderer.render = () => {}
        try {
          for (let i = 0; i < 38; i++) render()
        } finally {
          studio.renderer.render = draw
        }
        checkLandmarks()
      }
      checkLandmarks()
      const hud = document.querySelector('#guide')
      function check(phase, count = story.count) {
        showHint(p, story, studio.double)
        if (story.phase !== phase || story.count !== count)
          throw Error(
            JSON.stringify({
              expected: [phase, count],
              phase: story.phase,
              count: story.count,
              at: [p.x, p.z, p.yaw, p.pitch],
            }),
          )
      }
      function inspect(yaw, pitch, phase, count) {
        p.yaw = yaw
        p.pitch = pitch
        step(18)
        key('keydown', 'KeyE')
        key('keyup', 'KeyE')
        step(1)
        if (story.pending >= 0) {
          // A discarded WebGL back buffer would leave a black print even
          // though the story itself still progresses. Expose via draw().
          const slot = story.pending
          render()
          const print = story.prints[slot]
          const rgba = print.getContext('2d').getImageData(0, 0, print.width, print.height).data
          let low = 255,
            high = 0
          for (let i = 1; i < rgba.length; i += 4) {
            low = Math.min(low, rgba[i])
            high = Math.max(high, rgba[i])
          }
          if (high - low < 48 || story.pending !== -1) throw Error('Undeveloped photograph ' + slot)
          settleLandmarks()
        }
        check(phase, count)
        step(16)
      }
      const events = [],
        phases = [],
        start = { x: p.x, z: p.z }
      // Exercise the same state machine with deterministic timesteps, suppressing
      // playback of hundreds of seconds of foley in one browser frame.
      sound.step = () => {}
      sound.oneShot = (name) => {
        events.push(name)
      }
      let time = 0
      const dt = 0.025
      function step(n) {
        for (let i = 0; i < n; i++) {
          time += dt
          p.locked = ['closing', 'sealed', 'unbound'].includes(story.phase)
          p.tick(dt, time)
          studio.double.update(dt, time, p, camera, story)
          story.update(dt, time, p, camera, blocks)
          if (phases.at(-1) !== story.phase) phases.push(story.phase)
        }
      }
      const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code }))
      function tryHiddenAlbum() {
        showHint(p, story, studio.double)
        const album = document.querySelector('#album')
        if (!album.hidden) throw Error('Album available during a cut')
        key('keydown', 'KeyH')
        key('keyup', 'KeyH')
        if (p.review) throw Error('Hidden album queued by keyboard')
        album.click()
        if (p.review) throw Error('Hidden album queued by click')
      }
      function go(x, z) {
        const distance = () => Math.hypot(p.x - x, p.z - z)
        p.yaw = Math.atan2(p.x - x, p.z - z)
        key('keydown', 'KeyW')
        for (let i = 0; i < 4500 && distance() > 0.13; i++) step(1)
        key('keyup', 'KeyW')
        step(25)
        if (distance() > 0.23) throw Error(JSON.stringify({ x, z, at: [p.x, p.z] }))
      }
      const ordinary = () => {
        if (!story.stock.visible || story.archive.visible || story.rack.visible || story.cut)
          throw Error('The collection appeared early')
      }
      // Reproduce the original shortcut, including the old reflection puzzle.
      go(0, -3.65)
      p.yaw = -Math.PI / 2
      p.pitch = -0.54
      step(500)
      inspect(p.yaw, p.pitch, 'sleeve')
      go(3.27, -3.65)
      key('keydown', 'KeyW')
      step(100)
      key('keyup', 'KeyW')
      inspect(-Math.PI / 2, 0, 'sleeve')
      if (p.x >= 3.81 || !blocks.includes(story.gate) || story.aimed || story.apparition.visible)
        throw Error('Frontage gave away the story')
      ordinary()
      if (!hud.querySelector('img')?.src.endsWith('/sleeve.webp')) throw Error('Opening card')
      go(0, -3.65)
      go(0, 13.87)
      go(2.3, 13.87)
      inspect(-Math.PI / 2, -0.16, 'hunt', 0)
      if (hud.querySelectorAll('img').length !== 3) throw Error('Missing prints')
      go(0, 13.87)
      go(0, -3.65)
      if (story.apparition.visible) throw Error('Premature reflection')
      const route = (path) => {
        for (const point of path) go(...point)
      }
      let contact
      // Keep the ordinary run free of side trips. On the other route
      // carry the first exposed shrine print through all three workshops,
      // then carry the new print through the old reversal and epilogue.
      function detour() {
        const d = studio.double
        const original = story.prints[0].toDataURL()
        go(0, 33.4)
        for (const [x, turns] of [
          [-87, 2],
          [21, -1],
          [76, -2],
        ]) {
          go(x, 33.4)
          go(x, 28.28)
          const yaw = Math.atan2(p.x - x - Math.sign(turns) * 0.58, p.z - 27)
          for (let j = 0; j < Math.abs(turns); j++) inspect(yaw, -0.15, 'hunt', 1)
          go(x, 33.4)
        }
        if (!d.ready || d.copies) throw Error('Registration changed before pickup')
        go(0, 33.4)
        go(0, 11.74)
        go(1.93, 11.74)
        inspect(Math.atan2(p.x - 3.08, p.z - 9.96), -0.16, 'hunt', 1)
        render()
        if (!d.exposed || d.copies !== 1 || story.prints[0].toDataURL() !== original)
          throw Error('Chapter crossed the main film roll')
        contact = d.latest.toDataURL()
        go(0, 11.74)
        go(0, -6.86)
      }
      function west() {
        const path = [
          [0, -7],
          [-15, -7],
          [-15, -4.5],
          [-105, -4.5],
        ]
        route(path)
        go(-105, 6)
        inspect(Math.PI, 0.07, 'hunt', secret ? 2 : 1)
        inspect(Math.PI, 0.07, 'hunt', secret ? 2 : 1)
        route(path.reverse())
      }
      const shrine = [
        [0, -6.86],
        [12, -6.86],
        [12, -3.67],
        [17.65, -3.67],
      ]
      if (!secret) west()
      route(shrine)
      inspect(0, 0.12, 'hunt', secret ? 1 : 2)
      if (secret) {
        route(shrine.slice().reverse())
        detour()
        west()
        route(shrine)
      }
      const lanes = [
        [44, -3.67],
        [44, -1.6],
        [61, -1.6],
        [61, -9],
        [77, -9],
        [77, -4.5],
        [87, -4.5],
      ]
      route(lanes)
      inspect(-1.69, 0.52, 'mirror', 3)
      route(lanes.reverse())
      route(shrine.reverse())
      go(0, 15.5)
      go(-8.72, 15.5)
      inspect(Math.PI, 0.3, 'mirror', 3)
      if (hud.querySelector('canvas') || !hud.querySelector('img')?.src.endsWith('/hint.webp'))
        throw Error('Wrong mirror clue')
      if (!story.apparition.visible || !blocks.includes(story.gate)) throw Error('Missing mirror clue')
      inspect(0, 0.11, 'street', 3)
      if (story.apparition.visible) throw Error('Reflection persisted')
      go(0, 15.5)
      go(0, -3.65)
      go(2.55, -3.65)
      step(70)
      check('workshop')
      if (blocks.includes(story.gate)) throw Error('Door still solid')
      go(6.35, -3.65)
      step(500)
      ordinary()
      inspect(-Math.PI / 2, 0.24, 'workshop')
      go(7.1, -3.65)
      inspect(-Math.PI / 2, -0.32, 'wound')
      step(330)
      ordinary()
      inspect(-Math.PI / 2, 0.21, 'striking')
      step(120)
      ordinary()
      step(150)
      check('collection')
      if (!story.archive.visible || !story.rack.visible || story.stock.visible || story.cut)
        throw Error('Wrong workshop inventory')
      go(6.35, -3.65)
      if (secret) {
        go(6.35, -2.38)
        go(10.26, -2.38)
        go(10.26, -3.65)
        inspect(1.22, 0.34, 'invert', 2)
        inspect(1.57, 0.34, 'invert', 1)
        inspect(1.94, 0.34, 'unbound', 0)
        tryHiddenAlbum()
        step(160)
        check('watched')
        settleLandmarks()
        if (!blocks.includes(story.gate) || story.taken.some(Boolean) || p.locked)
          throw Error('Street failed to reset')
      } else {
        inspect(-Math.PI / 2, -0.08, 'closing', 3)
        key('keydown', 'KeyW')
        step(210)
        if (!story.cut || p.x > 7.7) throw Error('Not sealed')
        key('keyup', 'KeyW')
        tryHiddenAlbum()
        step(558)
        check('collected')
        // This run never developed a side-chapter contact print.
        tryHiddenAlbum()
        if (p.x !== start.x || p.z !== start.z || p.locked) throw Error('No return')
      }
      if (!hud.hidden) throw Error('Photo overlays ending')
      if (secret) {
        const d = studio.double
        if (!d.latest.hidden || d.copies !== 1) throw Error('Contact print overlays the ending')
        key('keydown', 'KeyH')
        key('keyup', 'KeyH')
        showHint(p, story, d)
        if (d.latest.hidden || d.latest.toDataURL() !== contact || !hud.hidden)
          throw Error('Review after the ending should show the same new print alone')
      } else if (studio.double.copies) throw Error('Unexpected new exposure on the ordinary route')
      return { events, phases }
    }, secret)
    assert.deepEqual(errors, [])
    for (const name of ['chime', 'cloche', 'latch', 'bell', 'gears']) assert.ok(result.events.includes(name))
    assert.equal(result.events.filter((name) => name === 'gong').length, 9)
    assert.ok(result.events.includes('tick'))
    console.log(result.phases.join(' → '))
  }
} finally {
  await browser.close()
}
