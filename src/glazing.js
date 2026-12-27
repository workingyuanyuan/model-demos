import * as T from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { canvasTexture } from './canvas'

// Dirt is fixed to the glass, never to the image in the glass. The two channels
// store dried residue and beads that perturb just the reflected ray.
function wash() {
  let state = 41
  const random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296
  const map = canvasTexture(768, 768, (g, w, h) => {
    g.fillStyle = 'black'
    g.fillRect(0, 0, w, h)
    for (let i = 0; i < 640; i++) {
      const x = random() * w,
        y = random() * h
      const l = 24 + random() * 160
      const gradient = g.createLinearGradient(x, y, x, y + l)
      gradient.addColorStop(0, '#ff000000')
      gradient.addColorStop(0.86, '#ff000018')
      gradient.addColorStop(1, '#ff000000')
      g.fillStyle = gradient
      g.fillRect(x, y, random() * 3, l)
    }
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 45; i++) {
        g.strokeStyle = '#ff000003'
        g.beginPath()
        g.arc(w * (0.3 + j * 0.31), h * 0.92, 290 + random() * 230, -2.35, -0.48)
        g.stroke()
      }
    for (let i = 0; i < 6800; i++) {
      const x = random() * w,
        y = random() * h,
        r = 0.42 + random() ** 6 * 1.94
      g.fillStyle = i % 8 ? '#ff000052' : '#44ff00ab'
      g.beginPath()
      g.ellipse(x, y, r, r * (1 + random() * 0.7), 0, 0, 2 * Math.PI)
      g.fill()
    }
  })
  map.colorSpace = T.NoColorSpace
  map.wrapS = map.wrapT = T.RepeatWrapping
  return map
}

function glassMaterial(residue) {
  return new T.ShaderMaterial({
    uniforms: {
      residue: { value: residue },
      reflection: { value: null },
      project: { value: new T.Matrix4() },
      live: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: `
      uniform mat4 project;
      varying vec3 world,N;
      varying vec4 clip;
      varying vec2 st;
      void main(){
        world=(modelMatrix*vec4(position,1.)).xyz;
        N=normalize(mat3(modelMatrix)*normal);
        clip=project*vec4(world,1.);
        st=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: `
      uniform sampler2D residue,reflection;
      uniform float live;
      varying vec3 world,N;
      varying vec4 clip;
      varying vec2 st;
      void main(){
        vec3 V=normalize(cameraPosition-world);
        float mu=clamp(abs(dot(N,V)),0.,1.);
        vec2 film=texture2D(residue,vec2(world.x+world.z,world.y)*.49).rg;
        vec2 margin=min(st,1.-st);
        float seal=1.-smoothstep(0.,.018,min(margin.x,margin.y));
        float haze=.13*film.r+.095*seal;
        vec2 uv=clip.xy/max(.0001,clip.w);
        uv+=vec2(dFdx(film.g),dFdy(film.g))*.027;
        vec3 env=mix(vec3(.065,.083,.10),vec3(.46,.49,.54),smoothstep(-.18,.54,-V.y));
        vec3 image=mix(env,texture2D(reflection,uv).rgb,live);
        // Sheet reflectance, including the second interface, in linear HDR.
        float F=.08+.88*pow(1.-mu,5.);
        float opacity=F+(1.-F)*(.027+haze+.08*film.g);
        vec3 L=image*F+vec3(.38,.355,.29)*haze+vec3(.12,.15,.16)*film.g;
        gl_FragColor=vec4(L/opacity,opacity);
      }`,
  })
}

// One oblique frustum per nearby facade, shared by its panes. Reflector supplies
// the clipped view and the world-to-texture matrix. A separate layer keeps
// windows out of one another, puddles and the salon's story camera.
export function glazing(scene, low, occlusion) {
  const residue = wash(),
    groups = new Map(),
    forward = new T.Vector3(0, 0, 1)
  scene.updateMatrixWorld(true)
  scene.traverse((o) => {
    if (!o.material?.userData.glazing || o.geometry.type !== 'PlaneGeometry') return
    const normal = forward.clone().transformDirection(o.matrixWorld)
    const point = o.getWorldPosition(new T.Vector3())
    const key = [normal.x.toFixed(0), normal.z.toFixed(0), normal.dot(point).toFixed(2)].join('/')
    if (!groups.has(key)) groups.set(key, { normal, point, material: glassMaterial(residue), bounds: [] })
    const group = groups.get(key)
    const box = new T.Box3().setFromObject(o)
    group.bounds.push({ box, lo: box.min.toArray(), hi: box.max.toArray() })
    o.material = group.material
    o.layers.set(3)
    o.castShadow = false
  })
  const buffer = new T.Vector2()
  const corner = new T.Vector4()
  // For points on the mirror plane the virtual camera reverses screen X
  // and preserves Y, including under camera roll. Rasterise only the union
  // of the panes, plus a border for wet refraction and bilinear filtering.
  function crop(target, group, camera) {
    const w = Math.min(buffer.x, low ? 384 : 832)
    const h = Math.min(buffer.y, low ? 240 : 520)
    if (w !== target.width || h !== target.height) target.setSize(w, h)
    target.scissorTest = false
    let x0 = w,
      y0 = h,
      x1 = 0,
      y1 = 0
    for (const { box, visible } of group.bounds) {
      if (!visible) continue
      for (let i = 0; i < 8; i++) {
        corner.set(
          (i & 1 ? box.min : box.max).x,
          (i & 2 ? box.min : box.max).y,
          (i & 4 ? box.min : box.max).z,
          1,
        )
        corner.applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix)
        if (corner.w < camera.near) return
        const x = w * (0.5 - (0.5 * corner.x) / corner.w)
        const y = h * (0.5 + (0.5 * corner.y) / corner.w)
        x0 = Math.min(x, x0)
        y0 = Math.min(y, y0)
        x1 = Math.max(x, x1)
        y1 = Math.max(y, y1)
      }
    }
    const pad = Math.ceil(Math.max(w, h) * 0.03) + 2
    x0 = Math.max(0, Math.floor(x0) - pad)
    y0 = Math.max(0, Math.floor(y0) - pad)
    x1 = Math.min(w, Math.ceil(x1) + pad)
    y1 = Math.min(h, Math.ceil(y1) + pad)
    target.scissor.set(x0, y0, x1 - x0, y1 - y0)
    target.scissorTest = true
  }
  const mirrors = Array.from(
    { length: low ? 1 : 2 },
    () =>
      new Reflector(new T.PlaneGeometry(), {
        textureWidth: low ? 384 : 832,
        textureHeight: low ? 240 : 520,
        multisample: 0,
        clipBias: 0.0001,
      }),
  )
  const frustum = new T.Frustum(),
    matrix = new T.Matrix4(),
    dir = new T.Vector3()
  return (renderer, camera, room) => {
    frustum.setFromProjectionMatrix(
      matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    renderer.getDrawingBufferSize(buffer)
    // A pane behind the next shop's partition must not use up a camera.
    occlusion.prepare(camera)
    const visible = []
    for (const g of groups.values()) {
      g.material.uniforms.live.value = 0
      const d = dir.subVectors(camera.position, g.point).dot(g.normal)
      if (Math.abs(d) < 0.025) continue
      g.distance = Infinity
      for (const b of g.bounds) {
        const distance = b.box.distanceToPoint(camera.position)
        b.visible = frustum.intersectsBox(b.box) && !occlusion.hidden(b.lo, b.hi)
        if (b.visible) g.distance = Math.min(g.distance, distance)
      }
      if (g.distance < 9) {
        g.side = Math.sign(d)
        visible.push(g)
      }
    }
    visible.sort((a, b) => a.distance - b.distance)
    for (const [i, g] of visible.slice(0, mirrors.length).entries()) {
      const mirror = mirrors[i]
      mirror.camera.userData.glazing = true
      const inside = room && g.bounds.some(({ box, visible }) => visible && room.opening.intersectsBox(box))
      mirror.camera.userData.reflectionBounds = inside ? room.walls : null
      mirror.position.copy(g.point)
      mirror.quaternion.setFromUnitVectors(forward, dir.copy(g.normal).multiplyScalar(g.side))
      mirror.updateMatrixWorld()
      crop(mirror.getRenderTarget(), g, camera)
      mirror.onBeforeRender(renderer, scene, camera)
      const uniforms = g.material.uniforms
      uniforms.project.value
        .copy(mirror.material.uniforms.textureMatrix.value)
        .multiply(matrix.copy(mirror.matrixWorld).invert())
      uniforms.reflection.value = mirror.getRenderTarget().texture
      uniforms.live.value = 1 - T.MathUtils.smoothstep(g.distance, 5.8, 9)
    }
    camera.layers.enable(3)
  }
}
