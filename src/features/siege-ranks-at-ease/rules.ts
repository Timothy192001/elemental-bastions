// What a soldier of a base siege does while there is nobody to fight: who may stand easy, for how long the guard is kept, and
// how an army takes a win or a loss. Pure, and every number of it.

/** The figures, in the order their pictures lie in the crowd's texture. `take`: seconds from its first picture to its last. */
export const FIGURES = {
  /** the fists come down, one boot after the other finds its place */
  settle: { pictures: 10, take: 0.9, loop: false },
  /** upright, arms hanging; breathing, the weight from leg to leg, a look to either side */
  ease: { pictures: 20, take: 10, loop: true },
  /** a fist driven up, again and again */
  fist: { pictures: 12, take: 0.92, loop: true },
  /** both arms thrown up */
  arms: { pictures: 12, take: 1.1, loop: true },
  /** the fists sink, then the head */
  sink: { pictures: 12, take: 1.25, loop: false },
  /** spent, breathing hard */
  spent: { pictures: 8, take: 2.6, loop: true },
} as const
export type FigureId = keyof typeof FIGURES
export const FIGURE_IDS = Object.keys(FIGURES) as FigureId[]
export const PICTURES = FIGURE_IDS.reduce((n, id) => n + FIGURES[id].pictures, 0)

export const EASE = {
  /** an enemy this near (m) and the fists are up; they come down once nobody is within `clear` */
  alarm: 24,
  clear: 29,
  /** how often (s) a soldier looks round for one */
  look: 0.3,
  /** seconds the guard is kept after a blow, taken or struck, and after coming to a stand; `own`: up to this much more */
  wary: 4,
  still: 0.7,
  own: 2.2,
  /** slower than this (m/s) is standing: under what the crowd takes for a walk */
  stand: 0.4,
  /** an army cheers within this long (s) of a win: nobody is first, nobody is late */
  answer: 0.32,
  /** back in the guard this long (s) before another figure begins, for only the guard flows into everything */
  gather: 0.24,
} as const

/** What the siege has told a side: nothing yet, the wall is down or the base taken, or all is lost. */
export type News = 'none' | 'joy' | 'loss'

/** What is seen of a soldier this picture. */
export interface Seen {
  /** alive, on their feet, not struck a moment ago, not in a blow */
  free: boolean
  pace: number
  /** seconds since a blow met them */
  hitT: number
  /** an enemy is near */
  near: boolean
}

type Way = 'guard' | 'ease' | 'cheer' | 'lose'
const WAY: Readonly<Record<FigureId, Way>> = { settle: 'ease', ease: 'ease', fist: 'cheer', arms: 'cheer', sink: 'lose', spent: 'lose' }

/** One soldier's bearing. `figure` null: the crowd's own guard, stride or blow is right. */
export class Bearing {
  figure: FigureId | null = null
  /** 0..1 through the figure */
  share = 0
  /** drawn in the guard for this picture though a blow has begun: the crowd flows out of a clip only into another */
  drop = false
  private t = 0
  private still = 0
  /** seconds until the soldier does what is wanted now */
  private lead = 0
  private want: Way = 'guard'
  private fresh = true
  private readonly own: number

  /** `own`: 0..1, this soldier's own number. */
  constructor(own: number) {
    this.own = own
  }

  /** One picture later. */
  step(dt: number, s: Seen, news: News): void {
    const { own, fresh } = this
    this.drop = false
    this.fresh = false
    const want: Way = news === 'joy' ? 'cheer' : news === 'loss' ? 'lose' : s.near || s.hitT < EASE.wary ? 'guard' : 'ease'
    if (want !== this.want) {
      // (they do not all see it at once)
      this.want = want
      this.lead = own * EASE.answer
    }
    if (!s.free || s.pace >= EASE.stand) {
      this.drop = !s.free && this.figure !== null
      this.stop()
      return
    }
    const have = this.figure ? WAY[this.figure] : 'guard'
    if (this.figure) {
      if (have !== want && (this.lead -= dt) <= 0) {
        this.stop()
        this.lead = EASE.gather
      } else this.go(dt)
    } else if (want === 'guard') this.still = 0
    else if (want === 'ease') {
      // (an army that is only being drawn up has stood there for a while)
      if (fresh) this.begin('ease', own)
      else if ((this.still += dt) > EASE.still + own * EASE.own) this.begin('settle', 0)
    } else if ((this.lead -= dt) <= 0) this.begin(want === 'lose' ? 'sink' : own < 0.6 ? 'fist' : 'arms', 0)
  }

  private begin(id: FigureId, share: number): void {
    this.figure = id
    this.share = share
    this.t = share * FIGURES[id].take
  }

  private stop(): void {
    this.figure = null
    this.share = this.t = this.still = 0
  }

  private go(dt: number): void {
    let id = this.figure!
    // (no two breathe or cheer in step)
    this.t += dt * (0.88 + 0.24 * ((this.own * 7.3) % 1))
    if (this.t >= FIGURES[id].take) {
      this.t %= FIGURES[id].take
      if (!FIGURES[id].loop) this.figure = id = id === 'settle' ? 'ease' : 'spent'
    }
    this.share = this.t / FIGURES[id].take
  }
}

export interface Spot { x: number; z: number }

/** Most of one side who are looked for: the largest siege, with room. */
const MOST = 640

/** Where everybody stood in the last picture, so that a soldier can look round for an enemy. Nothing is made anew. */
export class Field {
  private at = [new Float32Array(2 * MOST), new Float32Array(2 * MOST)]
  private was = [new Float32Array(2 * MOST), new Float32Array(2 * MOST)]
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
  put(side: 0 | 1, p: Spot): void {
    const i = this.n[side]
    if (i >= MOST) return
    this.n[side] = i + 1
    this.at[side][i * 2] = p.x
    this.at[side][i * 2 + 1] = p.z
  }

  /** Somebody of the other side than `side` is within `far` metres. */
  near(side: 0 | 1, p: Spot, far: number): boolean {
    const { x, z } = p
    const o = side === 0 ? 1 : 0
    const list = this.was[o]
    const end = this.had[o] * 2
    const most = far * far
    for (let i = 0; i < end; i += 2) {
      const dx = list[i] - x
      const dz = list[i + 1] - z
      if (dx * dx + dz * dz < most) return true
    }
    return false
  }
}
