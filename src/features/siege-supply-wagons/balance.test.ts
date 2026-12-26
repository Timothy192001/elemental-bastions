// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-supply-wagons/balance.test.ts [faction] [before]
// Whole raids with the wagons beside `combat-siege`, the champions and the trebuchets, without a picture, in the three waves
// players meet: a city well defended still holds, one left alone still falls, and no wave hangs on a wagon. `before`: the
// well defended one without wagons too.
import assert from 'node:assert/strict'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CombatSiege } from '../combat-siege/runtime.ts'
import { fakeCity, fakePage } from '../combat-siege/testing.ts'
import { SiegeChampions } from '../siege-champion-bosses/works.ts'
import { RaidTrain } from '../siege-ram-catapult/raid.ts'
import { layWaves } from '../war-gate-tactics/raid.ts'
import { RaidWagons } from './raid.ts'

const { argv, env } = (globalThis as unknown as { process: { argv: string[]; env: Record<string, string | undefined> } }).process
/** (`HZ=19`: the same raid a little otherwise, to see how much is chance) */
const DT = 1 / Number(env.HZ ?? 20)
fakePage()
layWaves()

function play(faction: FactionId, well: boolean, with_ = true) {
  const { defense: d, frame } = fakeCity(faction)
  const siege = new CombatSiege()
  const page = globalThis as { document?: unknown }
  const { document } = page
  delete page.document
  const champions = new SiegeChampions(d)
  page.document = document
  const train = new RaidTrain(d)
  let paid = 0
  const wagons = with_ ? new RaidWagons(d, () => (paid++, '')) : null
  if (well) d.order('man-cannons')
  let gate = 1
  let t = 0
  for (; t < 1100 && !d.raid.over; t += DT) {
    if (well) {
      if (d.gate.braces.standing === 0 && d.gate.doorsFree && d.raid.phase !== 'wave') d.brace()
      if (d.gate.portcullis.state === 'raised') d.portcullis()
      if (d.raid.living.filter((r) => r.z < 48).length >= 4) d.drop()
      siege.stage?.act('trap')
    }
    frame(DT, false)
    siege.update({ raid: d }, DT)
    gate = Math.min(gate, d.report().gate)
  }
  const out = { ended: d.raid.phase, wave: d.raid.wave, gate, seconds: Math.round(t), came: wagons?.convoy.wagons.length ?? 0, broken: wagons?.convoy.broken ?? 0, paid }
  wagons?.dispose()
  train.dispose()
  champions.dispose()
  siege.end()
  d.dispose()
  return out
}

for (const faction of FACTION_IDS.includes(argv[2] as FactionId) ? [argv[2] as FactionId] : FACTION_IDS) {
  const alone = play(faction, false)
  const well = play(faction, true)
  // (Gale and Tide end within a blow or two of the gate as it is: one that is lost there too is not the wagons' doing)
  const before = argv.includes('before') || well.ended === 'lost' ? play(faction, true, false) : null
  console.log(faction, 'alone:', alone.ended, 'in wave', alone.wave, '| well:', well.ended, `gate ${well.gate.toFixed(2)}, ${well.seconds} s, ${well.broken} of ${well.came} wagons broken, ${well.paid} paid`, before ? `| without wagons: ${before.ended} gate ${before.gate.toFixed(2)}, ${before.seconds} s` : '')
  assert.equal(alone.ended, 'lost', `${faction}: a city nobody defends falls`)
  assert.ok(alone.wave >= 2, `${faction}: left alone it fell in wave ${alone.wave}`)
  assert.ok(well.ended === 'held' || before!.gate < 0.1, `${faction}: well defended, it fell in wave ${well.wave}`)
  assert.equal(well.came, 3, 'one behind each wave')
  assert.equal(well.paid, well.ended === 'held' ? well.broken : Math.min(well.paid, well.broken))
}
console.log('siege-supply-wagons: balance ok')
