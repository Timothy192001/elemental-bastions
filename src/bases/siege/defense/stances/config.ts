// The two defence stances: every number in one place. Pure. Metres, seconds.
// The stances' ids and texts are the War Gate's own (`StanceId`, `STANCES` in src/bases/war-gate).
import type { FactionId } from '../../../core/index.ts'

export const STANCE_RULES = {
  /** Seconds before the stance can be changed again, counted from the end of the last change. */
  cooldown: { sally: 30, lockdown: 20 },
  /** A sally needs this many soldiers in all. */
  sallyTroops: 4,
  /** With this many squads or more, the one with the most ranged soldiers stays on the wall during a sally. */
  reserveFrom: 3,
  /** Fewer of the soldiers who marched out than this share left: the sally is called off by itself. */
  rout: 0.35,

  /** The longest each part of a change may take; then it goes on with whoever is there. */
  muster: { most: 8, near: 5, behind: 9, row: 3 },
  sortie: { most: 16 },
  withdraw: { most: 14 },
  /** Seconds the squads let the hero go through the gate first. */
  heroFirst: 4,
  /** Share of their own speed: the hero at the head, squads marching out, anyone falling back. */
  pace: { hero: 1, march: 0.85, back: 1 },

  /** In the field: posts stand this far inside the barrier, spread over this share of its width. */
  field: { inside: 3.5, spread: 0.6 },
  /** A squad goes for attackers this near its post, and stops this far from them. Mostly ranged squads stay and shoot. */
  engage: { melee: 15, standoff: 1.4, ranged: 20 },

  /** On the wall. */
  wall: {
    /** Soldiers shoot at attackers this near (the reach bonus is in it). */
    range: 24,
    /** Posts are shared out anew this often; a squad moves only for one this much nearer the fight. */
    rethink: 3,
    better: 14,
  },
  /** This near to its post a squad counts as in place. */
  there: 2.5,

  repair: {
    /** Health a second from each soldier, and from the hero. */
    soldier: 3,
    hero: 12,
    /** Parts above this share of their health are left alone, and work starts at the worst. */
    until: 0.98,
    from: 0.9,
    /** All repairs of one siege together: this share of everything's full health. */
    budget: 0.06,
    /** How near the crew must stand. */
    reach: 3.5,
  },
} as const

/** Multipliers; 1 changes nothing. */
export const STANCE_EFFECTS = {
  /** Turrets with every wall squad in place. With fewer, the change is that much smaller. */
  turrets: {
    lockdown: { damage: 1.2, fireRate: 1.25, range: 1.1 },
    /** Most of their crews are in the field. */
    sally: { damage: 1, fireRate: 0.85, range: 1 },
  },
  /** Damage the gate takes: guarded (opens for defenders only) and sealed (opens for nobody). */
  gate: { guarded: 1, sealed: 0.6 },
  /** A squad's damage dealt and taken, once in place. */
  field: { damage: 1.15, taken: 1 },
  wall: { damage: 1, taken: 0.55 },
} as const

export const BARRIER = {
  /** Half its width along the wall and how far out it reaches: an arc whose two ends meet the wall beside the gate. */
  half: 13,
  depth: 12,
  sections: 7,
  /** Seconds to raise it; troops without their hero take `alone` times as long. */
  raise: 2.5,
  alone: 2,
  lower: 1,
  /** The hero raises it from within this distance of the arc's middle. */
  heroNear: 9,
  /** A section blocks from this share of its height on. */
  solidAt: 0.5,
} as const

export interface BarrierType {
  name: string
  /** Health of one of its sections. */
  hp: number
  height: number
  thickness: number
  /** What an attacker who presses against it suffers: damage a second, share of speed lost, shove outward (m/s). */
  touch: { dps: number; slow: number; shove: number }
}

export const BARRIERS: Readonly<Record<FactionId, Readonly<BarrierType>>> = {
  stone: { name: 'Bulwark Ridge', hp: 900, height: 2.6, thickness: 1.4, touch: { dps: 0, slow: 0, shove: 0 } },
  tide: { name: 'Frozen Breakwater', hp: 720, height: 2.4, thickness: 1.2, touch: { dps: 0, slow: 0.4, shove: 0 } },
  flame: { name: 'Ember Rampart', hp: 620, height: 2.8, thickness: 1, touch: { dps: 9, slow: 0, shove: 0 } },
  gale: { name: 'Squall Line', hp: 600, height: 3, thickness: 1.2, touch: { dps: 0, slow: 0, shove: 3 } },
}
