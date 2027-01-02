// Pure: which stand of the Duel's crowd raises its voice, where in it, and when. Nothing here makes a sound or touches the
// page: it reads the crowd's mood (arena-crowd-atmosphere's `CrowdMood`), finds the section that is on its feet, and tells a
// `Sink` to play the game's own positional cheer or groan there. See README.md.
import { falloff, MIX } from '../../game/mix.ts'
import type { Bay, Seat } from '../arena-crowd-atmosphere/rules.ts'
import { MOOD, SIDES } from '../arena-crowd-atmosphere/rules.ts'

export const VOICE = {
  /** a stand's mood has to jump this much in one go (0-1) to raise its voice: a big blow is 0.35 or more */
  jump: 0.3,
  /** and its losers' heads this much (a big blow puts them down by 0.8 of its size) */
  sink: 0.26,
  /** a stand moves this much (0-1) at least to count as stirring at all */
  stir: 0.05,
  /** every stand that stirs goes for the same level, within this, none stands out and nobody groans: a round begins, or a
   *  draw. They clap; nobody roars */
  alike: 0.03,
  /** seconds before the same stand roars, or groans, again */
  standGap: 1.8,
  /** seconds between two roars from anywhere (a team duel's falls come close together) */
  roarGap: 0.45,
  /** how long after the roar the losing section answers (s) */
  answer: 0.18,
  /** a roar this big (a knockout) comes from two sections of the stand, this far apart in time and at least `apart` (rad) */
  wide: 0.9,
  wideAfter: 0.07,
  apart: 0.42,
  /** the second section is used only when it is at least this loud beside the first */
  wideShare: 0.6,
  /** The game's crowd recording lasts 7.03 s, played a little faster for a cheer (1.04, give or take 6%) and slower for a
   *  groan (0.82): a voice of ours is believed to sound this long (s). The game plays at most four of it at once (audio.ts
   *  `KEY_VOICES`), so ours share four: a roar leaves one free for a knockout, an answer one more for the next roar, and a
   *  knockout takes what there is (roar, answer, then the stand's other end) */
  cheerFor: 7.2,
  groanFor: 9.2,
  most: 4,
  /** the answer reaches the ear at most this share of the roar's level */
  quieter: 0.55,
  /** the game's own levels of the two events (src/game/audio.ts `event`) */
  cheerGain: 0.3,
  groanGain: 0.24,
  /** heads above the seat's floor (m) */
  head: 1.45,
} as const

export type VoiceKind = 'cheer' | 'groan'

/** Where a sound happens, as the game's `SoundSpot`. Filled in place, never made anew in a frame. */
export interface Spot { x: number; y: number; z: number }

/** Where the listener is: the player's head, and the camera's yaw (0 faces +z), as `AudioBus.setListener` has it. */
export interface Ear { x: number; y: number; z: number; yaw: number }

/** What plays a voice. The game's `AudioBus` behind it in the running game; a list in the checks. */
export interface Sink {
  /** can anything be heard now: a running clock, not muted, the Voices slider above nothing */
  ready(): boolean
  event(kind: VoiceKind, at: Spot): void
}

/** What a stand feels, in the order of `SIDES`. arena-crowd-atmosphere's `CrowdMood` is one. */
export interface Feeling { readonly cheer: ArrayLike<number>; readonly groan: ArrayLike<number> }

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)

/** How much one spectator is up (as the crowd's shader has it, `ebcaUp`, without the wave), for their side's level `up`. */
export const upOf = (up: number, seed: number): number => clamp01(up * 1.4 - seed * 0.4)
/** And how far their head is down (`ebcaDown`). */
export const downOf = (down: number, seed: number, up: number): number => clamp01(down * 1.25 - seed * 0.25) * (1 - up)

/** Angle (rad) from a to b, -PI..PI. */
const turn = (a: number, b: number): number => {
  let d = (b - a) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  else if (d < -Math.PI) d += Math.PI * 2
  return d
}

/** The stands' sections (one a bay) and everybody in them, laid out once; loudness worked out only when a voice is wanted. */
export class Sections {
  readonly bays: number
  /** which of `SIDES` each bay's stand is for, and its angle */
  readonly stand: Int8Array
  readonly angle: Float64Array
  /** everybody's bay, faction (index in SIDES), seed and head */
  private readonly bay: Int16Array
  private readonly fan: Int8Array
  private readonly seed: Float64Array
  private readonly at: Float64Array
  private readonly seats: number
  /** how many of them came (the quality tier); the first so many are spread over all the stands */
  people: number
  /** per bay: loudness, and the loudness-weighted sum of heads */
  readonly loud: Float64Array
  private readonly sum: Float64Array

  constructor(bays: readonly Bay[], seats: readonly Seat[]) {
    const n = (this.bays = bays.length)
    this.stand = new Int8Array(n)
    this.angle = new Float64Array(n)
    bays.forEach((b, i) => {
      this.stand[i] = SIDES.indexOf(b.faction)
      this.angle[i] = b.a
    })
    const m = (this.seats = this.people = seats.length)
    this.bay = new Int16Array(m)
    this.fan = new Int8Array(m)
    this.seed = new Float64Array(m)
    this.at = new Float64Array(m * 3)
    seats.forEach((s, i) => {
      // (the bay is the one whose middle is nearest in angle: its own width is only 0.15 rad)
      const a = Math.atan2(s.x, s.z)
      let best = 0
      for (let b = 1; b < n; b++) if (Math.abs(turn(a, this.angle[b])) < Math.abs(turn(a, this.angle[best]))) best = b
      this.bay[i] = best
      this.fan[i] = SIDES.indexOf(s.fan)
      this.seed[i] = s.seed
      this.at[i * 3] = s.x
      this.at[i * 3 + 1] = s.y + VOICE.head * s.tall
      this.at[i * 3 + 2] = s.z
    })
    this.loud = new Float64Array(n)
    this.sum = new Float64Array(n * 3)
  }

  /** Every bay's loudness in `stand` (an index in SIDES) for this kind and these levels (in the order of SIDES): each voice
   *  as loud as its side feels, and fuller the more they are up (or down). The loudest bay, or -1 if nobody stirs there. */
  weigh(kind: VoiceKind, stand: number, up: ArrayLike<number>, down: ArrayLike<number>): number {
    const { loud, sum, at } = this
    loud.fill(0)
    sum.fill(0)
    const n = Math.min(this.people, this.seats)
    for (let i = 0; i < n; i++) {
      const b = this.bay[i]
      if (this.stand[b] !== stand) continue
      const f = this.fan[i]
      const u = upOf(up[f], this.seed[i])
      const w = kind === 'cheer' ? up[f] * (0.5 + 0.5 * u) : down[f] * (0.5 + 0.5 * downOf(down[f], this.seed[i], u))
      if (w <= 0) continue
      loud[b] += w
      sum[b * 3] += at[i * 3] * w
      sum[b * 3 + 1] += at[i * 3 + 1] * w
      sum[b * 3 + 2] += at[i * 3 + 2] * w
    }
    let best = -1
    for (let b = 0; b < this.bays; b++) if (loud[b] > 0 && (best < 0 || loud[b] > loud[best])) best = b
    return best
  }

  /** After `weigh`: the loudest bay of `bay`'s stand that is `apart` from it, or -1. */
  across(bay: number, apart: number): number {
    let best = -1
    for (let b = 0; b < this.bays; b++) {
      if (b === bay || this.stand[b] !== this.stand[bay] || Math.abs(turn(this.angle[b], this.angle[bay])) < apart) continue
      if (best < 0 || this.loud[b] > this.loud[best]) best = b
    }
    return best
  }

  /** After `weigh`: the middle of the bay's voices, the heads that are up (or down) the most counting the most. */
  spot(bay: number, out: Spot): Spot {
    const w = this.loud[bay] || 1
    out.x = this.sum[bay * 3] / w
    out.y = this.sum[bay * 3 + 1] / w
    out.z = this.sum[bay * 3 + 2] / w
    return out
  }
}

/** The level the game's falloff gives a sound at `at` for this ear (src/game/mix.ts, as `AudioBus.play` works it out). */
export const heard = (ear: Ear, at: Spot): number => falloff(ear, at.x, at.y, at.z).gain

/** Moves `at` along the line from the ear, so the same stand is heard from the same side, only further off, until its level
 *  is no more than `most`. Never closer; it stays where it is when it is quiet enough already. */
export function pushBack(ear: Ear, at: Spot, most: number): void {
  if (heard(ear, at) <= most) return
  const dx = at.x - ear.x
  const dy = at.y - ear.y
  const dz = at.z - ear.z
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1
  // (the level falls with distance: halve the step until it is close enough)
  let lo = 1
  let hi = MIX.falloff.far / d
  for (let i = 0; i < 18; i++) {
    const k = (lo + hi) / 2
    const g = falloff(ear, ear.x + dx * k, ear.y + dy * k, ear.z + dz * k).gain
    if (g > most) lo = k
    else hi = k
  }
  at.x = ear.x + dx * hi
  at.y = ear.y + dy * hi
  at.z = ear.z + dz * hi
}

/** One voice the director has told, for checks (a ring of them, made once). */
export interface Told { kind: VoiceKind; t: number; bay: number; stand: number; size: number; x: number; y: number; z: number; level: number; pan: number }

/** Voices waiting their turn (the answer, the second half of a wide roar). */
interface Due { live: boolean; kind: VoiceKind; t: number; bay: number; stand: number; size: number; at: Spot }

const LOG = 16
const DUE = 4

/** Hears the crowd's mood each frame and decides when which section cheers or groans. */
export class StandVoices {
  /** what was told, newest at `told[(count - 1) % LOG]` */
  readonly told: Told[] = Array.from({ length: LOG }, () => ({ kind: 'cheer' as VoiceKind, t: 0, bay: -1, stand: -1, size: 0, x: 0, y: 0, z: 0, level: 0, pan: 0 }))
  count = 0
  /** reactions seen, and those that were let go (a round begun, too soon, too many voices, nothing to hear) */
  readonly seen = { roars: 0, groans: 0, starts: 0, cooled: 0, crowded: 0, quiet: 0 }
  t = 0
  private readonly sections: Sections
  private primed = false
  private readonly cheerWas = new Float64Array(4)
  private readonly groanWas = new Float64Array(4)
  /** what each stand is going for (the mood's own `up` / `down`, worked out from how it moves), now and a frame ago */
  private readonly up = new Float64Array(4)
  private readonly down = new Float64Array(4)
  private readonly upWas = new Float64Array(4)
  private readonly downWas = new Float64Array(4)
  /** when each stand may roar / groan again, and any stand roar */
  private readonly roarFree = new Float64Array(4)
  private readonly groanFree = new Float64Array(4)
  private anyRoarFree = 0
  /** when the voices we started end */
  private readonly ends = new Float64Array(VOICE.most)
  private readonly due: Due[] = Array.from({ length: DUE }, () => ({ live: false, kind: 'cheer' as VoiceKind, t: 0, bay: -1, stand: -1, size: 0, at: { x: 0, y: 0, z: 0 } }))
  private readonly spot: Spot = { x: 0, y: 0, z: 0 }
  private readonly other: Spot = { x: 0, y: 0, z: 0 }
  private readonly ear: Ear = { x: 0, y: 1.6, z: 0, yaw: 0 }
  private readonly lastRoar: Spot = { x: 0, y: 0, z: 0 }
  private lastRoarT = -99

  constructor(sections: Sections) {
    this.sections = sections
  }

  /** How many of the crowd came. */
  set people(n: number) {
    this.sections.people = n
  }

  /** A frame in which nothing is to be heard (before the fight, the end screen, a rematch's intro): what is felt is forgotten
   *  and nothing is owed, but the voices that still sound go on being counted. */
  idle(dt: number): void {
    this.t += dt
    if (!this.primed && this.anyRoarFree === 0) return
    this.primed = false
    this.roarFree.fill(0)
    this.groanFree.fill(0)
    this.anyRoarFree = 0
    for (let i = 0; i < DUE; i++) this.due[i].live = false
    this.lastRoarT = -99
  }

  /** One frame of `dt` s in which `mood` has moved on by the same `dt`. `hear` fills in the ear (only when a voice is wanted).
   *  `size` of a voice: the level its stand goes for, 0-1. */
  update(mood: Feeling, dt: number, sink: Sink, hear: (out: Ear) => void): void {
    this.t += dt
    const { cheer, groan } = mood
    if (!this.primed || !(dt > 0)) {
      for (let i = 0; i < 4; i++) {
        this.cheerWas[i] = this.upWas[i] = cheer[i]
        this.groanWas[i] = this.downWas[i] = groan[i]
      }
      this.primed = true
      return
    }
    // The mood eases towards what each stand feels (arena-crowd-atmosphere's `CrowdMood.update`): from how far it moved in
    // this frame comes what it is going for, in the very frame the blow is told, before the rows are up. A voice is raised
    // when that jumps, not while the mood climbs after it: a reaction that is held, or dies away, is never heard again.
    const k = 1 - Math.exp(-MOOD.quick * dt)
    let roarer = -1
    let rise = 0
    let sinker = -1
    let fall = 0
    let stirred = 0
    let hi = -1
    let lo = 2
    let rest = 0
    for (let i = 0; i < 4; i++) {
      const up = (this.up[i] = clamp01(this.cheerWas[i] + (cheer[i] - this.cheerWas[i]) / k))
      const down = (this.down[i] = clamp01(this.groanWas[i] + (groan[i] - this.groanWas[i]) / k))
      const r = up - this.upWas[i]
      const g = down - this.downWas[i]
      this.cheerWas[i] = cheer[i]
      this.groanWas[i] = groan[i]
      this.upWas[i] = up
      this.downWas[i] = down
      if (r > rise) rise = r
      if (g > fall) {
        fall = g
        sinker = i
      }
      if (r >= VOICE.stir) {
        stirred++
        // (the one who roars is the stand that is going highest, not the one that moved most: on a knockout those who backed
        // neither rise further, from lower, than the winners, who were up already)
        if (up > hi) {
          hi = up
          roarer = i
        }
        if (up < lo) lo = up
      } else if (up > rest) rest = up
    }
    if (rise >= VOICE.jump) {
      // (every stand that stirs goes for the same, nobody stands out, nobody is sad: a round begins, or a draw)
      if (fall < VOICE.sink && hi - lo < VOICE.alike && (stirred === 4 || rest >= hi - VOICE.alike)) this.seen.starts++
      else this.roar(roarer, this.up[roarer], sink, hear)
    }
    if (fall >= VOICE.sink) this.groan(sinker, this.down[sinker])
    this.flush(sink, hear)
  }

  private roar(stand: number, size: number, sink: Sink, hear: (out: Ear) => void): void {
    this.seen.roars++
    const s = this.sections
    const bay = s.weigh('cheer', stand, this.up, this.down)
    if (bay < 0) return
    const ko = size >= VOICE.wide
    // (a knockout straight after a big blow from the same stand is roared at all the same)
    if ((!ko && this.t < this.roarFree[stand]) || this.t < this.anyRoarFree) {
      this.seen.cooled++
      return
    }
    if (this.free() < (ko ? 1 : 2)) {
      this.seen.crowded++
      return
    }
    this.roarFree[stand] = this.t + VOICE.standGap
    this.anyRoarFree = this.t + VOICE.roarGap
    s.spot(bay, this.spot)
    // (the other end of the stand joins in only while there is room for it, the roar and the answer)
    const wide = ko && this.free() >= 3 ? s.across(bay, VOICE.apart) : -1
    if (wide >= 0 && s.loud[wide] >= s.loud[bay] * VOICE.wideShare) this.later('cheer', VOICE.wideAfter, wide, stand, size, s.spot(wide, this.other))
    this.play('cheer', bay, stand, size, this.spot, sink, hear)
  }

  private groan(stand: number, size: number): void {
    this.seen.groans++
    const s = this.sections
    const bay = s.weigh('groan', stand, this.up, this.down)
    if (bay < 0) return
    if (this.t < this.groanFree[stand]) {
      this.seen.cooled++
      return
    }
    this.groanFree[stand] = this.t + VOICE.standGap
    // (its place is kept as it is now: the heads that went down)
    this.later('groan', VOICE.answer, bay, stand, size, s.spot(bay, this.other))
  }

  /** Keeps a voice for `after` s from now, at a copy of `at`; dropped if all its slots wait already. */
  private later(kind: VoiceKind, after: number, bay: number, stand: number, size: number, at: Spot): void {
    let d: Due | null = null
    for (let i = 0; i < DUE && !d; i++) if (!this.due[i].live) d = this.due[i]
    if (!d) return
    d.at.x = at.x
    d.at.y = at.y
    d.at.z = at.z
    d.live = true
    d.kind = kind
    d.t = this.t + after
    d.bay = bay
    d.stand = stand
    d.size = size
  }

  private flush(sink: Sink, hear: (out: Ear) => void): void {
    for (let i = 0; i < DUE; i++) {
      const d = this.due[i]
      if (!d.live || this.t < d.t) continue
      d.live = false
      // (a knockout's answer may take the last voice, its other end leaves that for the answer; a blow's answer leaves two)
      const keep = d.kind === 'cheer' ? 2 : d.size >= VOICE.wide ? 1 : 3
      if (this.free() < keep) {
        this.seen.crowded++
        continue
      }
      this.play(d.kind, d.bay, d.stand, d.size, d.at, sink, hear)
    }
  }

  /** How many voices of ours are free now. */
  private free(): number {
    let n = 0
    for (let i = 0; i < this.ends.length; i++) if (this.ends[i] <= this.t) n++
    return n
  }

  private play(kind: VoiceKind, bay: number, stand: number, size: number, at: Spot, sink: Sink, hear: (out: Ear) => void): void {
    if (!sink.ready()) {
      this.seen.quiet++
      return
    }
    const ear = this.ear
    hear(ear)
    if (kind === 'cheer') {
      this.lastRoar.x = at.x
      this.lastRoar.y = at.y
      this.lastRoar.z = at.z
      this.lastRoarT = this.t
    } else if (this.t - this.lastRoarT < 1) {
      // The losing side answers: never as loud as the roar it answers, however near its stand is.
      pushBack(ear, at, (heard(ear, this.lastRoar) * VOICE.cheerGain * VOICE.quieter) / VOICE.groanGain)
    }
    const f = falloff(ear, at.x, at.y, at.z)
    if (f.gain < MIX.falloff.cull) {
      this.seen.quiet++
      return
    }
    let oldest = 0
    for (let i = 1; i < this.ends.length; i++) if (this.ends[i] < this.ends[oldest]) oldest = i
    this.ends[oldest] = this.t + (kind === 'cheer' ? VOICE.cheerFor : VOICE.groanFor)
    sink.event(kind, at)
    const log = this.told[this.count++ % LOG]
    log.kind = kind
    log.t = this.t
    log.bay = bay
    log.stand = stand
    log.size = size
    log.x = at.x
    log.y = at.y
    log.z = at.z
    log.level = f.gain * (kind === 'cheer' ? VOICE.cheerGain : VOICE.groanGain)
    log.pan = f.pan
  }

  /** The last `n` voices told, oldest first (for checks; makes a list). */
  last(n = LOG): Told[] {
    const out: Told[] = []
    for (let i = Math.max(0, this.count - Math.min(n, LOG)); i < this.count; i++) out.push({ ...this.told[i % LOG] })
    return out
  }
}
