// What the aiming arc says (pure): how a throw or a shell would do if it were let go now, in few words, and which ladder,
// line or climber the hero is near enough to blast off the wall by hand.
import type { FactionId } from '../../bases/core/index.ts'
import type { Raider } from '../../bases/integration/city-defense/raid.ts'
import { type Party, type Point, type WallAssault, offLine } from './assault.ts'

export type AimState = 'ready' | 'hit' | 'wait' | 'far' | 'blocked'

export interface AimQuery {
  /** the middle of the reticle, and how wide it bites */
  point: Point
  radius: number
  from: Point
  /** seconds until it can be let go */
  wait: number
  far: boolean
  clear: boolean
  foes: readonly { x: number; z: number; y?: number; r?: number }[]
  /** feet and tips of what stands against the wall */
  ladders: readonly { foot: Point; tip: Point }[]
}

export interface AimReading {
  state: AimState
  /** metres over the ground, whole ones */
  metres: number
  foes: number
  ladders: number
  text: string
}

/** Short enough for a phone: the distance, and the one thing that matters most. */
export function readAim(q: AimQuery): AimReading {
  const { point: p, radius } = q
  const metres = Math.round(Math.hypot(p.x - q.from.x, p.z - q.from.z))
  let foes = 0
  for (const f of q.foes) if (Math.hypot(Math.max(0, Math.hypot(f.x - p.x, f.z - p.z) - (f.r ?? 0.45)), Math.max(0, (f.y ?? 0) - p.y)) <= radius) foes++
  let ladders = 0
  for (const l of q.ladders) if (offLine(p, l.foot, l.tip) <= radius + 0.5) ladders++
  const state: AimState = q.far ? 'far' : !q.clear ? 'blocked' : q.wait > 0 ? 'wait' : foes + ladders ? 'hit' : 'ready'
  const what = state === 'far' ? 'Too far'
    : state === 'blocked' ? 'Blocked'
    : state === 'wait' ? `Ready in ${Math.ceil(q.wait)} s`
    : ladders ? (foes ? `Ladder + ${foes}` : 'Ladder')
    : foes ? `${foes} in the blast` : 'Clear'
  return { state, metres, foes, ladders, text: `${metres} m · ${what}` }
}

export const BLAST = {
  /** metres from the hero, and to a side of the nearest (radians) */
  reach: 5,
  cone: 1.05,
  cooldown: 2.2,
  damage: 60,
  push: 1.3,
  /** off the wall they go this fast (m/s) */
  throw: 6,
} as const

/** One blow of the element, by hand, from the wall. */
export const BLAST_NAMES: Readonly<Record<FactionId, string>> = { flame: 'Fire burst', tide: 'Water burst', stone: 'Rock burst', gale: 'Wind burst' }

export interface BlastPlan {
  yaw: number
  raiders: Raider[]
  parties: Party[]
}

/** Everything a blast would take off the wall from here; null when there is nothing within reach. */
export function planBlast(a: WallAssault, raiders: readonly Raider[], hero: Point): BlastPlan | null {
  const { reach, cone } = BLAST
  const near: { x: number; z: number; d: number; raider?: Raider; party?: Party }[] = []
  for (const r of raiders) {
    const s = a.stateOf(r)
    // (one who climbs is reached from above once their head is near the walk)
    if (r.hp <= 0 || !s || s === 'walk' || r.y < hero.y - 3.5) continue
    near.push({ x: r.x, z: r.z, d: Math.hypot(r.x - hero.x, r.z - hero.z), raider: r })
  }
  for (const p of a.standing) near.push({ x: p.x, z: a.face, d: Math.hypot(p.x - hero.x, a.face - hero.z), party: p })
  const first = near.filter((n) => n.d <= reach).sort((m, n) => m.d - n.d)[0]
  if (!first) return null
  const yaw = Math.atan2(first.x - hero.x, first.z - hero.z)
  const hit = near.filter((n) => {
    if (n.d > reach) return false
    const off = Math.atan2(n.x - hero.x, n.z - hero.z) - yaw
    return n.d < 1.2 || Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) <= cone
  })
  return { yaw, raiders: hit.flatMap((n) => n.raider ?? []), parties: hit.flatMap((n) => n.party ?? []) }
}

/** The worst thing on the wall, for the warning beside the arc: who is over it, then what climbs, then what is coming. */
export function worstThreat(a: WallAssault, raiders: readonly Raider[], hero: { x: number; z: number }): { x: number; z: number; text: string; grave: boolean } | null {
  let best: Raider | null = null
  let far = Infinity
  let up = 0
  for (const r of raiders) {
    const s = r.hp > 0 ? a.stateOf(r) : null
    if (s !== 'top' && s !== 'over') continue
    up++
    const d = Math.hypot(r.x - hero.x, r.z - hero.z)
    if (d < far) [far, best] = [d, r]
  }
  if (best) return { x: best.x, z: best.z, text: up > 1 ? `${up} on wall` : 'On the wall', grave: true }
  let party: Party | null = null
  for (const p of a.parties) {
    if (p.phase !== 'approach' && p.phase !== 'raise' && p.phase !== 'set') continue
    // (what stands before what is still carried, then the nearer)
    const d = Math.abs(p.x - hero.x) + (p.phase === 'approach' ? 1000 : 0)
    if (!party || d < far) [far, party] = [d, p]
  }
  if (!party) return null
  const on = party.phase !== 'approach'
  return { x: on ? party.x : party.at.x, z: on ? a.face : party.at.z, text: party.kind === 'ladder' ? 'Ladder' : 'Grapple', grave: on }
}
