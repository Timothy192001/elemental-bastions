// What becomes of the whole army if it goes down one lane: played through second by second with everybody lumped
// together. The attacker picks its plan by it; the defender guesses by it where the attack will come.
import type { LaneView, SiegeView } from './types.ts'

/** `rush`: straight to the wall. `march`: the same under shields. `turrets`: the lane's turrets first. */
export type Way = 'rush' | 'march' | 'turrets'
export const WAYS: readonly Way[] = ['rush', 'march', 'turrets']

export const FORECAST = {
  /** Metres to cross from one lane to the next. */
  crossing: 40,
  /** How far before the wall guards who are out meet the attackers. */
  meetAt: 20,
  /** What a known trap costs, in seconds of a whole turret's fire. */
  trap: 6,
  /** What using up all the time is worth against losing the whole army. */
  hurry: 0.35,
} as const

export const sum = <T>(list: readonly T[], of: (item: T) => number): number => {
  let n = 0
  for (const item of list) n += of(item)
  return n
}

export const covers = (t: SiegeView['turrets'][number], lane: string): boolean => t.hp > 0 && t.lanes.includes(lane)

const sectionHp = (v: SiegeView, lane: LaneView): number => v.sections.find((s) => s.id === lane.section)?.hp ?? 0

/** Metres a squad still has to walk to this lane's section. */
export function walkTo(v: SiegeView, lane: LaneView, squad: SiegeView['squads'][number]): number {
  if (squad.lane === lane.id) return squad.left
  const from = v.lanes.findIndex((l) => l.id === squad.lane)
  // from the camp every lane is its own length away
  if (from < 0) return Math.min(squad.left, lane.length)
  return squad.left + Math.abs(from - v.lanes.indexOf(lane)) * FORECAST.crossing
}

/**
 * What a plan is worth: from 1 (through at once, nobody lost) to -1 (the army dies and the wall still stands).
 * Above 0 the wall falls in time. `guarded` false leaves the guards out: how the lane looks before anyone defends it.
 */
export function forecast(v: SiegeView, lane: LaneView, way: Way, guarded = true): number {
  const R = v.rules
  const wallFull = sectionHp(v, lane)
  let hp0 = 0
  let left = 0
  let dps = 0
  let siege = 0
  let speed = 0
  for (const s of v.squads) {
    if (s.hp <= 0) continue
    hp0 += s.hp
    left += walkTo(v, lane, s) * s.hp
    speed += s.speed * s.hp
    dps += s.dps
    siege += s.siege
  }
  if (hp0 <= 0 || wallFull <= 0) return -1
  left /= hp0
  speed /= hp0
  let fire = 0
  let range = 0
  let guns0 = 0
  for (const t of v.turrets) {
    if (!covers(t, lane.id)) continue
    fire += t.dps
    guns0 += t.hp
    range = Math.max(range, t.range)
  }
  let guardHp0 = 0
  let guardDps = 0
  let out = false
  for (const g of v.guards) {
    if (!guarded || g.post !== lane.id || g.hp <= 0) continue
    guardHp0 += g.hp
    guardDps += g.dps
    out ||= g.out
  }
  const meet = out ? FORECAST.meetAt : 0
  let hp = hp0 - (guns0 > 0 ? (fire / Math.max(1, v.turrets.length)) * FORECAST.trap * lane.traps : 0)
  let guns = guns0
  let guards = guardHp0
  let wall = wallFull
  let t = 0
  while (hp > 0 && wall > 0 && t < v.timeLeft) {
    t++
    const shielded = way === 'march' && left > 0
    const strength = hp / hp0
    const fighting = guards > 0 && left <= meet
    if (guns > 0 && left <= range) {
      hp -= fire * (guns / guns0) * (shielded ? R.marchTaken : left <= 0 ? R.underWall : 1)
    }
    if (fighting) hp -= guardDps * (guards / guardHp0)
    if (fighting) guards -= dps * strength * (out ? 1 : R.cover)
    else if (way === 'turrets' && guns > 0 && left <= R.turretReach) guns -= siege * strength
    else if (left > 0) left -= speed * (shielded ? R.marchSpeed : 1)
    else wall -= siege * strength * R.breach
  }
  if (wall > 0) return -Math.min(1, wall / wallFull)
  return Math.max(0, hp / hp0) * (1 - FORECAST.hurry) + (1 - t / v.timeLeft) * FORECAST.hurry
}
