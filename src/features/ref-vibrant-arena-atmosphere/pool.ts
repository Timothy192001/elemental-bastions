// Which place in the pool an impact takes. Pure, and nothing is made after the pool itself.
export class SlotPool {
  readonly size: number
  private readonly born: Float64Array
  private readonly ends: Float64Array
  private readonly x: Float64Array
  private readonly z: Float64Array
  private readonly r: Float64Array

  constructor(size: number) {
    this.size = size
    this.born = new Float64Array(size)
    this.ends = new Float64Array(size).fill(-1)
    this.x = new Float64Array(size)
    this.z = new Float64Array(size)
    this.r = new Float64Array(size)
  }

  /** The first free place, else the oldest one's; -1 if the same impact is already shown (told of twice). */
  take(now: number, life: number, x: number, z: number, r: number, same: number, near: number): number {
    let free = -1
    let oldest = 0
    for (let i = 0; i < this.size; i++) {
      if (this.ends[i] <= now) {
        if (free < 0) free = i
        continue
      }
      const dx = x - this.x[i]
      const dz = z - this.z[i]
      const reach = near * this.r[i]
      if (now - this.born[i] < same && dx * dx + dz * dz < reach * reach) return -1
      if (this.born[i] < this.born[oldest]) oldest = i
    }
    const i = free < 0 ? oldest : free
    this.born[i] = now
    this.ends[i] = now + life
    this.x[i] = x
    this.z[i] = z
    this.r[i] = r
    return i
  }

  /** How many places from the first on have to be drawn: 0 when nothing is alive. */
  high(now: number): number {
    for (let i = this.size - 1; i >= 0; i--) if (this.ends[i] > now) return i + 1
    return 0
  }

  clear(): void {
    this.ends.fill(-1)
  }
}
