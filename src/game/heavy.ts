// Combat depth Steps 11-12: heavy attacks (D3). Pure: no DOM, no Three. A heavy is a slower, stronger strike on its
// own button. Held, it charges: stage 1 at 0.5 s (x2.0, a blocked hit crushes the guard: 2x balance), stage 2 at
// 1.0 s (x2.8, cannot be blocked), and it lets itself go at 1.4 s. After 1, 2 or 3 lights a heavy is an ENDER:
// Rising (a launcher), Breaker (opens shields), Element ender (staggers brutes). Enders do not charge.

import type { ElementId } from './elements.ts'

// combat-depth 24: 'surge' is the Surge Strike (one Surge segment, surge.ts SURGE_STRIKE); it runs on the heavy machinery
export type HeavyKind = 'neutral' | 'rising' | 'breaker' | 'ender' | 'surge'

export interface HeavyMove {
  name: string
  /** seconds to the hit, the hit's active time, and the rest after it */
  startup: number
  active: number
  recovery: number
  /** x the fighter's damage */
  damage: number
  balance: number
  /** hits of armour during the startup (a light lands but does not stop it) */
  armour: number
  /** knockback, burn seconds, push (+ away) / pull (- toward) metres, launch metres */
  knock: number
  burn: number
  push: number
  launch: number
  /** soaks the foe (Water) */
  soak: boolean
  /** x reach */
  reach: number
  /** the karate clip it plays (move-anim.ts names) */
  clip: string
}

const move = (name: string, startup: number, active: number, recovery: number, damage: number, balance: number, o: Partial<HeavyMove> = {}): HeavyMove => ({
  name, startup, active, recovery, damage, balance, armour: 0, knock: 6, burn: 0, push: 0, launch: 0, soak: false, reach: 1.15, clip: 'Kata_Palm', ...o,
})

export const HEAVY = {
  neutral: {
    earth: move('Boulder Palm', 0.5, 0.1, 0.45, 1.8, 40, { armour: 1, knock: 9, clip: 'Kata_StompPunch' }),
    fire: move('Ember Knee', 0.36, 0.08, 0.36, 1.5, 28, { burn: 2, knock: 7, clip: 'Kata_FrontKick' }),
    air: move('Gale Palm', 0.32, 0.08, 0.34, 1.3, 24, { push: 4, knock: 12, clip: 'Kata_Palm' }),
    water: move('Tide Palm', 0.42, 0.1, 0.38, 1.5, 30, { push: -1.5, soak: true, knock: 2, clip: 'Kata_Chop' }),
  } as Record<ElementId, HeavyMove>,
  /** charge stages: seconds held, damage multiplier */
  stage1: 0.5,
  stage2: 1.0,
  autoRelease: 1.4,
  stage1Damage: 2.0,
  stage2Damage: 2.8,
  /** a stage-1 hit that is blocked puts this many times its balance on the blocker */
  guardCrush: 2,
  /** move speed while charging */
  chargeMove: 0.5,
  /** enders: the element's neutral heavy x these */
  enderStartup: 1.1,
  enderDamage: 1.2,
  /** Rising: pop height on a captain / a soldier; Breaker balance */
  risingLaunch: 2.2,
  risingLaunchSoldier: 3.0,
  breakerBalance: 45,
}

/** combat-depth 24: the Surge Strike per element (D4 numbers; the look in game.ts surgeLook): Earth's rock
 * shoulder, Fire's jet elbow, Air's spiral palm, Water's wave palm. Two hits of armour, closes in 3 m, x2.0, 60 balance,
 * knocks down. Numbers mirror surge.ts SURGE_STRIKE (heavy.ts does not import surge.ts, to stay a leaf). */
export const SURGE_MOVE = {
  name: { earth: 'Mountain Shoulder', fire: 'Jet Elbow', air: 'Spiral Palm', water: 'Breaker Wave Palm' } as Record<ElementId, string>,
  clip: { earth: 'Kata_Cannon', fire: 'Kata_Cannon', air: 'Kata_Palm', water: 'Kata_Palm' } as Record<ElementId, string>,
  startup: 0.42,
  active: 0.1,
  recovery: 0.4,
  damage: 2.0,
  balance: 60,
  armour: 2,
  knock: 24,
  reach: 1.45,
  /** a blocked Surge Strike: the blocker takes 40 balance (60 x the 0.6 block share x this) */
  guardCrush: 40 / 36,
}

export function surgeMove(el: ElementId): HeavyMove {
  const m = SURGE_MOVE
  return move(m.name[el], m.startup, m.active, m.recovery, m.damage, m.balance, { armour: m.armour, knock: m.knock, reach: m.reach, clip: m.clip[el], burn: el === 'fire' ? 2 : 0, soak: el === 'water' })
}

/** The ender for a heavy pressed after `lightsDone` lights (0 = a plain neutral heavy). */
export function enderFor(lightsDone: number): HeavyKind {
  return lightsDone >= 3 ? 'ender' : lightsDone === 2 ? 'breaker' : lightsDone === 1 ? 'rising' : 'neutral'
}

const ENDER_NAME: Record<Exclude<HeavyKind, 'neutral' | 'surge'>, Record<ElementId, string>> = {
  rising: { earth: 'Stone Lift', fire: 'Rising Flame Kick', air: 'Sky Sweep', water: 'Spout Lift' },
  breaker: { earth: 'Twin Boulder Fist', fire: 'Ember Elbow', air: 'Palm Gust', water: 'Undertow Palm' },
  ender: { earth: 'Quake Stamp', fire: 'Blaze Wheel', air: 'Cyclone Step', water: 'Ice Lance' },
}
const ENDER_CLIP: Record<Exclude<HeavyKind, 'neutral' | 'surge'>, string> = { rising: 'Kata_FlyKick', breaker: 'Kata_Cannon', ender: 'Kata_StompPunch' }

/** The move a heavy of this kind is, for an element. */
export function heavyMove(el: ElementId, kind: HeavyKind): HeavyMove {
  const n = HEAVY.neutral[el]
  if (kind === 'neutral') return n
  if (kind === 'surge') return surgeMove(el)
  const m: HeavyMove = { ...n, name: ENDER_NAME[kind][el], startup: n.startup * HEAVY.enderStartup, damage: n.damage * HEAVY.enderDamage, armour: 0, clip: ENDER_CLIP[kind] }
  if (kind === 'rising') return { ...m, launch: HEAVY.risingLaunch, push: 0, knock: 1 }
  if (kind === 'breaker') return { ...m, balance: HEAVY.breakerBalance }
  // the element ender: wide (Quake 4 m, Wheel 3.5 m, Cyclone pulls in 3 m, Ice Lance freezes a soaked foe)
  return { ...m, reach: el === 'earth' ? 1.7 : el === 'fire' ? 1.5 : 1.3, push: el === 'air' ? -1.5 : m.push }
}

export type HeavyPhase = 'idle' | 'charge' | 'startup' | 'recover'

export interface HeavyState {
  phase: HeavyPhase
  kind: HeavyKind
  el: ElementId
  /** seconds in this phase, and seconds held while charging */
  t: number
  held: number
  /** 0 / 1 / 2 */
  stage: number
  armourLeft: number
  /** one-tick events */
  released: boolean
  connected: boolean
  ended: boolean
}

export function makeHeavy(el: ElementId = 'earth'): HeavyState {
  return { phase: 'idle', kind: 'neutral', el, t: 0, held: 0, stage: 0, armourLeft: 0, released: false, connected: false, ended: false }
}

export function heavyBusy(s: HeavyState): boolean {
  return s.phase !== 'idle'
}

/** Start a heavy (neutral heavies charge first; enders go straight to their startup). False if one is going. */
export function startHeavy(s: HeavyState, el: ElementId, kind: HeavyKind): boolean {
  if (s.phase !== 'idle') return false
  s.el = el
  s.kind = kind
  s.t = 0
  s.held = 0
  s.stage = 0
  s.phase = kind === 'neutral' ? 'charge' : 'startup'
  s.armourLeft = heavyMove(el, kind).armour
  return true
}

/** Charge stage for a time held. */
export function chargeStage(held: number): number {
  return held >= HEAVY.stage2 ? 2 : held >= HEAVY.stage1 ? 1 : 0
}

/** One tick: `held` is the heavy button now. */
export function stepHeavy(s: HeavyState, held: boolean, dt: number): void {
  s.released = false
  s.connected = false
  s.ended = false
  if (s.phase === 'idle') return
  s.t += dt
  const m = heavyMove(s.el, s.kind)
  if (s.phase === 'charge') {
    s.held += dt
    s.stage = chargeStage(s.held)
    if (!held || s.held >= HEAVY.autoRelease) {
      s.phase = 'startup'
      s.t = 0
      s.released = true
    }
    return
  }
  if (s.phase === 'startup' && s.t >= m.startup) {
    s.phase = 'recover'
    s.t = 0
    s.connected = true
    return
  }
  if (s.phase === 'recover' && s.t >= m.active + m.recovery) {
    s.phase = 'idle'
    s.t = 0
    s.ended = true
  }
}

/** Cancel (stagger, break, dodge). */
export function cancelHeavy(s: HeavyState): void {
  s.phase = 'idle'
  s.t = 0
  s.held = 0
  s.stage = 0
  s.armourLeft = 0
}

/** A hit landed on the heavy's user during startup / charge: true if its armour took it (keep going). */
export function armourTakes(s: HeavyState): boolean {
  if ((s.phase === 'startup' || s.phase === 'charge') && s.armourLeft > 0) {
    s.armourLeft--
    return true
  }
  return false
}

/** The connecting hit's numbers. */
export function heavyHit(s: HeavyState): { damage: number; balance: number; unblockable: boolean; guardCrush: number; move: HeavyMove } {
  const m = heavyMove(s.el, s.kind)
  const k = s.stage === 2 ? HEAVY.stage2Damage / m.damage : s.stage === 1 ? HEAVY.stage1Damage / m.damage : 1
  return { damage: m.damage * k, balance: m.balance * (s.stage ? k : 1), unblockable: s.stage === 2, guardCrush: s.kind === 'surge' ? SURGE_MOVE.guardCrush : s.stage >= 1 ? HEAVY.guardCrush : 1, move: m }
}

/** Lights already landed in the current combo (from ComboState's numbers): what an ender press follows. */
export function lightsDone(step: number, t: number, hitAt: number, graceT: number, last: number): number {
  if (step >= 0) return t >= hitAt ? step + 1 : step
  return graceT > 0 && last >= 0 ? last + 1 : 0
}

/** Step 12: soldier types against lights and enders (D3). */
export const SOLDIER_TYPES = {
  /** a shinobi sidesteps this share of lights */
  shinobiSidestep: 0.3,
  /** a vanguard's front block (lights from within this cosine of its facing) stays open this long after a Breaker */
  shieldCos: 0.3,
  shieldOpen: 3,
  /** the Element ender staggers anything but a rival this long */
  enderStagger: 0.9,
}
