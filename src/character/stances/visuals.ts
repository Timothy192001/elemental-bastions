// The looks of the stances: stones in one instanced mesh, water ribbons and wind rings in one strip mesh, flames,
// embers, drops and dust from the game's own pooled particles. Two draw calls while a stance is struck, none otherwise.
// Both meshes are in the scene from the start, so their programs are compiled with everything else.

import * as THREE from 'three'
import type { FxBus } from '../../game/fx.ts'
import { rockGeometry, rockMaterial } from '../../game/earth-visuals.ts'
import type { StyleId } from '../terms.ts'
import { EFFECT, ribbonAt, ringAt, shardAt } from './effects.ts'

/** Where the parts of a fighter are in the world. */
export interface StanceSpots {
  feet: THREE.Vector3
  shoulders: THREE.Vector3
  elbows: readonly [THREE.Vector3, THREE.Vector3]
  fists: readonly [THREE.Vector3, THREE.Vector3]
  yaw: number
}
export interface StanceParticles {
  /** the bus that glows, and the one that covers */
  glow: FxBus
  haze: FxBus
}

const FIGHTERS = 2
const STONES = EFFECT.stone.count * FIGHTERS * 2 // (each stone is cracked in two)
const POINTS = FIGHTERS * Math.max(EFFECT.tide.points * 4, EFFECT.gale.points * EFFECT.gale.rings.length)

const VERT = `
attribute vec4 aLook; // along, across, clear, water (1) or wind (0)
varying vec4 vLook;
void main() {
  vLook = aLook;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`
const FRAG = `
uniform float uTime;
varying vec4 vLook;
void main() {
  float edge = 1.0 - abs(vLook.y * 2.0 - 1.0);
  float body = smoothstep(0.0, 0.35, edge);
  // water: clear in the middle, bright along its edges, with lights running down it
  float run = 0.5 + 0.5 * sin(vLook.x * 34.0 - uTime * 9.0 + vLook.y * 5.0);
  float rim = body * (1.0 - smoothstep(0.35, 0.85, edge));
  vec3 water = mix(vec3(0.05, 0.27, 0.42), vec3(0.6, 0.9, 1.0), clamp(rim * 0.75 + run * run * run * 0.55, 0.0, 1.0));
  // wind: threads of it, pale
  float thread = 0.45 + 0.55 * sin(vLook.y * 19.0 + sin(vLook.x * 9.0 - uTime * 6.0) * 1.6);
  vec3 wind = vec3(0.86, 0.96, 0.95);
  float a = vLook.z * mix(smoothstep(0.0, 0.7, edge) * thread * 0.62, body * 0.8, vLook.w);
  vec3 col = mix(wind, water, vLook.w);
  gl_FragColor = vec4(col * a, a * mix(0.55, 0.85, vLook.w));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const M = new THREE.Matrix4()
const Q = new THREE.Quaternion()
const E = new THREE.Euler()
const P = new THREE.Vector3()
const S = new THREE.Vector3()
const A = new THREE.Vector3()
const B = new THREE.Vector3()
const C = new THREE.Vector3()
const EYE = new THREE.Vector3()
const LAST = new THREE.Vector3()
const N: number[] = [0, 0, 0, 0, 0]
const rnd = (a: number): number => (Math.random() * 2 - 1) * a

export class StanceVisuals {
  private readonly scene: THREE.Scene
  private readonly parts: StanceParticles
  private readonly stones: THREE.InstancedMesh
  private readonly strips: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly pos: THREE.BufferAttribute
  private readonly look: THREE.BufferAttribute
  private n = 0
  private points = 0
  private quads = 0
  private time = 0

  constructor(scene: THREE.Scene, parts: StanceParticles) {
    this.scene = scene
    this.parts = parts
    this.stones = new THREE.InstancedMesh(rockGeometry(1, 11, 1), rockMaterial(), STONES)
    this.stones.name = 'stance-stones'
    this.stones.castShadow = true
    this.stones.count = 0
    const g = new THREE.BufferGeometry()
    this.pos = new THREE.BufferAttribute(new Float32Array(POINTS * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage)
    this.look = new THREE.BufferAttribute(new Float32Array(POINTS * 2 * 4), 4).setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('position', this.pos)
    g.setAttribute('aLook', this.look)
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(POINTS * 6), 1).setUsage(THREE.DynamicDrawUsage))
    g.setDrawRange(0, 0)
    const m = new THREE.ShaderMaterial({
      name: 'stance-strips', vertexShader: VERT, fragmentShader: FRAG, uniforms: { uTime: { value: 0 } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    })
    this.strips = new THREE.Mesh(g, m)
    this.strips.name = 'stance-strips'
    for (const o of [this.stones, this.strips]) {
      o.frustumCulled = false
      scene.add(o)
    }
  }

  begin(dt: number, camera: THREE.Camera): void {
    this.time += dt
    this.n = this.points = this.quads = 0
    EYE.setFromMatrixPosition(camera.matrixWorld)
  }

  /** One fighter's element this frame. `k`: how strong; `t`: seconds into the stance. */
  add(style: StyleId, at: StanceSpots, t: number, k: number, dt: number): void {
    if (k <= 0.002) return
    if (style === 'flame') this.flame(at, k, dt)
    else if (style === 'tide') this.tide(at, t, k, dt)
    else if (style === 'stone') this.stone(at, t, k, dt)
    else this.gale(at, t, k, dt)
  }

  end(): void {
    this.stones.count = this.n
    if (this.n) this.stones.instanceMatrix.needsUpdate = true
    const g = this.strips.geometry
    g.setDrawRange(0, this.quads * 6)
    this.strips.material.uniforms.uTime.value = this.time
    if (!this.quads) return
    this.pos.needsUpdate = this.look.needsUpdate = g.index!.needsUpdate = true
  }

  get info(): { stones: number; quads: number } {
    return { stones: this.n, quads: this.quads }
  }

  dispose(): void {
    this.scene.remove(this.stones, this.strips)
    this.stones.dispose()
    this.stones.geometry.dispose()
    this.strips.geometry.dispose()
    this.strips.material.dispose()
  }

  /** a particle now and then: `rate` a second */
  private often(rate: number, dt: number, make: () => void): void {
    let n = rate * Math.min(dt, 0.1)
    while (n > 0 && Math.random() < n) {
      make()
      n--
    }
  }

  private flame(at: StanceSpots, k: number, dt: number): void {
    const { glow } = this.parts
    for (const f of at.fists) {
      this.often(46 * k, dt, () => glow.flame(f.x + rnd(0.045), f.y + rnd(0.04), f.z + rnd(0.045), rnd(0.15), 0.5 + Math.random() * 0.7, rnd(0.15), 0.2 + Math.random() * 0.14, 9 + 6 * k))
      this.often(7 * k, dt, () => glow.emberFall(f.x, f.y, f.z, rnd(0.8), 0.9 + Math.random(), rnd(0.8), at.feet.y))
    }
    // embers going round the fighter as they rise
    this.often(34 * k, dt, () => {
      const a = Math.random() * Math.PI * 2
      const r = 0.45 + Math.random() * 0.35
      glow.swirl('ember', at.feet.x + Math.sin(a) * r, at.feet.y + 0.1 + Math.random() * 0.9, at.feet.z + Math.cos(a) * r, at.feet.x, at.feet.z, 2.4 + Math.random() * 1.4, 0.08, 0.5 + Math.random() * 0.6, 0.9 + Math.random() * 0.6, 3 + Math.random() * 3)
    })
  }

  private tide(at: StanceSpots, t: number, k: number, dt: number): void {
    const { points, width } = EFFECT.tide
    for (const s of [0, 1] as const) {
      const elbow = at.elbows[s]
      const fist = at.fists[s]
      A.subVectors(fist, elbow)
      const long = A.length()
      if (long < 0.02) continue
      A.divideScalar(long)
      B.set(0, 1, 0).cross(A)
      if (B.lengthSq() < 1e-4) B.set(1, 0, 0)
      B.normalize()
      C.crossVectors(A, B)
      for (const half of [0, 1] as const) {
        this.start()
        for (let i = 0; i < points; i++) {
          const u = i / (points - 1)
          ribbonAt(u, t, k, N)
          const a = (s ? -N[0] : N[0]) + half * Math.PI
          P.copy(elbow).addScaledVector(A, (0.08 + u * 1.12) * long).addScaledVector(B, Math.cos(a) * N[1]).addScaledVector(C, Math.sin(a) * N[1])
          this.point(P, width * (half ? 0.6 : 1), u, N[2], 1, null)
        }
      }
      this.often(9 * k, dt, () => this.parts.glow.droplet(fist.x + rnd(0.08), fist.y + rnd(0.06), fist.z + rnd(0.08), rnd(0.5), 0.3 + Math.random() * 0.5, rnd(0.5), at.feet.y, 2.5 + Math.random() * 2))
    }
  }

  private stone(at: StanceSpots, t: number, k: number, dt: number): void {
    for (let i = 0; i < EFFECT.stone.count; i++) {
      shardAt(i, t, k, N)
      if (N[3] <= 0) continue
      const [x, y, z, size, turn] = N
      const a = at.yaw
      P.set(at.feet.x + x * Math.cos(a) + z * Math.sin(a), at.feet.y + y, at.feet.z - x * Math.sin(a) + z * Math.cos(a))
      Q.setFromEuler(E.set(turn * 0.4, turn, i))
      // cracked through: two halves a finger apart, the gap opening and closing
      const gap = size * (0.58 + 0.07 * Math.sin(t * 2.3 + i))
      for (const h of [-1, 1]) {
        S.set(0, h * gap, 0).applyQuaternion(Q).add(P)
        const w = size * (h > 0 ? 0.86 : 1)
        this.stones.setMatrixAt(this.n++, M.compose(S, Q, A.set(w * 0.78, size * 0.62, w * 0.7)))
      }
      if (y < 0.25) this.often(12, dt, () => this.parts.haze.dust(P.x, at.feet.y + 0.05, P.z, rnd(0.4), 0.3, rnd(0.4), 0.7, 12))
      else this.often(0.8 * k, dt, () => this.parts.haze.grit(P.x, P.y - size, P.z, rnd(0.1), 0, rnd(0.1), at.feet.y, 0x8d7f6c))
    }
  }

  private gale(at: StanceSpots, t: number, k: number, dt: number): void {
    const { rings, points } = EFFECT.gale
    rings.forEach((r, i) => {
      const mid = r.at === 'feet' ? at.feet : at.shoulders
      this.start()
      for (let j = 0; j < points; j++) {
        const u = j / (points - 1)
        ringAt(i, u, t, k, N)
        P.set(mid.x + N[0], mid.y + N[1], mid.z + N[2])
        this.point(P, r.width * (1 - u * 0.6), u, N[3], 0, r.at === 'feet' ? null : UP)
      }
    })
    this.often(5 * k, dt, () => {
      const a = Math.random() * Math.PI * 2
      this.parts.haze.swirl('dust', at.feet.x + Math.sin(a) * 0.4, at.feet.y + 0.08, at.feet.z + Math.cos(a) * 0.4, at.feet.x, at.feet.z, 3.5, 0.3, 0.25, 0.8, 9, 0xb8ad98)
    })
  }

  // ---- strips: points one after the other, each as wide as asked, turned to the camera

  private first = true
  private start(): void {
    this.first = true
  }

  /** `across`: the way it is wide, or null: whichever way shows it to the camera. */
  private point(p: THREE.Vector3, wide: number, along: number, clear: number, water: number, across: THREE.Vector3 | null): void {
    if (this.points >= POINTS) return
    const i = this.points++
    if (across) S.copy(across)
    else if (this.first) S.set(0, 1, 0)
    else {
      S.subVectors(p, LAST).cross(_v.subVectors(EYE, p))
      if (S.lengthSq() < 1e-10) S.set(0, 1, 0)
      S.normalize()
    }
    LAST.copy(p)
    this.pos.setXYZ(i * 2, p.x - S.x * wide, p.y - S.y * wide, p.z - S.z * wide)
    this.pos.setXYZ(i * 2 + 1, p.x + S.x * wide, p.y + S.y * wide, p.z + S.z * wide)
    this.look.setXYZW(i * 2, along, 0, clear, water)
    this.look.setXYZW(i * 2 + 1, along, 1, clear, water)
    if (!this.first) {
      const at = this.quads++ * 6
      const v = i * 2
      const x = this.strips.geometry.index!
      x.setXYZ(at, v - 2, v - 1, v)
      x.setXYZ(at + 3, v, v - 1, v + 1)
    }
    this.first = false
  }
}
const _v = new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0)
