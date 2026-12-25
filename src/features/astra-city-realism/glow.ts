import * as THREE from 'three'
import { firePoint, type FirePlace } from '../../bases/city-details/lighting-atmosphere/places.ts'
import type { Shot } from '../../bases/city-expansion/wall-defense/siegeShots.ts'
import type { FactionId } from '../../bases/core/index.ts'

const colors = {
  flame: [0xff6321, 0xffcf68], tide: [0x57cfff, 0xc8fbff],
  stone: [0xff902e, 0xffdd85], gale: [0x58eeff, 0xffda73],
}

// One batch, including the stationary lamps. Each card is a billboard, a
// horizontal pool of light or a segment between two points on a shell's arc.
const vertexShader = `
attribute vec4 aStart, aEnd, aTint;
uniform float lampLevel;
varying vec2 local;
varying vec4 tint;
varying float kind;
void main() {
  local = position.xy;
  kind = aEnd.w;
  tint = aTint;
  if (kind < 1.5) tint.a *= lampLevel;
  vec4 p = viewMatrix * vec4(aStart.xyz, 1.0);
  if (kind < 0.5) {
    p = viewMatrix * vec4(aStart.xyz + vec3(local.x, 0., local.y) * aStart.w, 1.);
  } else if (kind < 3.5) {
    p.xy += local * aStart.w;
    p.z += min(0.82, aStart.w * 0.52);
  } else {
    vec4 b = viewMatrix * vec4(aEnd.xyz, 1.);
    vec2 side = vec2(b.y-p.y, p.x-b.x);
    p = mix(p,b,0.5 + 0.5*local.x);
    p.xy += side / max(length(side), 0.001) * local.y * aStart.w;
  }
  tint.a *= 1.0 - smoothstep(45.0, 110.0, -p.z);
  gl_Position = projectionMatrix * p;
}`
const fragmentShader = `
varying vec2 local;
varying vec4 tint;
varying float kind;
void main() {
  float r = kind > 3.5 ? abs(local.y) : length(local);
  if (kind > 2.1 && kind < 2.9) r = abs(local.x) + abs(local.y) * 0.85;
  float fall = max(0.,1.-r);
  vec3 light = tint.rgb * fall * fall;
  if (kind > 1.5 && kind < 3.5) {
    float ray = max(0.,1.-min(abs(local.x),abs(local.y))*25.);
    light += (vec3(1.)-tint.rgb*0.35) * (1.-smoothstep(0.05, 0.38, r));
    light += tint.rgb * ray * fall * 0.5;
  }
  gl_FragColor = vec4(light, tint.a);
}`

const shells = 8
const flashTime = 0.24

export class Glow {
  readonly geometry = new THREE.InstancedBufferGeometry()
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  readonly muzzle = new THREE.Vector3()
  readonly fire: THREE.Color
  readonly lampLevel = { value: 1 }
  flash = 0
  private readonly head: THREE.InstancedBufferAttribute
  private readonly tail: THREE.InstancedBufferAttribute
  private readonly tint: THREE.InstancedBufferAttribute
  private readonly f: FactionId
  private readonly steps: number
  private readonly hot: THREE.Color
  private readonly fixed: number
  private used = 0

  constructor(f: FactionId, fires: readonly FirePlace[], low: boolean) {
    this.f = f
    this.steps = low ? 9 : 16
    this.fire = new THREE.Color(colors[f][0])
    this.hot = new THREE.Color(colors[f][1])
    const g = this.geometry
    g.setIndex([0, 1, 2, 0, 2, 3])
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0], 3))
    const count = fires.length * 2 + shells * (this.steps * 2 + 2)
    const buffer = (name: string) => {
      const data = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4)
      g.setAttribute(name, data.setUsage(THREE.DynamicDrawUsage))
      return data
    }
    this.head = buffer('aStart')
    this.tail = buffer('aEnd')
    this.tint = buffer('aTint')
    const mat = new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms: { lampLevel: this.lampLevel }, transparent: true, depthWrite: false,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
    })
    mat.forceSinglePass = true
    this.mesh = new THREE.Mesh(g, mat)
    this.mesh.name = 'astra-city-glow'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 9
    const lamp = new THREE.Color(f === 'tide' ? 0x7bddff : f === 'flame' ? 0xff752b : 0xffbd65)
    for (const p of fires) {
      const a = firePoint(p)
      const size = p.scale * (p.kind === 'lantern' ? 0.83 : 1.14)
      this.card(1, lamp, 0.47, size, a.x, a.y + (p.kind === 'lantern' ? 0 : 0.2), a.z)
      if (p.kind !== 'brazier') this.card(0, lamp, f === 'flame' ? 0.29 : 0.14, size * 2.45, a.x, 0.018, a.z)
    }
    this.fixed = g.instanceCount = this.used
  }

  private card(kind: number, c: THREE.Color, alpha: number, radius: number, x: number, y: number, z: number, bx = 0, by = 0, bz = 0) {
    const i = this.used++
    this.head.setXYZW(i, x, y, z, radius)
    this.tail.setXYZW(i, bx, by, bz, kind)
    this.tint.setXYZW(i, c.r, c.g, c.b, alpha)
  }

  draw(flying: readonly Shot[], camera: THREE.Vector3) {
    this.flash = 0
    this.used = this.fixed
    let best = 0, count = 0
    for (let i = flying.length - 1; i >= 0 && count < shells; i--) {
      const { spec, age, v, p, id } = flying[i]
      // Shatter fragments inherit their parent's source, but have no muzzle.
      if (spec.source !== 'cannon' || spec.look === 'shard') continue
      count++
      const g = spec.gravity
      const k = Math.max(0, 1 - age / flashTime)
      if (k > 0) {
        const x = p.x - age * v.x, z = p.z - age * v.z
        const y = p.y - age * (v.y + 0.5 * g * age)
        this.card(2, this.fire, 1.8 * k, 1.32 + 0.64 * k, x, y, z)
        const score = k / (4 + (camera.x - x) ** 2 + (camera.y - y) ** 2 + (camera.z - z) ** 2)
        if (score > best) {
          best = score
          this.flash = k
          this.muzzle.set(x, y, z)
        }
      }
      this.card(this.f === 'tide' ? 2.5 : 3, this.hot, 1.18, spec.size * 2.45, p.x, p.y, p.z)
      // Use the integrator's gravity in reverse. No history to allocate,
      // advance while paused or leave behind when a raid is restarted.
      let x = p.x, y = p.y, z = p.z
      let gx = x, gy = y, gz = z
      const inv = 1 / Math.max(1, Math.hypot(v.x, v.z))
      for (let j = 1; j <= this.steps; j++) {
        const t = j / this.steps
        const dt = Math.min(0.29, age) * t
        const angle = dt * 52 + id
        const wave = this.f === 'gale' ? 0.38 : this.f === 'stone' ? 0.26 : 0.06
        const side = wave * Math.sin(angle) * (this.f === 'stone' ? (j % 2 ? 1 : -1) : 1)
        const up = wave * Math.cos(angle)
        const bx = p.x - dt * v.x + side * v.z * inv
        const by = p.y - dt * (v.y + 0.5 * g * dt) + up
        const bz = p.z - dt * v.z - side * v.x * inv
        this.card(4, this.fire, (1 - t) * 0.95, (1 - t) * 0.27 + 0.06, x, y, z, bx, by, bz)
        if (this.f === 'gale') {
          const ax = bx - 2 * side * v.z * inv, ay = by - 2 * up, az = bz + 2 * side * v.x * inv
          this.card(4, this.hot, 1 - t, 0.105, gx, gy, gz, ax, ay, az)
          gx = ax
          gy = ay
          gz = az
        } else {
          const spread = (0.18 + t * 0.63) * Math.sin(j * 67 + id)
          this.card(this.f === 'tide' ? 2.5 : 2, this.hot, 1 - t, this.f === 'tide' ? 0.26 : 0.14,
            bx + spread, by + t * Math.sin(angle + j), bz - spread)
        }
        x = bx
        y = by
        z = bz
      }
    }
    this.geometry.instanceCount = this.used
    if (count) this.head.needsUpdate = this.tail.needsUpdate = this.tint.needsUpdate = true
  }

  dispose() {
    this.mesh.removeFromParent()
    this.geometry.dispose()
    this.mesh.material.dispose()
  }
}
