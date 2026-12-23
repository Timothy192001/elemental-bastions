// Who makes the samples: a worker where there is one, else the page itself, one sound at a time between frames.

import { COMBAT_SOUNDS, COMBAT_SOUND_IDS, type CombatSound } from './combat-sounds.ts'
import { makeSound, type AnySound } from './make-sound.ts'

export interface Job<T extends AnySound = AnySound> {
  id: T
  take: number
}
export type Done<T extends AnySound> = (id: T, take: number, data: Float32Array) => void
export type Baked = Done<CombatSound>

/** Makes every take of every combat sound and hands each over as it is ready. */
export type Baker = (done: Baked) => void
/** Makes just these. */
export type JobBaker = <T extends AnySound>(list: Job<T>[], done: Done<T>) => void

/** Every take to make: the first of each sound before any second, the short fight sounds before the long ones. */
export function bakeList(): Job<CombatSound>[] {
  const list: Job<CombatSound>[] = []
  for (const id of COMBAT_SOUND_IDS) for (let take = 0; take < COMBAT_SOUNDS[id].takes; take++) list.push({ id, take })
  return list.sort((a, b) => a.take - b.take || COMBAT_SOUNDS[a.id].seconds - COMBAT_SOUNDS[b.id].seconds)
}

const onPage: JobBaker = (list, done) => {
  const left = list.slice()
  const next = (): void => {
    const job = left.shift()
    if (!job) return
    done(job.id, job.take, makeSound(job.id, job.take))
    setTimeout(next, 30)
  }
  setTimeout(next, 0)
}

export const bakeJobs: JobBaker = <T extends AnySound>(list: Job<T>[], done: Done<T>) => {
  if (list.length === 0) return
  let worker: Worker
  try {
    worker = new Worker(new URL('./bake-worker.ts', import.meta.url), { type: 'module' })
  } catch {
    return onPage(list, done)
  }
  let left = list.slice()
  worker.onmessage = (e: MessageEvent<{ id: T; take: number; data: Float32Array }>) => {
    const { id, take, data } = e.data
    left = left.filter((j) => j.id !== id || j.take !== take)
    done(id, take, data)
    if (left.length === 0) worker.terminate()
  }
  // a worker that cannot start (an old browser, a blocked script): the page makes what is still missing
  worker.onerror = () => {
    worker.terminate()
    onPage(left, done)
  }
  for (const job of list) worker.postMessage(job)
}

export const bakeAll: Baker = (done) => bakeJobs(bakeList(), done)
