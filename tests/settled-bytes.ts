// How much garbage a tick leaves behind, once V8 is done with the code.
//
// Until V8 has compiled a hot function it keeps every number of it on the heap: hundreds to thousands of bytes a tick that no
// line of the game asks for, and that are gone a moment later. When that moment comes depends on how busy the machine is. A
// check that measured a fixed number of rounds passed here and failed on CI's shared runners. So this one goes on until the
// tick has settled, and what it settles at is held against the same limit as ever: what a tick really makes, it makes in
// every round, and no number of rounds makes that go away.
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'

setFlagsFromString('--expose-gc')
const collect = runInNewContext('gc') as () => void

/** The middle one of this many rounds in a row is what counts: one lucky round proves nothing, one hiccup spoils nothing. */
const IN_A_ROW = 5
const middle = (rows: readonly number[]): number => [...rows].sort((a, b) => a - b)[rows.length >> 1]

/**
 * Bytes a tick, settled. `run(n)` does n ticks. It stops as soon as `enough` says so of the middle of the last five rounds, and
 * gives up after `rounds`; what comes back is the lowest middle there was.
 */
export async function settledBytes(run: (n: number) => void, ticks: number, enough: (bytes: number) => boolean, rounds = 80): Promise<number> {
  const last: number[] = []
  let least = Infinity
  for (let r = 0; r < rounds; r++) {
    collect()
    const from = process.memoryUsage().heapUsed
    run(ticks)
    const bytes = (process.memoryUsage().heapUsed - from) / ticks
    // (below nothing: V8 cleared up in the middle of it, so the round says nothing)
    if (bytes >= 0) {
      last.push(bytes)
      if (last.length > IN_A_ROW) last.shift()
      if (last.length === IN_A_ROW) {
        least = Math.min(least, middle(last))
        if (enough(least)) break
      }
    }
    // the compiler works beside us: let it hand in what it has
    await new Promise((done) => setTimeout(done, 0))
  }
  return least
}
