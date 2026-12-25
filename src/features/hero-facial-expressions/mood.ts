// What a hero's face shows and when: pure, on the body's own clock (so a hit-stop holds the face too).
// Everything is small on purpose. These are people who do not give much away.
import { makeRng } from '../../bases/core/index.ts'
import { CHANNELS, restWeights, type Channel, type Weights } from './face-shape.ts'

export type Mood = 'calm' | 'focus' | 'flinch' | 'smirk' | 'out'

export const MOOD: Record<Mood, Partial<Weights>> = {
  // brows let go of, lids a little heavy, the corners of the mouth not hanging
  calm: { lid: 0.1, knit: -0.22, inner: 0.06, smileL: 0.13, smileR: 0.13 },
  // brows drawn together, eyes narrowed, lips and jaw set
  focus: { lid: 0.09, lower: 0.5, knit: 0.92, press: 0.6, jaw: 1 },
  flinch: { lid: 0.42, lower: 0.95, knit: 0.55, inner: 0.35, stretch: 0.9, jaw: 0.35 },
  // one corner more than the other
  smirk: { lid: 0.08, lower: 0.35, knit: -0.1, smileL: 0.3, smileR: 0.95 },
  // felled: eyes shut, nothing held
  out: { lid: 1 },
}

export const FACE = {
  /** s from one blink to the next */
  blink: { least: 3, most: 5, shut: 0.075, held: 0.035, open: 0.16 },
  /** s the face goes on being set after the last blow, and a flinch is held */
  after: 1.6,
  flinch: 0.24,
  /** time constants of the way into each mood (s) */
  into: { calm: 0.45, focus: 0.13, flinch: 0.035, smirk: 0.38, out: 0.12 } satisfies Record<Mood, number>,
  /** the eyes: how long they rest on one thing (s), how far the next is (rad), and the tremble meanwhile */
  gaze: { least: 0.7, most: 2.6, yaw: 0.055, pitch: 0.028, settle: 0.016 },
  micro: { least: 0.22, most: 0.65, by: 0.0075 },
  /** a foe nearer than this (m) is watched */
  foe: 9,
} as const

/** What the face reads of `CaptainState`. */
export interface BodyState {
  alive: boolean
  hits: number
  hurt: boolean
  stunned: boolean
  staggered: boolean
  downT: number
  comboStep: number
  blocking: boolean
  charging: boolean
  cast: string
  bend: object | null
  foeDist: number
}

/** What the body is not told, but the game knows. */
export interface Cue {
  /** the body strikes its victory stance, or the walls were held */
  won: boolean
  /** there is a fight about */
  fight: boolean
  /** counts up with every blow taken that `hits` does not tell of */
  blows: number
}
export const NO_CUE: Readonly<Cue> = { won: false, fight: false, blows: 0 }

const smooth = (t: number): number => t * t * (3 - 2 * t)

export class FaceClock {
  readonly weights = restWeights()
  mood: Mood = 'calm'
  /** 0 open .. 1 shut, of the blink alone */
  blink = 0
  blinks = 0
  private readonly rng: () => number
  private readonly now = restWeights()
  private hits: number | null = null
  private acted = Infinity
  private struck = Infinity
  private blinkT = -1
  private nextBlink: number
  private look = 0
  private tremble = 0
  private readonly aim = [0, 0]
  private readonly drift = [0, 0]
  private readonly eyes = [0, 0]

  constructor(seed: number) {
    this.rng = makeRng(seed)
    this.nextBlink = this.gap() * (0.3 + 0.7 * this.rng())
    for (const c of CHANNELS) this.now[c] = MOOD.calm[c] ?? 0
  }

  private between(a: number, b: number): number {
    return a + (b - a) * this.rng()
  }
  private gap(): number {
    return this.between(FACE.blink.least, FACE.blink.most)
  }

  /** Allocates nothing. */
  step(dt: number, s: BodyState, cue: Readonly<Cue> = NO_CUE): Weights {
    const w = this.weights
    if (!(dt > 0)) return w
    // (a body that has just come to somebody shows none of their old blows)
    const hits = s.hits + cue.blows
    // (nor is one that is told of twice two)
    const fresh = this.hits !== null && hits > this.hits && !(this.struck < FACE.flinch / 2)
    this.hits = hits
    this.struck = fresh ? 0 : this.struck + dt
    const acting = s.comboStep >= 0 || s.blocking || s.charging || !!s.cast || !!s.bend
    this.acted = acting || fresh ? 0 : this.acted + dt

    const mood = this.mood = !s.alive ? 'out'
      : this.struck < FACE.flinch || s.stunned || s.staggered || s.downT >= 0 ? 'flinch'
      : cue.won ? 'smirk'
      : this.acted < FACE.after || cue.fight || s.foeDist < FACE.foe || s.hurt ? 'focus'
      : 'calm'
    const k = 1 - Math.exp(-dt / FACE.into[mood])
    const want = MOOD[mood]
    for (const c of CHANNELS) this.now[c] += ((want[c] ?? 0) - this.now[c]) * k

    this.stepBlink(dt, fresh, s.alive)
    this.stepEyes(dt, mood)
    for (const c of CHANNELS) w[c] = this.now[c]
    const [yaw, pitch] = this.eyes
    w.yaw = yaw
    w.pitch = pitch
    // the upper lid rides on the eyeball: down with a look down, up with a look up
    const open = Math.min(1, Math.max(0, this.now.lid - pitch * 1.5))
    w.lid = open + (1 - open) * this.blink
    // (a shut eye has its lower lid where the upper one meets it)
    w.lower = this.now.lower * (1 - w.lid)
    return w
  }

  private stepBlink(dt: number, startled: boolean, alive: boolean): void {
    const { shut, held, open } = FACE.blink
    if (startled && this.blinkT < 0) this.nextBlink = 0
    if (this.blinkT < 0) {
      this.nextBlink -= dt
      if (this.nextBlink > 0 || !alive) return
      this.blinkT = 0
      this.blinks++
      this.nextBlink = this.gap()
    } else this.blinkT += dt
    const t = this.blinkT
    if (t < shut) this.blink = smooth(t / shut)
    else if (t < shut + held) this.blink = 1
    else if (t < shut + held + open) this.blink = 1 - smooth((t - shut - held) / open)
    else {
      this.blink = 0
      this.blinkT = -1
    }
  }

  private stepEyes(dt: number, mood: Mood): void {
    const { gaze, micro } = FACE
    // whoever fights keeps their eyes on it: smaller looks aside
    const wide = mood === 'calm' ? 1 : mood === 'smirk' ? 0.6 : 0.35
    if ((this.look -= dt) <= 0) {
      this.look = this.between(gaze.least, gaze.most)
      this.aim[0] = this.between(-1, 1) * gaze.yaw * wide
      this.aim[1] = this.between(-1, 0.7) * gaze.pitch * wide
    }
    if ((this.tremble -= dt) <= 0) {
      this.tremble = this.between(micro.least, micro.most)
      this.drift[0] = this.between(-1, 1) * micro.by
      this.drift[1] = this.between(-1, 1) * micro.by * 0.6
    }
    const k = 1 - Math.exp(-dt / gaze.settle)
    for (let i = 0; i < 2; i++) this.eyes[i] += (this.aim[i] + this.drift[i] - this.eyes[i]) * k
  }
}

/** The largest change of any channel between two sets of weights. */
export function apart(a: Readonly<Weights>, b: Readonly<Weights>, of: readonly Channel[]): number {
  let d = 0
  for (const c of of) d = Math.max(d, Math.abs(a[c] - b[c]))
  return d
}
