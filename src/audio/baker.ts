// Who makes the samples: a worker where there is one, else the page itself, one sound at a time between frames.

import { COMBAT_SOUNDS, COMBAT_SOUND_IDS, bakeSound, type CombatSound } from './combat-sounds.ts'

export type Baked = (id: CombatSound, take: number, data: Float32Array) => void

/** Makes every take of every sound and hands each over as it is ready. */
export type Baker = (done: Baked) => void

/** Every take to make: the first of each sound before any second, the short fight sounds before the long ones. */
export function bakeList(): { id: CombatSound; take: number }[] {
  const list: { id: CombatSound; take: number }[] = []
  for (const id of COMBAT_SOUND_IDS) for (let take = 0; take < COMBAT_SOUNDS[id].takes; take++) list.push({ id, take })
  return list.sort((a, b) => a.take - b.take || COMBAT_SOUNDS[a.id].seconds - COMBAT_SOUNDS[b.id].seconds)
}

const onPage = (list: { id: CombatSound; take: number }[], done: Baked): void => {
  const next = (): void => {
    const job = list.shift()
    if (!job) return
    done(job.id, job.take, bakeSound(job.id, job.take))
    setTimeout(next, 30)
  }
  setTimeout(next, 0)
}

export const bakeAll: Baker = (done) => {
  const list = bakeList()
  let worker: Worker
  try {
    worker = new Worker(new URL('./bake-worker.ts', import.meta.url), { type: 'module' })
  } catch {
    return onPage(list, done)
  }
  let left = list.slice()
  worker.onmessage = (e: MessageEvent<{ id: CombatSound; take: number; data: Float32Array }>) => {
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
