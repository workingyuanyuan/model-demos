import * as T from 'three'
import { contactPrint } from './doublePrint'
import { desk, stations, workshops } from './doubleShops'

// A shared print rather than three separate locks. Order doesn't matter.
// Even after a successful exposure the carriers can be knocked out of register
// and turned back. Until the next shutter release the last paper print remains.
export function doubleExposure(tools, sound) {
  const print = contactPrint()
  const animate = workshops(tools, print)
  const state = {
    positions: [-2, 1, 2],
    aimed: false,
    selected: -1,
    side: 0,
    progress: 0,
    ready: false,
    exposed: false,
    copies: 0,
    latest: print.strip.image,
    mapOpen: false,
    eject: 0,
    expose(screen) {
      if (state.exposed) return
      print.expose(screen, state.copies)
      state.exposed = true
      refresh()
    },
    update(dt, time, player, camera, story) {
      update(dt, time, player, camera, story)
      animate(dt, time, state)
    },
  }
  const direction = new T.Vector3()
  const receiver = new T.Vector3(3.08, 1.21, 9.96)
  const normal = new T.Vector3(-Math.sin(0.51), 0, Math.cos(0.51))
  const ray = new T.Vector3()
  let nextSound = 0,
    lastSite,
    lastReady,
    aimedAt

  function refresh() {
    state.ready = state.positions.every((offset) => offset === 0)
    print.develop(state.positions, state.ready, state.copies > 0)
  }
  function play(name, position, rate, volume, cue = name) {
    sound.oneShot(name, { position, rate, volume, cue })
  }
  function adjust(i, side) {
    const dial = state.positions
    dial[i] = ((dial[i] + side + 7) % 5) - 2
    refresh()
    play('latch', [stations[i] + side * 0.55, 1.35, desk], 1.35, 0.21)
    if (!dial[i]) play('cloche', [stations[i], 1.8, desk], 1.09, 0.22)
  }

  function soundOfCarriers(time, p, playing) {
    // Both sound and light are driven by the *other* machines. At the
    // projector, moving the western lantern slide changes the sprocket rate.
    const i = stations.findIndex((x) => Math.abs(p.x - x) < 4.3 && p.z > 25 && p.z < 34)
    const pickup = state.ready && Math.hypot(p.x - receiver.x, p.z - receiver.z) < 6
    const site = !playing ? -1 : i >= 0 ? i : pickup ? 3 : -1
    // Turning the local dial operates the latch. The transport takes its
    // tempo from the other shops and keeps going until registration.
    if (site !== lastSite || lastReady !== state.ready) {
      sound.fadeCue('transport')
      nextSound = time + 0.31
      lastSite = site
      lastReady = state.ready
    }
    if (site < 0 || time < nextSound) return
    const position = site === 3 ? receiver.toArray() : [stations[i], 1.64, desk]
    if (state.ready) {
      play('chime', position, 0.72, 0.23, 'transport')
      nextSound = time + 5
    } else {
      const remote = state.positions[(i + 1) % 3]
      const interval = state.positions[(i + 2) % 3]
      // A running projector, rustling paper and the escapement of the timer.
      play(['furin', 'tick', 'gears'][i], position, 1 + 0.16 * remote, 0.168, 'transport')
      nextSound = time + [6.2, 1.4, 5.8][i] * (1 + 0.13 * interval)
    }
  }

  function update(dt, time, p, camera, story) {
    state.eject += dt
    if (state.mapOpen && camera.position.distanceToSquared(receiver) > 16) state.mapOpen = false
    const playing = p.started && !p.locked && !story.cut
    soundOfCarriers(time, p, playing)
    let target = -1,
      side = 1
    if (playing) {
      camera.getWorldDirection(direction)
      // Intersect the actual face of the instrument, not a radius around
      // the counter. From the rear and through side walls there is no hit.
      const i = stations.findIndex((x) => Math.abs(p.x - x) < 1.6)
      const depth = camera.position.z - desk - 0.213
      if (i >= 0 && depth > 0 && depth < 2.4 && direction.z < -0.4) {
        ray.copy(camera.position).addScaledVector(direction, -depth / direction.z)
        const u = ray.x - stations[i]
        // The status strip and three lamps below it indicate remote
        // settings. They are not buttons. Keep the image itself as a
        // generous forward control when playing on a small touch screen.
        if (Math.abs(u) < 0.74 && ray.y > 1.2 && ray.y < 1.676) {
          target = i
          side = u < -0.397 ? -1 : 1
        }
      }
      if (state.eject > 1.35) {
        ray.subVectors(receiver, camera.position)
        const gap = ray.length()
        if (gap < (state.ready ? 2.8 : 3.65) && ray.dot(normal) < 0 && ray.normalize().dot(direction) > 0.925)
          target = 3
      }
    }
    if (aimedAt !== target) state.progress = 0
    aimedAt = target
    state.selected = target
    state.side = side
    state.aimed = target >= 0
    state.progress = state.aimed ? Math.min(1, state.progress + dt * 4) : 0
    if (!state.aimed || !p.interact) return
    p.interact = false
    if (target === 3) {
      if (!state.ready) {
        state.mapOpen = !state.mapOpen
        play('tick', receiver.toArray(), 0.74, 0.29, 'latch')
        return
      }
      state.copies++
      state.eject = 0
      // main calls expose after rendering. The photograph contains the
      // previous print, never its own uninitialised texture.
      state.exposed = false
      play('latch', receiver.toArray(), 0.67, 0.34)
      play('cloche', receiver.toArray(), 0.59, 0.19)
    } else {
      adjust(target, side)
    }
  }
  return state
}
