// The numbers and the pure rules of this feature: what may sound and jolt, how often, and how many at once. No page, no
// Web Audio, no three.js. Tests in combat-hit-feel-audio-polish.test.ts.
import type { FactionId } from '../../bases/core/index.ts'

/** What is heard: a blow landing in one of the four elements, a blow caught on a guard, a blow turned aside. */
export type CueId = FactionId | 'guard' | 'parry'
export const CUES: readonly CueId[] = ['stone', 'tide', 'flame', 'gale', 'guard', 'parry']
/** A guard's answer says "you did it right": it is never the one left out for a common blow. */
const urgent = (cue: CueId): boolean => cue === 'guard' || cue === 'parry'

export const CAP = {
  /** sounds of ours at once, and of one cue */
  voices: 5,
  each: 2,
  /** of those, this many are kept free for a guard or a parry */
  kept: 1,
  /** s before the same cue may start again: sixty soldiers struck in one frame are one blow to the ear */
  gap: 0.07,
  /** sounds that may start within any one second */
  second: 10,
  /** every sound that is still running makes the next one this much quieter, so a sum never piles up */
  yield: 0.3,
} as const

/** Decides whether a sound may start. All of its places are made up front: it allocates nothing. */
export class VoiceCap {
  private readonly ends = new Float64Array(CAP.voices).fill(-1)
  private readonly what = new Int8Array(CAP.voices).fill(-1)
  private readonly last = new Float64Array(CUES.length).fill(-99)
  /** when each of the last `CAP.second` sounds began, round and round */
  private readonly starts = new Float64Array(CAP.second).fill(-99)
  private next = 0
  readonly made = { played: 0, dropped: 0 }

  live(now: number): number {
    let n = 0
    for (let i = 0; i < this.ends.length; i++) if (this.ends[i] > now) n++
    return n
  }

  /** How loud a sound of `long` seconds may be played now (0..1); 0: not at all. `now` is the audio clock (s). */
  ask(cue: CueId, long: number, now: number): number {
    const id = CUES.indexOf(cue)
    let live = 0
    let same = 0
    let free = -1
    for (let i = 0; i < this.ends.length; i++) {
      if (this.ends[i] > now) {
        live++
        if (this.what[i] === id) same++
      } else free = i
    }
    const room = CAP.voices - (urgent(cue) ? 0 : CAP.kept)
    if (free < 0 || live >= room || same >= CAP.each || now - this.last[id] < CAP.gap || now - this.starts[this.next] < 1) {
      this.made.dropped++
      return 0
    }
    this.ends[free] = now + long
    this.what[free] = id
    this.last[id] = now
    this.starts[this.next] = now
    this.next = (this.next + 1) % CAP.second
    this.made.played++
    return 1 / (1 + CAP.yield * live)
  }

  /** Nothing is running any more, and nothing was a moment ago. */
  clear(): void {
    this.ends.fill(-1)
    this.last.fill(-99)
    this.starts.fill(-99)
  }
}

export type Jolt = 'light' | 'heavy' | 'parry' | 'hurt'

export const JOLT = {
  /** how far the picture is knocked (m) */
  size: { light: 0.02, heavy: 0.045, parry: 0.035, hurt: 0.05 } as Readonly<Record<Jolt, number>>,
  /** never further than this, however many land */
  most: 0.07,
  /** s to spring back */
  smooth: 0.11,
  /** s between two; a harder one than the last does not wait */
  gap: 0.1,
} as const

/** Lets a jolt through at most every `JOLT.gap` seconds. */
export class JoltGate {
  private at = -99
  private size = 0
  readonly made = { let: 0, held: 0 }

  /** `now` in seconds. Metres, or 0. */
  ask(kind: Jolt, now: number): number {
    const size = JOLT.size[kind]
    if (now - this.at < JOLT.gap && size <= this.size) {
      this.made.held++
      return 0
    }
    this.at = now
    this.size = size
    this.made.let++
    return size
  }

  clear(): void {
    this.at = -99
  }
}

/** The picture's own right and up (m), knocked away from rest and sprung back without swinging over. */
export class Spring {
  x = 0
  y = 0
  private vx = 0
  private vy = 0

  get still(): boolean {
    return this.x === 0 && this.y === 0 && this.vx === 0 && this.vy === 0
  }

  /** `right`, `up`: a direction, at most 1 long. It swings out by about `m` metres. */
  knock(right: number, up: number, m: number): void {
    const v = (m * Math.E * 2) / JOLT.smooth
    this.vx += right * v
    this.vy += up * v
    const most = (JOLT.most * Math.E * 2) / JOLT.smooth
    const now = Math.hypot(this.vx, this.vy)
    if (now > most) {
      this.vx *= most / now
      this.vy *= most / now
    }
  }

  step(dt: number): void {
    if (this.still || !(dt > 0)) return
    const w = 2 / JOLT.smooth
    const e = Math.exp(-w * dt)
    const kx = (this.vx + w * this.x) * dt
    const ky = (this.vy + w * this.y) * dt
    this.x = (this.x + kx) * e
    this.y = (this.y + ky) * e
    this.vx = (this.vx - w * kx) * e
    this.vy = (this.vy - w * ky) * e
    const out = Math.hypot(this.x, this.y)
    if (out > JOLT.most) {
      this.x *= JOLT.most / out
      this.y *= JOLT.most / out
    } else if (out < 1e-4 && Math.hypot(this.vx, this.vy) < 1e-2) this.rest()
  }

  rest(): void {
    this.x = this.y = this.vx = this.vy = 0
  }
}

/** The raid on the walkable city tells nobody who struck: read from the health a raider lost. */
export const RAID = {
  /** the garrison's arrows, spears and staffs take at most 24: what takes more is the player's doing */
  blow: 28,
  heavy: 60,
  /** the hero's own blows land this near them; what lands further off was thrown or fired from the wall (m) */
  near: 6.5,
  far: 60,
  /** health the hero loses at once: less is a burn */
  hurt: 1.5,
} as const

/** How loud a blow `d` metres off is. */
export const loudAt = (d: number): number => (d <= RAID.near ? 1 : Math.max(0, 0.7 * (1 - (d - RAID.near) / (RAID.far - RAID.near))))
