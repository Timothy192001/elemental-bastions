// Who makes the samples: a worker where there is one, else the page itself, a small step at a time.
import { makeSound, type CitySound } from './sounds.ts'

export interface Job {
  id: CitySound
  take: number
}
export type Made = (id: CitySound, take: number, data: Float32Array) => void

export const MAKER = {
  /** s between two steps on the page */
  every: 0.05,
  /** s a worker may say nothing before the page takes over */
  patience: 8,
} as const

export class SoundMaker {
  private left: Job[]
  private readonly seed: number
  private readonly done: Made
  private worker: Worker | null = null
  private making: Generator<void, Float32Array, void> | null = null
  private t = 0

  constructor(jobs: readonly Job[], seed: number, done: Made) {
    this.left = jobs.slice()
    this.seed = seed
    this.done = done
    if (typeof Worker === 'undefined') return
    try {
      const w = new Worker(new URL('./make-worker.ts', import.meta.url), { type: 'module' })
      w.onmessage = (e: MessageEvent<{ id: CitySound; take: number; data: Float32Array }>) => {
        if (this.worker !== w) return
        this.t = 0
        this.hand(e.data.id, e.data.take, e.data.data)
      }
      // an old browser, a blocked script: the page makes what is still missing
      w.onerror = () => this.dismiss()
      this.worker = w
      for (const j of jobs) w.postMessage({ ...j, seed })
    } catch {
      this.dismiss()
    }
  }

  /** Every frame. */
  update(dt: number): void {
    if (this.left.length === 0) return
    this.t += dt
    if (this.worker) {
      if (this.t > MAKER.patience) this.dismiss()
      return
    }
    if (this.t < MAKER.every) return
    this.t = 0
    const { id, take } = this.left[0]
    this.making ??= makeSound(id, take, this.seed)
    const r = this.making.next()
    if (!r.done) return
    this.making = null
    this.hand(id, take, r.value)
  }

  stop(): void {
    this.left = []
    this.making = null
    this.dismiss()
  }

  private hand(id: CitySound, take: number, data: Float32Array): void {
    this.left = this.left.filter((j) => j.id !== id || j.take !== take)
    if (this.left.length === 0) this.dismiss()
    this.done(id, take, data)
  }

  private dismiss(): void {
    this.worker?.terminate()
    this.worker = null
    this.t = 0
  }
}
