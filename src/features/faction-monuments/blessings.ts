// The four blessings (pure): what each gives in a duel and in a defense, and the one a player holds until it is used.
import type { FactionId } from '../../bases/core/index.ts'
import type { HeroEdge } from '../../bases/integration/stage2/index.ts'

/** What a blessing does for the hero in a match: multipliers, on top of the base's gear and skills. */
export type HeroBoon = Partial<Pick<HeroEdge, 'health' | 'dealt' | 'taken' | 'speed' | 'heal'>>

/** What it does on the walls of the walkable city ("Defend"). */
export interface WallBoon {
  /** multiplies what every blow of the defenders does */
  dealt?: number
  /** seconds a raider burns, or is slowed (`drag`: the share of its speed that takes), after any blow */
  burn?: number
  slow?: number
  drag?: number
  /** multiplies how far a blow pushes */
  knock?: number
  /** multiplies what gate and walls suffer */
  walls?: number
  /** share of their health that gate and walls get back each second */
  mend?: number
}

export interface Blessing {
  name: string
  monument: string
  hero: HeroBoon
  wall: WallBoon
  /** what a person is told of the two */
  heroLine: string
  wallLine: string
}

export const BLESSINGS: Readonly<Record<FactionId, Blessing>> = {
  flame: {
    name: 'Emberheart', monument: 'Forge Obelisk',
    hero: { dealt: 1.15, health: 1.05 }, heroLine: '15% more damage, 5% more health',
    wall: { dealt: 1.15, burn: 1.5 }, wallLine: '15% more damage, and every hit burns',
  },
  tide: {
    name: 'Glacial Spring', monument: 'Glacier Spire',
    hero: { heal: 1.75, health: 1.1 }, heroLine: '75% faster recovery, 10% more health',
    wall: { mend: 0.0025 }, wallLine: 'gate and walls mend themselves',
  },
  stone: {
    name: 'Bastion Oath', monument: 'Bastion Colossi',
    hero: { taken: 0.85, health: 1.05 }, heroLine: '15% less damage taken, 5% more health',
    wall: { walls: 0.8 }, wallLine: 'gate and walls take 20% less damage',
  },
  gale: {
    name: 'Tailwind', monument: 'Wind Bell Tower',
    hero: { speed: 1.12, dealt: 1.06 }, heroLine: '12% faster, 6% more damage',
    wall: { knock: 1.5, slow: 1, drag: 0.3 }, wallLine: 'hits slow raiders and push them further',
  },
}

/** Trial 2 weighs its blows itself and reads nothing of the hero's edge but the health they start with. */
export const TRIAL2: { hero: HeroBoon; line: string } = { hero: { health: 1.15 }, line: '15% more health' }

export const isFaction = (v: unknown): v is FactionId => typeof v === 'string' && Object.hasOwn(BLESSINGS, v)

/** What the hero has already (null: nothing, this is no fight of the base's) and the blessing on top. */
export function blend(edge: HeroEdge | null, boon: HeroBoon): HeroEdge {
  const k = (id: keyof HeroBoon): number => (edge?.[id] ?? 1) * (boon[id] ?? 1)
  return { health: k('health'), dealt: k('dealt'), taken: k('taken'), speed: k('speed'), heal: k('heal'), locked: edge?.locked ?? [] }
}

export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
export const STORE_KEY = 'elemental-bases-blessing-v1'

/** The blessing somebody holds: one at a time, kept on the device until a fight uses it. */
export class Book {
  private faction: FactionId | null = null
  private readonly store: Store | null

  constructor(store: Store | null) {
    this.store = store
    try {
      const was = store?.getItem(STORE_KEY)
      if (isFaction(was)) this.faction = was
    } catch { /* no storage here: it lasts for this visit */ }
  }

  get held(): FactionId | null {
    return this.faction
  }

  /** False: that one is held already. */
  take(f: FactionId): boolean {
    if (f === this.faction) return false
    this.keep(f)
    return true
  }

  spend(): void {
    this.keep(null)
  }

  private keep(f: FactionId | null): void {
    this.faction = f
    try {
      if (f) this.store?.setItem(STORE_KEY, f)
      else this.store?.removeItem(STORE_KEY)
    } catch { /* as above */ }
  }
}
