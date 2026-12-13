// Combat depth Steps 18-21: element auras and reactions (D6, after Genshin Impact's aura + trigger). Pure: no DOM,
// no Three. A hit leaves an AURA on the target (Fire Scorched, Water Soaked, Water's ice moves Chilled, Earth
// Dusted; Air leaves none, it triggers Swirl). The world leaves auras too (water, rain, lava, ice pools). Each
// attacker can (re)apply an aura on a target at most every `reapply` s.

import type { Cue } from './element-sfx.ts'

export type AuraKind = 'scorched' | 'soaked' | 'chilled' | 'dusted'
export type HitElement = 'fire' | 'water' | 'earth' | 'air'

export const AURA = {
  /** how long each aura lasts (s) */
  time: { scorched: 4, soaked: 5, chilled: 4, dusted: 4 } as Record<AuraKind, number>,
  /** one attacker re-applies an aura on one target at most this often (s) */
  reapply: 0.5,
  /** world auras are kept topped up to this many seconds while the fighter stands in the source */
  world: 2,
  /** the rim's colour per aura (Okabe-Ito, apart for colour-blind players): orange, blue, sky blue, yellow */
  colour: { scorched: 0xe69f00, soaked: 0x0072b2, chilled: 0x56b4e9, dusted: 0xf0e442 } as Record<AuraKind, number>,
  /** the attacker id world sources use */
  worldId: -2,
}

/** The aura a hit of this element leaves (`ice`: one of Water's ice moves). Air leaves none. */
export function auraFor(el: HitElement, ice: boolean): AuraKind | null {
  if (el === 'fire') return 'scorched'
  if (el === 'water') return ice ? 'chilled' : 'soaked'
  if (el === 'earth') return 'dusted'
  return null
}

/**
 * Every hit source in the game and where its element comes from: 'caster' (the caster's bending element) or
 * 'none' (no aura: towers' shots and hazards; hazards are world auras instead). `ice`: which of the source's moves
 * are Water's ice moves (they Chill instead of Soak).
 */
export const HIT_SOURCES: Record<string, { element: 'caster' | 'none'; ice: readonly string[] }> = {
  combo: { element: 'caster', ice: [] },
  heavy: { element: 'caster', ice: [] },
  drop: { element: 'caster', ice: [] },
  bend: { element: 'caster', ice: ['ice spear (Water air shot)'] },
  technique: { element: 'caster', ice: ['daggers'] },
  kit: { element: 'caster', ice: ['ice prison'] },
  signature: { element: 'caster', ice: [] },
  pound: { element: 'caster', ice: [] },
  storm: { element: 'caster', ice: [] },
  art: { element: 'caster', ice: [] },
  tower: { element: 'none', ice: [] },
  hazard: { element: 'none', ice: [] },
}

export interface AuraState {
  kind: AuraKind | null
  left: number
  /** when each attacker last applied (id, time); a few at most */
  by: { id: number; t: number }[]
}

export function makeAura(): AuraState {
  return { kind: null, left: 0, by: [] }
}

/** Can `id` apply an aura on this target at `now`? (the per-attacker cooldown) */
export function canApply(s: AuraState, id: number, now: number): boolean {
  const e = s.by.find((b) => b.id === id)
  return !e || now - e.t >= AURA.reapply
}

/**
 * Apply an aura (it replaces the one there: a different element is a reaction, Step 19, decided before this).
 * Returns false when the attacker's cooldown stops it. `time` overrides the aura's own length (world auras).
 */
export function applyAura(s: AuraState, kind: AuraKind, id: number, now: number, time = AURA.time[kind]): boolean {
  if (!canApply(s, id, now)) return false
  const e = s.by.find((b) => b.id === id)
  if (e) e.t = now
  else {
    if (s.by.length >= 6) s.by.shift()
    s.by.push({ id, t: now })
  }
  if (s.kind === kind) s.left = Math.max(s.left, time)
  else {
    s.kind = kind
    s.left = time
  }
  return true
}

/** A world aura (water, rain, lava, ice): only where there is none or the same one (it never overwrites a hit's
 * aura of another element), kept topped up to AURA.world s. */
export function applyWorld(s: AuraState, kind: AuraKind, now: number): boolean {
  if (s.kind && s.kind !== kind) return false
  return applyAura(s, kind, AURA.worldId, now, AURA.world)
}

/** The aura is used up (by a reaction). */
export function clearAura(s: AuraState): void {
  s.kind = null
  s.left = 0
}

export function stepAura(s: AuraState, dt: number): void {
  if (!s.kind) return
  s.left -= dt
  if (s.left <= 0) clearAura(s)
}

/** The world's aura where a fighter stands: lava edges Scorch, ice pools Chill, water and rain Soak. */
export function worldAura(at: { lava: boolean; ice: boolean; water: boolean; rain: boolean }): AuraKind | null {
  if (at.lava) return 'scorched'
  if (at.ice) return 'chilled'
  if (at.water || at.rain) return 'soaked'
  return null
}

// ---- combat-depth 19: reactions (D6) ----

export type Reaction = 'steam' | 'quench' | 'freeze' | 'shatter' | 'melt' | 'magma' | 'mire' | 'swirl' | 'sandblast' | 'mudlock'

export const REACTION = {
  /** one reaction per target per this long (s) */
  cooldown: 1.0,
  steam: { damage: 1.5, radius: 3, time: 2.5, aimWorse: 0.4 },
  quench: { balance: 2 },
  /** frozen time by kind, then this long immune to Freeze */
  freeze: { soldier: 1.2, captain: 0.8, rival: 0.5, immune: 4 },
  shatter: { damage: 1.6, balance: 40 },
  melt: { damage: 2.0 },
  magma: { radius: 2.5, time: 3, share: 0.08, slow: 0.3 },
  mire: { slow: 0.4, time: 3 },
  swirl: { radius: 4, extra: 0.25 },
  /** Firestorm: a Fire hit within `window` s after an Air hit on the same foe reaches `reach` m further */
  firestorm: { window: 1, reach: 1.5 },
  sandblast: { blind: 1.5 },
  mudlock: { root: 0.6 },
  /** Surge gained by whoever set a reaction off (Step 23 reads it) */
  surge: 10,
  /** its sound: element-sfx cues played together */
  sfx: {
    steam: ['sizzle'], quench: ['sizzle', 'splash'], freeze: ['crack'], shatter: ['shatter'], melt: ['sizzle', 'ignite'],
    magma: ['boom'], mire: ['splash', 'crumble'], swirl: ['blade'], sandblast: ['rustle', 'thump'], mudlock: ['groan'],
  } as Record<Reaction, Cue[]>,
  /** the floating word's colour per reaction */
  colour: {
    steam: 0xdfe8ee, quench: 0x9fd0ff, freeze: 0xbfeaff, shatter: 0xe8f6ff, melt: 0xffa040,
    magma: 0xff5a1a, mire: 0x9a7a4a, swirl: 0xc8ffe0, sandblast: 0xf0d080, mudlock: 0x8a6a3a,
  } as Record<Reaction, number>,
}

export interface ReactHit {
  el: HitElement
  ice: boolean
  heavy: boolean
}

/**
 * The reaction a hit sets off on a target with `aura` (and `frozen`), or null. Same element: nothing. Air on any aura
 * is Swirl (Sandblast on Dusted). A Frozen target is Shattered by Earth or any heavy, Melted by Fire.
 */
export function react(aura: AuraKind | null, frozen: boolean, hit: ReactHit): Reaction | null {
  if (frozen) {
    if (hit.el === 'fire') return 'melt'
    if (hit.el === 'earth' || hit.heavy) return 'shatter'
  }
  if (!aura) return null
  const water = hit.el === 'water'
  if (hit.el === 'air') return aura === 'dusted' ? 'sandblast' : 'swirl'
  if (hit.el === 'fire') return aura === 'soaked' ? 'steam' : aura === 'chilled' ? 'melt' : null
  if (water) {
    if (aura === 'scorched') return 'quench'
    if (aura === 'dusted') return 'mudlock'
    if (aura === 'chilled' && !hit.ice) return 'freeze'
    if (aura === 'soaked' && hit.ice) return 'freeze'
    return null
  }
  // Earth
  if (aura === 'scorched') return 'magma'
  if (aura === 'soaked') return 'mire'
  return null
}

export interface ReactState {
  last: number
  frozenLeft: number
  immuneUntil: number
}

export function makeReact(): ReactState {
  return { last: -99, frozenLeft: 0, immuneUntil: -99 }
}

/** The per-target cooldown (and Freeze immunity: a Freeze in it does nothing). Breaking a Freeze (Shatter, Melt)
 * skips the cooldown: a Freeze is shorter than the cooldown, so it could never be broken otherwise. */
export function canReact(s: ReactState, r: Reaction, now: number): boolean {
  if ((r === 'shatter' || r === 'melt') && s.frozenLeft > 0) return true
  if (now - s.last < REACTION.cooldown) return false
  if (r === 'freeze' && now < s.immuneUntil) return false
  return true
}

/** A reaction happened (`kind` of target for Freeze's length). Returns how long a Freeze holds (0 otherwise). */
export function reacted(s: ReactState, r: Reaction, now: number, kind: 'soldier' | 'captain' | 'rival'): number {
  s.last = now
  if (r === 'freeze') {
    s.frozenLeft = REACTION.freeze[kind]
    s.immuneUntil = now + s.frozenLeft + REACTION.freeze.immune
    return s.frozenLeft
  }
  if (r === 'shatter' || r === 'melt') s.frozenLeft = 0
  return 0
}

export function stepReact(s: ReactState, dt: number): void {
  s.frozenLeft = Math.max(0, s.frozenLeft - dt)
}

/** Damage multiplier of the hit that set the reaction off (Steam, Melt, Shatter; others 1). */
export function reactionDamage(r: Reaction): number {
  return r === 'steam' ? REACTION.steam.damage : r === 'melt' ? REACTION.melt.damage : r === 'shatter' ? REACTION.shatter.damage : 1
}

/** Does this Fire hit get the Firestorm reach (an Air hit on the same foe `sinceAir` s ago)? */
export function firestorm(el: HitElement, sinceAir: number): boolean {
  return el === 'fire' && sinceAir >= 0 && sinceAir <= REACTION.firestorm.window
}
