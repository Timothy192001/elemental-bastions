// Reused places for shots, marks, pieces. Pure. Holds numbers only: the owner keeps its own arrays, one entry a slot.

export class SlotPool {
  /** slots in use: `live[0 .. count)`, oldest use not in order; walk it backwards when freeing on the way */
  readonly live: Int32Array
  count = 0
  /** taken from someone still using them because the pool was full */
  stolen = 0
  /** most in use at once */
  peak = 0
  private readonly at: Int32Array
  private readonly born: Float64Array
  private clock = 0

  constructor(slots: number) {
    this.live = new Int32Array(slots)
    this.at = new Int32Array(slots).fill(-1)
    this.born = new Float64Array(slots)
    for (let i = 0; i < slots; i++) this.live[i] = i
  }

  get slots(): number {
    return this.live.length
  }

  has(slot: number): boolean {
    return this.at[slot] >= 0
  }

  /** A free slot. When there is none: the oldest one (`steal`), or -1. `most`: a tier's share of the pool. */
  take(steal = true, most = this.live.length): number {
    if (this.count >= Math.min(most, this.live.length)) {
      if (!steal || this.count === 0) return -1
      let old = this.live[0]
      for (let k = 1; k < this.count; k++) if (this.born[this.live[k]] < this.born[old]) old = this.live[k]
      this.born[old] = ++this.clock
      this.stolen++
      return old
    }
    const slot = this.live[this.count]
    this.at[slot] = this.count++
    this.born[slot] = ++this.clock
    if (this.count > this.peak) this.peak = this.count
    return slot
  }

  free(slot: number): void {
    const k = this.at[slot]
    if (k === undefined || k < 0) return
    const last = this.live[--this.count]
    this.live[k] = last
    this.at[last] = k
    this.live[this.count] = slot
    this.at[slot] = -1
  }

  clear(): void {
    while (this.count) this.free(this.live[this.count - 1])
  }
}
