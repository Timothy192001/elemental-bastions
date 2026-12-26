// Whole raids without a picture, with and without the wall-archers: how each ends.
// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/defend-wall-archers/lab/balance.ts <faction>
import type { FactionId } from '../../../bases/core/index.ts'
import { play } from './play.ts'

const { process: node } = globalThis as unknown as { process: { argv: string[] } }
const faction = (node.argv[2] ?? 'flame') as FactionId
for (const how of ['alone', 'well'] as const)
  for (const who of ['none', 'auto', 'focus'] as const) {
    const r = play(faction, how, who)
    console.log(`${faction} ${how} ${who}: ${r.phase} wave ${r.wave}, gate ${r.gate.toFixed(2)}, ${r.seconds.toFixed(0)} s; volleys ${r.volleys}, arrows ${r.loosed}, hits ${r.hits}, damage ${r.damage.toFixed(0)} (felled ${r.felled}), slowest ${r.slowest.toFixed(1)} ms`)
  }
