// Has the sounds made off the main thread; on the page, one between two frames, where there is no worker.
import { makeVoice, type Voice } from './voices.ts'

export type Done = (id: Voice, data: Float32Array) => void
/** Makes these, in this order. Returns a function that stops it. */
export type Bake = (list: readonly Voice[], done: Done) => () => void

export const onPage: Bake = (list, done) => {
  const left = list.slice()
  let timer: ReturnType<typeof setTimeout> | undefined
  const next = (): void => {
    const id = left.shift()
    if (!id) return
    done(id, makeVoice(id))
    timer = setTimeout(next, 40)
  }
  timer = setTimeout(next, 0)
  return () => clearTimeout(timer)
}

export const inWorker: Bake = (list, done) => {
  if (!list.length) return () => undefined
  let worker: Worker
  try {
    worker = new Worker(new URL('./bake-worker.ts', import.meta.url), { type: 'module' })
  } catch {
    return onPage(list, done)
  }
  const left = list.slice()
  let stop = (): void => worker.terminate()
  worker.onmessage = (e: MessageEvent<{ id: Voice; data: Float32Array }>) => {
    const i = left.indexOf(e.data.id)
    if (i >= 0) left.splice(i, 1)
    done(e.data.id, e.data.data)
    if (!left.length) worker.terminate()
  }
  worker.onerror = () => {
    worker.terminate()
    stop = onPage(left, done)
  }
  for (const id of list) worker.postMessage(id)
  return () => stop()
}
