import { lots, machines, roomAt } from './layout'
import { firstReturns, passingSource, roomField, SOUND_SPEED, viaDoor } from './acoustics'
import { asset } from './assets'
const CLIPS = [
  'city',
  'drip',
  'rail',
  'cafe',
  'bell',
  'wet',
  'splash',
  'wet2',
  'wet3',
  'splash2',
  'splash3',
  'wood',
  'motor',
  'bird',
  'chime',
  'cloche',
  'latch',
  'gears',
  'furin',
]
// Motor fundamental (Hz), source height (m), mix gain and wash centre.
const vehicles = {
  bus: [67, 0.72, 0.097, 700],
  taxi: [93, 0.41, 0.042, 990],
  truck: [82, 0.53, 0.059, 820],
  florist: [103, 0.44, 0.055, 1060],
}
const DOOR_X = 4.1
const DOOR_Z = 4
const RAIL_PERIOD = 72
const RAIL_START = 10
const RAIL_LENGTH = 15
export function trainCenter(seconds) {
  return ((seconds % RAIL_PERIOD) - RAIL_START - RAIL_LENGTH / 2) * 29.5
}
const AMBIENT_LAYERS = {
  gears: [{ position: [121, 3, -0.6], volume: 0.23, radius: 19, fade: 0.55 }],
  furin: [{ position: [-85, 2, -5], volume: 0.205, radius: 18, fade: 0.47 }],
  city: [{ volume: 0.115, fade: 1.4 }],
  drip: [
    { position: [-3.25, 0.3, -1.5], volume: 0.19, radius: 2.4, fade: 0.9, phase: 0.13 },
    { position: [3.25, 0.15, -13], volume: 0.17, radius: 2.2, fade: 0.9, phase: 0.57 },
    { position: [3.25, 0.3, 11], volume: 0.16, radius: 2.8, fade: 0.9, phase: 0.82 },
  ],
  motor: [
    { position: [machines[0][0], 1, machines[0][1]], volume: 0.095, radius: 1.45, fade: 0.7, phase: 0.17 },
    {
      position: [-11.52, 0.93, -22.25],
      volume: 0.156,
      radius: 3.64,
      fade: 0.7,
      phase: 0.53,
      shop: 'laundry',
    },
    { position: [machines[1][0], 1, machines[1][1]], volume: 0.085, radius: 1.55, fade: 0.7, phase: 0.69 },
  ],
  cafe: [{ position: [9, 1.05, 4], volume: 0.34, radius: 6, fade: 1.3, shop: 'cafe' }],
}

// Short mechanical escapement and a struck steel rod. Closely spaced
// partials give the long tail its slow beat, without a second hammer attack.
function clockTone(context, tick) {
  const rate = context.sampleRate
  const buffer = context.createBuffer(1, Math.floor(rate * (tick ? 0.085 : 2.4)), rate)
  const out = buffer.getChannelData(0)
  const partials = tick
    ? [
        [1530, 0.39, 135],
        [2970, 0.23, 91],
        [520, 0.22, 118],
      ]
    : [
        [196, 0.28, 2.2],
        [393, 0.18, 2.7],
        [395.2, 0.11, 3.1],
        [638, 0.095, 5],
        [1211, 0.07, 7],
        [2313, 0.045, 25],
      ]
  for (const [hz, amp, loss] of partials) {
    const omega = (2 * Math.PI * hz) / rate
    const decay = Math.exp(-loss / rate)
    let level = amp
    for (let i = 0; i < out.length; i++) {
      out[i] += level * Math.sin(i * omega)
      level *= decay
    }
  }
  for (let i = 0; i < out.length; i++)
    out[i] *= Math.min(1, i / (rate * (tick ? 0.0006 : 0.004)), (out.length - i - 1) / (rate * 0.02))
  return buffer
}

const SILENCE_EPS = 1e-4
const ROOM_DECAY = 1.1

const targets = new WeakMap()
function smooth(param, value, now, seconds = 0.12) {
  // Most positions and filter cutoffs are constant outdoors. Do not enqueue
  // a fresh automation event every frame for stationary emitters.
  if (targets.get(param) === value) return
  targets.set(param, value)
  param.setTargetAtTime(value, now, seconds)
}

function spliceLoop(context, original, seconds) {
  const fade = Math.min(Math.round(seconds * original.sampleRate), Math.floor(original.length / 3))
  const length = original.length - fade
  const loop = context.createBuffer(original.numberOfChannels, length, original.sampleRate)
  for (let channel = 0; channel < original.numberOfChannels; channel++) {
    const input = original.getChannelData(channel)
    const output = loop.getChannelData(channel)
    output.set(input.subarray(0, length))
    for (let i = 0; i < fade; i++) {
      const mix = 0.5 - 0.5 * Math.cos((Math.PI * i) / fade)
      output[i] = input[length + i] * (1 - mix) + input[i] * mix
    }
  }
  return loop
}

function roomImpulse(context) {
  const length = Math.floor(context.sampleRate * 0.65)
  const impulse = context.createBuffer(2, length, context.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const samples = impulse.getChannelData(channel)
    for (let i = 0; i < length; i++) {
      const time = Math.max(0, i / context.sampleRate - 0.026)
      samples[i] = (Math.random() * 2 - 1) * (1 - Math.exp(-time * 85)) * Math.exp(-time * 13)
    }
  }
  return impulse
}

export class Soundscape {
  constructor() {
    this.ctx = null
    this.muted = false
    this.buffers = new Map()
    this.loops = new Map()
    this.cues = new Map()
    this.elapsed = 0
    this.previousPosition = null
    this.inside = 0
    this.railCycle = -1
    this.lastBell = -Infinity
    this.nextBird = 32
    this.foot = 1
  }

  async start() {
    const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext
    if (!AudioContext) return
    if (!this.ctx) this.setup(new AudioContext())
    const ready = this.ctx.resume()
    if (!this.loading) {
      this.loading = Promise.allSettled(
        CLIPS.map(async (name) => {
          const response = await fetch(asset(`sfx/${name}.mp3`))
          if (!response.ok) return
          const buffer = await this.ctx.decodeAudioData(await response.arrayBuffer())
          this.buffers.set(name, buffer)
          this.beginLoops(name, buffer)
        }),
      )
    }
    await ready
    await this.loading
  }

  setup(context) {
    this.ctx = context
    this.engines = new Map()
    this.spray = null
    this.master = context.createGain()
    this.master.gain.value = this.muted ? 0 : 1.65
    const limiter = context.createDynamicsCompressor()
    limiter.threshold.value = -5
    limiter.knee.value = 2
    limiter.ratio.value = 12
    limiter.attack.value = 0.003
    limiter.release.value = 0.16
    this.master.connect(limiter).connect(context.destination)

    this.outdoor = context.createBiquadFilter()
    this.outdoor.type = 'lowpass'
    this.outdoor.frequency.value = 16000
    this.outdoor.connect(this.master)

    // One set of moving early returns and one diffuse tail, shared by
    // footsteps, local mechanisms and street sound entering the room.
    this.roomSend = context.createGain()
    this.roomSend.gain.value = 0
    this.roomTone = context.createBiquadFilter()
    this.roomTone.Q.value = -3
    const reverb = context.createConvolver()
    reverb.buffer = roomImpulse(context)
    this.tail = context.createGain()
    this.roomTone.connect(reverb).connect(this.tail)
    this.returns = Array.from({ length: 5 }, () => {
      const echo = context.createDelay(0.1)
      const level = context.createGain()
      const stereo = context.createStereoPanner()
      level.gain.value = 0
      this.roomTone.connect(echo).connect(level).connect(stereo)
      return { echo, level, stereo }
    })
    this.roomConnected = false
    this.roomSilentSince = -Infinity
  }

  connectRoom() {
    if (this.roomConnected) return
    this.roomConnected = true
    this.roomSend.connect(this.roomTone)
    this.tail.connect(this.master)
    for (const { stereo } of this.returns) stereo.connect(this.master)
  }

  disconnectRoom() {
    if (!this.roomConnected) return
    this.roomConnected = false
    this.roomSend.disconnect(this.roomTone)
    this.tail.disconnect(this.master)
    for (const { stereo } of this.returns) stereo.disconnect(this.master)
  }

  updateRoom(yaw, now) {
    const field = this.field
    const send = field?.inside ?? 0
    if (send > SILENCE_EPS) {
      this.roomSilentSince = Infinity
      this.connectRoom()
      smooth(this.roomSend.gain, send, now, 0.045)
    } else {
      if (!this.roomConnected) return
      smooth(this.roomSend.gain, 0, now, 0.045)
      if (this.roomSilentSince === Infinity) this.roomSilentSince = now
      if (now - this.roomSilentSince >= ROOM_DECAY) this.disconnectRoom()
      return
    }
    smooth(this.roomTone.frequency, 6300 * field.reflectivity, now)
    smooth(this.tail.gain, 0.29 * field.reflectivity, now)
    firstReturns(field, yaw).forEach(({ delay, pan, gain }, i) => {
      const { echo, level, stereo } = this.returns[i]
      smooth(echo.delayTime, delay, now, 0.03)
      smooth(stereo.pan, pan, now, 0.03)
      smooth(level.gain, gain, now, 0.045)
    })
  }

  // Filter before binaural spatialisation. Each persistent emitter keeps
  // its existing panner when the listener moves behind a solid wall.
  emitter(x, y, z, connect = true) {
    const gain = this.ctx.createGain()
    gain.gain.value = 0
    const tone = this.ctx.createBiquadFilter()
    tone.Q.value = -3
    tone.frequency.value = 16000
    const pan = this.spatial(x, y, z, connect ? this.outdoor : null)
    gain.connect(tone).connect(pan)
    if (connect) pan.connect(this.roomSend)
    return { gain, tone, pan, connected: connect, silentSince: connect ? Infinity : -Infinity }
  }

  connectEmitter(emitter) {
    if (emitter.connected) return
    emitter.connected = true
    emitter.pan.connect(this.outdoor)
    emitter.pan.connect(this.roomSend)
  }

  disconnectEmitter(emitter) {
    if (!emitter.connected) return
    emitter.connected = false
    emitter.pan.disconnect()
  }

  route(emitter, x, y, z, volume, now, cutoff = 16000) {
    const { gain, tone, pan } = emitter
    const local = this.field && emitter.shop === this.field.id
    const path = viaDoor(local ? null : this.field, x, y, z)
    const level = volume * path.gain
    if (level > SILENCE_EPS) {
      emitter.silentSince = Infinity
      if (!emitter.connected) {
        const freq = Math.min(cutoff, path.cutoff)
        pan.positionX.setValueAtTime(path.x, now)
        pan.positionY.setValueAtTime(path.y, now)
        pan.positionZ.setValueAtTime(path.z, now)
        tone.frequency.setValueAtTime(freq, now)
        targets.set(pan.positionX, path.x)
        targets.set(pan.positionY, path.y)
        targets.set(pan.positionZ, path.z)
        targets.set(tone.frequency, freq)
        this.connectEmitter(emitter)
      } else {
        smooth(pan.positionX, path.x, now, 0.025)
        smooth(pan.positionY, path.y, now, 0.025)
        smooth(pan.positionZ, path.z, now, 0.025)
        smooth(tone.frequency, Math.min(cutoff, path.cutoff), now, 0.055)
      }
      smooth(gain.gain, level, now, 0.05)
    } else if (emitter.connected) {
      smooth(gain.gain, 0, now, 0.05)
      if (emitter.silentSince === Infinity) emitter.silentSince = now
      if (now - emitter.silentSince >= 0.55) this.disconnectEmitter(emitter)
    }
  }

  spatial(x, y, z, destination) {
    const pan = this.ctx.createPanner()
    pan.panningModel = 'HRTF'
    pan.rolloffFactor = 0
    pan.positionX.value = x
    pan.positionY.value = y
    pan.positionZ.value = z
    if (destination) pan.connect(destination)
    return pan
  }

  // One noise buffer with independent playheads. Vehicle positions and
  // signed velocities come directly from the wheel animation.
  followTraffic(traffic) {
    if (this.ctx?.state !== 'running' || !this.previousPosition) return
    const ctx = this.ctx,
      now = ctx.currentTime
    const { x, y, z } = this.previousPosition
    if (!this.spray) {
      this.spray = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
      const data = this.spray.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    }
    for (const { body, speed } of traffic) {
      const { name, position } = body
      const [frequency, height, level, centre] = vehicles[name]
      let voice = this.engines.get(name)
      if (!voice) {
        const emitter = this.emitter(position.x, height, position.z, false)
        const engine = ctx.createOscillator()
        engine.type = 'triangle'
        engine.frequency.value = frequency
        engine.connect(emitter.gain)
        engine.start()
        const filter = ctx.createBiquadFilter()
        filter.type = 'bandpass'
        filter.frequency.value = centre
        filter.Q.value = 0.51
        filter.connect(emitter.gain)
        voice = { ...emitter, engine, filter, hiss: null, sprayOffset: this.engines.size * 0.637 }
        this.engines.set(name, voice)
      }
      const { d, offset, pitch } = passingSource(position.x - x, height - y, position.z - z, speed)
      const volume = (level * Math.max(0, 1 - d / 76) ** 2) / (1 + d / 13)
      if (volume > SILENCE_EPS || voice.connected) {
        if (volume > SILENCE_EPS && !voice.hiss) {
          const hiss = ctx.createBufferSource()
          hiss.buffer = this.spray
          hiss.loop = true
          hiss.connect(voice.filter)
          hiss.start(now, (voice.sprayOffset + now) % this.spray.duration)
          voice.hiss = hiss
        }
        smooth(voice.engine.frequency, frequency * pitch, now)
        smooth(voice.filter.frequency, (centre + 900 / (1 + d / 9)) * pitch, now)
        this.route(voice, x + offset, height, position.z, volume, now)
        if (!voice.connected && voice.hiss) {
          voice.hiss.stop()
          voice.hiss.disconnect()
          voice.hiss = null
        }
      }
    }
  }

  beginLoops(name, buffer) {
    const configs = AMBIENT_LAYERS[name]
    if (!configs) return

    const loop = spliceLoop(this.ctx, buffer, configs[0].fade)
    const layers = configs.map((spec) => {
      const source = this.ctx.createBufferSource()
      source.buffer = loop
      source.loop = true
      const outlet = spec.shop && lots.find(([id]) => id === spec.shop)
      const emitter = spec.position ? this.emitter(...spec.position, false) : null
      if (emitter) {
        source.connect(emitter.gain)
      } else {
        // Keep a diffuse stereo bed outside. Feed a second, directional
        // copy of the same loop through the opening when indoors.
        this.bed = this.ctx.createGain()
        this.bed.gain.value = 0
        this.door = this.emitter(0, 1.45, 0, false)
        source.connect(this.bed).connect(this.outdoor)
        source.connect(this.door.gain)
      }
      source.start(0, loop.duration * (spec.phase ?? 0))
      return { ...spec, ...emitter, outlet }
    })
    this.loops.set(name, layers)
  }

  // Items inside a shop stay attached to the service opening when
  // heard from outside. Follow a playing clip as well as the loops.
  routeFromShop(layer, x, z, amount, now) {
    const [sx, sy, sz] = layer.position
    if (!layer.outlet) return this.route(layer, sx, sy, sz, amount, now)
    const [id, doorX, doorZ] = layer.outlet
    const local = this.field?.id === id ? this.inside : 0
    const leak = 0.4 / (1 + (Math.hypot(x - doorX, z - doorZ) / 2.2) ** 2)
    this.route(
      layer,
      doorX + (sx - doorX) * local,
      sy,
      doorZ + (sz - doorZ) * local,
      amount * (leak + (1 - leak) * local),
      now,
      2050 + 13950 * local,
    )
  }

  fadeCue(id) {
    const previous = this.cues.get(id)
    if (!previous) return
    this.cues.delete(id)
    const now = previous.source.context.currentTime
    smooth(previous.gain.gain, 0, now, 0.018)
    previous.source.stop(now + 0.095)
  }

  followCue(voice, x, z, now) {
    const [sx, , sz] = voice.position
    const d = Math.hypot(x - sx, z - sz)
    this.routeFromShop(voice, x, z, voice.volume / (1 + 0.15 * d * d), now)
  }

  update(dt, x, y, z, yaw, inside, room) {
    this.elapsed += dt
    this.inside = Math.min(1, Math.max(0, inside))
    const hasPrevious = this.previousPosition !== null
    const prevX = hasPrevious ? this.previousPosition.x : 0
    const prevZ = hasPrevious ? this.previousPosition.z : 0
    if (hasPrevious) {
      this.previousPosition.x = x
      this.previousPosition.y = y
      this.previousPosition.z = z
    } else {
      this.previousPosition = { x, y, z }
    }
    if (!this.ctx || this.ctx.state !== 'running') return

    const now = this.ctx.currentTime
    const ears = this.ctx.listener
    smooth(ears.positionX, x, now, 0.025)
    smooth(ears.positionY, y, now, 0.025)
    smooth(ears.positionZ, z, now, 0.025)
    smooth(ears.forwardX, -Math.sin(yaw), now, 0.025)
    smooth(ears.forwardZ, -Math.cos(yaw), now, 0.025)

    smooth(this.outdoor.frequency, this.collected ? 2050 : 16000, now)
    this.field = roomField(room, x, y, z, this.inside)
    this.updateRoom(yaw, now)
    for (const [name, layers] of this.loops) {
      for (const layer of layers) {
        const { position, volume, radius } = layer
        if (!position) {
          smooth(this.bed.gain, volume * (1 - 0.9 * this.inside), now)
          if (this.field) {
            const { frontX, frontZ, inward } = this.field
            const spill = (volume * 0.61 * this.inside) / (1 + Math.hypot(x - frontX, z - frontZ) / 3)
            this.route(this.door, frontX, 1.45, frontZ, spill, now, 9500 / (1 + inward * 0.55))
          } else if (this.door.connected) {
            smooth(this.door.gain.gain, 0, now)
            if (this.door.silentSince === Infinity) this.door.silentSince = now
            if (now - this.door.silentSince >= 1.2) this.disconnectEmitter(this.door)
          }
          continue
        }
        const [sx, sy, sz] = position
        const distance = Math.hypot(x - sx, y - sy, z - sz)
        let amount = volume / (1 + (distance / radius) ** 2)
        if (name === 'gears' && this.taken?.[2]) amount = 0
        if (name === 'furin' && this.taken?.[1]) amount = 0
        this.routeFromShop(layer, x, z, amount, now)
      }
    }
    for (const voice of this.cues.values()) this.followCue(voice, x, z, now)

    if (hasPrevious && prevX < DOOR_X !== x < DOOR_X) {
      const fraction = (DOOR_X - prevX) / (x - prevX)
      const crossedZ = prevZ + fraction * (z - prevZ)
      if (Math.abs(crossedZ - DOOR_Z) < 1 && now - this.lastBell > 0.65) {
        this.oneShot('bell', { position: [DOOR_X, 2.26, DOOR_Z], volume: 0.22, room: true })
        this.lastBell = now
      }
    }

    this.updateRail(x, y, z, now)
    if (this.elapsed >= this.nextBird && this.buffers.has('bird')) {
      this.nextBird = this.elapsed + 65 + Math.random() * 30
      const distance = Math.hypot(x + 8, y - 7, z + 15)
      const volume = (0.13 * (1 - this.inside * 0.85)) / (1 + (distance / 15) ** 2)
      this.oneShot('bird', { position: [-8, 7, -15], volume })
    }
  }

  updateRail(x, y, z, now) {
    const cycle = Math.floor(this.elapsed / RAIL_PERIOD)
    const progress = this.elapsed - cycle * RAIL_PERIOD - RAIL_START
    if (progress < 0 || progress >= RAIL_LENGTH) return

    const trainX = trainCenter(this.elapsed)
    if (this.railCycle !== cycle && this.buffers.has('rail')) {
      this.railCycle = cycle
      const rate = this.buffers.get('rail').duration / RAIL_LENGTH
      this.train = this.oneShot('rail', {
        position: [trainX, 5.5, -35],
        volume: 0,
        rate,
        offset: progress * rate,
      })
    }
    if (!this.train) return

    const distance = Math.hypot(x - trainX, y - 5.5, z + 35)
    const fade = Math.min(1, progress / 1.8, (RAIL_LENGTH - progress) / 2.2)
    const volume = (fade * 0.42) / (1 + (distance / 17) ** 2)
    this.route(this.train, trainX, 5.5, -35, volume, now)
  }

  oneShot(name, { position, volume, rate = 1, offset = 0, room = false, footPan = 0, onMat = false, cue }) {
    let buffer = this.buffers.get(name)
    if (this.ctx && (name === 'gong' || name === 'tick')) {
      this.clockSounds ??= {}
      buffer = this.clockSounds[name] ??= clockTone(this.ctx, name === 'tick')
    }
    if (!buffer || offset >= buffer.duration) return

    const source = this.ctx.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = rate
    let gain, tone, pan, emitterObj
    if ((name === 'rail' || cue) && position) {
      emitterObj = this.emitter(...position)
      ;({ gain, tone, pan } = emitterObj)
    } else {
      gain = this.ctx.createGain()
      if (position) {
        pan = this.spatial(...position, room ? this.master : this.outdoor)
      } else {
        pan = this.ctx.createStereoPanner()
        pan.pan.value = footPan
        pan.connect(this.master)
      }
      if (onMat) {
        // Fibres absorb the sharp attack, including the sound sent to the
        // walls. Keep the character of the surface under the mat.
        tone = this.ctx.createBiquadFilter()
        tone.Q.value = -4
        tone.frequency.value = 1150
        gain.connect(tone).connect(pan)
      } else gain.connect(pan)
      if (room) pan.connect(this.roomSend)
    }
    gain.gain.value = volume
    source.connect(gain)
    // A dial, confirmation bell and transport can play together. Each
    // owns one voice so a long, slowed recording cannot stack on itself.
    if (cue && position) {
      this.fadeCue(cue)
      const outlet = roomAt(position[0], position[2])
      const voice = { ...emitterObj, source, position, volume, outlet, shop: outlet?.[0] }
      this.cues.set(cue, voice)
      const ear = this.previousPosition
      if (ear) {
        // Keep the sharp onset of the latch when in the same room.
        if (this.field?.id !== voice.shop) gain.gain.value = 0
        this.followCue(voice, ear.x, ear.z, this.ctx.currentTime)
      }
    }
    source.onended = () => {
      if (cue && this.cues.get(cue)?.source === source) this.cues.delete(cue)
      if (name === 'rail' && this.train?.source === source) this.train = null
      source.disconnect()
      gain.disconnect()
      tone?.disconnect()
      pan.disconnect()
    }
    source.start(0, offset)
    return emitterObj ? { ...emitterObj, source } : { source, gain, tone, pan }
  }

  // Short individual impacts from the existing gutter recording. The
  // initial pulse is sharp outdoors and filtered if the ray misses the door.
  dripAt(x, z, variant) {
    const ctx = this.ctx
    const clip = this.buffers.get('drip')
    const ear = this.previousPosition
    if (!ear || !clip || ctx?.state !== 'running') return
    const path = viaDoor(this.field, x, 0.055, z)
    const d = Math.hypot(x - ear.x, 0.055 - ear.y, z - ear.z)
    const level = (0.52 * path.gain * Math.max(0, 1 - d / 9)) / (1 + 0.28 * d * d)
    if (level <= SILENCE_EPS) return
    const at = ctx.currentTime + d / SOUND_SPEED
    const { gain, tone, pan } = this.emitter(path.x, path.y, path.z)
    const source = ctx.createBufferSource()
    source.buffer = clip
    tone.frequency.value = path.cutoff
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(level, at + 0.007)
    gain.gain.setTargetAtTime(0, at + 0.029, 0.016)
    source.connect(gain)
    source.onended = () => {
      for (const node of [source, gain, tone, pan]) node.disconnect()
    }
    source.start(at, [0.509, 3.189, 6.26, 10.58, 11.83][variant], 0.145)
  }

  step(type, onMat = false, force = 1) {
    if (this.ctx?.state !== 'running') return
    const volume = { wet: 0.26, wood: 0.14, tile: 0.162, splash: 0.19 }[type]
    if (!volume) return
    this.foot *= -1
    const variant = type === 'wood' ? '' : ['', '2', '3'][Math.floor(Math.random() * 3)]
    if (type === 'splash' && !onMat)
      this.oneShot('wet' + variant, { volume: 0.12 * force, rate: 0.9 + Math.random() * 0.16 })
    // Shorter, brighter sole impact on a hard tiled floor.
    const clip = type === 'tile' || (onMat && type === 'splash') ? 'wet' : type
    this.oneShot(clip + variant, {
      volume: volume * force * (onMat ? 0.64 : 1) * (0.85 + Math.random() * 0.26),
      rate: (onMat ? 0.83 : type === 'tile' ? 1.15 : 0.91) + Math.random() * 0.17,
      footPan: this.foot * 0.17,
      room: onMat || type === 'wood' || type === 'tile',
      onMat,
    })
  }

  mute(value) {
    this.muted = Boolean(value)
    if (this.ctx) smooth(this.master.gain, this.muted ? 0 : 1.65, this.ctx.currentTime, 0.04)
  }

  suspend() {
    if (this.ctx?.state === 'running') return this.ctx.suspend()
  }
}
