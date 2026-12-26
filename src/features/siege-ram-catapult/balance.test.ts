// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-ram-catapult/balance.test.ts [faction] [before] [five]
// Whole raids with the trebuchets and with `combat-siege`, without a picture: a city well defended still holds and breaks
// them, one left alone still falls. The raid is the one players meet: three waves, as `war-gate-tactics` lays
// them. `before` plays the well defended one without them too; `five`: the raid's own five waves.
import assert from 'node:assert/strict'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { RAID } from '../../bases/integration/city-defense/raid.ts'
import { CombatSiege } from '../combat-siege/runtime.ts'
import { fakeCity, fakePage } from '../combat-siege/testing.ts'
import { SiegeChampions } from '../siege-champion-bosses/works.ts'
import { layWaves } from '../war-gate-tactics/raid.ts'
import { RaidTrain, raidTrebuchets } from './raid.ts'

const DT = 1 / 20
fakePage()

interface Played { ended: string; wave: number; gate: number; beaten: number; thrown: number; seconds: number; men: number }

function play(faction: FactionId, well: boolean, engines = true): Played {
  const { defense: d, frame } = fakeCity(faction)
  const siege = new CombatSiege()
  const page = globalThis as { document?: unknown }
  const { document } = page
  delete page.document
  const champions = new SiegeChampions(d)
  page.document = document
  const mine = engines ? new RaidTrain(d) : null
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
  const { phase, wave } = d.raid
  const men = d.walls.garrison.living.length
  const thrown = mine?.engines.reduce((s, e) => s + e.thrown, 0) ?? 0
  const beaten = mine?.beaten ?? 0
  mine?.dispose()
  assert.ok(!mine || !d.raid.raiders.some((r) => r.id >= 910_000), 'none is left among the raiders')
  champions.dispose()
  siege.end()
  d.dispose()
  return { ended: phase, wave, gate, beaten, thrown, seconds: Math.round(t), men }
}

const { argv } = (globalThis as unknown as { process: { argv: string[] } }).process
if (!argv.includes('five')) layWaves()
const all = Array.from({ length: RAID.waves }, (_, i) => raidTrebuchets(i + 1)).reduce((s, n) => s + n)
for (const faction of argv[2] ? [argv[2] as FactionId] : FACTION_IDS) {
  const alone = play(faction, false)
  const well = play(faction, true)
  const before = argv.includes('before') ? play(faction, true, false) : null
  console.log(faction, 'alone:', alone.ended, 'in wave', alone.wave, '| well:', well.ended, 'in wave', well.wave, `gate ${well.gate.toFixed(2)}, ${well.seconds} s, ${well.beaten} trebuchets beaten, ${well.thrown} shots, ${well.men} men left`, before ? `| without them: ${before.ended} gate ${before.gate.toFixed(2)}, ${before.seconds} s, ${before.men} men` : '')
  assert.equal(alone.ended, 'lost', `${faction}: a city nobody defends falls`)
  assert.ok(alone.wave >= 2, `${faction}: left alone it fell in wave ${alone.wave}`)
  assert.equal(well.ended, 'held', `${faction}: well defended, it fell in wave ${well.wave}`)
  assert.equal(well.beaten, all, `${faction}: all of them came and fell`)
}
console.log('siege-ram-catapult: balance ok')
