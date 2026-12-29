import * as T from 'three'
import { sun } from './light'
const vertexShader = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}'
export function post(renderer, target, key) {
  const bloom = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipMapLinearFilter,
  })
  const air = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false })
  // A single pixel of exposure history. Keep both the metering and the
  // asymmetric time response on the GPU, without a synchronising readback.
  const meter = [0, 1].map(
    () =>
      new T.WebGLRenderTarget(1, 1, {
        type: T.HalfFloatType,
        depthBuffer: false,
        minFilter: T.NearestFilter,
        magFilter: T.NearestFilter,
      }),
  )
  let sample = -1
  const uniforms = {
    shadowTex: { value: null },
    toSun: { value: new T.Matrix4() },
    frame: { value: target.texture },
    depth: { value: target.depthTexture },
    blur: { value: bloom.texture },
    air: { value: air.texture },
    pixel: { value: new T.Vector2() },
    source: { value: new T.Vector3() },
    exposure: { value: 1 },
    previous: { value: bloom.texture },
    stops: { value: null },
    elapsed: { value: 0 },
    hdr: { value: false },
    archive: { value: false },
  }
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2))
  quad.frustumCulled = false
  function pass(fragmentShader) {
    return new T.ShaderMaterial({
      vertexShader,
      fragmentShader:
        `
      varying vec2 v;uniform sampler2D frame,depth,blur,air;uniform vec2 pixel;uniform vec3 source;
      uniform float exposure;uniform bool hdr,archive;
      float z(vec2 p){return .055/(1.-texture2D(depth,p).r*(1.-.055/220.));}
    ` + fragmentShader,
      uniforms,
      depthTest: false,
      depthWrite: false,
    })
  }
  const bright = pass(`
    void main(){
      vec3 sum=vec3(0.);
      float luminance=0.;
      for(int i=0;i<4;i++)for(int j=0;j<4;j++){
        vec3 c=texture2D(frame,v+pixel*(vec2(i,j)-1.5)).rgb;
        luminance+=dot(c,vec3(.2126,.7152,.0722));
        sum+=max(c-.62,0.);
      }
      // Reuse the highlight pyramid's alpha for mean log luminance.
      gl_FragColor=vec4(sum/16.,log2(.006+max(0.,luminance/16.)));
    }`)
  const adjust = pass(`
    uniform sampler2D previous;
    uniform float elapsed;
    void main(){
      vec2 centre=vec2(.5);
      vec2 dim=vec2(textureSize(blur,0));
      float level=max(0.,log2(min(dim.x,dim.y))-2.);
      float logL=mix(textureLod(blur,centre,14.).a,textureLod(blur,centre,level).a,.28);
      float goal=clamp(-.245*(logL+3.25),-.42,.30);
      float last=texture2D(previous,centre).r;
      float decay=exp(-max(elapsed,0.)*(goal<last?4.0:1.45));
      float ev=elapsed<0.||archive?0.:mix(goal,last,decay);
      gl_FragColor=vec4(ev,0.,0.,1.);
    }`)
  // Interleave fixed strata across adjacent rays. Reconstruct at full resolution
  // using view-space depth so silhouette edges don't leak light into interiors.
  const integrate = pass(`
    #include <packing>
    uniform sampler2D shadowTex;
    uniform mat4 toSun;
    void main(){
      float d=z(v);
      float offset=(dot(mod(floor(gl_FragCoord.xy),vec2(3.)),vec2(1.,3.))+.5)/9.;
      vec4 a=toSun*vec4(v*2.-1.,-1.,1.),b=toSun*vec4(v*2.-1.,1.,1.);
      vec3 begin=a.xyz/a.w;
      float lengthM=min(d,21.);
      vec3 segment=(b.xyz/b.w-begin)*(lengthM/220.);
      float scatter=0.;
      float t0=0.,t1=1.;
      if(segment.x!=0.){
        vec2 tx=(vec2(0.,1.)-begin.x)/segment.x;
        t0=max(t0,min(tx.x,tx.y));
        t1=min(t1,max(tx.x,tx.y));
      }else if(begin.x<=0.||begin.x>=1.)t0=2.;
      if(segment.y!=0.){
        vec2 ty=(vec2(0.,1.)-begin.y)/segment.y;
        t0=max(t0,min(ty.x,ty.y));
        t1=min(t1,max(ty.x,ty.y));
      }else if(begin.y<=0.||begin.y>=1.)t0=2.;
      if(t0<t1){
        int lo=max(0,int(floor(t0*64.-offset)));
        int hi=min(63,int(ceil(t1*64.-offset)));
        for(int i=lo;i<=hi;i++){
          vec3 q=begin+segment*((float(i)+offset)/64.);
          if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.)
            scatter+=step(q.z,unpackRGBAToDepth(texture2D(shadowTex,q.xy)));
        }
      }
      float occ=0.;
      if(d<32.){
        for(int i=0;i<16;i++){
          float angle=2.4*float(i)+offset*3.14;
          vec2 stepUV=vec2(cos(angle),sin(angle))*pixel*min(76.,.20/(d*pixel.y))*(float(i)+1.)/16.;
          float p=d-z(v+stepUV),q=d-z(v-stepUV);
          occ+=smoothstep(.012,.12,p+q)*(1.-smoothstep(.11,.61,max(abs(p),abs(q))));
        }
      }
      float shine=0.;
      if(source.z>0.&&distance(v,source.xy)<.72){
        vec2 delta=source.xy-v;
        for(int i=0;i<40;i++){
          vec2 q=v+delta*((float(i)+offset)/41.);
          shine+=min(textureLod(blur,clamp(q,.001,.999),1.).g,4.);
        }
        shine*=.004*max(0.,1.-length(delta)*1.45);
      }
      gl_FragColor=vec4(scatter*lengthM*.0036/64.,exp(-occ*.048),shine,d);
    }`)
  const resolve = pass(`
    uniform sampler2D stops;
    vec3 tone(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
    void main(){
      vec2 p=v-.5;float r=dot(p,p);vec2 uv=.5+p*(.942+.114*r);
      vec3 color=texture2D(frame,uv).rgb;
      color.r=texture2D(frame,uv+p*r*.002).r;
      color.b=texture2D(frame,uv-p*r*.002).b;
      vec3 f=vec3(0.,1.,0.);
      if(!archive){
        float d=z(uv);
        vec2 dim=vec2(textureSize(air,0)),cell=uv*dim;
        vec3 sum=vec3(0.);
        float weight=0.;
        for(int x=-2;x<=2;x++)for(int y=-2;y<=2;y++){
          vec2 q=floor(cell)+vec2(x,y)+.5;
          vec4 sampleAir=texture2D(air,q/dim);
          float w=exp(-.38*dot(q-cell,q-cell)-abs(d-sampleAir.a)/(.05+d*.032));
          sum+=w*sampleAir.rgb;
          weight+=w;
        }
        f=(sum+vec3(0.,.001,0.))/(weight+.001);
        color*=mix(f.y,1.,smoothstep(.28,1.5,max(color.r,color.g)));
      }
      vec3 b=vec3(0.);
      for(int i=1;i<=5;i++)b+=textureLod(blur,uv,float(i)).rgb;
      color+=b*vec3(.048,.041,.038)+f.r*vec3(1.,.46,.14)+f.b*vec3(1.34,.82,.4);
      color*=exposure*exp2(texture2D(stops,vec2(.5)).r)*(1.08-.95*r);
      vec3 s=tone(max(color,vec3(0.)));
      float Y=dot(s,vec3(.2126,.7152,.0722));
      s=mix(s,vec3(Y),.082+.085*smoothstep(.7,1.,Y));
      // Sensor floor and fixed pattern noise. No animated grain on still views.
      float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))-.5;
      s=max(s+.003+noise*(.004+.009*Y),vec3(0.));
      if(hdr)s+=5.*(1.-exp(-max(color-.68,0.)*.16));
      gl_FragColor=vec4(hdr?sqrt(s/6.):pow(s,vec3(.45455)),1.);
    }`)
  function draw(camera, material, destination) {
    quad.material = material
    renderer.setRenderTarget(destination)
    renderer.render(quad, camera)
  }
  return function (camera, exposure, hdr, archive, dt = 0, reuse = false) {
    uniforms.archive.value = archive
    uniforms.exposure.value = exposure
    uniforms.hdr.value = hdr
    if (reuse) {
      draw(camera, resolve, null)
      return
    }
    const { width: w, height: h } = target
    bloom.setSize(Math.ceil(w / 4), Math.ceil(h / 4))
    air.setSize(Math.ceil(w / 2), Math.ceil(h / 2))
    uniforms.pixel.value.set(1 / w, 1 / h)
    const src = uniforms.source.value.copy(sun).multiplyScalar(90).add(camera.position).project(camera)
    src.set(src.x * 0.5 + 0.5, src.y * 0.5 + 0.5, src.z < 1 ? 1 : -1)
    uniforms.shadowTex.value = key.shadow.map.texture
    uniforms.toSun.value
      .copy(key.shadow.matrix)
      .multiply(camera.matrixWorld)
      .multiply(camera.projectionMatrixInverse)
    draw(camera, bright, bloom)
    // Re-encoding a print from HDR to SDR must not advance the sensor.
    if (sample < 0 || dt > 0) {
      uniforms.elapsed.value = sample < 0 ? -1 : dt
      if (sample >= 0) uniforms.previous.value = meter[sample].texture
      sample = (sample + 1) % 2
      draw(camera, adjust, meter[sample])
      uniforms.stops.value = meter[sample].texture
    }
    if (!archive) draw(camera, integrate, air)
    draw(camera, resolve, null)
  }
}
