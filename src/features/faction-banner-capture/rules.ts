// The enemy's banner: every number, its clock and its words (pure). The clock is the siege's own: it stands still whenever
// the siege does.
export const BANNER = {
  /** where it stands, in the base's own layout (m): in the Gate Court, beside the street */
  x: 6.4,
  z: 29,
  /** m round it: the hero holds it from here, and a defender in here stops them */
  reach: 4,
  /** seconds to capture it, and for a full hold to run out again when nobody is there */
  hold: 4,
  drain: 8,
  /** seconds the new cloth takes to the top */
  raise: 1.2,
} as const

export const MORALE = {
  /** seconds it lasts */
  time: 10,
  /** m round the banner: squads that stand there, or come there while it lasts, have it until its end */
  reach: 26,
  /** times as fast, times as hard a blow */
  pace: 1.2,
  blow: 1.2,
} as const

export type BannerState = 'shut' | 'ready' | 'hold' | 'fought' | 'morale' | 'ours'

export class BannerClock {
  /** the walls are open and the siege goes on */
  open = false
  /** 0-1 */
  progress = 0
  /** the hero stands by it; a defender does */
  here = false
  foe = false
  taken = false
  /** seconds since it was taken, and of morale left */
  age = 0
  left = 0

  /** True in the step in which it is taken. */
  step(dt: number, open: boolean, here: boolean, foe: boolean): boolean {
    this.open = open
    this.here = open && here
    this.foe = open && foe
    if (!(dt > 0)) return false
    if (this.taken) {
      this.age += dt
      this.left = Math.max(0, this.left - dt)
      return false
    }
    if (!this.here) this.progress = Math.max(0, this.progress - dt / BANNER.drain)
    else if (!this.foe) this.progress = Math.min(1, this.progress + dt / BANNER.hold)
    // (whole steps of 1/30 s do not add up to a whole second)
    if (this.progress < 1 - 1e-6) return false
    this.progress = 1
    this.taken = true
    this.left = MORALE.time
    return true
  }

  /** How high the cloth is, 0-1: theirs comes down as it is held, ours goes up. */
  get height(): number {
    return this.taken ? Math.min(1, this.age / BANNER.raise) : 1 - this.progress
  }

  get state(): BannerState {
    if (this.taken) return this.left > 0 ? 'morale' : 'ours'
    if (!this.open) return 'shut'
    return this.here ? (this.foe ? 'fought' : 'hold') : 'ready'
  }

  /** How full the drawer's bar is: the hold, then the morale that is left. */
  get share(): number {
    return this.taken ? this.left / MORALE.time : this.progress
  }
}

export const titleOf = (c: BannerClock): string => (c.taken ? 'Your banner flies' : 'Enemy banner')

/** `squads`: how many have the morale. */
export function wordOf(c: BannerClock, squads: number): string {
  switch (c.state) {
    case 'shut': return 'Inside the gate: breach first'
    case 'ready': return c.progress > 0 ? `Go back to it: ${Math.floor(c.progress * 100)}%` : 'Hold it, inside the gate'
    case 'hold': return `Capturing ${Math.floor(c.progress * 100)}%`
    case 'fought': return 'Clear the defenders'
    case 'morale': return squads ? `Morale ${Math.ceil(c.left)} s: ${squads} ${squads === 1 ? 'squad' : 'squads'}` : `Morale ${Math.ceil(c.left)} s: no squad near`
    case 'ours': return 'Captured'
  }
}
