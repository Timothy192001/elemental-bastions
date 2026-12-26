// The walkable base comes back when the phone has taken its picture away. Pure.
//
// A locked phone, or one short of memory, may take a page's WebGL pictures. The match field gets its own back from
// three.js; the base cannot, closes, and the player would stand in the main menu. `Reopen` opens it again.

export const REOPEN = {
  /** s after the page is seen again at which the base is tried (a phone may refuse a new picture at first) */
  tries: [0, 0.5, 1.5, 4] as readonly number[],
  /** so many times within `span` s, then the main menu it is: a phone that keeps taking it is not asked for ever */
  most: 3,
  span: 60,
} as const

/** What the loop looks like in this frame. */
export interface Seen {
  readonly hidden: boolean
  /** the game's phase; anything but 'menu' is a match */
  readonly phase: string
  /** what is on the screen (types.ts `FeatureContext.mode`) */
  readonly mode: string
}

export class Reopen<F extends string> {
  private want: F | null = null
  private next = 0
  /** a frame outside has gone by: every other feature has heard that the base is gone, and tidied up after it */
  private outside = false
  private since = 0
  private now = 0
  private readonly at: number[] = []
  private readonly open: (faction: F) => boolean

  /** `open`: opens the base; false if it could not. */
  constructor(open: (faction: F) => boolean) {
    this.open = open
  }

  get waiting(): boolean {
    return this.want !== null
  }

  /** The base's picture was taken while the player was in it. */
  lost(faction: F): void {
    while (this.at.length && this.now - this.at[0] > REOPEN.span) this.at.shift()
    if (this.at.length >= REOPEN.most) {
      this.want = null
      return
    }
    this.want = faction
    this.next = this.since = 0
    this.outside = false
  }

  forget(): void {
    this.want = null
  }

  /** Every frame, real seconds. */
  step(s: Seen, dt: number): void {
    this.now += dt
    if (this.want === null || s.hidden) return
    // under one of the base's own screens: once that is closed
    if (s.phase === 'menu' && s.mode === 'base') return
    // the player is somewhere else by now, or already back
    if (s.phase !== 'menu' || s.mode !== 'menu') return this.forget()
    if (!this.outside) {
      this.outside = true
      return
    }
    if (this.since >= REOPEN.tries[this.next]) {
      // (counted when it is really opened again, so a picture lost on the way out to somewhere else uses up nothing)
      if (!this.next++) this.at.push(this.now)
      if (this.open(this.want) || this.next >= REOPEN.tries.length) return this.forget()
    }
    this.since += dt
  }
}
