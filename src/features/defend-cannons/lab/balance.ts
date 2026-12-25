// Whole raids without a picture, a player at the cannon beside the gate, under each order, with the plugin and without it:
// five seeds each. node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/defend-cannons/lab/balance.ts flame
import type { FactionId } from '../../../bases/core/index.ts'
import { play } from './play.ts'

const { argv } = (globalThis as unknown as { process: { argv: string[] } }).process
const faction = (argv[2] ?? 'flame') as FactionId
const SEEDS = [1, 2, 3, 4, 5]
for (const stance of ['charge', 'hold'] as const)
  for (const on of [false, true]) {
    const all = SEEDS.map((seed) => play(faction, { stance, player: true, on, seed }))
    const mean = (f: (r: (typeof all)[number]) => number): number => all.reduce((a, r) => a + f(r), 0) / all.length
    console.log(faction.padEnd(6), stance.padEnd(6), on ? 'with   ' : 'without', `held ${all.filter((r) => r.ended === 'held').length}/${all.length}`, `gate ${mean((r) => r.gate).toFixed(2)}`, `men ${mean((r) => r.men).toFixed(1)}`, `felled ${mean((r) => r.felled).toFixed(0)}`, `${mean((r) => r.seconds).toFixed(0)} s`)
  }
