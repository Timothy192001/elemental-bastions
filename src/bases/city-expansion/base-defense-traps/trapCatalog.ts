// The traps a player can build round the War Gate: what each costs, the ground it takes and what it does. Pure data.
//
// Metres and seconds. Yaw is the game's: 0 looks along +z, `atan2(x, z)`. A trap's front is +z in its own frame.
import type { Cue } from '../../../game/element-sfx.ts'
import type { FactionId, Resources } from '../../core/index.ts'

export type DefenseTrapKind = 'spike-barricade' | 'frost-slick' | 'ember-pit' | 'gust-vent'
export const DEFENSE_TRAP_KINDS: readonly DefenseTrapKind[] = ['spike-barricade', 'frost-slick', 'ember-pit', 'gust-vent']

/** A box of half sizes `hx`, `hz` with everything within `r` of it: a circle when both are 0. */
export interface TrapArea {
  hx: number
  hz: number
  r: number
}

export interface DefenseTrapSpec {
  name: string
  faction: FactionId
  /** One line for the build menu. */
  about: string
  cost: Readonly<Resources>
  /** The ground it stands on. */
  footprint: Readonly<TrapArea>
  /** An enemy whose body reaches in here sets it off. */
  trigger: Readonly<TrapArea>
  /** Everybody whose body reaches in here is hit. */
  reach: Readonly<TrapArea>
  /** Seconds to build it while a wave is running. */
  setup: number
  /** Seconds from being stepped on to going off. */
  fuse: number
  /** Seconds it stays on. */
  active: number
  /** Seconds between two hits while it is on; 0: one hit, as it goes off. */
  every: number
  /** Seconds from going out until it is armed again. */
  cooldown: number
  /** Damage to each body, every hit. */
  damage: number
  /** `share` of their speed lost while in reach, and for `linger` seconds after. `always`: also when it is not on. */
  slow: { readonly share: number; readonly linger: number; readonly always: boolean } | null
  /** Speed upward, m/s, for bodies that can leave the ground. */
  launch: number
  /** Shove, m/s; 22 and up floors a siege soldier (`REACT.down.knock`). */
  knock: number
  /** Where the shove goes: away from its middle, or the way it faces. */
  shove: 'out' | 'forward'
  /** Stands up out of the ground: the peaceful city walks round it, and it may not close the way to the gate. */
  solid: boolean
  /** The game's own sounds, for `audio.element`. */
  sounds: { readonly trigger: Cue; readonly fire: Cue }
}

const round = (r: number): TrapArea => ({ hx: 0, hz: 0, r })
const box = (hx: number, hz: number, r = 0): TrapArea => ({ hx, hz, r })

/** Set against a siege soldier's 100 health and 5.2 m/s. They come back again and again, so one hit is less than a
 *  one-shot field trap's (`siege/defense/traps`). First guesses: not played yet. */
export const DEFENSE_TRAPS: Readonly<Record<DefenseTrapKind, Readonly<DefenseTrapSpec>>> = {
  'spike-barricade': {
    name: 'Spike Barricade', faction: 'stone',
    about: 'Bogs down whoever climbs it, and drives stone spikes up under them.',
    cost: { gold: 140, essence: 10 },
    footprint: box(2.4, 1.1), trigger: box(2.4, 1, 0.1), reach: box(2.4, 1.1, 0.4),
    setup: 5, fuse: 0.25, active: 1.1, every: 0, cooldown: 6,
    damage: 32, slow: { share: 0.4, linger: 0.3, always: true }, launch: 4, knock: 5, shove: 'out', solid: true,
    sounds: { trigger: 'groan', fire: 'quake' },
  },
  'frost-slick': {
    name: 'Frost Slick', faction: 'tide',
    about: 'Ice races over the ground: everyone on it loses most of their speed.',
    cost: { gold: 110, essence: 25 },
    footprint: round(2.4), trigger: round(2), reach: round(3),
    setup: 4, fuse: 0.3, active: 6, every: 1, cooldown: 9,
    damage: 3, slow: { share: 0.6, linger: 1.2, always: false }, launch: 0, knock: 0, shove: 'out', solid: false,
    sounds: { trigger: 'pull', fire: 'crack' },
  },
  'ember-pit': {
    name: 'Ember-Oil Pit', faction: 'flame',
    about: 'A pit of black oil over live embers. It burns for as long as they stay in it.',
    cost: { gold: 160, essence: 20 },
    footprint: round(2), trigger: round(1.5), reach: round(2.1),
    setup: 5, fuse: 0.45, active: 5, every: 0.5, cooldown: 12,
    damage: 8, slow: { share: 0.25, linger: 0.4, always: false }, launch: 0, knock: 0, shove: 'out', solid: false,
    sounds: { trigger: 'crumble', fire: 'ignite' },
  },
  'gust-vent': {
    name: 'Gust Vent', faction: 'gale',
    about: 'A louvred plate over a wind shaft. Throws everyone on it the way it faces.',
    cost: { gold: 120, essence: 30 },
    footprint: box(1.5, 1.5), trigger: box(1.3, 1.3), reach: box(1.5, 1.5, 0.4),
    setup: 4, fuse: 0.15, active: 0.9, every: 0, cooldown: 8,
    damage: 6, slow: null, launch: 7, knock: 24, shove: 'forward', solid: false,
    sounds: { trigger: 'rustle', fire: 'thump' },
  },
}

export const isDefenseTrapKind = (v: unknown): v is DefenseTrapKind => typeof v === 'string' && Object.hasOwn(DEFENSE_TRAPS, v)

/** How much of its price comes back when a trap is taken down. */
export const TRAP_REFUND = 0.5

export function trapRefund(kind: DefenseTrapKind): Resources {
  const { gold, essence } = DEFENSE_TRAPS[kind].cost
  return { gold: Math.floor(gold * TRAP_REFUND), essence: Math.floor(essence * TRAP_REFUND) }
}

/** A trap where it stands. */
export interface PlacedTrap {
  readonly id: number
  readonly kind: DefenseTrapKind
  readonly x: number
  readonly z: number
  readonly yaw: number
}

/** Whether a body `pad` metres round at (x, z) reaches into a trap's area. */
export function inTrapArea(t: Pick<PlacedTrap, 'x' | 'z' | 'yaw'>, area: TrapArea, x: number, z: number, pad = 0): boolean {
  const dx = x - t.x
  const dz = z - t.z
  const s = Math.sin(t.yaw)
  const c = Math.cos(t.yaw)
  const ox = Math.max(0, Math.abs(dx * c - dz * s) - area.hx)
  const oz = Math.max(0, Math.abs(dx * s + dz * c) - area.hz)
  return ox * ox + oz * oz <= (area.r + pad) ** 2
}
