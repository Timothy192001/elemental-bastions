// What the wall cannons shoot: two kinds of ammunition a faction. Pure data. Metres, seconds, metres a second.
import type { FactionId } from '../../core/index.ts'

export type AmmoId =
  | 'magma-mortar' | 'ember-scattershot'
  | 'frost-lance' | 'surge-wave'
  | 'shatter-boulder' | 'quake-mortar'
  | 'cyclone-push' | 'razor-volley'

/** What a hit does besides its damage. Speeds in m/s, the rest in seconds. */
export interface AmmoEffects {
  /** Pushed away over the ground. */
  knock?: number
  /** Thrown up. */
  launch?: number
  /** Cannot act. */
  stagger?: number
  burn?: number
  slow?: number
  freeze?: number
}

export interface AmmoSpec extends AmmoEffects {
  id: AmmoId
  faction: FactionId
  name: string
  /** One line for the panel. */
  blurb: string
  /** 'high' comes down steeply from above (flat where the enemy is too near for that); 'flat' takes the lower arc. */
  arc: 'flat' | 'high'
  speed: number
  gravity: number
  /** Of one projectile, at the middle of its blast. */
  damage: number
  radius: number
  /** Seconds to load. */
  reload: number
  /** Projectiles of one shot; `every` seconds apart (0: all at once), within `spread` radians of the aim. */
  count: number
  every: number
  spread: number
  /** Size of one projectile (m), and how hard it kicks the barrel (1 = a plain shell). */
  size: number
  kick: number
  /** Damage against whoever is there to break the wall: rams, sappers. */
  breacherK: number
  /** Only breachers are frozen; everybody else is just slowed. */
  freezesBreachersOnly?: boolean
  /** Goes through the bodies it meets instead of bursting on the first. */
  pierces?: boolean
  /** Pushes away from the gate, not from where it burst. */
  fromGate?: boolean
  /** Ground that goes on burning: how long, and damage a second. */
  zone?: { time: number; dps: number }
  /** A wave that runs on from where it lands: how far, how fast, half its width. */
  wave?: { run: number; speed: number; half: number }
  /** Gunners look for: the nearest, wall breakers first, or the thickest crowd. */
  wants: 'near' | 'breachers' | 'crowd'
}

export const AMMO: Readonly<Record<AmmoId, Readonly<AmmoSpec>>> = {
  'magma-mortar': {
    id: 'magma-mortar', faction: 'flame', name: 'Magma Mortar', blurb: 'Bursts into a pool that burns whoever stands in it',
    arc: 'high', speed: 23, gravity: 14, damage: 55, radius: 4.2, reload: 6.5, count: 1, every: 0, spread: 0, size: 0.6, kick: 1.1,
    breacherK: 1, knock: 3, burn: 4, zone: { time: 7, dps: 14 }, wants: 'crowd',
  },
  'ember-scattershot': {
    id: 'ember-scattershot', faction: 'flame', name: 'Ember Scattershot', blurb: 'Nine burning coals in a widening cone',
    arc: 'flat', speed: 34, gravity: 14, damage: 13, radius: 1.3, reload: 4.6, count: 9, every: 0, spread: 0.075, size: 0.2, kick: 0.85,
    breacherK: 1, burn: 2, wants: 'near',
  },
  'frost-lance': {
    id: 'frost-lance', faction: 'tide', name: 'Frost Lance Cannon', blurb: 'Freezes wall breakers and slows everybody near them',
    arc: 'flat', speed: 42, gravity: 9, damage: 66, radius: 2.4, reload: 5, count: 1, every: 0, spread: 0, size: 0.5, kick: 0.9,
    breacherK: 1.2, slow: 4, freeze: 2.2, freezesBreachersOnly: true, wants: 'breachers',
  },
  'surge-wave': {
    id: 'surge-wave', faction: 'tide', name: 'Surge Wave Shell', blurb: 'Breaks into a wave that carries a crowd away',
    arc: 'flat', speed: 28, gravity: 14, damage: 38, radius: 3, reload: 6.2, count: 1, every: 0, spread: 0, size: 0.62, kick: 1,
    breacherK: 1, knock: 11, slow: 1.5, wave: { run: 12, speed: 10, half: 3.2 }, wants: 'crowd',
  },
  'shatter-boulder': {
    id: 'shatter-boulder', faction: 'stone', name: 'Shatter Boulder', blurb: 'One heavy rock, made to break siege rams',
    arc: 'flat', speed: 30, gravity: 16, damage: 85, radius: 2.4, reload: 6.4, count: 1, every: 0, spread: 0, size: 0.72, kick: 1.35,
    breacherK: 2.6, knock: 6, stagger: 0.6, wants: 'breachers',
  },
  'quake-mortar': {
    id: 'quake-mortar', faction: 'stone', name: 'Quake Mortar', blurb: 'Shakes the ground and stuns a wide circle',
    arc: 'high', speed: 23, gravity: 14, damage: 34, radius: 7, reload: 7.5, count: 1, every: 0, spread: 0, size: 0.62, kick: 1.2,
    breacherK: 1, launch: 2, stagger: 2, wants: 'crowd',
  },
  'cyclone-push': {
    id: 'cyclone-push', faction: 'gale', name: 'Cyclone Push Cannon', blurb: 'Blasts attackers back from the gate',
    arc: 'flat', speed: 34, gravity: 10, damage: 32, radius: 6.5, reload: 6.4, count: 1, every: 0, spread: 0, size: 0.66, kick: 1,
    breacherK: 1, knock: 16, launch: 5, fromGate: true, wants: 'crowd',
  },
  'razor-volley': {
    id: 'razor-volley', faction: 'gale', name: 'Razor Wind Volley', blurb: 'Five blades of wind that pass through a whole file',
    arc: 'flat', speed: 46, gravity: 5, damage: 20, radius: 0.9, reload: 4.4, count: 5, every: 0.09, spread: 0.045, size: 1.5, kick: 0.4,
    breacherK: 1, pierces: true, wants: 'near',
  },
}

export const AMMO_IDS = Object.keys(AMMO) as readonly AmmoId[]

/** A faction's two; the first is there from the start, the second comes with tier 2 (`cannonTiers.ts`). */
export const FACTION_AMMO: Readonly<Record<FactionId, readonly [AmmoId, AmmoId]>> = {
  flame: ['magma-mortar', 'ember-scattershot'],
  tide: ['frost-lance', 'surge-wave'],
  stone: ['shatter-boulder', 'quake-mortar'],
  gale: ['cyclone-push', 'razor-volley'],
}
