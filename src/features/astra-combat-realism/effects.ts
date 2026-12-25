import * as THREE from 'three'
import { noiseUniform } from '../../game/element-glsl.ts'
import { makeRng, type FactionId } from '../../bases/core/index.ts'

// Shared by the instanced cannon rounds and individual thrown cores.
// The outer flame and refracting water layers stay in the host scene.
export function shell(time: THREE.IUniform<number>, kind: 'flame' | 'tide' | 'gale') {
  return new THREE.ShaderMaterial({
    uniforms: { acTime: time, acNoise: noiseUniform() },
    transparent: kind === 'gale', depthWrite: kind !== 'gale',
    vertexShader: /* glsl */ `
      varying vec3 vP, vN, vEye;
      varying float arrow;
      void main(){
        vec4 p = vec4(position,1.);
        vec3 n = normal;
        arrow = 0.;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
          mat3 im = mat3(instanceMatrix);
          n = im * (n / max(vec3(.0001), vec3(dot(im[0],im[0]),dot(im[1],im[1]),dot(im[2],im[2]))));
          arrow = 1. - step(.03,length(im[0]));
        #endif
        vec4 view = modelViewMatrix * p;
        vEye = -view.xyz;
        vP = normalize(position);
        vN = normalMatrix * n;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vP, vN, vEye;
      varying float arrow;
      uniform float acTime;
      uniform sampler2D acNoise;
      float noise3(vec3 p) {
        vec2 q = p.xy + p.z * vec2(.74,-.53);
        vec2 r = p.zy + p.x * vec2(-.56,.47);
        return .58*texture2D(acNoise,q*.125).r + .42*texture2D(acNoise,r*.125).g;
      }
      void main(){
        vec3 n = normalize(vN), eye = normalize(vEye);
        float face = max(0.,dot(n,eye)), edge = pow(1.-min(face,1.),2.);
        float alpha = 1.;
        vec3 p = normalize(vP);
        ${kind === 'flame' ? `
          vec3 q = p * 2.65 + vec3(0.,-acTime*.66,acTime*.21);
          float lava = noise3(q) + .39*noise3(q*2.45) + .14*noise3(q*6.);
          float seam = abs(lava - .76) * 1.32;
          float heat = 1. - smoothstep(.028,.19,seam);
          float core = smoothstep(.71,.998,face + .19*(lava-.76))*(1. - .93*smoothstep(.11,.32,seam));
          vec3 c = mix(vec3(.036,.009,.012),vec3(.33,.043,.009),heat);
          c += vec3(2.5,.31,.018)*heat*heat + vec3(3.,2.,.65)*(core*.72 + (1.-smoothstep(.01,.052,seam)));
          c += vec3(2.3,.35,.018)*edge*edge;
        ` : kind === 'tide' ? `
          vec3 cut = normalize(cross(dFdx(vEye),dFdy(vEye)));
          vec3 ray = refract(-eye,normalize(mix(n,cut,.55)),.754);
          float vein = 1. - smoothstep(.005,.066,abs(noise3(ray*6.+p*3.)-.51));
          float glint = pow(max(dot(reflect(-eye,cut),normalize(vec3(-.4,.65,.65))),0.),18.);
          vec3 c = mix(vec3(.005,.08,.29),vec3(.6,1.48,2.),edge + .31*vein);
          c += vec3(.64,1.,1.) * (3.*glint + 1.48*pow(face,8.));
        ` : `
          float curl = .5 + .5*sin(12.*p.y + atan(p.x,p.z)*3. + 2.8*noise3(p * 2.5) - acTime*9.);
          vec3 c = mix(vec3(.086,.67,.87),vec3(1.7,1.22,.58),pow(curl,6.));
          alpha = .12 + .51*edge + .35*pow(curl,6.);
        `}
        gl_FragColor = arrow > .5 ? vec4(vec3(.09,.052,.025)*(.65+face),1.) : vec4(c,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

const tones = { flame: 0xff711c, tide: 0x7beaff, stone: 0xf3c18c, gale: 0x90fff0 }
const COUNT = 320
const sparks = { flame: 0xffcb5c, tide: 0xcafaff, stone: 0xe8c48b, gale: 0xffdf91 }
type Point = { x: number; y: number; z: number }

// Sprites, horizontal shock fronts and paired helical ribbons share a draw.
// Instance columns hold centre, radius, colour, opacity and direction.
export class Effects {
  readonly time = { value: 0 }
  readonly lights = [new THREE.PointLight(0xffffff, 0, 8), new THREE.PointLight(0xffffff, 0, 9)]
  private readonly rng = makeRng(5711)
  private readonly data = new THREE.Matrix4()
  private readonly color = new THREE.Color()
  private readonly particles = Array.from({ length: 168 }, () => ({
    x: 0,y: 0,z: 0, vx: 0,vy: 0,vz: 0, size: 0, life: 0, left: 0, tint: 0, type: 0,
  }))
  private cursor = 0
  private flash = 0
  private readonly geo = new THREE.PlaneGeometry(2, 2, 24, 1)
  private readonly mat = new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    side: THREE.DoubleSide, forceSinglePass: true,
    uniforms: { acTime: this.time },
    vertexShader: /* glsl */ `
      uniform float acTime;
      varying vec4 tint;
      varying vec2 v;
      varying float mode;
      void main() {
        vec3 centre = instanceMatrix[0].xyz;
        float size = instanceMatrix[0].w;
        tint = instanceMatrix[1];
        mode = instanceMatrix[2].w;
        v = position.xy;
        vec4 p = modelViewMatrix * vec4(centre,1.);
        if (mode > 3.5) {
          float u = uv.x;
          vec3 axis = instanceMatrix[2].xyz;
          vec3 d = dot(axis,axis) > .00001 ? normalize(axis) : vec3(0.,0.,1.);
          vec3 a = normalize(cross(d, abs(d.y)<.98 ? vec3(0.,1.,0.) : vec3(1.,0.,0.)));
          vec3 b = cross(d,a);
          float angle = u*9. + acTime*12. + (mode-4.)*3.14159;
          vec3 radial = a*cos(angle) + b*sin(angle);
          p.xyz += mat3(modelViewMatrix)*size*(radial*(.92-u*.48 + v.y*.065) - d*u*5.);
          tint.a *= 1.-u;
        } else if (mode > 2.5) {
          p.xyz += mat3(modelViewMatrix)*vec3(v.x,0.,v.y)*size;
        } else {
          vec2 dim = mode > 1.5 ? vec2(.42,1.) : mode > .5 ? vec2(.26,1.) : vec2(1.);
          p.xy += dim * v * size;
        }
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      varying vec4 tint;
      varying float mode;
      varying vec2 v;
      void main() {
        float r = length(v);
        float a = pow(max(0.,1.-r),2.3);
        if(mode > 3.5) a = 1.-abs(v.y);
        else if(mode > 2.5) {
          float d = abs(r-.84);
          a = .63*(1.-smoothstep(.005,.032+fwidth(r),d)) + .37*(1.-smoothstep(.0,.16,d));
        } else if (mode > 1.5) {
          float lean = v.x + .19 * sin(5.*v.y + tint.a*12.) * (v.y+.36);
          a = 1.-smoothstep(.06,1.,length(vec2(lean*(1.+.45*v.y),v.y)));
        } else if (mode > .5) a = 1.-smoothstep(.0,1.,r);
        gl_FragColor = vec4(tint.rgb,tint.a*a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  readonly batch = new THREE.InstancedMesh(this.geo, this.mat, COUNT)

  // How many lights a scene has is part of every lit material's shader. A phone that is handed two more as the round begins
  // builds them all again, one by one, as each move is first seen: it keeps the scene's own (`lit` false).
  constructor(root: THREE.Group, lit = true) {
    this.batch.name = 'combat-sparks'
    this.batch.frustumCulled = false
    this.batch.count = 0
    this.batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.batch.renderOrder = 4
    root.add(this.batch)
    if (lit) root.add(...this.lights)
  }

  private draw(x: number,y: number,z: number,size: number,tint: number,alpha: number,type: number,dir?: Point) {
    if (this.batch.count >= COUNT) return
    const c = this.color.setHex(tint)
    this.data.set(x,c.r,dir?.x ?? 0,0, y,c.g,dir?.y ?? 0,0, z,c.b,dir?.z ?? 1,0, size,alpha,type,1)
    this.batch.setMatrixAt(this.batch.count++, this.data)
  }

  torch(p: Point, phase: number) {
    const h = Math.sin(this.time.value * 11 + phase) * .06
    this.draw(p.x,p.y,p.z,2.5+h,0xff7926,.46,0)
    this.draw(p.x,p.y+.12,p.z,.63+h,0xffba48,1.65+h,2)
    this.draw(p.x,p.y,p.z,.36,0xffefb3,2,0)
  }

  private emit(f: FactionId, p: Point, radius: number, burst: boolean) {
    const a = this.rng()*6.283, k = (burst ? 6 : 2) * this.rng()
    const s = this.particles[this.cursor++ % this.particles.length]
    s.x = p.x + Math.cos(a)*radius
    s.y = p.y + .11
    s.z = p.z + Math.sin(a)*radius
    s.vx = Math.cos(a)*k
    s.vz = Math.sin(a)*k
    s.vy = (f === 'flame' ? 1.4 : 0) + this.rng() * (burst ? 5 : 2)
    s.tint = sparks[f]
    s.type = f === 'flame' || f === 'tide' && this.cursor%3 ? 1 : 0
    s.size = s.type ? .045 + this.rng()*.1 : .2 + this.rng()*.32
    s.left = s.life = .24 + this.rng()*.38
  }

  impact(f: FactionId, p: Point, size: number) {
    const s = this.particles[this.cursor++ % this.particles.length]
    s.x = p.x
    s.y = p.y + .085
    s.z = p.z
    s.vx = s.vy = s.vz = 0
    s.type = 3
    s.tint = tones[f]
    s.left = s.life = .42
    s.size = Math.min(5.5,Math.max(1.5,size))
    const l = this.lights[1]
    l.position.set(p.x,p.y+.88,p.z)
    l.color.setHex(tones[f])
    this.flash = .21
    for (let i=0;i<16;i++) this.emit(f,p,.15,true)
  }

  flight(f: FactionId,p: Point,dir: Point,size: number,scatter: boolean) {
    if (f === 'gale') {
      this.draw(p.x,p.y,p.z,size,tones[f],.94,4,dir)
      this.draw(p.x,p.y,p.z,size,sparks[f],.8,5,dir)
    } else if (scatter) {
      this.emit(f,p,size,false)
      if (f !== 'stone') this.emit(f,p,size,false)
    }
    if (f === 'stone') return
    if (f === 'tide') this.draw(p.x,p.y,p.z,size*.91,0xc9ffff,1.65,0)
    this.draw(p.x,p.y,p.z,size*2.8,tones[f],.38,0)
    const power = (f === 'flame' ? 10 : 4) * size
    const l = this.lights[0]
    if (power > l.intensity) {
      l.intensity = power
      l.position.copy(p)
      l.color.setHex(tones[f])
    }
  }

  begin(dt: number) {
    this.time.value += dt
    this.batch.count = 0
    this.lights[0].intensity = 0
  }

  end(dt: number) {
    this.lights[1].intensity = 26 * (this.flash / .21) ** 2
    this.flash = Math.max(0,this.flash-dt)
    for (let i=0;i<this.particles.length;i++) {
      const s = this.particles[i]
      if (s.left <= 0) continue
      const u = s.left/s.life
      const ring = s.type === 3
      const r = ring ? s.size*(1-u*u*.89) : s.size*(s.type ? u : 1.6-u)
      this.draw(s.x,s.y,s.z,r,s.tint,u*(s.type ? 1.35 : .35),s.type)
      s.left -= dt
      s.x += s.vx*dt
      s.y += s.vy*dt
      s.z += s.vz*dt
      if (!ring) s.vy -= dt*(s.tint === sparks.flame ? 1 : 9)
    }
    this.batch.visible = this.batch.count > 0
    this.batch.instanceMatrix.needsUpdate = true
  }

  dispose() {
    this.batch.removeFromParent()
    this.batch.dispose()
    this.geo.dispose()
    this.mat.dispose()
    for (const l of this.lights) {
      l.removeFromParent()
      l.dispose()
    }
  }
}
