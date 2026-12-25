// The dust in the walkable city: the match field's own (src/game/foot-kick-visuals.ts; one pool, one draw call, nothing while
// nothing is up), in the city's light and the colours of its ground.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import type { Ground, KickKind, Tier } from '../../game/foot-kick.ts'
import { FootKicks } from '../../game/foot-kick-visuals.ts'
import type { CitySurface } from './rules.ts'

/** Dry earth, and what lies on the paving. */
const DUST: Readonly<Record<FactionId, { dirt: number; stone: number }>> = {
  flame: { dirt: 0x8a6350, stone: 0x6b5f5a },
  tide: { dirt: 0xa39e94, stone: 0xa9b4ba },
  stone: { dirt: 0xb58a5c, stone: 0x9a8a74 },
  gale: { dirt: 0xb7a37c, stone: 0xb9b19c },
}
/** What hangs in the air is this much paler than what it was kicked out of, or nobody would see it. */
const PALE = 0.28
const HAZE = new THREE.Color(0xffeccf)
/** A match shares its dust among many fighters; here one hero has it to themselves. */
const SHARE: Readonly<Record<Tier, Tier>> = { low: 'medium', medium: 'high', high: 'high' }
const GROUND = { dirt: 'soil', stone: 'stone', wood: 'none' } as const satisfies Record<CitySurface, Ground>
/** Seconds between two looks at the light: day turns to night slowly. */
const LOOK = 0.5
const WHITE = new THREE.Color(0xffffff)

export class CityDust {
  readonly kicks: FootKicks
  private readonly tint: Record<'dirt' | 'stone', THREE.Color>
  private sun: THREE.DirectionalLight | null = null
  private sky: THREE.HemisphereLight | null = null
  private readonly way = new THREE.Vector3(0, 1, 0)
  private time = 0
  private wait = 0

  constructor(scene: THREE.Scene, faction: FactionId, tier: Tier) {
    this.kicks = new FootKicks(scene, tier !== 'high')
    this.kicks.mesh.name = 'hero-impact-dust'
    this.kicks.setTier(SHARE[tier])
    this.tint = { dirt: new THREE.Color(DUST[faction].dirt).lerp(HAZE, PALE), stone: new THREE.Color(DUST[faction].stone).lerp(HAZE, PALE) }
    scene.traverse((o) => {
      if (o instanceof THREE.DirectionalLight) {
        if (!this.sun || o.intensity > this.sun.intensity) this.sun = o
      } else if (o instanceof THREE.HemisphereLight) this.sky ??= o
    })
  }

  /** (dx, dz): a unit vector, the way it is thrown. */
  kick(kind: KickKind, on: CitySurface, hard: number, x: number, y: number, z: number, dx = 0, dz = 0): void {
    if (on !== 'wood') this.kicks.kick(kind, GROUND[on], hard, x, y, z, dx, dz, this.tint[on])
  }

  update(dt: number): void {
    this.time += dt
    if ((this.wait -= dt) <= 0) {
      this.wait = LOOK
      const { sun, sky, way } = this
      if (sun) way.copy(sun.position).sub(sun.target.position).normalize()
      this.kicks.light(sun?.color ?? WHITE, sun ? sun.intensity : 1.5, sky?.color ?? WHITE, sky?.intensity ?? 0.6, way)
    }
    this.kicks.update(this.time)
  }

  dispose(): void {
    const { mesh } = this.kicks
    mesh.removeFromParent()
    mesh.geometry.dispose()
    ;(mesh.material as THREE.Material).dispose()
  }
}
