import * as THREE from 'three'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { DECALS } from '../../game/decals.ts'
import { GroundDecals } from '../../game/ground-decals.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { tints } from './lights.ts'

const RINGS = 5
const CHIPS = 9
const LIFE = 0.48

// A narrow luminous front, a broken trailing arc and tumbling, faceted chips.
// All share a quad. A positive width ratio marks a chip facing the camera.
const vertexShader = /* glsl */ `
  attribute vec4 centre;
  attribute vec4 tint;
  attribute vec4 shape;
  varying vec2 p;
  varying vec4 colour;
  varying float chip;
  void main() {
    p = position.xy;
    colour = tint;
    chip = shape.w;
    vec4 eye = modelViewMatrix * vec4(centre.xyz, 1.);
    float c = cos(shape.z), s = sin(shape.z);
    vec2 q = mat2(c,s,-s,c) * vec2(p.x * (chip > 0. ? chip : 1.), p.y) * centre.w;
    if (chip > 0.) eye.xy += q;
    else eye += modelViewMatrix * vec4(q.x, dot(q,shape.xy), q.y, 0.);
    gl_Position = projectionMatrix * eye;
  }
`
const fragmentShader = /* glsl */ `
  varying vec2 p;
  varying vec4 colour;
  varying float chip;
  void main() {
    float glow, core;
    if (chip > 0.) {
      float d = abs(p.x + .2*p.y) + abs(p.y);
      core = (1. - smoothstep(.59,.76,d)) * (.52 + .48*step(p.x,.3*p.y));
      glow = .35 * (1. - smoothstep(.45,1.,d));
    } else {
      float r = length(p);
      float aa = max(.009, fwidth(r));
      float edge = abs(r - .82);
      float arc = smoothstep(.02,.26,abs(p.x*p.y));
      core = 1. - smoothstep(.007,.017+aa,edge);
      core += arc * .58 * (1. - smoothstep(.005,.012+aa,abs(r-.735)));
      glow = .56 * (1. - smoothstep(.0,.14,edge));
    }
    vec3 light = colour.rgb * glow + mix(colour.rgb,vec3(1.),.31) * core * 1.8;
    gl_FragColor = vec4(light,colour.a);
  }
`

function newRing() {
  return {
    colour: tints.flame, age: LIFE, x: 0, y: 0, z: 0, radius: 0, sx: 0, sz: 0, angle: 0, level: 0, count: 0,
    chips: Array.from({ length: CHIPS }, () => ({ vx: 0, vy: 0, vz: 0, size: 0, spin: 0 })),
  }
}

export class Impacts {
  readonly rings = Array.from({ length: RINGS }, newRing)
  private readonly random = makeRng(63713)
  private readonly stream = new THREE.InstancedInterleavedBuffer(new Float32Array(RINGS * (CHIPS + 1) * 12), 12)
  private readonly geometry = new THREE.InstancedBufferGeometry()
  readonly mesh = new THREE.Mesh(this.geometry, new THREE.ShaderMaterial({
    vertexShader, fragmentShader, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }))
  private next = 0
  private emitted = 0
  private count = 0

  constructor() {
    this.stream.setUsage(THREE.DynamicDrawUsage)
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0], 3))
    this.geometry.setIndex([0,1,2, 0,2,3])
    this.geometry.setAttribute('centre', new THREE.InterleavedBufferAttribute(this.stream, 4, 0))
    this.geometry.setAttribute('tint', new THREE.InterleavedBufferAttribute(this.stream, 4, 4))
    this.geometry.setAttribute('shape', new THREE.InterleavedBufferAttribute(this.stream, 4, 8))
    this.mesh.name = 'Elemental shock fronts'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 4
    this.clear()
  }

  hit(f: FactionId, x: number, y: number, z: number, size: number, share: number, calm: boolean): boolean {
    if (this.emitted >= 2) return false
    for (let i = 0; i < RINGS; i++) {
      const r = this.rings[i]
      const dx = r.x - x, dz = r.z - z
      if (r.age < 0.12 && dx*dx + dz*dz < 1) return false
    }
    // Four height samples serve both the tilt and the fit. A short-lived wave can
    // shrink on a crest without repeatedly sampling the terrain like a lasting mark.
    const d = Math.min(2.8, 1 + size * 0.9, GroundDecals.clearAt(x, z))
    if (d < DECALS.minSize * 0.5) return false
    const east = surfaceAt(x + d, z), west = surfaceAt(x - d, z)
    const north = surfaceAt(x, z + d), south = surfaceAt(x, z - d)
    const error = Math.max(Math.abs((east + west) * 0.5 - y), Math.abs((north + south) * 0.5 - y))
    const radius = d * Math.sqrt(DECALS.float / Math.max(DECALS.float, error))
    if (radius < DECALS.minSize * 0.5) return false
    const r = this.rings[this.next]
    this.next = (this.next + 1) % RINGS
    this.emitted++
    r.colour = tints[f]
    r.age = 0
    r.x = x
    r.y = y + 0.045
    r.z = z
    r.radius = radius
    r.sx = (east - west) / (2 * d)
    r.sz = (north - south) / (2 * d)
    r.angle = this.random() * 6.283
    r.level = calm ? 0.28 : 0.7
    r.count = calm ? 0 : Math.min(CHIPS, Math.round(CHIPS * share))
    for (let i = 0; i < r.count; i++) {
      const chip = r.chips[i]
      const a = r.angle + (i + 0.6 * this.random()) * 6.283 / r.count
      const speed = (1.2 + this.random() * 1.1) * r.radius
      chip.vx = Math.cos(a) * speed
      chip.vz = Math.sin(a) * speed
      chip.vy = 2.6 + this.random() * 2.8
      chip.size = (0.065 + this.random() * 0.075) * (f === 'stone' ? 1.4 : 1)
      chip.spin = (this.random() - 0.5) * 24
    }
    return true
  }

  private write(x: number, y: number, z: number, size: number, c: THREE.Color, alpha: number,
                sx: number, sz: number, angle: number, ratio: number): void {
    const a = this.stream.array
    let i = this.count++ * 12
    a[i++] = x
    a[i++] = y
    a[i++] = z
    a[i++] = size
    a[i++] = c.r
    a[i++] = c.g
    a[i++] = c.b
    a[i++] = alpha
    a[i++] = sx
    a[i++] = sz
    a[i++] = angle
    a[i] = ratio
  }

  step(dt: number): void {
    if (!this.count && !this.emitted) return
    this.emitted = this.count = 0
    for (let i = 0; i < RINGS; i++) {
      const r = this.rings[i]
      if (r.age >= LIFE) continue
      r.age += dt
      const t = r.age
      if (t >= LIFE) continue
      const left = 1 - t / LIFE
      const size = r.radius * (1 - (r.count ? 0.58 : 0.1) * left * left)
      const alpha = r.level * left * (2 - left)
      this.write(r.x, r.y, r.z, size, r.colour, alpha, r.sx, r.sz, r.angle, 0)
      for (let j = 0; j < r.count; j++) {
        const chip = r.chips[j]
        const h = t * (chip.vy - 9 * t)
        if (h < 0) continue
        const x = chip.vx * t, z = chip.vz * t
        this.write(r.x+x, r.y+h+x*r.sx+z*r.sz, r.z+z, chip.size * left * (2-left), r.colour, alpha,
          0, 0, r.angle + chip.spin*t, 0.58)
      }
    }
    this.geometry.instanceCount = this.count
    this.mesh.visible = this.count > 0
    if (this.count) this.stream.needsUpdate = true
  }

  clear(): void {
    this.emitted = this.next = this.count = this.geometry.instanceCount = 0
    this.mesh.visible = false
    for (let i = 0; i < RINGS; i++) this.rings[i].age = LIFE
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
