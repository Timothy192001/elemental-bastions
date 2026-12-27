// What this feature adds to a blow, a landing and a throw, in which of the game's fights, and how much of it: every number
// and the pure rules. No page, no three.js, no Web Audio. Tests: combat-impact-polish.test.ts.
import type { FactionId } from '../../bases/core/index.ts'
import type { Cue } from '../../game/element-sfx.ts'

export type Tier = 'low' | 'medium' | 'high'
export const tierFrom = (s: string | undefined): Tier => (s === 'low' || s === 'high' ? s : 'medium')

/** The number the shader knows a faction by. */
export const FACTION: Readonly<Record<FactionId, number>> = { flame: 0, tide: 1, stone: 2, gale: 3 }

/** One on one (Practice, the Duel, both Trials), a base siege (Attack or Defend), the raid on the walkable city (Defend). */
export type Fight = 'duel' | 'siege' | 'raid'
const MATCHES: Readonly<Record<string, Fight>> = { duel: 'duel', trial: 'duel', trial2: 'duel', siege: 'siege' }
/** Which fight a match is, while it is fought. (The raid is no match: raid.ts finds it.) */
export const fightOf = (mode: string, phase: string): Fight | null => (phase === 'play' || phase === 'ending' ? (MATCHES[mode] ?? null) : null)

export type Moment =
  | 'blow' // the player's light or medium blow lands
  | 'heavy' // their heavy one, or the last of a chain
  | 'charged' // a held move's
  | 'parry' // turned aside, by either side
  | 'taken' // the player is struck
  | 'crushed' // ... hard
  | 'bolt' // something small that was thrown lands: a soldier's, a tower's inside the walls
  | 'pot' // a fire pot lands
  | 'shot' // a turret's or a cannon's shot lands
  | 'ram' // the ram meets the gate
  | 'burst' // a move bursts, one on one
  | 'cast' // the player lets a move go

export interface Look {
  /** sparks at full quality, and how far they get (m) */
  readonly sparks: number
  readonly reach: number
  /** how far the shock ring runs (m); 0: none. It stands across the way of the blow, or lies on the ground (`flat`) */
  readonly ring: number
  readonly flat?: true
  /** the flash where they meet, and the tongues of a burst (m) */
  readonly flash: number
  readonly tongues: number
  /** seconds */
  readonly life: number
  /** one of many: it never takes the place of a blow */
  readonly minor?: true
}
/** Where something landed. Each listener has one and fills it anew: a fight makes no objects. */
export interface Hit {
  x: number
  y: number
  z: number
  /** the way it went, 1 long */
  nx: number
  ny: number
  nz: number
  /** height of the ground there */
  floor: number
  /** metres from the hero; 0: at their hands */
  far: number
}
export const newHit = (): Hit => ({ x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 1, floor: 0, far: 0 })

/** Short and thin on purpose: what is there already is broad and bright. */
export const LOOKS = {
  star: { sparks: 9, reach: 0.95, ring: 0, flash: 0.34, tongues: 0, life: 0.2 },
  front: { sparks: 0, reach: 0, ring: 0.95, flash: 0, tongues: 0, life: 0.28 },
  starfront: { sparks: 13, reach: 1.25, ring: 0.95, flash: 0.44, tongues: 0, life: 0.28 },
  clash: { sparks: 0, reach: 0, ring: 0.7, flash: 0.36, tongues: 0, life: 0.22 },
  splash: { sparks: 7, reach: 0.75, ring: 0.5, flash: 0.28, tongues: 0.55, life: 0.32, minor: true },
  spill: { sparks: 12, reach: 1.7, ring: 1.7, flat: true, flash: 0.6, tongues: 1.15, life: 0.42 },
  floor: { sparks: 0, reach: 0, ring: 1.5, flat: true, flash: 0, tongues: 0, life: 0.4 },
} as const satisfies Record<string, Look>
export type LookId = keyof typeof LOOKS

/** What is heard: layers.ts of the sound have the same names. */
export type StackId = 'tick' | 'heavy' | 'landing' | 'bolt' | 'cast'

export interface Does {
  readonly look?: LookId
  readonly sound?: StackId
  /** share of its fight's loudness (`LOUD`), where the game has little or no sound of its own under it */
  readonly loud?: number
  /** how hard the picture trembles, 0-1 */
  readonly shake?: number
  /** the world holds for a breath */
  readonly hold?: true
}
/**
 * All this feature does. Whatever is missing here is missing on purpose: the game or another feature does it already
 * (README.md says which), and twice is worse than once.
 */
export const DOES: Readonly<Record<Fight, Readonly<Partial<Record<Moment, Does>>>>> = {
  duel: {
    blow: { look: 'star', sound: 'tick' },
    heavy: { look: 'front', sound: 'heavy', shake: 0.55 },
    charged: { look: 'front', sound: 'heavy', shake: 0.7 },
    parry: { look: 'clash', sound: 'tick' },
    taken: { look: 'star', sound: 'tick' },
    crushed: { look: 'front', sound: 'heavy', shake: 0.7 },
    burst: { look: 'floor', sound: 'landing', loud: 0.55 },
    cast: { sound: 'cast', loud: 0.7 },
  },
  siege: {
    blow: { sound: 'tick' },
    heavy: { look: 'front', sound: 'heavy', shake: 0.55 },
    charged: { look: 'front', sound: 'heavy', shake: 0.7 },
    parry: { look: 'clash', sound: 'tick' },
    taken: { sound: 'tick' },
    crushed: { look: 'front', sound: 'heavy', shake: 0.7 },
    bolt: { look: 'splash', sound: 'bolt', loud: 0.4 },
    shot: { sound: 'landing', loud: 0.6, shake: 1 },
    cast: { sound: 'cast', loud: 0.7 },
  },
  raid: {
    blow: { look: 'star', sound: 'tick', hold: true },
    heavy: { look: 'starfront', sound: 'heavy', shake: 0.7 },
    charged: { look: 'starfront', sound: 'heavy', shake: 0.8 },
    taken: { look: 'star', sound: 'tick', shake: 0.5 },
    pot: { look: 'spill', sound: 'landing', shake: 0.8 },
    shot: { sound: 'landing', shake: 0.8 },
    ram: { sound: 'heavy', shake: 1 },
    cast: { sound: 'cast' },
  },
}
const QUIET: Does = { sound: 'landing', loud: 0.55 }
/** Under a burst of Flame's or Stone's the game lays a ring itself, and on the Duel's own field two features lay one under every
 *  burst (astra-battlefield-fx-v6, astra-combat-realism): there it is only heard. */
export const doesIn = (fight: Fight, mode: string, m: Moment, f: FactionId): Does | undefined =>
  m === 'burst' && (mode === 'duel' || f === 'flame' || f === 'stone') ? QUIET : DOES[fight][m]

/** Share of the sparks by quality, and what Reduce motion leaves of them (no flash and no trembling then either). */
export const SHARE: Readonly<Record<Tier, number>> = { low: 0.55, medium: 0.8, high: 1 }
export const CALM = 0.6
/** Landings further from the camera than this are not drawn (m), nor more than so many of them in one frame. */
export const SEEN: Readonly<Record<Tier, number>> = { low: 28, medium: 40, high: 52 }
export const MOST = { minor: 3, major: 4 } as const

/** Seconds until the next look of its kind: a stream that strikes ten times a second is not ten hits to the eye. */
export const WAIT: Readonly<Record<LookId, number>> = { star: 0.07, front: 0.15, starfront: 0.15, clash: 0.12, splash: 0, spill: 0, floor: 0.16 }

/** Says whether a look may be drawn now. What lands in one and the same frame only has `MOST` to mind. */
export class Pace {
  private now = 0
  private major = 0
  private minor = 0
  private readonly last: Record<LookId, number> = { star: -9, front: -9, starfront: -9, clash: -9, splash: -9, spill: -9, floor: -9 }

  /** Once a frame, before anything lands. */
  step(dt: number): void {
    this.now += dt
    this.major = this.minor = 0
  }

  ask(id: LookId): boolean {
    const minor = 'minor' in LOOKS[id]
    if (minor ? this.minor >= MOST.minor : this.major >= MOST.major) return false
    const since = this.now - this.last[id]
    if (since > 0 && since < WAIT[id]) return false
    this.last[id] = this.now
    if (minor) this.minor++
    else this.major++
    return true
  }
}

/** How much larger a hit is: the last of a chain, and a held move by how long it was held (0-1). */
export const sizeOf = (finisher: boolean, charge: number): number => (charge > 0 ? 1.1 + 0.45 * charge : finisher ? 1.18 : 1)

/** 1 up to `full` metres away, 0 from `none` on. */
export function nearness(d: number, full: number, none: number): number {
  const u = Math.min(1, Math.max(0, (none - d) / (none - full)))
  return u * u * (3 - 2 * u)
}
/** How far off (m) a landing still trembles, and how far off each is heard: all of it up to the first, nothing from the second. */
export const NEAR = { shake: [3.5, 17], sound: [5, 34], bolt: [3, 22], own: [14, 72], cast: [3, 6.5] } as const satisfies Record<string, readonly [number, number]>
const HEARD: Readonly<Partial<Record<Moment, readonly [number, number]>>> = {
  bolt: NEAR.bolt,
  // (the player's own blows also from up on the wall)
  blow: NEAR.own, heavy: NEAR.own, charged: NEAR.own,
  // (a wall goes up a few steps in front of whoever raises it; what goes off further away is no throw of theirs)
  cast: NEAR.cast,
}
export const heardFrom = (m: Moment): readonly [number, number] => HEARD[m] ?? NEAR.sound

// ---- the tremble ----

export const SHAKE = {
  /** the most that anything is moved by it, in pixels of the page: the same to the eye on a phone, upright or not, and a desk */
  px: 3,
  /** back and forth a second (a 60 Hz picture still shows three steps of each), and the time in which it dies to a third (s) */
  hz: 19,
  fade: 0.055,
  /** no more than this is left: it stops */
  least: 0.02,
  /** seconds until the next one, unless that is a good deal harder: a barrage is no earthquake */
  rest: 0.24,
  harder: 1.3,
} as const

/** A short, fast tremble of the view: it turns, so walls and ground are never in its way, and it is over in a fifth of a second. */
export class Tremor {
  /** how far each way, this frame: pixels in the middle of the picture (a roll: as many far out to the side) */
  pitch = 0
  yaw = 0
  roll = 0
  private k = 0
  private t = 0
  private side = 1
  private since = 99
  private last = 0
  readonly made = { shaken: 0 }

  /** What is left of it, 0-1. */
  get left(): number {
    return this.k > 0 ? this.k * Math.exp(-this.t / SHAKE.fade) : 0
  }

  /** `k` 0-1. A weaker one than what is still left changes nothing: they never add up. */
  start(k: number): void {
    if (!(k > SHAKE.least) || k <= this.left || (this.since < SHAKE.rest && k < this.last * SHAKE.harder)) return
    this.k = this.last = Math.min(1, k)
    this.t = this.since = 0
    this.side = -this.side
    this.made.shaken++
  }

  step(dt: number): void {
    this.since += dt
    if (this.k <= 0) return
    const a = this.left
    if (a < SHAKE.least) return this.clear()
    const turn = 2 * Math.PI * SHAKE.hz * this.t
    const most = a * this.side * SHAKE.px
    this.pitch = most * Math.cos(turn)
    this.yaw = most * 0.6 * Math.cos(turn * 0.83 + 1.1)
    this.roll = most * 0.7 * Math.sin(turn * 0.71 + 0.4)
    this.t += dt
  }

  clear(): void {
    this.k = this.pitch = this.yaw = this.roll = 0
  }
}

// ---- the hold ----

export const HOLD = {
  /** seconds of a blow of the raid's that is not heavy: a frame (combat-feel-hitstop holds the heavy ones, 33 ms) */
  time: 0.018,
  /** how fast the world still goes in it */
  speed: 0.1,
  /** seconds from one to the next */
  gap: 0.2,
} as const

/** Slows the raid for a breath, by handing it less time: as much less at any frame rate, and never twice over. */
export class Breath {
  private left = 0
  private since = 99
  readonly made = { held: 0 }

  ask(): void {
    if (this.since < HOLD.gap) return
    this.left = HOLD.time
    this.since = 0
    this.made.held++
  }

  /** The seconds the world may have of a frame of `dt`. */
  take(dt: number): number {
    this.since += dt
    const held = Math.min(this.left, dt)
    this.left -= held
    return dt - held * (1 - HOLD.speed)
  }

  clear(): void {
    this.left = 0
    this.since = 99
  }
}

// ---- what is heard ----

/** The game's own sounds of a move that is let go, and whose they are: 'mine' where every faction's moves use it. (What
 *  lands, breaks or trickles is not in here.) */
export const THROWN: Readonly<Partial<Record<Cue, FactionId | 'mine'>>> = {
  blade: 'mine', quake: 'mine',
  groan: 'stone', 'earth-rumble': 'stone', 'earth-pillar': 'stone', 'earth-spikes': 'stone', 'earth-slab': 'stone',
  wave: 'tide', hiss: 'tide', 'water-wave': 'tide', 'water-jet': 'tide', 'ice-freeze': 'tide',
  ignite: 'flame', 'fire-burst': 'flame', 'fire-crescent': 'flame', 'lightning-crack': 'flame', thunderbolt: 'flame',
  'air-blade': 'gale', 'air-cyclone': 'gale', 'air-updraft': 'gale',
}

/** How loud, by what there is to hear already: a blow one on one or in a siege has ten to twenty sounds of the game's, one
 *  before the city's gate has one or two. (Measured in what comes out of the mixer, with and without: README.md.) */
export const LOUD: Readonly<Record<Fight, number>> = { duel: 2, siege: 2, raid: 1 }

export const CAP = {
  /** sources of ours at once: a stack that finds less room plays its first layers only */
  voices: 8,
  /** seconds before the next of its kind; a harder one does not wait */
  gap: { hit: 0.07, bolt: 0.12, cast: 0.28 },
  /** a sound of a move smaller than this is a trickle, not a throw (a jab's flame is 0.5; a kick that lands, 0.45, is a blow) */
  cast: 0.5,
  /** a blow this soon after a throw's snap is the same moment to the ear (s) */
  same: 0.03,
} as const
/** Which wait for each other, and how hard each is. */
export const RANK: Readonly<Record<StackId, readonly [keyof typeof CAP.gap, number]>> = {
  tick: ['hit', 1], landing: ['hit', 2], heavy: ['hit', 3], bolt: ['bolt', 1], cast: ['cast', 1],
}
const KINDS = ['hit', 'bolt', 'cast'] as const

/** Says how many layers of a stack may start now. All its places are made up front: it allocates nothing. */
export class Voices {
  private readonly ends = new Float64Array(CAP.voices).fill(-1)
  private readonly last = new Float64Array(KINDS.length).fill(-99)
  private readonly hard = new Float64Array(KINDS.length)
  readonly made = { played: 0, dropped: 0 }

  live(now: number): number {
    let n = 0
    for (let i = 0; i < CAP.voices; i++) if (this.ends[i] > now) n++
    return n
  }

  /** `layers`: how many it has; `now`: the audio clock (s). */
  ask(id: StackId, layers: number, now: number): number {
    const kind = RANK[id][0]
    const rank = RANK[id][1]
    const k = KINDS.indexOf(kind)
    const since = now - this.last[k]
    const room = Math.min(layers, CAP.voices - this.live(now))
    if (room <= 0 || (since < CAP.gap[kind] && rank <= this.hard[k]) || (id === 'cast' && now - this.last[0] < CAP.same)) {
      this.made.dropped++
      return 0
    }
    this.last[k] = now
    this.hard[k] = rank
    this.made.played++
    return room
  }

  /** One layer sounds until `end`. */
  hold(now: number, end: number): void {
    for (let i = 0; i < CAP.voices; i++) {
      if (this.ends[i] > now) continue
      this.ends[i] = end
      return
    }
  }

  clear(): void {
    this.ends.fill(-1)
    this.last.fill(-99)
  }
}

// ---- where a blow went ----

/** Which way a blow went, from the way the picture was knocked by it (undoes hit-feel.ts `kickOnScreen`). */
export function wayOf(yaw: number, right: number, up: number, dip: number, out: { x: number; z: number }): void {
  const ahead = -up / dip
  const x = ahead * Math.sin(yaw) - right * Math.cos(yaw)
  const z = ahead * Math.cos(yaw) + right * Math.sin(yaw)
  const d = Math.sqrt(x * x + z * z)
  out.x = d > 1e-4 ? x / d : Math.sin(yaw)
  out.z = d > 1e-4 ? z / d : Math.cos(yaw)
}

/** Remembers how long a move was held until its blows have landed. `throws` / `thrown`: hold-charge.ts `ChargeView`. */
export class Held {
  private seen = -1
  private left = 0
  private level = 0
  /** seconds; and no more of them in one frame than a match goes on in one: a slow phone's blows land later by the clock */
  static readonly keep = 1.6
  static readonly frame = 0.05

  step(dt: number, v: { readonly throws: number; readonly thrown: number }): void {
    this.left = Math.max(0, this.left - Math.min(Held.frame, dt))
    this.now(v)
  }

  /** The charge behind a hard blow that lands now, 0-1. (Asked in the middle of a frame: a throw may be newer than `step`.) */
  now(v: { readonly throws: number; readonly thrown: number }): number {
    if (this.seen >= 0 && v.throws !== this.seen) {
      this.left = Held.keep
      this.level = Math.min(1, Math.max(0, v.thrown))
    }
    this.seen = v.throws
    return this.left > 0 ? this.level : 0
  }

  clear(): void {
    this.left = 0
  }
}

/** What the raid tells nobody: whose doing a loss of health was, and how hard (health, m). */
export const RAID_BLOW = {
  /** the garrison's arrows, spears and staffs take at most 24: what takes more is the player's */
  own: 28,
  heavy: 60,
  /** the hero's own fists land this near them; what lands further off was thrown or fired from the wall */
  near: 6.5,
  /** health the hero loses at once: less is a burn */
  hurt: 1.5,
  /** a shell bursts at least this wide (m); its splinters and what the hands throw are smaller or told by whom they hit */
  shell: 3,
} as const

/** A burst smaller than this (the game's own measure, 1 = a big move's) lays no ring. */
export const BURST = { least: 0.5 } as const
