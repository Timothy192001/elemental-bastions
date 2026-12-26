// A breath of dust under the townsfolk's feet, where they walk on bare earth. The hero's boots have had theirs all along
// (hero-impact-weight): its pool and its knowledge of the ground are used here, asked for by their path. Without that
// folder nobody raises any.
import type * as THREE from 'three'
import type { Citizen } from '../../bases/city-details/living-citizens/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { Inside } from './cloth.ts'
import { FEET, Tread, type Quality, type Spot } from './rules.ts'

interface Pool {
  readonly kicks: { readonly mesh: THREE.Mesh }
  kick(kind: 'sprint', on: 'dirt', hard: number, x: number, y: number, z: number, dx: number, dz: number): void
  update(dt: number): void
  dispose(): void
}
interface Ground { level: number; at(view: 'outpost', x: number, z: number, floor: number): string }
export interface Borrowed {
  CityDust?: new (scene: THREE.Scene, faction: FactionId, tier: Quality) => Pool
  CityGround?: new (faction: FactionId) => Ground
}

const found: Readonly<Record<string, Borrowed>> = import.meta.env
  ? import.meta.glob<Borrowed>(['../hero-impact-weight/dust.ts', '../hero-impact-weight/ground.ts'], { eager: true })
  : {}
const borrowed = (): Borrowed => Object.assign({}, ...Object.values(found)) as Borrowed

export class TownDust {
  /** for checks */
  steps = 0
  private readonly pool: Pool
  private readonly ground: Ground
  private readonly inside: Inside
  private readonly near: number
  private readonly treads = new WeakMap<Citizen, Tread>()

  static make(scene: THREE.Scene, faction: FactionId, quality: Quality, inside: Inside, level: number, from = borrowed()): TownDust | null {
    const { CityDust, CityGround } = from
    if (!CityDust || !CityGround) return null
    const ground = new CityGround(faction)
    ground.level = level
    const pool = new CityDust(scene, faction, quality)
    pool.kicks.mesh.name = 'ambient-town-dust'
    return new TownDust(pool, ground, inside, FEET.near[quality])
  }

  private constructor(pool: Pool, ground: Ground, inside: Inside, near: number) {
    this.pool = pool
    this.ground = ground
    this.inside = inside
    this.near = near
  }

  set level(level: number) {
    this.ground.level = level
  }

  /** Some of the people about have just moved. Whoever is past the yard stands up on the walls. */
  walk(people: readonly Citizen[], dt: number, player: Spot): void {
    const { inside: i, near } = this
    for (const c of people) {
      if (!(c.speed > FEET.moving) || c.x < i.minX || c.x > i.maxX || c.z < i.minZ || c.z > i.maxZ) continue
      let tread = this.treads.get(c)
      if (!tread) this.treads.set(c, (tread = new Tread((c.id * 0.37) % FEET.step)))
      if (!tread.step(c.speed, dt)) continue
      const dx = c.x - player.x
      const dz = c.z - player.z
      if (dx * dx + dz * dz > near * near) continue
      const s = Math.sin(c.yaw)
      const k = Math.cos(c.yaw)
      const x = c.x + s * FEET.ahead + k * FEET.wide * tread.side
      const z = c.z + k * FEET.ahead - s * FEET.wide * tread.side
      if (this.ground.at('outpost', x, z, 0) !== 'dirt') continue
      this.steps++
      this.pool.kick('sprint', 'dirt', FEET.hard, x, 0, z, -s, -k)
    }
  }

  update(dt: number): void {
    this.pool.update(dt)
  }

  dispose(): void {
    this.pool.dispose()
  }
}
