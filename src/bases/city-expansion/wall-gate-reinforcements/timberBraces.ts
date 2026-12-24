// The barricade behind the War Gate's shut doors: two drawbars let down on ropes into iron brackets, then four raking
// shores wedged against the upper one. Blows on the gate break them one by one. Pure rules: no DOM, no Three.
export const BRACES = {
  /** One piece's way into place (s); the next sets off when it is `next` of the way there. */
  time: 0.8,
  next: 0.6,
  /** A piece breaks each time the gate has lost this share of its full health behind the barricade. */
  tough: 0.1,
  /** What each standing piece keeps off the gate. */
  ward: 0.05,
  jolt: 0.45,
} as const

export interface BracePiece {
  readonly id: string
  readonly kind: 'bar' | 'shore'
  /** 0 put away .. 1 in place. */
  set: number
  /** Seconds since it broke; -1: whole. */
  broken: number
}

/** `seated`: a piece is in place. `cleared`: one is put away. `snapped`: one broke. */
export interface BraceEvent {
  type: 'seated' | 'cleared' | 'snapped'
  piece: BracePiece
  strength: number
}

/** In the order they are set; they are taken away, and break, from the other end. */
const PIECES: readonly (readonly [string, BracePiece['kind']])[] = [
  ['bar-low', 'bar'], ['bar-high', 'bar'],
  ['shore-1', 'shore'], ['shore-2', 'shore'], ['shore-3', 'shore'], ['shore-4', 'shore'],
]

export class TimberBraces {
  readonly pieces: readonly BracePiece[] = PIECES.map(([id, kind]) => ({ id, kind, set: 0, broken: -1 }))
  /** Seconds since the last blow. */
  sinceBlow: number = BRACES.jolt
  private readonly onEvent: (e: BraceEvent) => void
  private wanted = false
  private wear = 0

  constructor(onEvent: (e: BraceEvent) => void = () => {}) {
    this.onEvent = onEvent
  }

  /** Whole pieces in place. */
  get standing(): number {
    return this.pieces.filter((p) => p.set === 1 && p.broken < 0).length
  }

  /** Nothing whole stands in the doors' way. */
  get clear(): boolean {
    return this.pieces.every((p) => p.set === 0 || p.broken >= 0)
  }

  /** Bring them, or take them away. The doors have to be shut first: `GateReinforcements.brace` sees to that. */
  order(set: boolean): void {
    this.wanted = set
  }

  /** The gate was hit and lost `share` of its full health (0: a blow that did nothing, the barricade only shakes). */
  struck(share: number): void {
    this.sinceBlow = 0
    if (!(share > 0) || !this.standing) return
    this.wear += share
    // (the tiny part: ten blows of 0.01 are 0.1)
    while (this.wear >= BRACES.tough - 1e-9 && this.standing) {
      this.wear -= BRACES.tough
      const piece = this.pieces.filter((p) => p.set === 1 && p.broken < 0).at(-1)!
      piece.broken = 0
      this.onEvent({ type: 'snapped', piece, strength: piece.kind === 'bar' ? 1 : 0.7 })
    }
  }

  /** New timber for what broke. It is brought at once if the barricade is still wanted. */
  repair(): void {
    this.wear = 0
    for (const p of this.pieces) if (p.broken >= 0) Object.assign(p, { set: 0, broken: -1 })
  }

  update(dt: number): void {
    // short steps, so a long frame does not hold the next piece up
    for (let left = dt > 0 ? dt : 0; left > 1e-9; left -= 1 / 30) this.step(Math.min(left, 1 / 30))
  }

  private step(dt: number): void {
    this.sinceBlow += dt
    const n = this.pieces.length
    for (let k = 0; k < n; k++) {
      const i = this.wanted ? k : n - 1 - k
      const p = this.pieces[i]
      if (p.broken >= 0) {
        p.broken += dt
        continue
      }
      const goal = this.wanted ? 1 : 0
      if (p.set === goal) continue
      const before = this.pieces[this.wanted ? i - 1 : i + 1]
      if (before && before.broken < 0 && Math.abs(before.set - goal) > 1 - BRACES.next) continue
      const step = dt / BRACES.time
      p.set = this.wanted ? Math.min(1, p.set + step) : Math.max(0, p.set - step)
      if (p.set === goal) this.onEvent({ type: this.wanted ? 'seated' : 'cleared', piece: p, strength: p.kind === 'bar' ? 0.7 : 0.4 })
    }
  }
}
