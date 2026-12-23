// How hot the fight is right now, 0..1, from what is heard of it: blows, blocks, parries, big moves. Pure. The fight
// music and the element beds follow it. It rises within a second of the first real exchange, holds while blows keep
// coming, and dies away over a few seconds; between rounds it goes down at once, however hot it was.

export type ClashEvent = 'swing' | 'move' | 'hit' | 'block' | 'parry' | 'big'

export const CLASH = {
  /** what each adds, and how far it alone can take the fight: hitting the air is no clash */
  gain: {
    swing: [0.05, 0.25],
    move: [0.1, 0.5],
    hit: [0.15, 1],
    block: [0.15, 1],
    parry: [0.24, 1],
    big: [0.32, 1],
  } as Record<ClashEvent, readonly [number, number]>,
  /** s without a blow before it starts to die away, and s from full to nothing after that */
  hold: 1.6,
  fall: 7,
  /** the same between rounds */
  calm: 1.6,
  /** s the heat takes to follow, up and down (no step is ever heard) */
  rise: 0.4,
  settle: 1.1,
} as const

export class Clash {
  private raw = 0
  private still = 0
  private live = true
  /** 0 quiet .. 1 all out */
  heat = 0

  add(e: ClashEvent): void {
    if (!this.live) return
    const [k, cap] = CLASH.gain[e]
    if (this.raw < cap) this.raw = Math.min(cap, this.raw + k)
    if (e !== 'swing') this.still = 0
  }

  /** `fighting`: a round is on (false between rounds, before the first, after the last). */
  step(dt: number, fighting: boolean): number {
    if (!(dt > 0)) return this.heat
    this.live = fighting
    this.still += dt
    if (!fighting) this.raw -= dt / CLASH.calm
    else if (this.still > CLASH.hold) this.raw -= dt / CLASH.fall
    this.raw = Math.max(0, this.raw)
    this.heat += (this.raw - this.heat) * (1 - Math.exp(-dt / (this.raw > this.heat ? CLASH.rise : CLASH.settle)))
    if (this.heat < 0.002) this.heat = 0
    return this.heat
  }

  reset(): void {
    this.raw = this.heat = this.still = 0
  }
}
