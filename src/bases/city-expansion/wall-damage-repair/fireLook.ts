// Fire, smoke, steam and dust, all from the game's one pool of soft cards (`src/game/plume-visuals.ts`), within a budget
// shared by every fire: many small fires burn thinner instead of slower. Draws nothing of its own but the scorched ground.
import * as THREE from 'three'
import type { Plumes } from '../../../game/plume-visuals.ts'
import type { WallPart } from '../../siege/walls/index.ts'
import type { FireState } from './fireSpread.ts'

export type Tier = 'low' | 'medium' | 'high'

/** Cards let go a second at most, over all fires. The pool thins them again by its own tier. */
export const FIRE_CARDS: Readonly<Record<Tier, number>> = { low: 40, medium: 70, high: 110 }
const TAU = Math.PI * 2
const STEAM = 0xdfe8ea

/** Places in the city's own frame; the group they belong to may be moved and turned. */
export interface FireSpace {
  world: THREE.Matrix4
  ground: (x: number, z: number) => number
  wind: { x: number; z: number }
}

export class FireLook {
  /** Burnt ground round what has burnt: one instanced draw call. */
  readonly scorch: THREE.InstancedMesh
  private readonly owed: number[]
  private wallOwed = 0
  private readonly v = new THREE.Vector3()
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly s = new THREE.Vector3()
  private readonly map: THREE.DataTexture
  private readonly states: readonly FireState[]
  private readonly space: FireSpace
  private readonly drawn: number[]

  constructor(states: readonly FireState[], space: FireSpace) {
    this.states = states
    this.space = space
    this.owed = states.map(() => 0)
    this.drawn = states.map(() => -1)
    this.map = scorchMap()
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
    const mat = new THREE.MeshBasicMaterial({ name: 'city-scorch', color: 0x120d0a, map: this.map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    this.scorch = new THREE.InstancedMesh(g, mat, Math.max(1, states.length))
    this.scorch.name = 'city-scorch'
    this.scorch.frustumCulled = false
    this.scorch.count = states.length
    states.forEach((_, i) => this.scorch.setMatrixAt(i, this.m.makeScale(0, 0, 0)))
  }

  update(dt: number, tier: Tier, parts: readonly WallPart[], height: number, pool: Plumes | null): void {
    this.scorched()
    if (!pool) return
    const { states } = this
    const worth = (s: FireState): number => {
      const { halfX, halfZ } = s.building
      const size = Math.sqrt((halfX + 1) * (halfZ + 1))
      return s.fire > 0 ? (9 + 26 * s.fire) * Math.sqrt(size) : s.phase === 'smouldering' ? 4 : s.phase === 'burnt' ? 1.6 : 0
    }
    const hot = parts.filter((p) => p.burnLeft > 0)
    let want = hot.length * 34
    for (const s of states) want += worth(s)
    if (want <= 0) return
    const k = Math.min(1, FIRE_CARDS[tier] / want)
    states.forEach((s, i) => {
      this.owed[i] += worth(s) * k * dt
      for (; this.owed[i] >= 1; this.owed[i]--) this.breathe(s, pool)
    })
    if (hot.length) {
      this.wallOwed += hot.length * 34 * k * dt
      for (; this.wallOwed >= 1; this.wallOwed--) this.wallFlame(hot[Math.floor(Math.random() * hot.length)], height, pool)
    }
  }

  /** Dust where stone breaks: a breath of it for a stage, a bank for a breach. */
  dust(part: WallPart, height: number, big: boolean, pool: Plumes | null): void {
    if (!pool) return
    const b = part.box
    for (let n = pool.count(big ? 26 : 7); n > 0; n--) {
      const x = b.minX + (b.maxX - b.minX) * (big ? Math.random() : 0.3 + Math.random() * 0.4), z = b.minZ + (b.maxZ - b.minZ) * (big ? Math.random() : 0.3 + Math.random() * 0.4)
      const out = Math.random() < 0.6 ? 1 : -1, v = big ? 1.5 + Math.random() * 4 : 1.2
      const [px, py, pz] = this.at(x, big ? 0.4 + Math.random() * height * 0.6 : height * (0.3 + Math.random() * 0.6), z)
      const [vx, vz] = this.along(part.outX * out * v + (Math.random() - 0.5), part.outZ * out * v + (Math.random() - 0.5))
      pool.smoke(px, py, pz, vx, big ? 0.6 + Math.random() : -0.4, vz, big ? 2.2 + Math.random() * 2 : 1.4, big ? 2.6 + Math.random() * 2 : 1.7, this.floor(x, z), 0xb3a48c, big ? 0.55 : 0.45, big ? 0.15 : -0.7)
    }
  }

  /** A bucket of water from a worker onto a fire. */
  splash(x: number, z: number, s: FireState, pool: Plumes | null): void {
    if (!pool) return
    const b = s.building, d = Math.hypot(b.x - x, b.z - z) || 1, dx = (b.x - x) / d, dz = (b.z - z) / d
    for (let n = pool.count(6); n > 0; n--) {
      const v = 3.6 + Math.random() * 2.6
      const [px, py, pz] = this.at(x + dx * 0.7, 1.25 + Math.random() * 0.2, z + dz * 0.7)
      const [vx, vz] = this.along(dx * v + (Math.random() - 0.5) * 0.9, dz * v + (Math.random() - 0.5) * 0.9)
      pool.smoke(px, py, pz, vx, 2.6 + Math.random() * 1.6, vz, 0.55 + Math.random() * 0.25, 0.42 + Math.random() * 0.35, this.floor(x, z), n % 3 ? 0xd8ecf2 : 0x9cc6d4, 0.6, -8)
    }
    // steam where it lands
    const [px, py, pz] = this.at(b.x - dx * b.halfX * 0.8, b.height * 0.55, b.z - dz * b.halfZ * 0.8)
    const { wind } = this.space
    for (let n = pool.count(2); n > 0; n--) pool.smoke(px + Math.random() - 0.5, py, pz + Math.random() - 0.5, wind.x * 0.8, 1.6, wind.z * 0.8, 1.8, 1.6, this.floor(b.x, b.z), STEAM, 0.4, 0.6)
  }

  dispose(): void {
    this.scorch.geometry.dispose()
    ;(this.scorch.material as THREE.Material).dispose()
    this.map.dispose()
    this.scorch.dispose()
  }

  private breathe(s: FireState, pool: Plumes): void {
    const { building: b, fire } = s
    const { wind } = this.space
    // over the roof and out of its sides
    const edge = Math.random() < 0.55, a = Math.random() * TAU
    let x = b.x + (Math.random() * 2 - 1) * b.halfX, z = b.z + (Math.random() * 2 - 1) * b.halfZ
    if (edge) {
      if (Math.abs(Math.sin(a)) * b.halfZ > Math.abs(Math.cos(a)) * b.halfX) x = b.x + Math.sign(Math.sin(a)) * (b.halfX + 0.1)
      else z = b.z + Math.sign(Math.cos(a)) * (b.halfZ + 0.1)
    }
    const f = this.floor(x, z)
    if (fire <= 0) {
      const [px, py, pz] = this.at(x, b.height * 0.8, z)
      pool.smoke(px, py, pz, wind.x * 0.9, 1.1, wind.z * 0.9, 3.4, 1.3, f, s.wet > 0.2 ? STEAM : 0x6b655f, 0.32, 0.4)
      return
    }
    const roll = Math.random()
    if (roll < 0.62) {
      const size = 0.7 + fire * 1.1 + Math.random() * 0.4
      const [px, py, pz] = this.at(x, edge ? b.height * (0.15 + Math.random() * 0.75) : b.height * 0.92, z)
      pool.flame(px, py, pz, wind.x * 0.7 + (Math.random() - 0.5) * 0.6, 1.3 + fire * 1.6, wind.z * 0.7 + (Math.random() - 0.5) * 0.6, 0.55 + Math.random() * 0.4, size, f, 1.5 + fire * 0.4, 2)
    } else if (roll < 0.96) {
      const [px, py, pz] = this.at(x, b.height + 0.5 + fire * 1.4, z)
      const grey = fire > 0.6 ? 0x5a534d : 0x746d66
      pool.smoke(px, py, pz, wind.x * 1.5, 2.4 + fire * 2, wind.z * 1.5, 3.6 + Math.random() * 2.4, 1.8 + fire * 2, f, grey, 0.26 + fire * 0.12, 0.8)
    } else {
      const [px, py, pz] = this.at(b.x, b.height * 0.7, b.z)
      pool.glow(px, py, pz, 0.6, 3 + fire * 4 + Math.max(b.halfX, b.halfZ), 0xff7a28, 0.22 + fire * 0.16)
    }
  }

  private wallFlame(p: WallPart, height: number, pool: Plumes): void {
    const b = p.box, u = 0.15 + Math.random() * 0.7
    // up the outer face
    const x = p.outZ ? b.minX + (b.maxX - b.minX) * u : p.outX > 0 ? b.maxX + 0.15 : b.minX - 0.15
    const z = p.outX ? b.minZ + (b.maxZ - b.minZ) * u : p.outZ > 0 ? b.maxZ + 0.15 : b.minZ - 0.15
    const { wind } = this.space
    if (Math.random() < 0.72) {
      const [px, py, pz] = this.at(x, Math.random() ** 1.5 * height * 0.7, z)
      pool.flame(px, py, pz, wind.x * 0.4, 1.6 + Math.random(), wind.z * 0.4, 0.6 + Math.random() * 0.3, 1 + Math.random() * 0.8, this.floor(x, z), 1.8, 2)
    } else {
      const [px, py, pz] = this.at(x, height * 0.95, z)
      pool.smoke(px, py, pz, wind.x * 1.4, 2.4, wind.z * 1.4, 3, 2.3, this.floor(x, z), 0x3d3630, 0.4, 0.6)
    }
  }

  private scorched(): void {
    let any = false
    this.states.forEach((s, i) => {
      const k = Math.min(1, (1 - s.left) * 3)
      if (Math.abs(k - this.drawn[i]) < 0.01) return
      this.drawn[i] = k
      any = true
      const b = s.building
      this.s.set((b.halfX * 2 + 4) * k, 1, (b.halfZ * 2 + 4) * k)
      this.m.compose(this.v.set(b.x, this.space.ground(b.x, b.z) + 0.03, b.z), this.q.identity(), this.s)
      this.scorch.setMatrixAt(i, this.m)
    })
    if (any) this.scorch.instanceMatrix.needsUpdate = true
  }

  private at(x: number, y: number, z: number): [number, number, number] {
    this.v.set(x, this.space.ground(x, z) + y, z).applyMatrix4(this.space.world)
    return [this.v.x, this.v.y, this.v.z]
  }

  private along(x: number, z: number): [number, number] {
    this.v.set(x, 0, z).transformDirection(this.space.world).multiplyScalar(Math.hypot(x, z))
    return [this.v.x, this.v.z]
  }

  private floor(x: number, z: number): number {
    return this.at(x, 0, z)[1]
  }
}

/** Black in the middle, frayed out to nothing. */
function scorchMap(): THREE.DataTexture {
  const n = 64, d = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n * 2 - 1, v = (y + 0.5) / n * 2 - 1, a = Math.atan2(v, u)
      const r = Math.hypot(u, v) + 0.05 * Math.sin(a * 3 + 1) + 0.03 * Math.sin(a * 7 + 4) + 0.03 * Math.sin(u * 17) * Math.sin(v * 19)
      const k = Math.min(1, Math.max(0, (0.92 - r) / 0.5))
      d.set([255, 255, 255, Math.round(255 * 0.82 * k * k * (3 - 2 * k))], (y * n + x) * 4)
    }
  const t = new THREE.DataTexture(d, n, n)
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}
