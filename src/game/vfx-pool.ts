// Small, ordered CPU batches. Keep recycled records behind the live range so
// overflow retires the oldest effect and alpha blending stays in spawn order.
export class VfxPool<T> {
  readonly slots: T[]
  length = 0

  constructor(capacity: number, make: () => T) {
    this.slots = Array.from({ length: capacity }, make)
  }

  acquire(limit = this.slots.length): T {
    // A quality downgrade can drop the cap below the current live count.
    this.length = Math.min(this.length, limit)
    if (this.length === limit) this.release(0)
    return this.slots[this.length++]
  }

  release(index: number): void {
    const item = this.slots[index]
    this.slots.copyWithin(index, index + 1, this.length)
    this.slots[--this.length] = item
  }
}
