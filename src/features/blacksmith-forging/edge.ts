// The tempers at work. A match reads what the hero brings from the base in `stage2.edge`; that getter answers with the
// tempers on top. Fights that were not started from the base have no edge, and get none here either.
import { combineEffects, gearMultipliers } from '../../bases/blacksmith/crafting/index.ts'
import type { FactionId, StatBlock } from '../../bases/core/index.ts'
import type { HeroEdge } from '../../bases/integration/stage2/index.ts'
import type { Profile } from '../../bases/integration/stage2/profile.ts'
import { gearEffects, loadoutOf } from '../../bases/integration/stage2/rules.ts'
import { PIECE_KINDS, levelNow, pieceOf, type PieceKind, type Tempers } from './rules.ts'

/** Does the hero carry it? There is one pair of gauntlets, but two weapons to choose from. */
export function carried(p: Profile, f: FactionId, kind: PieceKind): boolean {
  const { id } = pieceOf(f, kind)
  return !!p.items[id] && (kind === 'gauntlets' || Object.values(loadoutOf(p, f)).includes(id))
}

/** What the tempers of the pieces that are carried add, in percent. */
export function temperBonus(p: Profile, f: FactionId, tempers: Tempers): StatBlock {
  const out: StatBlock = { power: 0, defense: 0, agility: 0, health: 0, recovery: 0, endurance: 0 }
  for (const kind of PIECE_KINDS) {
    const { id } = pieceOf(f, kind)
    const t = tempers[id]
    if (t && carried(p, f, kind)) out[t.stat] += levelNow(t, p.items[id].tier)
  }
  return out
}

/** `own` with the tempers in it. All gear together still moves no bar past crafting's limit. */
export function temperedEdge(own: HeroEdge, p: Profile, f: FactionId, tempers: Tempers): HeroEdge {
  const gear = gearEffects(p, f).hero
  const was = gearMultipliers(gear)
  const now = gearMultipliers(combineEffects([gear, temperBonus(p, f, tempers)]))
  return {
    ...own,
    health: own.health * (now.maxHp / was.maxHp),
    dealt: own.dealt * (now.damage / was.damage),
    taken: own.taken * (now.damageTaken / was.damageTaken),
    speed: own.speed * (now.moveSpeed / was.moveSpeed),
    heal: own.heal * (now.recoveryRate / was.recoveryRate),
  }
}

/** What is needed of `stage2`. */
export interface EdgeSource {
  readonly edge: HeroEdge | null
}

/** Lays `make` over `stage.edge`, worked out once a fight (it is asked for at every blow). The answer takes it off; if
 *  somebody laid theirs over it since, ours only passes on from then. */
export function layEdge(stage: EdgeSource, make: (own: HeroEdge) => HeroEdge): () => void {
  const was = Object.getOwnPropertyDescriptor(stage, 'edge')!
  const read = (): HeroEdge | null => (was.get ? was.get.call(stage) : was.value) as HeroEdge | null
  let on = true
  let last: { from: HeroEdge; to: HeroEdge } | null = null
  const get = (): HeroEdge | null => {
    const own = read()
    if (!own || !on) return own
    if (last?.from !== own) last = { from: own, to: make(own) }
    return last.to
  }
  Object.defineProperty(stage, 'edge', { configurable: true, enumerable: true, get })
  return () => {
    on = false
    last = null
    if (Object.getOwnPropertyDescriptor(stage, 'edge')?.get === get) Object.defineProperty(stage, 'edge', was)
  }
}
