// One painting worker for every editor on the page: it starts with the first and ends with the last.
import type { PaintDone, PaintJob } from './paint-worker.ts'

export interface PaintSeat {
  /** Has it painted in the background so far? False once the worker is lost: paint on the page's thread then. */
  readonly alive: boolean
  send(job: PaintJob, done: (result: PaintDone) => void): void
  leave(): void
}

interface Pool { worker: Worker; seats: Set<() => void>; waiting: Map<number, { seat: () => void; done: (r: PaintDone) => void }>; next: number }
let pool: Pool | null = null
let broken = false

function close(p: Pool): void {
  p.worker.terminate()
  p.waiting.clear()
  if (pool === p) pool = null
}

/** Null where there are no workers. `lost` is called if the worker cannot be loaded; whatever was sent will not come back. */
export function joinPaintPool(lost: () => void): PaintSeat | null {
  if (broken || typeof Worker === 'undefined') return null
  if (!pool) {
    try {
      const p: Pool = { worker: new Worker(new URL('./paint-worker.ts', import.meta.url), { type: 'module' }), seats: new Set(), waiting: new Map(), next: 1 }
      p.worker.onmessage = (e: MessageEvent<PaintDone>) => {
        const job = p.waiting.get(e.data.id)
        p.waiting.delete(e.data.id)
        job?.done(e.data)
      }
      p.worker.onerror = () => {
        broken = true
        close(p)
        for (const s of [...p.seats]) s()
      }
      pool = p
    } catch {
      broken = true
      return null
    }
  }
  const p = pool
  let alive = true
  const seat = (): void => {
    alive = false
    lost()
  }
  p.seats.add(seat)
  return {
    get alive() { return alive },
    send(job, done) {
      if (!alive) return
      const id = p.next++
      p.waiting.set(id, { seat, done })
      p.worker.postMessage({ ...job, id })
    },
    leave() {
      alive = false
      p.seats.delete(seat)
      for (const [id, job] of p.waiting) if (job.seat === seat) p.waiting.delete(id)
      if (!p.seats.size) close(p)
    },
  }
}
