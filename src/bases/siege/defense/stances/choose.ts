// How a computer defender picks its stance: by what the base is made of, and again during the siege as that changes. Pure
// and without chance: the same base always decides the same way.
import { clamp, type FactionId } from '../../../core/index.ts'
import { FACTION_STATS } from '../../../factions/stats/index.ts'
import type { StanceId } from '../../../war-gate/index.ts'
import type { DefenseScene, DefenseStances } from './stances.ts'
import { STANCE_RULES } from './config.ts'

export interface BaseComposition {
  faction: FactionId
  /** Health left over all walls and the gate, 0-1, and their level (1-10). */
  walls: number
  wallLevel: number
  /** Turrets standing, and their level (1-10). */
  turrets: number
  turretLevel: number
  /** Soldiers who fight up close, and from afar. */
  melee: number
  ranged: number
  hero: boolean
  /** Attacking soldiers, or null while nobody knows. */
  attackers: number | null
}

export const CHOICE = {
  /** What each is worth in the field, and inside the fort. */
  field: { melee: 1, ranged: 0.7, hero: 5 },
  fort: { wall: 5, wallLevel: 1, turret: 1.2, turretLevel: 0.15, ranged: 0.5 },
  /** Outnumbered, a sally is worth this much less at most, and more by this much at most. */
  odds: { least: 0.4, most: 1.2 },
  /** The computer thinks this often (s), and changes only when the other stance is ahead by this share. */
  every: 2,
  margin: 0.08,
} as const

/** Above 1: a faction made for the open field (Power, Agility); below: for holding out (Defense, Recovery). */
export function fieldLeaning(faction: FactionId): number {
  const s = FACTION_STATS[faction]
  return (s.power + s.agility) / (s.defense + s.recovery)
}

/** How much speaks for the Forward Sally, 0-1; the rest speaks for the Lockdown Fort. */
export function sallyShare(b: BaseComposition): number {
  const { field: f, fort: k, odds } = CHOICE
  const troops = b.melee + b.ranged
  if (troops < STANCE_RULES.sallyTroops) return 0
  const outnumbered = b.attackers ? clamp(troops / b.attackers, odds.least, odds.most) : 1
  const field = (b.melee * f.melee + b.ranged * f.ranged + (b.hero ? f.hero : 0)) * outnumbered * fieldLeaning(b.faction)
  const fort =
    clamp(b.walls, 0, 1) * (k.wall + k.wallLevel * b.wallLevel) +
    b.turrets * (k.turret + k.turretLevel * b.turretLevel) +
    b.ranged * k.ranged
  return field / (field + fort)
}

export const chooseStance = (b: BaseComposition): StanceId => (sallyShare(b) > 0.5 ? 'sally' : 'lockdown')

/** The base as it is now in a siege. */
export function compositionOf(
  scene: DefenseScene, faction: FactionId, levels: { wallLevel: number; turretLevel: number },
): BaseComposition {
  let hp = 0
  let max = 0
  for (const p of scene.parts) {
    hp += p.hp
    max += p.maxHp
  }
  let melee = 0
  let ranged = 0
  for (const s of scene.squads) {
    const far = Math.min(s.ranged, s.soldiers)
    ranged += far
    melee += s.soldiers - far
  }
  let attackers = 0
  for (const a of scene.attackers) attackers += a.soldiers
  let turrets = 0
  for (const t of scene.turrets) if (t.hp > 0) turrets++
  return {
    faction, ...levels, walls: max ? hp / max : 0, turrets, melee, ranged, hero: scene.hero?.up ?? false,
    attackers: attackers || null,
  }
}

/** Changes a computer defender's stance during the siege, within the same rules as a player's. */
export class StanceAi {
  private readonly levels: { wallLevel: number; turretLevel: number }
  private t: number = CHOICE.every

  constructor(levels: { wallLevel: number; turretLevel: number }) {
    this.levels = levels
  }

  /** True when it has just changed the stance. */
  step(defense: DefenseStances, scene: DefenseScene, dt: number): boolean {
    this.t -= dt
    if (this.t > 0) return false
    this.t = CHOICE.every
    const other: StanceId = defense.stance === 'sally' ? 'lockdown' : 'sally'
    if (defense.problem(other)) return false
    const share = sallyShare(compositionOf(scene, defense.faction, this.levels))
    const lead = other === 'sally' ? share - 0.5 : 0.5 - share
    return lead > CHOICE.margin && defense.order(other) === null
  }
}
