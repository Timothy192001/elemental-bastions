// A bargain struck: coins ring out over the tailgate and come to rest, motes of the visitors' element wind upwards. Two
// draw calls while it lasts, none before or after.
import * as THREE from 'three'
import { makeRng } from '../../core/index.ts'

export const CELEBRATION = {
  coins: { high: 34, low: 18 },
  motes: { high: 64, low: 30 },
  /** Seconds the coins lie before they are gathered in, and the whole of it. */
  rest: 1.7, all: 2.6,
  coin: 0.03,
} as const

interface Coin { p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; axis: THREE.Vector3; spin: number; still: boolean }

function coinShape(): THREE.BufferGeometry {
  const r = CELEBRATION.coin
  const p = [[0.0001, -0.0022], [0.8, -0.0022], [0.84, -0.0036], [0.97, -0.0036], [1, -0.0024], [1, 0.0024], [0.97, 0.0036], [0.84, 0.0036], [0.8, 0.0022], [0.0001, 0.0022]]
  return new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x * r, y)), 16)
}

export class Celebration {
  readonly group = new THREE.Group()
  private readonly coins: THREE.InstancedMesh
  private readonly motes: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly list: Coin[] = []
  private readonly m = new THREE.Matrix4()
  private readonly s = new THREE.Vector3()
  private readonly flat = new THREE.Quaternion()
  private readonly turn = new THREE.Quaternion()
  private t = Infinity
  private n = 0
  private base = 0
  private readonly calm: boolean

  /** `calm`: Reduce Motion: a few slow motes and no coins. */
  constructor(coin: THREE.Material, low: boolean, calm: boolean) {
    this.calm = calm
    const most = low ? CELEBRATION.coins.low : CELEBRATION.coins.high
    this.coins = new THREE.InstancedMesh(coinShape(), coin, most)
    this.coins.name = 'caravan-coins'
    this.coins.castShadow = !low
    this.coins.frustumCulled = false
    for (let i = 0; i < most; i++) this.list.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), axis: new THREE.Vector3(), spin: 0, still: false })

    const count = calm ? 14 : low ? CELEBRATION.motes.low : CELEBRATION.motes.high
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    const rng = makeRng(count)
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: count * 4 }, () => rng())), 4))
    g.instanceCount = count
    this.motes = new THREE.Mesh(g, new THREE.ShaderMaterial({
      name: 'caravan-motes', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uT: { value: 0 }, uColor: { value: new THREE.Color() } },
      vertexShader: `attribute vec4 aSeed;
uniform float uT;
varying vec2 vAt;
varying float vLight;
void main() {
  float t = uT - aSeed.w * 0.55;
  float k = clamp(t / (1.2 + aSeed.z * 0.7), 0.0, 1.0);
  float a = aSeed.x * 6.283 + t * (1.6 + aSeed.y * 1.8);
  float r = (0.2 + 0.55 * aSeed.y) * (0.35 + 0.65 * sqrt(k));
  vec3 p = vec3(cos(a) * r, k * (1.1 + aSeed.z * 1.1) - 0.1, sin(a) * r);
  vLight = smoothstep(0.0, 0.12, k) * (1.0 - smoothstep(0.55, 1.0, k)) * step(0.0, t);
  vAt = position.xy;
  vec4 view = modelViewMatrix * vec4(p, 1.0);
  view.xy += position.xy * (0.014 + 0.026 * aSeed.y * aSeed.y);
  gl_Position = projectionMatrix * view;
}`,
      fragmentShader: `uniform vec3 uColor;
varying vec2 vAt;
varying float vLight;
void main() {
  float d = length(vAt);
  float core = smoothstep(0.35, 0.0, d), halo = pow(max(0.0, 1.0 - d), 2.5);
  gl_FragColor = vec4((uColor * halo * 1.3 + vec3(1.0, 0.95, 0.85) * core) * vLight, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    }))
    this.motes.name = 'caravan-motes'
    this.motes.frustumCulled = false
    this.group.add(this.coins, this.motes)
    this.group.visible = false
  }

  get running(): boolean {
    return this.group.visible
  }

  /** `at`: the counter's top; `toward`: where the customer stands from there (a yaw); `ground`: how high it is there. */
  start(at: THREE.Vector3, toward: number, ground: number, glow: number): void {
    this.t = 0
    this.base = ground - at.y
    this.group.position.copy(at)
    this.group.visible = true
    this.coins.visible = !this.calm
    ;(this.motes.material.uniforms.uColor.value as THREE.Color).setHex(glow)
    const rng = makeRng(++this.n * 7919)
    for (const c of this.list) {
      c.p.set((rng() - 0.5) * 0.3, 0.05, (rng() - 0.5) * 0.12)
      const a = toward + (rng() - 0.5) * 2.1, out = 0.25 + rng() * 0.95
      c.v.set(Math.sin(a) * out, 1.7 + rng() * 1.7, Math.cos(a) * out)
      c.axis.set(rng() - 0.5, (rng() - 0.5) * 0.4, rng() - 0.5).normalize()
      c.q.setFromAxisAngle(c.axis, rng() * 6)
      c.spin = 9 + rng() * 16
      c.still = false
    }
    this.update(0)
  }

  update(dt: number): void {
    if (!this.group.visible) return
    this.t += dt
    if (this.t > CELEBRATION.all) {
      this.group.visible = false
      return
    }
    this.motes.material.uniforms.uT.value = this.t
    if (this.calm) return
    const rest = this.base + 0.006
    const gone = Math.min(1, Math.max(0, (this.t - CELEBRATION.rest) / (CELEBRATION.all - CELEBRATION.rest)))
    this.list.forEach((c, i) => {
      if (!c.still) {
        for (let left = dt; left > 1e-6; left -= 1 / 60) {
          const h = Math.min(left, 1 / 60)
          c.v.y -= 9.8 * h
          c.p.addScaledVector(c.v, h)
          c.q.premultiply(this.turn.setFromAxisAngle(c.axis, c.spin * h))
          if (c.p.y >= rest) continue
          c.p.y = rest
          if (Math.abs(c.v.y) < 0.55) { c.still = true; break }
          c.v.y *= -0.34
          c.v.x *= 0.55
          c.v.z *= 0.55
          c.spin *= 0.6
        }
      } else {
        // it wobbles down flat on whichever face is nearer
        this.s.set(0, 1, 0).applyQuaternion(c.q)
        const up = this.s.y >= 0 ? 1 : -1
        this.flat.setFromUnitVectors(this.s, new THREE.Vector3(0, up, 0)).multiply(c.q)
        c.q.slerp(this.flat, 1 - Math.exp(-dt * 16))
      }
      this.coins.setMatrixAt(i, this.m.compose(c.p, c.q, this.s.setScalar(Math.max(0.0001, 1 - gone * gone))))
    })
    this.coins.instanceMatrix.needsUpdate = true
  }

  dispose(): void {
    this.coins.geometry.dispose()
    this.coins.dispose()
    this.motes.geometry.dispose()
    this.motes.material.dispose()
    this.group.removeFromParent()
  }
}
