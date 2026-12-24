// Stage 2 of a siege, inside the walls: every number in one place. Pure. Seconds, metres.
// Where Stage 1 (EB 3.1) has the same number, it is the same here, so a soldier is worth as much inside as outside.

export type InnerZoneId = 'gate-court' | 'plaza' | 'barracks' | 'forge' | 'citadel'

export const INNER_ZONE_IDS: readonly InnerZoneId[] = ['gate-court', 'plaza', 'barracks', 'forge', 'citadel']

export const INNER_ZONE_NAMES: Readonly<Record<InnerZoneId, string>> = {
  'gate-court': 'Gate Court',
  plaza: 'Spawn Plaza',
  barracks: 'Training Ground',
  forge: 'Workshop',
  citadel: 'Inner Citadel',
}

export const INNER = {
  /** One step of the rules; a power of two, so steps add up without rounding. */
  tick: 1 / 16,
  limit: 180,
  soldier: { health: 100, damage: 6, speed: 3.5 },
  guard: { health: 100, damage: 5, speed: 3.6 },
  fight: {
    /** A squad turns on a foe this near, if nothing stands between; it strikes from `reach` past both squads' edges. */
    notice: 8,
    reach: 0.6,
    /** Guards notice from further off, but do not follow this far from their post. */
    guardNotice: 11,
    leash: 16,
    /** Attackers stop to bring down a turret this near. */
    turret: 9,
    core: 5,
  },
  turret: { health: 300, damage: 14, period: 2, range: 15, y: 4 },
  /** With the Workshop taken nobody loads the turrets: they fire this many times slower. */
  unmanned: 2,
  /** Seconds to take a place with at least `crew` in it; fewer take longer. A hero counts as `hero` soldiers. */
  capture: { zone: 8, citadel: 15, crew: 4, hero: 2, drain: 30 },
  /** The Citadel's core: destroying it wins as well. */
  core: { health: 1600 },
  /** The attackers' reserve: at most `max` soldiers, up to `wave` at a time, `every` s apart, `field` inside at once. */
  reserve: { max: 12, wave: 4, every: 15, first: 6, field: 24 },
  /** The defenders' reserve comes out of the Training Ground until that is taken. */
  relief: { soldiers: 4, wave: 2, every: 25 },
  /** How far inside the breach the squads form up. */
  entry: 3,
} as const

/** Guards at each place when nothing else is said. */
export const GARRISON: Readonly<Record<InnerZoneId, number>> = {
  'gate-court': 2,
  plaza: 3,
  barracks: 1,
  forge: 1,
  citadel: 3,
}
