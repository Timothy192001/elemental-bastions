// Things several cities share: made when first asked for, freed when the last one lets go.
export class Pool<T> {
  private readonly held = new Map<string, { value: T; users: number }>()
  private readonly free: (value: T) => void
  constructor(free: (value: T) => void) {
    this.free = free
  }
  take(key: string, make: () => T): T {
    let e = this.held.get(key)
    if (!e) this.held.set(key, (e = { value: make(), users: 0 }))
    e.users++
    return e.value
  }
  give(key: string): void {
    const e = this.held.get(key)
    if (!e || --e.users > 0) return
    this.held.delete(key)
    this.free(e.value)
  }
  get size(): number {
    return this.held.size
  }
}
