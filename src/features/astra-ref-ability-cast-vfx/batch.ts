import * as THREE from 'three'
import { noiseUniform, OVER_AND_GLOW } from '../../game/element-glsl.ts'
import type { ChargeElement } from '../../game/hold-charge.ts'

// Linear light. Keep the colour in the skirt even when the centre clips.
export const tint: Record<ChargeElement, THREE.Color> = {
  flame: new THREE.Color(1, .145, .012),
  tide: new THREE.Color(.012, .38, 1),
  stone: new THREE.Color(1, .56, .055),
  gale: new THREE.Color(.05, 1, .55),
}
const shape: Record<ChargeElement, number> = { flame: 0, stone: 1, tide: 2, gale: 3 }

// A point faces the camera, a strip joins two world positions, a wave lies on the local slope.
const vertexShader = /* glsl */`
attribute vec4 startSize;
attribute vec4 finishKind;
attribute vec4 colour;
attribute vec2 span;
attribute vec3 previousPoint;
attribute vec3 nextPoint;
varying vec2 p;
varying vec4 ink;
varying float kind, element;
void main() {
  kind = finishKind.w;
  element = finishKind.y;
  ink = colour;
  p = position.xy;
  float w = startSize.w;
  vec4 a = modelViewMatrix * vec4(startSize.xyz, 1.);
  if (kind < .5) {
    a.xy += p*w;
    // A solid projectile can cover its own core. Keep the glow on its near skin.
    a.z += min(finishKind.x, max(0., -a.z-.25));
  } else if (kind < 1.5) {
    vec4 b = modelViewMatrix * vec4(finishKind.xyz, 1.);
    // Both quads at a turn use the chord through the two adjacent samples.
    vec4 prev = modelViewMatrix * vec4(previousPoint,1.);
    vec4 next = modelViewMatrix * vec4(nextPoint,1.);
    vec2 dir = p.x < 0. ? b.xy*prev.z - prev.xy*b.z : next.xy*a.z - a.xy*next.z;
    vec2 side = vec2(-dir.y, dir.x) * inversesqrt(max(dot(dir,dir), .000001));
    float along = .5 + .5*p.x;
    a = mix(a,b,along);
    p.x = mix(span.x,span.y,along);
    a.xy += side * p.y*w * (.2 + .8*p.x);
  } else {
    a = modelViewMatrix * vec4(startSize.xyz + w*vec3(p.x, dot(p,finishKind.xy), p.y),1.);
  }
  gl_Position = projectionMatrix * a;
}`

const fragmentShader = /* glsl */`
uniform float clock;
uniform sampler2D uNoise;
varying vec2 p;
varying vec4 ink;
varying float kind, element;
void main() {
  float hot, body, haze;
  if (kind < .5) {
    vec2 uv = p*.39 - vec2(.05,.38)*clock;
    vec2 n = texture2D(uNoise, uv).rg - .5;
    float d = length(p);
    float r = length(p + n*.16);
    float detail = 0.;
    if (element < .5) {
      // Flame licks rise from a dense base.
      float tip = max(0.,p.y);
      r -= tip*(.31 + .83*n.x);
      detail = tip*smoothstep(.1,.31,n.y)*2.;
    } else if (element < 1.5) {
      // Faceted Stone.
      vec2 q = abs(p + n*.045);
      r = max(q.x*.86 + q.y*.5, q.y);
    } else if (element < 2.5) {
      // Tide has a fine breaking edge.
      detail = .8*(1.-smoothstep(.01,.045,abs(r-.34)));
    } else {
      // Two curling filaments in Gale's wake.
      float curl = abs(p.x*cos(d*9.-clock*4.) + p.y*sin(d*9.-clock*4.));
      detail = 1.-smoothstep(.014,.064,curl);
    }
    // White centre, torn inner mantle, broad soft falloff. No opaque edge on the card.
    hot = 1.-smoothstep(.035,.21,r);
    body = 1.-smoothstep(.12,.44,r + .23*n.y);
    body += detail*(1.-smoothstep(.21,.69,d));
    body *= 1.-smoothstep(.67,.96,d);
    haze = max(0.,1.-d);
    haze *= haze;
  } else if (kind < 1.5) {
    float u = p.x;
    vec2 n = texture2D(uNoise,vec2(.58*u-clock*.65,p.y*.24)).rg-.5;
    float v = abs(p.y + .32*n.x);
    float thread = abs(v-.47-.15*n.y);
    hot = (1.-smoothstep(.0,.21,v))*.64;
    body = 1.-smoothstep(.1,.61,v+.22*n.y);
    body += .54*(1.-smoothstep(.01,.085,thread));
    haze = .44*(1.-smoothstep(.2,1.,abs(p.y)));
    float fade = smoothstep(.0,.8,u);
    hot *= fade; body *= fade; haze *= fade;
  } else {
    float d = length(p);
    float aa = clamp(fwidth(d)*.68,.006,.08);
    float edge = abs(d-.86);
    hot = 1.-smoothstep(.007,.018+aa,edge);
    body = 1.-smoothstep(.02,.065+aa,edge);
    body += .5*(1.-smoothstep(.0,.014+aa,abs(d-.706)));
    haze = .65*smoothstep(.52,.85,d)*(1.-smoothstep(.86,.97,d));
  }
  float k = ink.a;
  vec3 rgb = ink.rgb*(1.28*body+.79*haze) + (vec3(2.6)+ink.rgb)*hot;
  gl_FragColor = vec4(rgb*k, min(.9, .62*body + .56*hot + .14*haze)*k);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

// Eight ten-sample trails, four forearms and hands, six impacts with rings, plus beam heads and strips.
const capacity = 112
const stride = 20

export class Batch {
  readonly data = new Float32Array(capacity * stride)
  private readonly stream = new THREE.InstancedInterleavedBuffer(this.data, stride).setUsage(THREE.DynamicDrawUsage)
  private readonly clock = { value: 0 }
  private readonly geo = new THREE.InstancedBufferGeometry()
  readonly mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
    vertexShader, fragmentShader, ...OVER_AND_GLOW, side: THREE.DoubleSide, forceSinglePass: true,
    uniforms: { uNoise: noiseUniform(), clock: this.clock },
  }))
  private count = 0

  constructor() {
    const g = this.geo
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0], 3))
    g.setIndex([0,1,2, 0,2,3])
    g.setAttribute('startSize', new THREE.InterleavedBufferAttribute(this.stream, 4, 0))
    g.setAttribute('finishKind', new THREE.InterleavedBufferAttribute(this.stream, 4, 4))
    g.setAttribute('colour', new THREE.InterleavedBufferAttribute(this.stream, 4, 8))
    g.setAttribute('span', new THREE.InterleavedBufferAttribute(this.stream, 2, 12))
    g.setAttribute('previousPoint', new THREE.InterleavedBufferAttribute(this.stream, 3, 14))
    g.setAttribute('nextPoint', new THREE.InterleavedBufferAttribute(this.stream, 3, 17))
    this.mesh.name = 'Elemental casts'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 7
    this.flush(0)
  }

  private start(kind: number, el: ChargeElement, alpha: number, x: number, y: number, z: number, width: number): number {
    if (this.count >= capacity) return -1
    const d = this.data, c = tint[el], i = stride * this.count++
    d[i] = x
    d[i+1] = y
    d[i+2] = z
    d[i+3] = width
    d[i+7] = kind
    d[i+8] = c.r
    d[i+9] = c.g
    d[i+10] = c.b
    d[i+11] = alpha
    return i
  }

  core(el: ChargeElement, alpha: number, x: number, y: number, z: number, width: number, depth: number): void {
    const i = this.start(0, el, alpha, x, y, z, width)
    if (i < 0) return
    this.data[i+4] = depth
    this.data[i+5] = shape[el]
  }

  ring(el: ChargeElement, alpha: number, x: number, y: number, z: number, width: number, dx: number, dz: number): void {
    const i = this.start(2, el, alpha, x, y, z, width)
    if (i < 0) return
    this.data[i+4] = dx
    this.data[i+5] = dz
  }

  strip(el: ChargeElement, alpha: number, x: number, y: number, z: number, width: number,
        bx: number, by: number, bz: number, from = 0): void {
    const i = this.start(1, el, alpha, x, y, z, width)
    if (i < 0) return
    const d = this.data
    d[i+14] = x
    d[i+15] = y
    d[i+16] = z
    d[i+17] = d[i+4] = bx
    d[i+18] = d[i+5] = by
    d[i+19] = d[i+6] = bz
    d[i+12] = from
    d[i+13] = 1
  }

  trail(el: ChargeElement, width: number, path: Float32Array, k: number, count: number, life: number): void {
    const i = this.start(1, el, .88, path[k], path[k+1], path[k+2], width)
    if (i < 0) return
    const d = this.data
    const prev = Math.min(k+4, (count-1)*4), next = Math.max(0, k-8)
    d[i+4] = path[k-4]
    d[i+5] = path[k-3]
    d[i+6] = path[k-2]
    d[i+12] = Math.max(0, 1 - path[k+3]/life)
    d[i+13] = 1 - path[k-1]/life
    for (let axis = 0; axis < 3; axis++) {
      d[i+14+axis] = path[prev+axis]
      d[i+17+axis] = path[next+axis]
    }
  }

  flush(dt: number): void {
    this.clock.value = (this.clock.value + dt) % 1000
    this.geo.instanceCount = this.count
    this.mesh.visible = this.count > 0
    if (this.count) this.stream.needsUpdate = true
    this.count = 0
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.geo.dispose()
    this.mesh.material.dispose()
  }
}
