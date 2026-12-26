// The War Horn's numbers and its clock (pure). The clock is the battle's own: it stands still whenever the battle does.
export const HORN = {
  /** seconds the rally lasts, and from one call to the next */
  time: 10,
  again: 45,
  /** m round the hero: whoever stands in it answers, and as far the wave runs */
  reach: 28,
  /** times as fast, times as hard a blow */
  pace: 1.35,
  blow: 1.3,
  /** seconds the wave runs out, and all of it is to be seen */
  wave: 1.1,
  fade: 1.7,
  /** seconds a banner goes up, and comes down */
  raise: 0.35,
} as const

export class Horn {
  /** seconds of rally left, and until it can be blown again */
  left = 0
  wait = 0
  /** calls so far (a new one is a new wave) */
  calls = 0

  get on(): boolean {
    return this.left > 0
  }

  /** Seconds since the last call. */
  get age(): number {
    return this.calls ? HORN.again - this.wait : Infinity
  }

  blow(): boolean {
    if (this.wait > 0) return false
    this.left = HORN.time
    this.wait = HORN.again
    this.calls++
    return true
  }

  /** True in the step in which the rally ends. */
  step(dt: number): boolean {
    if (!(dt > 0)) return false
    this.wait = Math.max(0, this.wait - dt)
    if (!this.left) return false
    this.left = Math.max(0, this.left - dt)
    return !this.left
  }

  /** 0-1: how far the banners are up. */
  get raised(): number {
    return this.on ? Math.min(1, (HORN.time - this.left) / HORN.raise, this.left / HORN.raise) : 0
  }
}

/** The wave `age` seconds after the call: its radius (m) and how strong it is (0-1). `still`: Reduce motion, it only fades. */
export function waveAt(age: number, still: boolean): { r: number; k: number } | null {
  if (!(age >= 0 && age < HORN.fade)) return null
  const u = Math.min(1, age / HORN.wave)
  return { r: still ? HORN.reach : 1 + (HORN.reach - 1) * (1 - (1 - u) ** 2), k: 1 - (age / HORN.fade) ** 2 }
}

export type HornState = 'ready' | 'on' | 'wait'
export const stateOf = (h: Horn): HornState => (h.on ? 'on' : h.wait > 0 ? 'wait' : 'ready')

/** The words under the tile's name, and how full its bar is: it empties while the rally lasts and fills until the next. */
export const wordOf = (h: Horn): string => (h.on ? `Rally ${Math.ceil(h.left)} s` : h.wait > 0 ? `Ready in ${Math.ceil(h.wait)} s` : 'Rally near me')
export const shareOf = (h: Horn): number => (h.on ? h.left / HORN.time : 1 - h.wait / (HORN.again - HORN.time))

/** Somebody who carries a rally banner. */
export interface Bearer { x: number; y: number; z: number; yaw: number }

/** One battle, as the tile and the pictures know it. */
export interface Rally {
  readonly horn: Horn
  /** where the horn was last blown */
  readonly at: { x: number; y: number; z: number }
  /** Null: it sounds; else why not. */
  call(): string | null
  bearers(each: (b: Bearer) => void): void
  dispose(): void
}
