// Pure class rules (MASTER_PLAN 5.4): four Battlefront-style roles, dressed as samurai. A class changes a
// fighter's numbers and gives it one passive; it adds no buttons (the move list is Phase 6). Every class keeps
// the sword, its element's bending and its element art.

export type ClassId = 'samurai' | 'vanguard' | 'shinobi' | 'taisho'

export const CLASS_ORDER: readonly ClassId[] = ['samurai', 'vanguard', 'shinobi', 'taisho']
export const DEFAULT_CLASS: ClassId = 'samurai'

export interface ClassDef {
  id: ClassId
  name: string
  /** the Battlefront role it plays */
  role: 'Soldier' | 'Heavy' | 'Scout' | 'Officer'
  blurb: string
  /** what the passive does, in plain words */
  passive: string
  /** multipliers on the element's numbers (1 = unchanged) */
  hp: number
  speed: number
  damage: number
  /** time between swings (bigger = slower) */
  period: number
  /** metres added to sword reach */
  reach: number
  /** knockback dealt */
  knockDealt: number
  /** knockback taken */
  knockTaken: number
  /** dodge cool-down */
  dodgeCd: number
  /** figure size */
  scale: number
  /** ore cost of a summon */
  summonCost: number
  /** officer aura: allies within `radius` m hit `damage` times harder and heal `regen` hp/s out of a fight */
  aura: { radius: number; damage: number; regen: number } | null
}

export const CLASSES: Record<ClassId, ClassDef> = {
  samurai: {
    id: 'samurai',
    name: 'Samurai',
    role: 'Soldier',
    blurb: 'The all-rounder: sword, element and guard in balance.',
    passive: 'Steady: heals sooner after a fight.',
    hp: 1,
    speed: 1,
    damage: 1,
    period: 1,
    reach: 0,
    knockDealt: 1,
    knockTaken: 1,
    dodgeCd: 1,
    scale: 1,
    summonCost: 1,
    aura: null,
  },
  vanguard: {
    id: 'vanguard',
    name: 'Vanguard',
    role: 'Heavy',
    blurb: 'Heavy armour and a long blade. Slow, hard to move, hits hard.',
    passive: 'Unshaken: takes half the knockback.',
    hp: 1.35,
    speed: 0.87,
    damage: 1.18,
    period: 1.18,
    reach: 0.35,
    knockDealt: 1.4,
    knockTaken: 0.5,
    dodgeCd: 1.25,
    scale: 1.07,
    summonCost: 1,
    aura: null,
  },
  shinobi: {
    id: 'shinobi',
    name: 'Shinobi',
    role: 'Scout',
    blurb: 'Light and quick. Fast cuts, fast feet, little armour.',
    passive: 'Quick feet: dodges come back a third sooner.',
    hp: 0.78,
    speed: 1.16,
    damage: 0.9,
    period: 0.85,
    reach: -0.15,
    knockDealt: 0.8,
    knockTaken: 1.15,
    dodgeCd: 0.65,
    scale: 0.95,
    summonCost: 1,
    aura: null,
  },
  taisho: {
    id: 'taisho',
    name: 'Taishō',
    role: 'Officer',
    blurb: 'A commander. Leads soldiers and makes them fight better.',
    passive: 'Command: allies near you hit 12% harder and heal; summons cost a quarter less.',
    hp: 1.05,
    speed: 1,
    damage: 0.95,
    period: 1,
    reach: 0,
    knockDealt: 1,
    knockTaken: 1,
    dodgeCd: 1,
    scale: 1.03,
    summonCost: 0.75,
    aura: { radius: 10, damage: 1.12, regen: 2 },
  },
}

/** Samurai heal this much sooner after being hit (share of the regen delay). */
export const STEADY_REGEN = 0.7

export interface BaseStats {
  hp: number
  speed: number
  damage: number
  period: number
  reach: number
}

/** The element's numbers with the class applied. */
export function applyClass(base: BaseStats, id: ClassId): BaseStats {
  const c = CLASSES[id]
  return {
    hp: Math.round(base.hp * c.hp),
    speed: base.speed * c.speed,
    damage: base.damage * c.damage,
    period: base.period * c.period,
    reach: base.reach + c.reach,
  }
}

/** Sword damage per second (no element bonuses), for balance checks. */
export function swordDps(s: BaseStats): number {
  return s.damage / s.period
}

export function normalizeClass(v: unknown): ClassId {
  return CLASS_ORDER.includes(v as ClassId) ? (v as ClassId) : DEFAULT_CLASS
}

/** Share of bot soldiers in each class: mostly samurai, a few of each specialist, officers rare. */
export const BOT_MIX: Record<ClassId, number> = { samurai: 0.45, vanguard: 0.2, shinobi: 0.25, taisho: 0.1 }

/** A bot's class from a random number 0..1. */
export function pickBotClass(r: number): ClassId {
  let acc = 0
  for (const id of CLASS_ORDER) {
    acc += BOT_MIX[id]
    if (r < acc) return id
  }
  return DEFAULT_CLASS
}

/**
 * Damage multiplier for a fighter from the officers on its side: the best aura it stands in (auras do not
 * stack). `officers` are the distances (m) to living allied officers other than itself.
 */
export function auraDamage(officerDistances: readonly number[]): number {
  const a = CLASSES.taisho.aura!
  return officerDistances.some((d) => d <= a.radius) ? a.damage : 1
}
