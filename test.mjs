import { openPage } from './test-page.mjs'
import assert from 'node:assert/strict'
import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { join, sep } from 'node:path'

const file = new URL('dist/Ameagari.html', import.meta.url)
const html = readFileSync(file, 'utf8')
// Check all assets, including clues the offline smoke test never opens.
const files = JSON.parse(html.match(/globalThis\.ameagariFiles=(\{.*\});/)[1])
let count = 0
for (const name of readdirSync('public', { recursive: true })) {
  if (!/\.(mp3|webp)$/.test(name)) continue
  const key = name.split(sep).join('/')
  const source = files[key]
  const type = name.endsWith('.mp3') ? 'audio/mpeg' : 'image/webp'
  const prefix = 'data:' + type + ';base64,'
  assert.ok(source?.startsWith(prefix), 'Missing embedded asset ' + key)
  const bytes = Buffer.from(source.slice(prefix.length), 'base64')
  assert.ok(bytes.equals(readFileSync(join('public', name))), 'Embedded file differs at ' + key)
  count++
}
assert.ok(count > 19)
assert.equal(Object.keys(files).length, count)
console.log(count, 'embedded images and sounds match public/')

// By default load the standalone file via file://. A managed browser that
// disallows local navigation can instead exercise the same document bytes
// in an offline blank page. Never allow HTTP dependencies in either mode.
mkdirSync('shots', { recursive: true })
const touch = process.argv.includes('--touch')
const {
  browser: b,
  page: p,
  errors,
} = await openPage(
  touch
    ? { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' }
    : {},
)
try {
  await p.context().setOffline(true)
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  const trace = () => {
    const values = []
    const stages = []
    window.loadingTrace = { values, stages }
    const observer = new MutationObserver((records) => {
      const load =
        document.querySelector('#load') ||
        records.flatMap((r) => [...r.removedNodes]).find((node) => node.id === 'load')
      if (!load) return
      const bar = load.querySelector('[role="progressbar"]')
      if (bar) {
        for (const r of records) {
          if (r.target === bar && r.oldValue !== null) values.push(r.oldValue)
        }
        values.push(bar.getAttribute('aria-valuenow'))
      }
      const status = load.querySelector('#load-status')?.textContent.trim()
      if (status && stages.at(-1) !== status) stages.push(status)
      if (!load.isConnected) observer.disconnect()
    })
    observer.observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
      attributeFilter: ['aria-valuenow'],
      attributeOldValue: true,
    })

    window.decoded = 0
    const decode = AudioContext.prototype.decodeAudioData
    AudioContext.prototype.decodeAudioData = async function (...a) {
      const sound = await decode.apply(this, a)
      if (sound.duration > 0) window.decoded++
      return sound
    }
  }
  if (process.argv.includes('--inline')) {
    await p.evaluate(trace)
    await p.setContent(html)
  } else {
    await p.addInitScript(trace)
    await p.goto(file.href)
  }
  await p.waitForFunction(() => !document.querySelector('#load'), null, { timeout: 180000 })
  const { values, stages } = await p.evaluate(() => window.loadingTrace)
  assert.ok(
    values.every((v) => v?.trim()),
    'Missing aria-valuenow',
  )
  const progress = values.map(Number)
  assert.ok(
    progress.every((v, i) => v >= (progress[i - 1] ?? 0)),
    'Progress decreased or was invalid',
  )
  assert.ok(
    progress.some((v) => v > 0 && v < 100),
    'Missing intermediate progress',
  )
  assert.equal(progress.at(-1), 100)
  assert.ok(stages.length >= 2, 'Expected multiple loading stages')
  assert.equal(await p.title(), 'The Ninth Shop')
  assert.equal(await p.locator('h1').innerText(), 'The Ninth Shop')
  assert.equal(await p.evaluate(() => 'studio' in window), false)
  if (touch) await touchAlbum()
  else {
    await p.mouse.click(320, 200)
    await p.locator('#album').waitFor()
    await p.keyboard.press('h')
    await p.waitForFunction(() => document.querySelector('#guide.raised img')?.naturalWidth > 0)
    await p.waitForFunction(() => window.decoded === 19, null, { timeout: 180000 })
    await p.screenshot({ path: 'shots/offline.png', timeout: 180000 })
    await p.keyboard.down('w')
    await p.evaluate(
      () =>
        new Promise((resolve) => {
          let n = 0
          const step = () => (++n === 5 ? resolve() : requestAnimationFrame(step))
          requestAnimationFrame(step)
        }),
    )
    await p.keyboard.up('w')
    await p.keyboard.press('m')
    assert.equal(await p.isChecked('#sound'), false)
  }
  assert.equal(await p.locator('canvas:visible').count(), 1)
  assert.deepEqual(errors, [])
  console.log('Offline load, audio decoding, input, and rendering passed.')
} finally {
  await b.close()
}

// Exercise the production bundle using the visible controls and pointer
// events only. No development hooks, clock replacement or scene access.
async function touchAlbum() {
  assert.equal(await p.evaluate(() => matchMedia('(pointer: coarse)').matches), true)
  await p.tap('canvas', { position: { x: 470, y: 165 } })
  await p.waitForFunction(() => window.decoded === 19)
  async function read(cards) {
    await p.tap('#album')
    await p.waitForFunction((names) => {
      const images = document.querySelectorAll('#guide.raised img')
      return (
        images.length === names.length &&
        names.every(
          (name, i) =>
            images[i].naturalWidth && images[i].src === window.ameagariFiles['film/' + name + '.webp'],
        )
      )
    }, cards)
  }
  async function turn(dx, dy) {
    await p.locator('canvas:visible').evaluate(
      (canvas, [x, y]) => {
        const finger = (phase, clientX, clientY) =>
          canvas.dispatchEvent(
            new PointerEvent('pointer' + phase, {
              bubbles: true,
              pointerType: 'touch',
              pointerId: 7,
              clientX,
              clientY,
              button: 0,
            }),
          )
        finger('down', 460, 166)
        finger('move', 460 + x, 166 + y)
        finger('up', 460 + x, 166 + y)
      },
      [dx, dy],
    )
    // Allow a complete redraw, even if both subjects can be focused.
    await p.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    )
    await p.locator('#focus.ready:not([hidden])').waitFor({ timeout: 360000 })
  }
  await read(['sleeve'])
  await p.tap('#album')
  await turn(204, 14)
  await p.tap('#shoot')
  await p.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  )
  await p.screenshot({ path: 'shots/offline-route.png' })
  // Opening the new route plate must not consume the original sleeve.
  await read(['sleeve'])
  await p.tap('#album')
  await turn(283, -4)
  await p.tap('#shoot')
  await p.waitForFunction(() => document.querySelectorAll('#guide img').length === 3)
  await read(['shrine', 'stage', 'wheel'])
  await p.screenshot({ path: 'shots/offline-touch.png' })
  console.log('Portable touch controls, route plate and original three clues passed.')
}
