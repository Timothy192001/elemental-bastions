// Finds the shots that a siege deals and never shows. `SiegeMatch.blows` says 'thrown' for a shot at a soldier only: one at a
// hero, a champion, the wall or a turret did its damage with nothing in the air. Here those are noted down as they happen, for
// the picture alone: the event itself is not sent, for other features reckon with it (`elemental-terrain-reactions`).
import type { FactionId } from '../../bases/core/index.ts'
import { PART_OF } from '../../bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { TROOPS } from '../../bases/integration/stage3/troops.ts'
import type { SiegeSide } from '../../bases/integration/stage3/types.ts'
import { SHOTS, alongWall } from './rules.ts'

export type Aim = 'hero' | 'champion' | 'wall' | 'turret'
/** One shot: heights are over the ground, but a turret's (`y` of the world, as the turrets have it). */
export interface Shot {
  aim: Aim
  faction: FactionId
  ax: number
  ay: number
  az: number
  bx: number
  by: number
  bz: number
}

type Body = SiegeMatch['bands'] extends Map<string, infer B> ? (B extends { bodies: Map<number, infer K> } ? K : never) : never
/** What is wrapped (private in match.ts; the test says so if one of them goes). */
interface Insides {
  blows(this: SiegeMatch, dt: number): void
  swing(this: SiegeMatch, k: Body): boolean
  hitLeader(this: SiegeMatch, side: SiegeSide, damage: number, x: number, z: number, knock?: number): void
  strikeWall(this: SiegeMatch, section: string, damage: number, element?: FactionId | null): number
  hurtTurret(this: SiegeMatch, id: string, amount: number): void
}

/** Puts `make`'s answer in the place of `of[name]`; the function it returns puts the old one back. */
export function take<T extends object, K extends keyof T>(of: T, name: K, make: (was: T[K]) => T[K]): () => void {
  const was = of[name]
  const mine = (of[name] = make(was))
  return () => {
    if (of[name] === mine) of[name] = was
  }
}

/** Tells every hidden shot of every siege to `seen` from now on. Returns what ends it. */
export function watchShots(seen: (m: SiegeMatch, shot: Shot) => void): () => void {
  const inside = SiegeMatch.prototype as unknown as Insides
  /** who has just struck, while the soldiers' blows are dealt (others strike walls and heroes as well) */
  let blows = false
  let striker: Body | null = null
  const thrower = (m: SiegeMatch): { x: number; z: number } | null => {
    if (!striker || striker.role !== 'ranged') return null
    for (const b of m.bands.values()) for (const s of b.q.members) if (b.bodies.get(s.id) === striker) return s
    return null
  }
  const undo = [
    take(inside, 'blows', (own) => function (dt) {
      blows = true
      try {
        own.call(this, dt)
      } finally {
        blows = false
        striker = null
      }
    }),
    take(inside, 'swing', (own) => function (k) {
      const struck = own.call(this, k)
      if (struck && blows) striker = k
      return struck
    }),
    take(inside, 'hitLeader', (own) => function (side, damage, x, z, knock) {
      const at = blows && striker ? this.leader(side) : null
      // (before the blow: it may be their last)
      if (at && striker && Math.hypot(at.x - x, at.z - z) > TROOPS.reach + 0.5) {
        const mine = this.o.player === side
        seen(this, { aim: mine ? 'hero' : 'champion', faction: this.o[side === 'attacker' ? 'defender' : 'attacker'], ax: x, ay: striker.lift + SHOTS.hand, az: z, bx: at.x, by: SHOTS.body, bz: at.z })
      }
      own.call(this, side, damage, x, z, knock)
    }),
    take(inside, 'strikeWall', (own) => function (section, damage, element) {
      const s = blows ? thrower(this) : null
      const dealt = own.call(this, section, damage, element)
      const part = s && this.walls.parts.find((p) => p.id === (PART_OF[section] ?? section))
      if (s && part) seen(this, { aim: 'wall', faction: this.o.attacker, ax: s.x, ay: SHOTS.hand, az: s.z, bx: alongWall(s.x, part.box.minX, part.box.maxX), by: SHOTS.wall, bz: part.box.minZ })
      return dealt
    }),
    take(inside, 'hurtTurret', (own) => function (id, amount) {
      const s = blows ? thrower(this) : null
      own.call(this, id, amount)
      const t = s && this.turrets.turrets.find((q) => q.id === id)
      if (s && t) seen(this, { aim: 'turret', faction: this.o.attacker, ax: s.x, ay: SHOTS.hand, az: s.z, bx: t.x, by: t.y + SHOTS.turret, bz: t.z })
    }),
  ]
  return () => {
    for (const f of undo.reverse()) f()
  }
}
