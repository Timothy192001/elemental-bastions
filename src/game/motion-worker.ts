// Background thread for the export's packs (motion-loader.ts): unpacking the movements of a hundred clips takes a phone
// a good part of a second, which would stop the menu for as long. The tracks come back without a copy.

import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { readMotion } from './motion-glb.ts'

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<{ id: number; bytes: ArrayBuffer }>) => void) | null
  postMessage(message: unknown, transfer?: Transferable[]): void
}

scope.onmessage = (e) => {
  const { id, bytes } = e.data
  void MeshoptDecoder.ready
    .then(() => {
      const { rest, missing, scale, clips } = readMotion(bytes, { meshopt: MeshoptDecoder })
      const send = new Set<ArrayBufferLike>()
      for (const c of clips)
        for (const t of c.tracks) {
          // (a view would take the whole file along)
          t.times = own(t.times)
          t.values = own(t.values)
          send.add((t.times as Float32Array).buffer).add((t.values as Float32Array).buffer)
        }
      scope.postMessage({ id, rest, missing, scale, clips }, [...send] as Transferable[])
    })
    .catch((err: unknown) => scope.postMessage({ id, error: err instanceof Error ? err.message : String(err) }))
}

function own(a: ArrayLike<number>): Float32Array {
  return a instanceof Float32Array && a.buffer.byteLength === a.byteLength ? a : Float32Array.from(a)
}
