// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/ov77-siege-wave-pacing/lab/balance.ts [faction]
// Whole raids as they are played (three waves, champions, trebuchets, `siege-wave-pacing`), nobody at the controls, without
// this feature and with it: how each ends, the gate's lowest, how long each rest was, and what it was held for.
import { FACTION_IDS, type FactionId } from '../../../bases/core/index.ts'
import { CombatSiege } from '../../combat-siege/runtime.ts'
import { fakeCity, fakePage } from '../../combat-siege/testing.ts'
import { SiegeChampions } from '../../siege-champion-bosses/works.ts'
import { RaidTrain } from '../../siege-ram-catapult/raid.ts'
import { PacingShow, type Parts } from '../../siege-wave-pacing/show.ts'
import { RaidTactic, layWaves } from '../../war-gate-tactics/raid.ts'
import type { FeatureContext } from '../../types.ts'
import { createWaveDirector } from '../register.ts'

const DT = 1 / 20
const { argv } = (globalThis as unknown as { process: { argv: string[] } }).process
const quiet: Parts = { banner: null, horn: { setLevel: () => undefined, sound: () => true, dispose: () => undefined } }
fakePage()
layWaves()

function play(faction: FactionId, well: boolean, on: boolean): string {
  const { defense: d, frame } = fakeCity(faction)
  const siege = new CombatSiege()
  const page = globalThis as { document?: unknown }
  const { document } = page
  delete page.document
  const champions = new SiegeChampions(d)
  page.document = document
  const train = new RaidTrain(d)
  const show = new PacingShow(d, { volumes: () => ({}) as never, muted: () => false, still: () => true }, quiet)
  const plugin = createWaveDirector()
  const ctx = { mode: 'city', hook: () => d } as unknown as FeatureContext
  if (well) new RaidTactic(d, 'hold')
  const rests: number[] = []
  const at: string[] = []
  let gate = 1
  let n = 0
  for (let was = 'muster'; n * DT < 700 && !d.raid.over; n++) {
    const { raid } = d
    if (well) {
      if (d.gate.braces.standing === 0 && d.gate.doorsFree && raid.phase !== 'wave') d.brace()
      if (d.gate.portcullis.state === 'raised') d.portcullis()
      if (raid.living.filter((r) => r.z < 48).length >= 4) d.drop()
      siege.stage?.act('trap')
    }
    // (the game's order: the features, then the city)
    if (on) plugin.update!(ctx, DT)
    siege.update({ raid: d }, DT)
    show.update(DT)
    frame(DT, false)
    const share = d.report().gate
    gate = Math.min(gate, share)
    if (raid.phase === 'rest') rests[raid.wave - 1] = (rests[raid.wave - 1] ?? 0) + DT
    if (raid.phase !== was && raid.phase === 'wave') at.push(share.toFixed(2))
    was = raid.phase
  }
  const line = `${d.raid.phase} in wave ${d.raid.wave} | gate at its lowest ${gate.toFixed(2)}, as each wave set out ${at.join(', ')} | rests ${rests.map((s) => `${s.toFixed(0)} s`).join(', ')}`
  train.dispose()
  champions.dispose()
  siege.end()
  show.dispose()
  d.dispose()
  return line
}

for (const faction of argv[2] ? [argv[2] as FactionId] : FACTION_IDS) for (const well of [true, false]) for (const on of [false, true]) {
  console.log(`${faction}, ${well ? 'defended' : 'left alone'}, ${on ? 'with   ' : 'without'}: ${play(faction, well, on)}`)
}
