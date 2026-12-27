import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { canvasTexture } from './canvas'
import { lots, darkrooms, inward, floorHeight } from './layout'

const matHeight = 0.062

// Pigment and roughness share the same loop-pile pattern.
function fibres() {
  return canvasTexture(768, 460, (g, w, h) => {
    let seed = 718
    const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
    g.fillStyle = '#272729'
    g.fillRect(0, 0, w, h)
    for (let y = 10; y < h - 10; y += 2)
      for (let x = 10; x < w - 10; x += 2) {
        const edge = Math.min(x, w - x, y, h - y)
        const worn = Math.exp(-(((x - w / 2) / 170) ** 2))
        const v = Math.floor(
          112 + 55 * random() + 18 * Math.cos(y * 0.42) + 23 * Math.cos(x * 1.45) - worn * 24,
        )
        g.fillStyle = edge < 15 ? '#454444' : 'rgb(' + v + ',' + v + ',' + v + ')'
        g.fillRect(x, y, 2.3, 2.3)
      }
    for (let i = 0; i < 520; i++) {
      g.fillStyle = i % 2 ? '#e2d8ad9a' : '#120c0a77'
      g.fillRect(w * random(), h * random(), 1 + random() * 2, 1.3)
    }
  })
}
function sole() {
  return canvasTexture(144, 320, (g) => {
    g.fillStyle = '#fff'
    g.beginPath()
    g.moveTo(46, 18)
    g.bezierCurveTo(102, -9, 144, 59, 122, 135)
    g.bezierCurveTo(90, 194, 120, 255, 104, 288)
    g.bezierCurveTo(90, 323, 35, 306, 29, 279)
    g.bezierCurveTo(21, 223, 59, 201, 30, 136)
    g.bezierCurveTo(2, 73, 16, 37, 46, 18)
    g.fill()
    g.globalCompositeOperation = 'destination-out'
    g.fillRect(0, 164, 144, 37)
    g.fillRect(59, 195, 5, 70)
    g.lineWidth = 5
    for (let y = 20; y < 293; y += 16) {
      g.beginPath()
      g.moveTo(0, y - 9)
      g.lineTo(62, y + 9)
      g.lineTo(144, y - 8)
      g.stroke()
    }
    g.lineWidth = 3
    for (const x of [37, 101]) g.strokeRect(x, 24, 9, 144)
    // Pressure rolls forward from heel to ball and releases at the toe.
    const release = g.createLinearGradient(0, 0, 0, 320)
    for (const [a, v] of [
      [0, 0.59],
      [0.21, 0.01],
      [0.49, 0.19],
      [0.63, 0.12],
      [0.84, 0.016],
      [1, 0.41],
    ])
      release.addColorStop(a, 'rgba(0,0,0,' + v + ')')
    g.fillStyle = release
    g.fillRect(0, 0, 144, 320)
    g.fillStyle = '#fff'
    for (let j = 0; j < 920; j++) g.fillRect((j * 73) % 144, (j * j * 137) % 319, 1 + (j % 4), 1 + (j % 3))
  })
}

// Project one sole onto both receiving surfaces. A toe can be on the
// taller carpet while the heel is still on the tile. Mask each layer in
// world space so there is no floating patch at the lip of the mat.
function transfer(imprint) {
  return new T.ShaderMaterial({
    uniforms: {
      imprint: { value: imprint },
      moisture: { value: 0 },
      age: { value: 0 },
      carpet: { value: new T.Vector4() },
      tileY: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: `
      uniform float tileY;
      varying vec2 st;
      varying vec3 world;
      varying float upper;
      void main(){
        upper=step(.01,position.y);
        st=uv;
        world=(modelMatrix*vec4(position,1.)).xyz;
        world.y=mix(tileY,0.062,upper)+.001;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: `
      uniform sampler2D imprint;
      uniform vec4 carpet;
      uniform float moisture, age;
      varying vec2 st;
      varying vec3 world;
      varying float upper;
      void main(){
        vec2 inside=carpet.zw-abs(world.xz-carpet.xy);
        if (abs(step(0.,min(inside.x,inside.y))-upper)>.5) discard;
        // Heel loads first. Water darkens the fibres over several more
        // frames than it takes to spread across smooth tile. UV y=1 is
        // the toe, including on the left shoe where only x is mirrored.
        float load=.144*st.y;
        float a=texture2D(imprint,st).a*smoothstep(load,load+.07+.075*upper,age);
        // Small isolated beads are brightest looking back along the floor.
        // Dark wet pile has a much weaker grazing reflection than tile.
        float grazing=1.-abs(normalize(cameraPosition-world).y);
        vec3 wet=vec3(.003,.003,.002)+vec3(.42,.45,.51)*pow(grazing,3.)*(1.-.96*upper);
        gl_FragColor=vec4(wet,a*moisture*mix(.69,.93,upper));
      }`,
  })
}

export function rainTracks(scene) {
  const map = fibres(),
    rubber = new T.MeshStandardMaterial({ color: 0x242122, roughness: 0.61 })
  rubber.userData.indoor = true
  const fabric = new T.BoxGeometry(1.5, 0.01, 0.9)
  const rim = new T.BoxGeometry(1.525, 0.014, 0.924)
  for (const [i, room] of [...lots, ...darkrooms].entries()) {
    const [, x, z, w] = room,
      south = typeof w === 'number'
    const m = new T.MeshStandardMaterial({
      color: [0xe1dccd, 0x909594, 0xb77c63, 0x798f94][i % 4],
      map,
      roughness: 0.92,
      bumpMap: map,
      bumpScale: 0.0007,
    })
    m.userData.indoor = true
    for (const o of [new T.Mesh(rim, rubber), new T.Mesh(fabric, m)]) {
      o.position.set(
        south ? x : x + Math.sign(x) * 0.58,
        matHeight - (o.material === m ? 0.005 : 0.016),
        south ? z - 0.58 : z,
      )
      if (!south) o.rotation.y = Math.PI / 2
      o.receiveShadow = true
      scene.add(o)
    }
  }

  // Bounded ring. Only a real contact can leave a mark. Mats absorb much
  // more on the first transfer than tile, and are dark even at grazing angles.
  const imprint = sole()
  const solePlane = new T.PlaneGeometry(0.144, 0.32).rotateX(-Math.PI / 2)
  const layers = mergeGeometries([solePlane, solePlane.clone().translate(0, 0.02, 0)])
  const marks = Array.from({ length: 24 }, () => {
    const o = new T.Mesh(layers, transfer(imprint))
    o.visible = false
    o.renderOrder = 1
    scene.add(o)
    return o
  })
  let next = 0,
    left = 1
  const water = [0.86, 0.86]
  return {
    marks,
    contact(t, room, x, z, yaw, wet, force) {
      left = 1 - left
      const s = left ? 1 : -1
      if (!room || inward(room, x, z) < 0.08) {
        water[left] = wet ? 1 : 0.93
        return false
      }
      const south = typeof room[3] === 'number'
      x += 0.102 * s * Math.cos(yaw)
      z -= 0.102 * s * Math.sin(yaw)
      const depth = inward(room, x, z)
      const across = south ? x - room[1] : z - room[2]
      const mat = room[0] !== 'ninth' && depth >= 0.13 && depth <= 1.03 && Math.abs(across) < 0.75
      if (water[left] > 0.075) {
        const o = marks[next++ % marks.length]
        o.position.set(x, (mat ? matHeight : floorHeight(room[0])) + 0.001, z)
        o.rotation.y = yaw - s * 0.083
        o.scale.x = s
        const { carpet, tileY, moisture } = o.material.uniforms
        tileY.value = floorHeight(room[0])
        const [, cx, cz] = room
        if (room[0] === 'ninth') carpet.value.set(0, 0, -1, -1)
        else if (south) carpet.value.set(cx, cz - 0.58, 0.75, 0.45)
        else carpet.value.set(cx + Math.sign(cx) * 0.58, cz, 0.45, 0.75)
        const pressure = Math.sqrt(force)
        const amount = water[left] * pressure
        o.userData = { time: t, amount, mat }
        o.material.uniforms.age.value = 0
        moisture.value = o.material.opacity = amount
        o.visible = true
        water[left] -= amount * (mat ? 0.58 : 0.31)
      }
      return mat
    },
    update(t) {
      for (const o of marks)
        if (o.visible) {
          const age = t - o.userData.time
          o.material.uniforms.age.value = age
          o.material.opacity = o.userData.amount * (1 - T.MathUtils.smoothstep(age, 3, 49))
          o.material.uniforms.moisture.value = o.material.opacity
          o.visible = o.material.opacity > 0
        }
    },
  }
}
