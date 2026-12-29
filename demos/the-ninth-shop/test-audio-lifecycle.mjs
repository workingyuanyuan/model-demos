import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Resolve the demo's extensionless imports the same way Vite does.
registerHooks({
  resolve(specifier, context, next) {
    return next(/^\.\/\w+$/.test(specifier) ? specifier + '.js' : specifier, context)
  },
})
const { Soundscape } = await import('./src/audio.js')
const { walk } = await import('./src/walk.js')

const windowEvents = new EventTarget()
globalThis.addEventListener = windowEvents.addEventListener.bind(windowEvents)
globalThis.matchMedia = () => ({ matches: false })
globalThis.document = new EventTarget()
const element = { addEventListener() {}, style: {}, firstElementChild: { style: {} } }
document.querySelector = () => element
let focused = false
document.hasFocus = () => focused
function focus(value) {
  focused = value
  windowEvents.dispatchEvent(new Event(value ? 'focus' : 'blur'))
}
function hide(value) {
  document.hidden = value
  document.dispatchEvent(new Event('visibilitychange'))
}

const calls = []
globalThis.AudioContext = class {
  state = 'suspended'
  // Keep the reported state suspended while the audio thread applies resume.
  resume() {
    calls.push('resume')
    return Promise.resolve()
  }
  suspend() {
    calls.push('suspend')
    return Promise.resolve()
  }
}
const sound = new Soundscape()
sound.setup = (context) => (sound.ctx = context)
sound.loading = Promise.resolve()
const player = walk({}, [], sound)

hide(true)
focus(true)
hide(false)
assert.equal(sound.ctx, null)

hide(true)
windowEvents.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyW' }))
assert.equal(player.started, true)
assert.equal(sound.ctx, null)

focus(false)
hide(false)
assert.equal(sound.ctx, null)
focus(true)
assert.deepEqual(calls.splice(0), ['resume'])

hide(true)
assert.deepEqual(calls.splice(0), ['suspend'])
focus(false)
assert.deepEqual(calls.splice(0), ['suspend'])
hide(false)
assert.deepEqual(calls.splice(0), [])
focus(true)
assert.deepEqual(calls.splice(0), ['resume'])

focus(false)
assert.deepEqual(calls.splice(0), ['suspend'])
hide(true)
focus(true)
assert.deepEqual(calls.splice(0), ['suspend'])
hide(false)
assert.deepEqual(calls.splice(0), ['resume'])
console.log('Audio starts only after interaction in a focused, visible tab and suspends during pending resume.')
