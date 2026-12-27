import * as THREE from 'three'
import { noiseUniform, OVER_AND_GLOW } from '../../game/element-glsl.ts'
import type { ChargeElement } from '../../game/hold-charge.ts'

// Linear radiance. Only the inner filament goes white.
const tint: Record<ChargeElement, THREE.Color> = {
  flame: new THREE.Color(1, .335, .018),
  tide: new THREE.Color(.012, .42, 1),
  stone: new THREE.Color(1, .58, .06),
  gale: new THREE.Color(.038, 1, .49),
}

const vertexShader = /* glsl */`
attribute vec4 sourceSize;
attribute vec4 axisKind;
attribute vec4 radiance;
varying vec2 uvLocal;
varying vec4 ink;
varying float kind, front;
void main() {
  vec2 p = position.xy;
  kind = axisKind.w;
  front = axisKind.z;
  ink = radiance;
  float w = sourceSize.w;
  vec4 a = modelViewMatrix * vec4(sourceSize.xyz,1.);
  if (kind < .5) {
    a.xy += p*w;
    a.z += min(axisKind.x, max(0., -a.z-.2));
  } else if (kind < 1.5) {
    vec4 tail = modelViewMatrix * vec4(axisKind.xyz,1.);
    // Project the two endpoints before choosing a perpendicular, including for shots at the camera.
    vec2 dir = tail.xy*a.z - a.xy*tail.z;
    vec2 side = vec2(-dir.y,dir.x)*inversesqrt(max(dot(dir,dir),.000001));
    p.x = p.x*.5+.5;
    a = mix(tail,a,p.x);
    // Interpolate the signed distance, so the diagonal between triangles cannot kink the spine.
    p.y *= .08+.92*p.x;
    a.xy += side*p.y*w;
  } else {
    vec3 offset = vec3(p.x, dot(p,axisKind.xy), p.y);
    a = modelViewMatrix * vec4(sourceSize.xyz+w*offset,1.);
  }
  uvLocal = p;
  gl_Position = projectionMatrix*a;
}`

const fragmentShader = /* glsl */`
uniform sampler2D uNoise;
uniform float clock;
varying vec2 uvLocal;
varying vec4 ink;
varying float kind, front;
void main() {
  vec2 p = uvLocal;
  float white = 0., colour = 0., cover = 0.;
  if (kind < .5) {
    vec2 n = texture2D(uNoise,p*vec2(.43,.27)-vec2(.04,.52)*clock).rg-.5;
    float tip = max(0.,p.y);
    float d = length(p);
    float r = length(p+n*.16)-tip*(.26+.85*n.x);
    float mantle = (1.-smoothstep(.19,.48,r+.24*n.y))*(1.-smoothstep(.55,.94,d));
    white = 1.-smoothstep(.095,.265,r);
    colour = 1.6*mantle + .75*max(0.,1.-d)*(1.-d);
    cover = .52*mantle;
  } else if (kind < 1.5) {
    float v = abs(p.y)/(.08+.92*p.x);
    float edge = abs(v-.62+.24*p.x);
    float fade = smoothstep(0.,.62,p.x)*(1.-smoothstep(.83,1.,p.x));
    white = (1.-smoothstep(.065,.25,v))*fade;
    colour = (1.25*(1.-smoothstep(.14,.82,v)) + .66*(1.-smoothstep(.015,.09,edge)))*fade;
    cover = .55*colour;
  } else {
    // Add light through the tile detail. The wave and the pool share one ground quad.
    float d2 = dot(p,p);
    float falloff = max(0.,1.-d2);
    colour = falloff*falloff/(1.+5.*d2);
    if (front > 0.) {
      float d = sqrt(d2);
      float aa = clamp(fwidth(d)*.6,.004,.052);
      float rim = abs(d-front);
      white = 1.-smoothstep(.005,.014+aa,rim);
      colour += 1.35*(1.-smoothstep(.013,.057+aa,rim));
      cover = white*.64;
    }
  }
  gl_FragColor = vec4((ink.rgb*colour+vec3(2.3,2.15,1.95)*white)*ink.a,
                     min(.9,cover+.52*white)*ink.a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export const SHOTS = 4, WAVES = 3, CASTERS = 2
const stride = 12
// A held charge can overlap both short release effects.
const capacity = 3*SHOTS + 2*WAVES + 3*(CASTERS+1)

/** One draw, no change to the scene light list. Instance types are palm/head, streak, floor. */
export class Batch {
  private readonly stream = new THREE.InstancedInterleavedBuffer(new Float32Array(capacity*stride), stride)
    .setUsage(THREE.DynamicDrawUsage)
  private readonly clock = { value: 0 }
  private readonly geometry = new THREE.InstancedBufferGeometry()
  readonly mesh = new THREE.Mesh(this.geometry, new THREE.ShaderMaterial({
    ...OVER_AND_GLOW, vertexShader, fragmentShader, side: THREE.DoubleSide, forceSinglePass: true,
    uniforms: { uNoise: noiseUniform(), clock: this.clock },
  }))
  private count = 0

  constructor() {
    const g = this.geometry
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0], 3))
    g.setIndex([0,1,2, 0,2,3])
    g.setAttribute('sourceSize', new THREE.InterleavedBufferAttribute(this.stream, 4, 0))
    g.setAttribute('axisKind', new THREE.InterleavedBufferAttribute(this.stream, 4, 4))
    g.setAttribute('radiance', new THREE.InterleavedBufferAttribute(this.stream, 4, 8))
    this.mesh.name = 'Cast light spill'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 8
    this.flush(0)
  }

  put(kind: number, el: ChargeElement, power: number, x: number, y: number, z: number,
      radius: number, a = 0, b = 0, c = 0): void {
    if (this.count >= capacity || power <= 0) return
    const d = this.stream.array, i = this.count++ * stride, t = tint[el]
    d[i] = x
    d[i+1] = y
    d[i+2] = z
    d[i+3] = radius
    d[i+4] = a
    d[i+5] = b
    d[i+6] = c
    d[i+7] = kind
    d[i+8] = t.r
    d[i+9] = t.g
    d[i+10] = t.b
    d[i+11] = power
  }

  flush(dt: number): void {
    this.clock.value = (this.clock.value + dt) % 512
    this.geometry.instanceCount = this.count
    this.mesh.visible = this.count > 0
    if (this.count) this.stream.needsUpdate = true
    this.count = 0
  }

  clear(): void {
    this.count = 0
    this.flush(0)
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.geometry.dispose()
    this.mesh.material.dispose()
  }
}
