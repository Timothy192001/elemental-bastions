// What a soldier of a base siege does while an enemy is in sight but nobody is coming: who stands to, for how long the guard is
// kept first, and when the fists go up again. Pure, and every number of it.
import type { TroopRole } from '../../bases/army/roster/index.ts'

/** The figures, in the order their pictures lie in the crowd's texture. `take`: seconds from its first picture to its last. */
export const FIGURES = {
  /** out of the guard: the trunk rises, one boot after the other comes in */
  riseOne: { pictures: 8, take: 0.85, loop: false },
  /** the weapon at their side, the other arm loose; breathing, the weight from leg to leg, a look to their neighbour */
  one: { pictures: 16, take: 9, loop: true },
  riseTwo: { pictures: 8, take: 0.95, loop: false },
  /** both hands on the shaft before them, the weight on the back leg */
  two: { pictures: 16, take: 11, loop: true },
} as const
export type FigureId = keyof typeof FIGURES
export const FIGURE_IDS = Object.keys(FIGURES) as FigureId[]
export const PICTURES = FIGURE_IDS.reduce((n, id) => n + FIGURES[id].pictures, 0)

export const WATCH = {
  /** an enemy this near (m) is a fight; it is over once nobody is within `clear` */
  reach: 8.5,
  clear: 11,
  /** and so is one this near who is on the move, faster than `moving` (m/s) */
  coming: 16,
  moving: 1,
  /** how often (s) a soldier looks round */
  look: 0.3,
  /** seconds on the spot, and since a blow, before the guard is let down; `own`: up to this much more */
  still: 0.5,
  wary: 4,
  own: 1.8,
  /** slower than this (m/s) is standing (`siege-ranks-at-ease` has the same) */
  stand: 0.4,
} as const

/** Both hands are for what has a shaft. */
export const shafted = (role: TroopRole): boolean => role === 'vanguard' || role === 'breacher'

/** What is seen of a soldier this picture. */
export interface Seen {
  /** alive, on their feet, not struck a moment ago, not in a blow, not behind a raised shield, nothing to cheer or mourn */
  free: boolean
  pace: number
  /** seconds since a blow met them */
  hitT: number
  /** the crowd's guard is what they would stand in: an enemy is in sight */
  alert: boolean
  /** somebody is at them, or coming */
  threat: boolean
}

/** One soldier on the watch. `figure` null: it is not for this feature to say how they stand. */
export class Watch {
  figure: FigureId | null = null
  /** 0..1 through the figure */
  share = 0
  private t = 0
  private still = 0
  private readonly own: number
  private readonly two: boolean

  /** `own`: 0..1, this soldier's own number. */
  constructor(own: number, role: TroopRole) {
    this.own = own
    this.two = shafted(role) && (own * 5.7) % 1 < 0.55
  }

  /** One picture later. */
  step(dt: number, s: Seen): void {
    if (!s.free || s.threat || s.pace >= WATCH.stand || s.hitT < WATCH.wary) {
      this.figure = null
      this.share = this.t = this.still = 0
      return
    }
    if (this.figure === null) {
      // (at ease already, or about to be: that is `siege-ranks-at-ease`)
      if (!s.alert) this.still = 0
      else if ((this.still += dt) > WATCH.still + this.own * WATCH.own) this.figure = this.two ? 'riseTwo' : 'riseOne'
      return
    }
    // (no two breathe in step)
    this.t += dt * (0.86 + 0.28 * ((this.own * 7.3) % 1))
    const { take, loop } = FIGURES[this.figure]
    if (this.t >= take) {
      this.t -= take
      if (!loop) {
        this.figure = this.two ? 'two' : 'one'
        // (nor do they look aside one after the other, in the order they came to a stand: all begin at a still place)
        if (this.own > 0.5) this.t += FIGURES[this.figure].take / 2
      }
    }
    this.share = this.t / FIGURES[this.figure].take
  }
}

/** Most of one side who are looked for: the largest siege, with room. */
const MOST = 640
const [STAY, MOVE] = [0, 1]

/** Where everybody stood in the last picture, and who of them was on the move. Nothing is made anew. */
export class Field {
  private at = [new Float32Array(3 * MOST), new Float32Array(3 * MOST)]
  private was = [new Float32Array(3 * MOST), new Float32Array(3 * MOST)]
  private readonly n = [0, 0]
  private readonly had = [0, 0]

  /** A new picture: what was put down since the last is what is looked at now. */
  turn(): void {
    const { at } = this
    this.at = this.was
    this.was = at
    for (let s = 0; s < 2; s++) {
      this.had[s] = this.n[s]
      this.n[s] = 0
    }
  }

  clear(): void {
    this.n[0] = this.n[1] = this.had[0] = this.had[1] = 0
  }

  // (whole objects are handed over: a broken number handed to a function leaves garbage behind, for each soldier each time)
  put(side: 0 | 1, p: { x: number; z: number; pace?: number }): void {
    const i = this.n[side]
    if (i >= MOST) return
    this.n[side] = i + 1
    const a = this.at[side]
    a[i * 3] = p.x
    a[i * 3 + 1] = p.z
    // (who has no pace is the hero, and always up to something)
    a[i * 3 + 2] = p.pace === undefined || p.pace > WATCH.moving ? MOVE : STAY
  }

  /** Somebody of the other side than `side` is at `p`, or coming. `was`: so it was when they last looked. */
  threat(side: 0 | 1, p: { x: number; z: number }, was: boolean): boolean {
    const { x, z } = p
    const list = this.was[side === 0 ? 1 : 0]
    const end = this.had[side === 0 ? 1 : 0] * 3
    const reach = was ? WATCH.clear : WATCH.reach
    for (let i = 0; i < end; i += 3) {
      const dx = list[i] - x
      const dz = list[i + 1] - z
      const far = list[i + 2] === MOVE ? WATCH.coming : reach
      if (dx * dx + dz * dz < far * far) return true
    }
    return false
  }
}
