// Drawn between two steps: a stand-in for something kept as flat arrays (horde.ts `Horde`) whose positions lie between
// the last step's and this one's. Everything else reads through to the real one. Pure; nothing is allocated a frame.

export interface SmoothKeys {
  /** numbers that move evenly, and how far one may jump in a step (further: a new owner of the slot, not a move) */
  line: Readonly<Record<string, number>>
  /** angles (rad), turned the short way */
  turn?: readonly string[]
  /** single numbers, such as a clock */
  clock?: readonly string[]
}

/** What HordeVisuals draws from (horde.ts). */
export const HORDE_KEYS: SmoothKeys = {
  line: { x: 1.5, z: 1.5, ax: 3, ay: 3, az: 3, stride: 0.2, swing: 0.2, deadT: 0.2 },
  turn: ['yaw'],
  clock: ['time'],
}

type Track = { from: Float32Array; now: Float32Array; out: Float32Array; jump: number }

export class SmoothView<T extends object> {
  /** hand this to whoever draws, in place of the real one */
  readonly view: T
  private readonly source: Record<string, number>
  private readonly lines: Track[] = []
  private readonly turns: Track[] = []
  private readonly clocks: { key: string; from: number }[]

  constructor(source: T, keys: SmoothKeys) {
    this.view = Object.create(source) as T
    this.source = source as unknown as Record<string, number>
    const arrays = source as unknown as Record<string, Float32Array>
    const track = (key: string, jump: number): Track => {
      const now = arrays[key]
      if (!(now instanceof Float32Array)) throw new Error(`SmoothView: no number array "${key}"`)
      const out = now.slice()
      Object.defineProperty(this.view, key, { value: out })
      return { from: now.slice(), now, out, jump }
    }
    for (const key of Object.keys(keys.line)) this.lines.push(track(key, keys.line[key]))
    for (const key of keys.turn ?? []) this.turns.push(track(key, Infinity))
    this.clocks = (keys.clock ?? []).map((key) => {
      Object.defineProperty(this.view, key, { value: this.source[key], writable: true })
      return { key, from: this.source[key] }
    })
  }

  /** Before each step: where everything stands now is where the next frames start from. */
  keep(): void {
    for (const t of this.lines) t.from.set(t.now)
    for (const t of this.turns) t.from.set(t.now)
    for (const c of this.clocks) c.from = this.source[c.key]
  }

  /** Before drawing: `alpha` 0 = as it was before the last step, 1 = as it is. */
  blend(alpha: number): void {
    for (const { from, now, out, jump } of this.lines) {
      for (let i = 0; i < now.length; i++) {
        const d = now[i] - from[i]
        out[i] = d > jump || d < -jump ? now[i] : from[i] + d * alpha
      }
    }
    for (const { from, now, out } of this.turns) {
      for (let i = 0; i < now.length; i++) {
        let d = now[i] - from[i]
        if (d > Math.PI || d < -Math.PI) d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI
        out[i] = from[i] + d * alpha
      }
    }
    const v = this.view as unknown as Record<string, number>
    for (const c of this.clocks) v[c.key] = c.from + (this.source[c.key] - c.from) * alpha
  }
}
