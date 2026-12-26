// The lie of the ground about one finisher, remembered: the looks ask for the height under every plate of rock each frame,
// and working it out anew each time is slow and leaves garbage behind.
const WIDE = 40

/** One height a metre, each worked out when it is first asked for; between them in a straight line. */
export class GroundPatch {
  private readonly heights = new Float32Array(WIDE * WIDE).fill(NaN)
  private readonly ground: (x: number, z: number) => number
  private x0 = 0
  private z0 = 0

  constructor(ground: (x: number, z: number) => number) {
    this.ground = ground
  }

  /** A finisher goes off here. */
  about(x: number, z: number): void {
    this.x0 = Math.floor(x) - WIDE / 2
    this.z0 = Math.floor(z) - WIDE / 2
    this.heights.fill(NaN)
  }

  readonly at = (x: number, z: number): number => {
    const u = x - this.x0
    const v = z - this.z0
    if (!(u >= 0 && v >= 0 && u < WIDE - 1 && v < WIDE - 1)) return this.ground(x, z)
    const i = Math.floor(u)
    const j = Math.floor(v)
    const a = this.corner(i, j)
    const b = this.corner(i + 1, j)
    const c = this.corner(i, j + 1)
    const d = this.corner(i + 1, j + 1)
    return a + (b - a) * (u - i) + (c - a) * (v - j) + (a - b - c + d) * (u - i) * (v - j)
  }

  private corner(i: number, j: number): number {
    const k = j * WIDE + i
    const h = this.heights[k]
    return Number.isNaN(h) ? (this.heights[k] = this.ground(this.x0 + i, this.z0 + j)) : h
  }
}
