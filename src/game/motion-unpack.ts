/** The movements in a .glb as plain numbers, unpacked on another thread where there is one (motion-worker.ts). */
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { readMotion, type GlbMotion } from './motion-glb.ts'

/** A file's clips and the rig they were made on (`rest` null: another skeleton, `missing` says what it lacks). */
export type Moves = Pick<GlbMotion, 'rest' | 'missing' | 'scale' | 'clips'>
type Answer = Moves & { error?: string }

/** Seconds until a file is read on this thread instead (a phone's worker needs well under one for a pack). */
const PATIENCE = 8
let worker: Worker | null | undefined
const waiting = new Map<number, (r: Answer | null) => void>()
let asked = 0

function start(): Worker | null {
  try {
    if (typeof Worker === 'undefined') return null
    const w = new Worker(new URL('./motion-worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<{ id: number } & Answer>) => {
      waiting.get(e.data.id)?.(e.data)
      waiting.delete(e.data.id)
    }
    w.onerror = w.onmessageerror = giveUp
    return w
  } catch {
    return null
  }
}

/** The worker would not start, or never answers: what waits for it is read on this thread after all. */
function giveUp(): void {
  worker?.terminate()
  worker = null
  for (const f of waiting.values()) f(null)
  waiting.clear()
}

/** Read the movements in a .glb. Rejects with a short reason when they cannot be read. */
export async function unpackMoves(bytes: ArrayBuffer): Promise<Moves> {
  const w = worker === undefined ? (worker = start()) : worker
  if (w) {
    const id = ++asked
    const r = await new Promise<Answer | null>((done) => {
      const late = setTimeout(giveUp, PATIENCE * 1000)
      waiting.set(id, (a) => {
        clearTimeout(late)
        done(a)
      })
      w.postMessage({ id, bytes })
    })
    if (r?.error) throw new Error(r.error)
    if (r) return r
  }
  await MeshoptDecoder.ready
  const { rest, missing, scale, clips } = readMotion(bytes, { meshopt: MeshoptDecoder })
  return { rest, missing, scale, clips }
}
