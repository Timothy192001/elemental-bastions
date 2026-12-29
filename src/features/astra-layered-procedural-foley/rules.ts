// Layered procedural Foley, the rules (pure: no page, no Web Audio, no three.js). When a heel or a ball of the foot
// really comes down, how loud each layer of a step is on each ground, how much the clothes and plates rustle for the
// way the limbs move, which of the game's sounds is a move being thrown, and what a blow does to the low end.
// Tested in tests/astra-layered-procedural-foley.vitest.ts.
import type { FactionId } from '../../bases/core/index.ts'
import type { OutfitTier } from '../../game/character-design.ts'
import type { Cue } from '../../game/element-sfx.ts'
import type { Surface } from '../../game/footsteps.ts'
import type { HitTier } from '../../game/hit-feel.ts'

/** What a boot can come down on, as the ear hears it. */
export type Ground = 'stone' | 'dirt' | 'grass' | 'wood' | 'water' | 'gravel'

/** The game's surfaces (footsteps.ts) and the walkable city's (dirt, stone, wood). */
export function groundOf(s: Surface | string): Ground {
  switch (s) {
    case 'stone':
    case 'dirt':
    case 'grass':
    case 'wood':
    case 'water':
      return s
    case 'lavaRock':
      return 'gravel'
    default:
      return 'dirt'
  }
}

export const FOLEY = {
  /** voices of ours at once: phones and Low quality get fewer */
  voices: { full: 10, light: 6 },
  /** takes of every one-shot, played in turn with a little pitch between them */
  takes: 3,
  /** loudness of a layer at level 1 before the mixer (the game's own steps sit at 0.03 to 0.09) */
  gain: 0.07,
  /** one layer is never louder than this many times `gain` */
  most: 1.6,
  /** s between two sounds of one kind (sixty foes in a frame are one sound to the ear) */
  gap: 0.045,
  contact: {
    /** m/s: a heel or ball faster than this swings, slower than `still` stands (a planted foot does not move at all) */
    moving: 0.45,
    still: 0.14,
    /** s it has to have swung before it can come down: a twitch is no step */
    swung: 0.07,
    /** m/s it was falling at, at least, in the moment before it stopped: a foot at the top of a jump only stops rising */
    falling: 0.12,
    /** s the fall is remembered for */
    fallMemory: 0.12,
    /** s between two falls of one boot */
    gap: 0.2,
    /** s after the first part of a foot came down in which the other part is the same step */
    pair: 0.3,
    /** m/s of the body: slower, a step is a shuffle in the stance */
    still_body: 0.35,
    /** s of quiet after a landing, a roll and a jump, which have sounds of their own */
    quiet: { land: 0.2, roll: 0.5, jump: 0.12 },
    /** s a jump is taken to last at most, when no landing is heard */
    aloft: 2.5,
  },
  rustle: {
    /** relative limb speed (m/s) at which cloth starts to sound, and at which it is full */
    from: 0.55,
    full: 5.2,
    /** s to swell and to settle */
    attack: 0.05,
    release: 0.22,
    /** level of the loop at full, before the outfit's share */
    level: 0.55,
    /** the band the loop is heard through: dull when slow, brighter when fast (Hz) */
    hz: [620, 3100] as const,
    /** s between two changes of its level on the audio thread */
    every: 1 / 20,
    /** s with nobody to hear before the loop is stopped */
    idle: 2,
  },
  /** a sleeve snapping: a hand faster than this against the hips (m/s), and slower again before the next */
  flap: { on: 5.6, off: 3.2, gap: 0.24 },
  /** a move's whoosh: the game's sound must be this big, and the next waits */
  cast: { from: 0.4, gap: 0.22 },
  /** s between two impacts of ours */
  impact: { gap: 0.07 },
} as const

/** How much the plates and the cloth of each outfit say. */
export const ARMOUR: Readonly<Record<OutfitTier | 'city', number>> = { robes: 0.12, battlegear: 0.6, samurai: 1, city: 0.08 }
export const CLOTH: Readonly<Record<OutfitTier | 'city', number>> = { robes: 1, battlegear: 0.8, samurai: 0.62, city: 1 }

export type SoundId =
  | 'heel-stone' | 'toe-stone' | 'grit-stone'
  | 'heel-dirt' | 'toe-dirt' | 'crumble-dirt'
  | 'heel-grass' | 'swish-grass'
  | 'heel-wood' | 'creak-wood'
  | 'slosh-water' | 'crunch-gravel'
  | 'scuff' | 'jingle' | 'strap' | 'flap' | 'tumble'
  | 'whoosh-flame' | 'whoosh-tide' | 'whoosh-stone' | 'whoosh-gale'
  | 'sub-boom' | 'thud-body' | 'debris-stone' | 'debris-dirt'

/** One-shots, in the order they are made (the steps and the blows first: they are heard most). */
export const SOUND_IDS: readonly SoundId[] = [
  'heel-stone', 'heel-dirt', 'heel-grass', 'toe-stone', 'toe-dirt', 'grit-stone', 'crumble-dirt', 'sub-boom', 'thud-body',
  'whoosh-flame', 'whoosh-tide', 'whoosh-stone', 'whoosh-gale', 'jingle', 'strap', 'flap', 'scuff', 'swish-grass',
  'heel-wood', 'creak-wood', 'slosh-water', 'crunch-gravel', 'tumble', 'debris-stone', 'debris-dirt',
]
/** The index of a sound in `SOUND_IDS`, without a search on the way. */
export const SOUND_INDEX: Readonly<Record<SoundId, number>> = Object.fromEntries(SOUND_IDS.map((id, i) => [id, i])) as Record<SoundId, number>

/** The layers of a step on each ground: the first strike, the other half of the foot, and the ground's own texture. */
export interface StepLayers {
  heel: SoundId
  toe: SoundId
  texture: SoundId | null
  /** loudness of each at level 1 */
  heelK: number
  toeK: number
  textureK: number
  /** s after the strike the texture comes */
  textureAt: number
}
export const STEP_LAYERS: Readonly<Record<Ground, StepLayers>> = {
  stone: { heel: 'heel-stone', toe: 'toe-stone', texture: 'grit-stone', heelK: 0.9, toeK: 0.55, textureK: 0.45, textureAt: 0.012 },
  dirt: { heel: 'heel-dirt', toe: 'toe-dirt', texture: 'crumble-dirt', heelK: 1, toeK: 0.5, textureK: 0.55, textureAt: 0.01 },
  grass: { heel: 'heel-grass', toe: 'toe-dirt', texture: 'swish-grass', heelK: 0.75, toeK: 0.3, textureK: 0.6, textureAt: 0 },
  wood: { heel: 'heel-wood', toe: 'toe-stone', texture: 'creak-wood', heelK: 0.85, toeK: 0.45, textureK: 0.3, textureAt: 0.03 },
  water: { heel: 'slosh-water', toe: 'slosh-water', texture: null, heelK: 0.8, toeK: 0.25, textureK: 0, textureAt: 0 },
  gravel: { heel: 'heel-dirt', toe: 'toe-stone', texture: 'crunch-gravel', heelK: 0.7, toeK: 0.4, textureK: 0.9, textureAt: 0.006 },
}

const clamp01 = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0)
const ramp = (v: number, from: number, to: number): number => clamp01((v - from) / (to - from))

/** How hard a foot comes down: by how fast the body goes (m/s) and how fast the foot fell (m/s). A slow walk is soft,
 *  a sprint is hard, and a foot dropped from high is louder than one set down. */
export function stepLoud(body: number, fell: number): number {
  const pace = 0.32 + 0.5 * ramp(body, 0.4, 4.2) + 0.3 * ramp(body, 4.2, 9)
  return pace * (0.75 + 0.45 * ramp(fell, 0.15, 2.2))
}

/** A fast runner lands on the ball of the foot: the heel's share of a step at that speed. */
export const heelShare = (body: number): number => 1 - 0.7 * ramp(body, 4, 8.5)

// ---- a foot coming down ----

/** What `BootContact.step` saw: nothing, the first part of a foot down (heel or ball), or the second. */
export const FALL = { none: 0, first: 1, second: 2 } as const

/** One part of a boot (the heel's ankle or the ball): moving, or standing where it was put. A planted foot does not move
 *  in the world at all (the game's legs hold it there), so this needs no ground height, works on any slope, and never
 *  hears a foot that only stopped rising. */
export class FootPart {
  private x = NaN
  private y = NaN
  private z = NaN
  /** s it has moved for, and how fast it was falling a moment ago */
  private moved = 0
  private fell = 0
  private fellFor = 0
  speed = 0
  /** the fall it came down with, m/s */
  landedAt = 0

  /** True in the frame it comes down. */
  step(dt: number, x: number, y: number, z: number): boolean {
    const c = FOLEY.contact
    const first = this.x !== this.x
    const dx = x - this.x
    const dy = y - this.y
    const dz = z - this.z
    this.x = x
    this.y = y
    this.z = z
    if (first || !(dt > 0)) return false
    const s = Math.sqrt(dx * dx + dy * dy + dz * dz) / dt
    // (a body moved away by the game in one go, a respawn: no step)
    if (s > 40) {
      this.moved = 0
      return false
    }
    this.speed = s
    const down = -dy / dt
    if (down > this.fell || this.fellFor > c.fallMemory) {
      this.fell = down > 0 ? down : 0
      this.fellFor = 0
    } else this.fellFor += dt
    if (s > c.moving) {
      this.moved += dt
      return false
    }
    if (s < c.still && this.moved >= c.swung) {
      this.moved = 0
      if (this.fell < c.falling) return false
      this.landedAt = this.fell
      return true
    }
    if (s < c.still) this.moved = 0
    return false
  }

  reset(): void {
    this.x = this.y = this.z = NaN
    this.moved = this.fell = this.fellFor = this.speed = this.landedAt = 0
  }
}

/** A boot: its heel and its ball, and which of them came down first. */
export class BootContact {
  readonly heel = new FootPart()
  readonly ball = new FootPart()
  /** which came down first in the last step: 0 heel, 1 ball */
  first = 0
  /** m/s the step came down with */
  fell = 0
  /** heel and ball came down together: a flat foot, nothing follows */
  flat = false
  private since = 99
  private open = false
  private wait = 0

  /** Each frame with the heel (ankle) and the ball of the foot where they are now. */
  step(dt: number, hx: number, hy: number, hz: number, bx: number, by: number, bz: number): number {
    const c = FOLEY.contact
    this.since += dt
    const heel = this.heel.step(dt, hx, hy, hz)
    const ball = this.ball.step(dt, bx, by, bz)
    if (this.open) {
      this.wait += dt
      if (this.wait > c.pair) this.open = false
      else if ((this.first === 0 && ball) || (this.first === 1 && heel)) {
        this.open = false
        return FALL.second
      }
    }
    if (!(heel || ball) || this.since < c.gap) return FALL.none
    this.since = 0
    this.first = heel ? 0 : 1
    this.fell = heel ? this.heel.landedAt : this.ball.landedAt
    // (both at once: a flat foot, nothing to follow)
    this.flat = heel && ball
    this.open = !this.flat
    this.wait = 0
    return FALL.first
  }

  reset(): void {
    this.heel.reset()
    this.ball.reset()
    this.since = 99
    this.open = this.flat = false
  }
}

// ---- cloth and plates ----

/** The rustle of what is worn, from how fast the limbs move against the hips. One number a frame, eased. */
export class Rustle {
  level = 0
  /** the band's middle, Hz */
  hz: number = FOLEY.rustle.hz[0]

  /** `arms`, `legs`: mean speed of hands and feet against the hips (m/s). */
  step(dt: number, arms: number, legs: number): number {
    const r = FOLEY.rustle
    const e = 0.62 * arms + 0.38 * legs
    const want = Math.pow(ramp(e, r.from, r.full), 0.85)
    const tc = want > this.level ? r.attack : r.release
    this.level += (want - this.level) * (1 - Math.exp(-dt / tc))
    this.hz = r.hz[0] + (r.hz[1] - r.hz[0]) * ramp(e, r.from, r.full * 1.3)
    return this.level
  }

  reset(): void {
    this.level = 0
    this.hz = FOLEY.rustle.hz[0]
  }
}

/** A sleeve snaps when a hand goes fast past the hips, once, until it has slowed again. */
export class Flap {
  private armed = true
  private since = 99

  /** The loudness of the snap, or 0. */
  step(dt: number, hand: number): number {
    const f = FOLEY.flap
    this.since += dt
    if (hand < f.off) this.armed = true
    if (!this.armed || hand < f.on || this.since < f.gap) return 0
    this.armed = false
    this.since = 0
    return 0.55 + 0.45 * ramp(hand, f.on, f.on * 2)
  }

  reset(): void {
    this.armed = true
    this.since = 99
  }
}

// ---- moves and blows ----

/** The game's sounds of a move being let go, and whose element its whoosh has: 'mine' for the one being played. */
export const CAST_OF: Readonly<Partial<Record<Cue, FactionId | 'mine'>>> = {
  quake: 'mine', thump: 'gale', blade: 'gale', 'air-blade': 'gale', 'air-cyclone': 'gale', 'air-updraft': 'gale',
  groan: 'stone', 'earth-rumble': 'stone', 'earth-pillar': 'stone', 'earth-spikes': 'stone', 'earth-slab': 'stone',
  pull: 'tide', hiss: 'tide', wave: 'tide', 'water-wave': 'tide', 'water-jet': 'tide', 'ice-freeze': 'tide',
  ignite: 'flame', 'fire-burst': 'flame', 'fire-crescent': 'flame', 'lightning-crack': 'flame', thunderbolt: 'flame',
}
export const WHOOSH: Readonly<Record<FactionId, SoundId>> = { flame: 'whoosh-flame', tide: 'whoosh-tide', stone: 'whoosh-stone', gale: 'whoosh-gale' }

/** The whoosh under a move: which, or null. A move that lets go of five things at once is one whoosh. */
export class CastGate {
  private at = -99

  ask(cue: Cue, size: number, now: number, mine: FactionId): SoundId | null {
    const of = size >= FOLEY.cast.from ? CAST_OF[cue] : undefined
    if (!of || now - this.at < FOLEY.cast.gap) return null
    this.at = now
    return WHOOSH[of === 'mine' ? mine : of]
  }

  clear(): void {
    this.at = -99
  }
}

/** What a blow puts under the game's own bass: the deep boom of the ground and chest, the body's thud, the plates'
 *  shudder (theirs, when the blow is on the player). */
export interface Impact { boom: number; thud: number; shudder: number }
export const LANDED: Readonly<Record<HitTier, Impact>> = {
  light: { boom: 0, thud: 0.3, shudder: 0 },
  medium: { boom: 0.38, thud: 0.6, shudder: 0 },
  heavy: { boom: 0.8, thud: 0.85, shudder: 0 },
  finisher: { boom: 1.15, thud: 1, shudder: 0 },
}
export const TAKEN: Readonly<Record<HitTier, Impact>> = {
  light: { boom: 0, thud: 0.45, shudder: 0.35 },
  medium: { boom: 0.42, thud: 0.7, shudder: 0.6 },
  heavy: { boom: 0.9, thud: 0.9, shudder: 0.9 },
  finisher: { boom: 1.2, thud: 1, shudder: 1 },
}

/** The ground's answer to a landing: debris that scatters and settles. */
export const DEBRIS: Readonly<Record<Ground, SoundId | null>> = {
  stone: 'debris-stone', gravel: 'debris-stone', dirt: 'debris-dirt', grass: 'swish-grass', wood: 'creak-wood', water: 'slosh-water',
}

/** Keeps the voices of ours few: so many at once, a kind not again within `FOLEY.gap`. Allocates nothing. */
export class VoiceGate {
  private readonly last = new Float64Array(SOUND_IDS.length).fill(-99)

  /** May `id` start at `now` (s)? */
  ask(id: SoundId, now: number): boolean {
    const i = SOUND_INDEX[id]
    if (now - this.last[i] < FOLEY.gap) return false
    this.last[i] = now
    return true
  }

  clear(): void {
    this.last.fill(-99)
  }
}
