// Combat depth Step 28 (D9): Ending Strikes. Pure rules: who can be ended,
// how long each element's Ending Strike lasts, what it does, and the
// Grounded Finish on a knocked-down soldier. No DOM, no Three.

export type Element = 'fire' | 'water' | 'earth' | 'air'
export type EndVictim = 'soldier' | 'captain' | 'rival'

// ---- tuning ---------------------------------------------------------------
export const ENDING = {
  reach: 3, // metres: light within this of a Broken foe = Ending Strike
  push: 2, // nearby foes within this are pushed back
  pushKnock: 9, // knock speed for that push (3.2 decay: ~2.8 m)
  captainShare: 0.35, // captains lose this share of max health
  surge: 30, // Surge gained
  shedPips: 1, // Shed Step pips refilled
  hitStop: 0.15, // the Ending hit-stop (assist.ts HIT_STOP.ending)
  grounded: { reach: 2, time: 0.5, damage: 1 }, // Grounded Finish (heavy on a downed soldier)
}

export interface EndMove {
  name: string
  time: number // whole strike, seconds (0.9-1.3)
  blow: number // seconds in when the blow lands
  clip: string // the caster's kata
  kneel: number // captains: seconds kneeling / frozen / held after
  soldier: 'ash' | 'mist' | 'stone' | 'wind' // how a soldier leaves
  captain: 'smoke' | 'frozen' | 'thrown' | 'slam'
}

export const END: Record<Element, EndMove> = {
  fire: { name: 'Ash Bloom', time: 1.0, blow: 0.45, clip: 'Kata_Palm', kneel: 1.2, soldier: 'ash', captain: 'smoke' },
  water: { name: 'Still Water', time: 1.2, blow: 0.6, clip: 'Kata_Palm', kneel: 1.0, soldier: 'mist', captain: 'frozen' },
  earth: { name: 'Stone Tomb', time: 1.1, blow: 0.5, clip: 'Kata_Cannon', kneel: 0.6, soldier: 'stone', captain: 'thrown' },
  air: { name: 'Last Breeze', time: 1.3, blow: 0.55, clip: 'Kata_Palm', kneel: 0.8, soldier: 'wind', captain: 'slam' },
}

/** The element's Ending Strike, or the short Grounded Finish (one stamp / palm, 0.5 s). */
export function endMove(el: Element, grounded = false): EndMove {
  const m = END[el]
  if (!grounded) return m
  return { ...m, name: 'Grounded Finish', time: ENDING.grounded.time, blow: 0.22, clip: 'Kata_Cannon', kneel: 0 }
}

/** A light becomes an Ending Strike on a Broken foe within reach. */
export function canEnd(broken: boolean, dist: number, alive = true): boolean {
  return alive && broken && dist <= ENDING.reach
}

/** The caster has i-frames for the whole strike. */
export function endInvulnerable(t: number, el: Element): boolean {
  return t >= 0 && t < END[el].time
}

/** Damage an Ending Strike deals. Soldiers die; captains lose 35% max;
 *  rivals (life pips) lose a pip: health drains to the next pip line. */
export function endDamage(kind: EndVictim, hp: number, maxHp: number, pips = 2): number {
  if (kind === 'soldier') return hp
  if (kind === 'captain') return Math.min(hp, maxHp * ENDING.captainShare)
  const line = pipLine(hp, maxHp, pips)
  return Math.max(0, hp - line)
}

/** The health line below the current one for a fighter with `pips` lives. */
export function pipLine(hp: number, maxHp: number, pips: number): number {
  const step = maxHp / Math.max(1, pips)
  const above = Math.ceil(hp / step - 1e-9) // which pip we are in (1..pips)
  return Math.max(0, (above - 1) * step)
}

/** Grounded Finish: a heavy within 2 m of a knocked-down soldier. */
export function canGroundFinish(downed: boolean, soldier: boolean, dist: number): boolean {
  return downed && soldier && dist <= ENDING.grounded.reach
}

/** Phase of a strike for the look: 'wind' before the blow, 'blow', 'after'. */
export function endPhase(t: number, el: Element): 'wind' | 'blow' | 'after' | 'done' {
  const m = END[el]
  if (t >= m.time) return 'done'
  if (t < m.blow) return 'wind'
  if (t < m.blow + 0.12) return 'blow'
  return 'after'
}

/** How far a soldier's leaving effect has gone (0..1) after the blow. */
export function fadeShare(t: number, el: Element): number {
  const m = END[el]
  return Math.min(1, Math.max(0, (t - m.blow) / (m.time - m.blow)))
}

/** Particles for the soldier's leaving effect by quality tier (Low simpler). */
export const END_PARTICLES = { low: 10, medium: 28, high: 44 }
