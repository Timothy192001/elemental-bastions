// The bought tiers at work in one raid. `WallCannons` knows one kind of cannon, so its methods are laid over on this raid's
// own object (never the class) and taken off in `dispose`: a better cannon shoots faster shells that do more, and loads
// sooner. Who fires, aims and serves stays the raid's business.
import type { FactionId } from '../../bases/core/index.ts'
import type { Arsenal, CannonTier } from '../../bases/city-expansion/cannon-upgrades/cannonRules.ts'
import { CANNON, type WallCannon, type WallCannons } from '../../bases/city-expansion/wall-defense/wallCannons.ts'
import type { ShotSpec, SiegeShots } from '../../bases/city-expansion/wall-defense/siegeShots.ts'
import { loadAt, shellAt, speedAt, tierOf } from './tiers.ts'

/** The one speed every cannon's flight is worked out with, here and in whatever draws an arc (`muzzleOf`). It is set for one
 *  cannon at a time and is always back at its own value when the last raid is left. */
const law = CANNON as { speed: number }
const OWN: number = CANNON.speed

interface Inside {
  choose: (c: WallCannon, ...rest: unknown[]) => unknown
}

export class TunedGuns {
  readonly tiers: ReadonlyMap<string, CannonTier>
  private readonly cannons: WallCannons
  private readonly laid: Partial<Record<'fire' | 'mark' | 'choose', unknown>> = {}
  private gone = false

  constructor(cannons: WallCannons, shots: Pick<SiegeShots, 'flying'>, faction: FactionId, arsenal: Arsenal) {
    this.cannons = cannons
    this.tiers = new Map(cannons.list.map((c) => [c.id, tierOf(arsenal, c.id)]))
    const shells = { 1: shellAt(faction, 1), 2: shellAt(faction, 2), 3: shellAt(faction, 3) } satisfies Record<CannonTier, ShotSpec>
    const inside = cannons as unknown as Inside
    const { fire, mark } = cannons
    const { choose } = inside
    if (typeof choose !== 'function') throw new Error('the wall cannons aim in another way now')
    this.lay('fire', (c: WallCannon): boolean => {
      if (this.gone) return fire.call(cannons, c)
      const fired = this.as(c, () => fire.call(cannons, c))
      const t = this.tier(c)
      if (!fired || t === 1) return fired
      const shot = shots.flying[shots.flying.length - 1]
      if (shot) shot.spec = shells[t]
      c.load = c.loadTime *= loadAt(t)
      return true
    })
    this.lay('mark', (c: WallCannon) => this.as(c, () => mark.call(cannons, c)))
    this.lay('choose', (c: WallCannon, ...rest: unknown[]) => this.as(c, () => choose.call(cannons, c, ...rest)))
  }

  tier(c: WallCannon): CannonTier {
    return this.tiers.get(c.id) ?? 1
  }

  /** Between two frames the speed is that of the cannon in the player's hands: the arcs drawn over the field are its. */
  settle(): void {
    if (this.gone) return
    const { mine } = this.cannons
    law.speed = mine ? speedAt(this.tier(mine)) : OWN
  }

  private lay(name: 'fire' | 'mark' | 'choose', fn: unknown): void {
    ;(this.cannons as unknown as Record<string, unknown>)[name] = this.laid[name] = fn
  }

  private as<T>(c: WallCannon, what: () => T): T {
    if (this.gone) return what()
    const was = law.speed
    law.speed = speedAt(this.tier(c))
    try {
      return what()
    } finally {
      law.speed = was
    }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    law.speed = OWN
    const own = this.cannons as unknown as Record<string, unknown>
    // (one that somebody has laid theirs over stays, and only passes on)
    for (const [name, fn] of Object.entries(this.laid)) if (own[name] === fn) delete own[name]
  }
}
