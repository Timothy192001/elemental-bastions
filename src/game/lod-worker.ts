// Background thread for the captains' levels of detail (startup fix): simplifyTo (lod.ts) used to run on
// the main thread when a match started and froze the page for seconds on phones. captain.ts sends one job
// per mesh and level; the index list comes back without a copy.

import { simplifyTo, type ClusterInput } from './lod.ts'

interface Job {
  id: number
  input: ClusterInput
  target: number
  maxCell: number
}

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<Job>) => void) | null
  postMessage(message: unknown, transfer: Transferable[]): void
}

scope.onmessage = (e) => {
  const { id, input, target, maxCell } = e.data
  const r = simplifyTo(input, target, maxCell)
  scope.postMessage({ id, index: r.index, cell: r.cell }, [r.index.buffer])
}
