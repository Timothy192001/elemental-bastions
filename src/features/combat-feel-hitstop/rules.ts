// The rules of this feature (pure: no page, no three.js): how long a blow holds the world, what a blow on the raid's road is
// worth telling, and where on the picture a word may stand. Tests in combat-feel-hitstop.test.ts.
import { hitWeight } from '../../game/hurt.ts'

export const HOLD = {
  /** seconds the world stands still: a heavy blow, a parry, a parry at the last moment (or a finisher) */
  heavy: 0.033,
  parry: 0.042,
  perfect: 0.05,
  least: 0.03,
  most: 0.05,
  /** after a hold has begun, none for this long (as the game's own, assist.ts `HIT_PAUSE.gap`); a parry waits less */
  gap: 0.3,
  parryGap: 0.12,
  /** frames longer than this (s) are a stutter already: nothing is added to them */
  slow: 0.045,
} as const

export type HoldKind = 'heavy' | 'parry' | 'perfect'

/** One hold at a time, in whole frames, never on top of the game's own. */
export class HoldClock {
  /** seconds still to go */
  left = 0
  private since = 99
  private frame = 1 / 60

  /** Once a frame, before anything asks. */
  step(dt: number): void {
    this.frame = dt
    this.since += dt
    if (this.left <= 0) return
    this.left -= dt
    // (the frame that would only be held for a sliver is let go: 30-50 ms stay 30-50 ms at any frame rate)
    if (this.left <= dt / 2) this.left = 0
  }

  /** `own`: seconds the game's own hold has still to go. Both run at once, so the longer one counts and they never add up. */
  ask(kind: HoldKind, own = 0): boolean {
    const want = Math.min(HOLD.most, Math.max(HOLD.least, HOLD[kind]))
    if (this.left > 0 || this.frame > HOLD.slow) return false
    if (own >= want) {
      // (the game holds this one: it counts as the last, or ours would follow on it where the game leaves its own out)
      this.since = 0
      return false
    }
    if (this.since < (kind === 'heavy' ? HOLD.gap : HOLD.parryGap)) return false
    this.left = want
    this.since = 0
    return true
  }

  clear(): void {
    this.left = 0
  }
}

export const TELL = {
  /** less health than this lost at once is a burn, not a blow */
  blow: 1.5,
  /** a blow that lands so soon after the player's own parry is a counter (s) */
  counter: 1.2,
  raid: {
    /** a garrison's arrow, spear or staff takes at most 24: a number is only worth telling above that */
    number: 28,
    /** ... and this much is a heavy blow (a chain's finisher is 81, its strikes 38-47) */
    heavy: 60,
    /** the hero's own blows land this near them (m): only those hold the world and count in a row */
    near: 6.5,
    /** a parried blade: this near, this soon after its blow, and stunned by at least this (m, s, s) */
    parryNear: 3.2,
    parrySince: 0.12,
    parryStun: 0.3,
  },
  /** the hits in a row that are said, and the seconds a row waits for the next */
  rows: [3, 5, 10, 15, 20, 30, 50] as readonly number[],
  rowGap: 1.6,
} as const

/** How hard a loss of health is: 0 a scratch, 1 a blow that staggers (the game's own measure). */
export const weightOf = (lost: number, most: number): number => hitWeight(lost, most, 0)

/** The hits in a row; `hit` says the number to be told, or 0. */
export class Row {
  hits = 0
  private left = 0

  step(dt: number): void {
    if (this.left > 0 && (this.left -= dt) <= 0) this.hits = 0
  }

  /** `n` struck at once may jump over a number: the highest one passed is said. */
  hit(n: number): number {
    const was = this.hits
    this.hits += n
    this.left = TELL.rowGap
    let say = 0
    for (let i = 0; i < TELL.rows.length; i++) if (TELL.rows[i] > was && TELL.rows[i] <= this.hits) say = TELL.rows[i]
    return say
  }

  drop(): void {
    this.hits = this.left = 0
  }
}

export interface Box { x0: number; y0: number; x1: number; y1: number }

/** Where the middle of a word may be (px): the part of the picture that no button, bar, radar or card of the fight uses.
 *  A phone's thumbs have both lower corners and the move buttons reach past its middle, its bars the top; the raid has a card on the left and rows on the right. */
export function safeBox(w: number, h: number, raid: boolean, out: Box): Box {
  const upright = h > w
  const low = !upright && h <= 480
  const [x0, x1, y0, y1] = upright ? (raid ? [0.42, 0.62, 0.46, 0.56] : [0.3, 0.6, 0.4, 0.52]) : low ? (raid ? [0.34, 0.62, 0.46, 0.62] : [0.26, 0.46, 0.48, 0.62]) : raid ? [0.26, 0.74, 0.3, 0.68] : [0.26, 0.72, 0.42, 0.68]
  out.x0 = w * x0
  out.x1 = w * x1
  out.y0 = h * y0
  out.y1 = h * y1
  return out
}

export const clampTo = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v)

/** Px a word needs for itself. */
export const ROOM = { x: 96, y: 26 } as const

/** The height for a word at (x, y) that keeps clear of the live ones: up by a line until there is room, then from below. */
export function lineFor(x: number, y: number, box: Box, live: readonly { on: boolean; x: number; y: number }[]): number {
  let at = y
  for (let tries = 0; tries < live.length; tries++) {
    let hit = false
    for (const o of live) if (o.on && Math.abs(o.x - x) < ROOM.x && Math.abs(o.y - at) < ROOM.y) hit = true
    if (!hit) return at
    at -= ROOM.y
    if (at < box.y0) at = box.y1
  }
  return clampTo(at, box.y0, box.y1)
}
