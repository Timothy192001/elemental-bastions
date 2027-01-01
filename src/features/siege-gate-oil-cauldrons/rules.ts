// The cauldrons over the gate (pure: no page, no Three, no chance): what each faction boils, the ground they cover, and one
// clock for the pair. They are tipped by the Orders drawer, or by their crew once a crowd has stood at the gate for a moment.
import type { FactionId } from '../../bases/core/index.ts'

export interface Brew {
  name: string
  /** as it comes down, and each beat it lies there: damage to a raider with 180 health */
  first: number
  beat: number
  beats: number
  /** the share of their speed it takes from whoever stands in it */
  slow: number
  /** seconds they go on burning (only the raid knows fire on a man) */
  burn: number
  /** shove away from the gate as it lands, m/s */
  knock: number
}

export const BREWS: Readonly<Record<FactionId, Readonly<Brew>>> = {
  stone: { name: 'Boiling oil', first: 34, beat: 6, beats: 8, slow: 0.4, burn: 0, knock: 0 },
  flame: { name: 'Burning oil', first: 26, beat: 7, beats: 8, slow: 0.2, burn: 2, knock: 0 },
  tide: { name: 'Scalding brine', first: 40, beat: 4, beats: 8, slow: 0.55, burn: 0, knock: 0 },
  gale: { name: 'Storm tar', first: 24, beat: 5, beats: 8, slow: 0.45, burn: 0, knock: 9 },
}

export const VATS = {
  /** a crowd: so many at the gate, for so many seconds, and the crew tips them unasked */
  crowd: 3,
  gather: 1.2,
  /** seconds: tipping over, running out, between two beats on the ground, and from one order to the next */
  tip: 0.7,
  runs: 1.2,
  every: 0.5,
  cooldown: 26,
  /** the ground under them: half as wide as this, from under the arch so far out (m) */
  half: 5,
  under: 0.5,
  reach: 5,
  /** feet higher than this are over what falls, and over what lies there */
  high: 3,
  low: 0.6,
} as const

/** Where they hang, from the gate's middle (x along the wall, z out of it) and from the deck over the arch (m). */
export const HANG = { x: 3.8, z: 1.5, y: 2.15, tilt: 1.5, radius: 0.92 } as const
/** The lip when they are over, and how fast it leaves it, outward (m/s). */
export const LIP = { y: HANG.y - 0.9, z: HANG.z + 0.5, out: 0.5 } as const
const GRAVITY = 9.81

/** A gate in the world: the middle of its outer face, which way is out along z, and how high the deck is. */
export interface Gate {
  x: number
  z: number
  out: 1 | -1
  deck: number
}

/** Seconds from the lip to the ground. */
export const fallOf = (gate: Pick<Gate, 'deck'>): number => Math.sqrt((2 * (gate.deck + LIP.y)) / GRAVITY)

export function covers(g: Gate, x: number, z: number, r: number): boolean {
  const out = (z - g.z) * g.out
  return Math.abs(x - g.x) <= VATS.half + r && out >= -VATS.under - r && out <= VATS.reach + r
}

export type VatEvent = 'tipped' | 'poured' | 'landed' | 'ready'

/** The fight they hang over. */
export interface Front {
  readonly faction: FactionId
  readonly gate: Gate
  /** why nothing can be poured now, whatever the clock says; null: it can */
  shut(): string | null
  /** foes under them */
  crowd(): number
  /** everybody under them is hurt: 0 as it lands, then each beat */
  strike(beat: number, brew: Readonly<Brew>): void
  tell?(what: VatEvent): void
}

export class Cauldrons {
  readonly front: Front
  readonly brew: Readonly<Brew>
  readonly fall: number
  /** seconds since they were tipped; Infinity: full */
  since = Infinity
  /** the fight's own clock, for whoever draws them */
  time = 0
  /** poured in this fight, and how often of these by the crew itself */
  pours = 0
  unasked = 0
  private crowded = 0
  private struck = 0

  constructor(front: Front) {
    this.front = front
    this.brew = BREWS[front.faction]
    this.fall = fallOf(front.gate)
  }

  /** Seconds from the order to the ground. */
  get lands(): number {
    return VATS.tip + this.fall
  }

  get left(): number {
    return Math.max(0, VATS.cooldown - this.since)
  }

  /** What was poured last lies there and still hurts. */
  get on(): boolean {
    return this.since < this.lands + this.brew.beats * VATS.every
  }

  /** Null: they go over; else why not, and nothing is spent. */
  pour(): string | null {
    const no = this.front.shut()
    if (no) return no
    if (this.since !== Infinity) return wordOf(this)
    if (!this.front.crowd()) return 'Nobody there'
    this.tip()
    return null
  }

  private tip(): void {
    this.since = this.struck = this.crowded = 0
    this.pours++
    this.front.tell?.('tipped')
  }

  /** The fight's own seconds, after everybody has moved. */
  step(dt: number): void {
    if (!(dt > 0)) return
    this.time += dt
    const { front } = this
    if (front.shut()) {
      this.crowded = 0
      return
    }
    if (this.since === Infinity) {
      this.crowded = front.crowd() >= VATS.crowd ? this.crowded + dt : 0
      if (this.crowded < VATS.gather) return
      this.unasked++
      return this.tip()
    }
    const was = this.since
    const now = (this.since += dt)
    if (was < VATS.tip && now >= VATS.tip) front.tell?.('poured')
    while (this.struck <= this.brew.beats && now >= this.lands + this.struck * VATS.every) {
      if (!this.struck) front.tell?.('landed')
      front.strike(this.struck++, this.brew)
    }
    if (now < VATS.cooldown) return
    this.since = Infinity
    front.tell?.('ready')
  }
}

// ---- the tile ----

export const stateOf = (c: Cauldrons): 'ready' | 'on' | 'wait' => (c.since === Infinity ? 'ready' : c.on ? 'on' : 'wait')
export const wordOf = (c: Cauldrons): string => (c.since === Infinity ? 'Pour at gate' : c.on ? 'Pouring' : `Ready in ${Math.ceil(c.left)} s`)
/** 0 just emptied .. 1 full */
export const shareOf = (c: Cauldrons): number => Math.min(1, c.since / VATS.cooldown)
