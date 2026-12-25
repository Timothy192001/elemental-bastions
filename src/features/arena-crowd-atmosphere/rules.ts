// Pure: where the stands and their places are, how a blow is judged, and how each faction's supporters feel about it.
import { FACTION_COLORS, clamp, makeRng, type FactionId } from '../../bases/core/index.ts'

/** The four stands in turn, and the order the shaders count the factions in (feeling.ts, pennants.ts). */
export const SIDES: readonly FactionId[] = ['stone', 'tide', 'flame', 'gale']

/** The factions' colours as dyed wool takes them: duller and darker than on armour. sRGB 0xrrggbb. */
const dyed = (hex: number, keep: number, light: number): number => {
  const rgb = [16, 8, 0].map((s) => (hex >> s) & 255)
  const grey = rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11
  return rgb.reduce((n, c) => n * 256 + Math.round(clamp((grey + (c - grey) * keep) * light, 0, 255)), 0)
}
export const CLOTH = Object.fromEntries(SIDES.map((f) => {
  const { main, dark, accent } = FACTION_COLORS[f]
  return [f, { main: dyed(main, 0.72, 0.8), dark: dyed(dark, 0.8, 0.9), accent: dyed(accent, 0.62, 0.92) }]
})) as Record<FactionId, { main: number; dark: number; accent: number }>

export type Tier = 'low' | 'medium' | 'high'
export const tierFrom = (s: string | undefined): Tier => (s === 'low' || s === 'high' ? s : 'medium')

/** How many spectators there are, and how many puffs of dust may hang in the air. */
export const PEOPLE: Readonly<Record<Tier, number>> = { low: 340, medium: 540, high: 760 }
export const PUFFS: Readonly<Record<Tier, number>> = { low: 28, medium: 56, high: 96 }

// ---- the stands ------------------------------------------------------------------------------------------------------

/** Four stands between the court's four ways in. Outside the ring (22 m, and the camera behind a fighter at its edge) and
 *  its columns (29 m), before the ruined houses. */
export const STAND = {
  /** the first row's front edge from the middle, a row's depth, and how much higher each is than the one before (m) */
  from: 33,
  depth: 1.15,
  rise: 0.62,
  /** the first row's floor over the highest ground under the stand */
  floor: 0.75,
  rows: 5,
  /** fewer rows than this are not worth building (a ruin stands behind) */
  least: 2,
  /** half the angle a stand takes (rad), and into how many bays it is built */
  half: 0.52,
  bays: 7,
  /** a place's width along the bench (m) */
  place: 0.68,
  /** clear ground to a ruin (m) */
  gap: 0.6,
  /** the front wall over the first row's floor */
  wall: 0.8,
} as const

/** One bay: a straight piece of a stand, `rows` deep, facing the middle. `a`: its angle (x = sin a, z = cos a). */
export interface Bay {
  readonly faction: FactionId
  readonly a: number
  readonly rows: number
  /** width along the front (m), and the height of the first row's floor */
  readonly width: number
  readonly y: number
  /** the lowest ground under it: the posts and the skirt reach down to it */
  readonly foot: number
}

type Height = (x: number, z: number) => number
/** Is there something in the way within `r` of (x, z)? */
type Taken = (x: number, z: number, r: number) => boolean

/** The middle of a row (0 the first) from the middle of the court. */
export const rowAt = (row: number): number => STAND.from + STAND.depth * (row + 0.5)

export function layBays(ground: Height, taken: Taken): Bay[] {
  const out: Bay[] = []
  const step = (STAND.half * 2) / STAND.bays
  SIDES.forEach((faction, side) => {
    const mid = Math.PI / 4 + (side * Math.PI) / 2
    const angles = Array.from({ length: STAND.bays }, (_, i) => mid - STAND.half + step * (i + 0.5))
    // one floor for the whole stand, so its rows run on from bay to bay
    let top = -Infinity
    const foots = angles.map((a) => {
      let low = Infinity
      for (let e = -1; e <= 1; e++) for (let r = 0; r <= STAND.rows; r++) {
        const d = STAND.from + r * STAND.depth
        const y = ground(Math.sin(a + (e * step) / 2) * d, Math.cos(a + (e * step) / 2) * d)
        low = Math.min(low, y)
        top = Math.max(top, y)
      }
      return low
    })
    angles.forEach((a, i) => {
      let rows = 0
      while (rows < STAND.rows && !taken(Math.sin(a) * rowAt(rows), Math.cos(a) * rowAt(rows), STAND.depth / 2 + STAND.gap)) rows++
      if (rows < STAND.least) return
      // (as wide as the front is from corner to corner; the wedge that opens behind is closed by the rows' own width)
      out.push({ faction, a, rows, width: 2 * STAND.from * Math.tan(step / 2), y: top + STAND.floor, foot: foots[i] })
    })
  })
  return out
}

/** How wide a bay is at `d` metres from the middle: a wedge, so the bays meet at every row. */
export const widthAt = (bay: Bay, d: number): number => (bay.width * d) / STAND.from

/** Somebody's place: feet at (x, y, z), looking along `yaw`. */
export interface Seat {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly yaw: number
  /** the faction they cheer for */
  readonly fan: FactionId
  /** 0-1, their own: when they start, how high they hop, what they wear */
  readonly seed: number
  readonly tall: number
  /** 0-1: the shade of their skin and hair */
  readonly shade: number
  /** holds a small pennant */
  readonly flag: boolean
}

/** Every `n`th one of the first `PEOPLE.low` holds a pennant, so all of them are there on every tier. */
const FLAG_EVERY = 5
/** this share sits among another faction's supporters */
const GUESTS = 0.14

/** At most `most` places, in an order that thins evenly: any first part of it is spread over all the stands. */
export function seatPeople(bays: readonly Bay[], most: number, seed = 5077): Seat[] {
  const rnd = makeRng(seed)
  const spots: { x: number; y: number; z: number; yaw: number; fan: FactionId }[] = []
  for (const bay of bays) for (let row = 0; row < bay.rows; row++) {
    const d = rowAt(row)
    const wide = widthAt(bay, d) - 0.3
    const n = Math.floor(wide / STAND.place)
    for (let i = 0; i < n; i++) {
      const along = (i + 0.5 - n / 2) * STAND.place + (rnd() - 0.5) * 0.16
      const deep = d + (rnd() - 0.5) * 0.18
      spots.push({
        x: Math.sin(bay.a) * deep + Math.cos(bay.a) * along,
        y: bay.y + row * STAND.rise,
        z: Math.cos(bay.a) * deep - Math.sin(bay.a) * along,
        yaw: bay.a + Math.PI + (rnd() - 0.5) * 0.4,
        fan: rnd() < GUESTS ? SIDES[Math.floor(rnd() * 4)] : bay.faction,
      })
    }
  }
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[spots[i], spots[j]] = [spots[j], spots[i]]
  }
  return spots.slice(0, most).map((s, i) => ({ ...s, seed: rnd(), tall: 0.9 + rnd() * 0.17, shade: rnd(), flag: i < PEOPLE.low && i % FLAG_EVERY === 0 }))
}

// ---- a blow ----------------------------------------------------------------------------------------------------------

export const BLOW = {
  /** a blow that takes this share of the whole health is a big one, and one of `full` as big as they are shown */
  big: 0.1,
  full: 0.26,
  /** after a heavy, charged or surging move this much is enough, for this long (s): a charge may be held 1.4 s */
  heavy: 0.045,
  heavyFor: 2.4,
  /** and less than this is never one */
  every: 1 / 30,
} as const

/** The happenings of the fight's own log after which the next blow is a heavy one. */
const HEAVY: ReadonlySet<string> = new Set(['heavy', 'surge-strike', 'ultimate', 'drop-start', 'ending'])
export const isHeavy = (kind: string): boolean => HEAVY.has(kind)

/** 0: not worth getting up for; else 0.35-1, how big a blow of `share` of the whole health was. `charge` 0-1: how long its
 *  move had been held back, which the crowd has seen: never less of a cheer than that. */
export function bigness(share: number, heavy: boolean, charge = 0): number {
  const least = heavy || charge > 0 ? BLOW.heavy : BLOW.big
  if (!(share >= least)) return 0
  return Math.max(0.35 + 0.65 * clamp((share - least) / (BLOW.full - least), 0, 1), 0.35 + 0.5 * clamp(charge, 0, 1))
}

// ---- the mood --------------------------------------------------------------------------------------------------------

export const MOOD = {
  /** 1/s they get up with, and seconds a full cheer / a groan takes to die down */
  quick: 9,
  cheer: 3.2,
  groan: 2.4,
  /** how much of a blow's size those who back neither fighter show */
  neutral: 0.72,
  /** a round won, and a knockout: seconds the winner's side stays up */
  ko: 5.5,
  /** the wave that runs round after a knockout: seconds for one round, rounds */
  lap: 2.6,
  laps: 2,
  /** the first cheer of a round */
  start: 0.5,
} as const

/** What each faction's supporters feel, 0-1, in the order of `SIDES`. */
export class CrowdMood {
  readonly cheer = [0, 0, 0, 0]
  readonly groan = [0, 0, 0, 0]
  /** where the wave's crest is (rad), and how high it runs */
  waveAt = 0
  wave = 0
  private readonly up = [0, 0, 0, 0]
  private readonly down = [0, 0, 0, 0]
  private readonly keep = [0, 0, 0, 0]
  private left = 0

  /** `by` struck `on`, `big` 0-1. */
  blow(by: FactionId, on: FactionId, big: number): void {
    if (big <= 0) return
    SIDES.forEach((f, i) => {
      if (f === by) this.up[i] = Math.max(this.up[i], big)
      else if (f === on) this.down[i] = Math.max(this.down[i], big * 0.8)
      else this.up[i] = Math.max(this.up[i], big * MOOD.neutral)
    })
  }

  /** `won` has the round; null: a draw. `ko`: the other one is down, not only out of time. */
  round(won: FactionId | null, lost: FactionId | null, ko: boolean): void {
    SIDES.forEach((f, i) => {
      const sad = f === lost && f !== won
      if (sad) this.down[i] = 1
      this.up[i] = sad ? 0 : f === won ? 1 : ko ? 0.85 : 0.55
      this.keep[i] = sad || !ko ? 0 : f === won ? MOOD.ko : MOOD.ko * 0.5
    })
    if (ko) this.left = MOOD.lap * MOOD.laps
  }

  start(): void {
    for (let i = 0; i < 4; i++) {
      this.up[i] = Math.max(this.up[i], MOOD.start)
      this.keep[i] = this.down[i] = 0
    }
    this.left = 0
  }

  update(dt: number): void {
    const k = 1 - Math.exp(-MOOD.quick * dt)
    for (let i = 0; i < 4; i++) {
      this.keep[i] = Math.max(0, this.keep[i] - dt)
      if (this.keep[i] === 0) this.up[i] = Math.max(0, this.up[i] - dt / MOOD.cheer)
      this.down[i] = Math.max(0, this.down[i] - dt / MOOD.groan)
      this.cheer[i] += (this.up[i] - this.cheer[i]) * k
      this.groan[i] += (this.down[i] - this.groan[i]) * k
    }
    this.left = Math.max(0, this.left - dt)
    this.waveAt = (this.waveAt + (dt * Math.PI * 2) / MOOD.lap) % (Math.PI * 2)
    this.wave += ((this.left > 0 ? 1 : 0) - this.wave) * (1 - Math.exp(-4 * dt))
  }
}
