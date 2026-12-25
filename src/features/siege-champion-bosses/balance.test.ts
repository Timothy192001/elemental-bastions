// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-champion-bosses/balance.test.ts [faction]
// Whole raids with the champions and with `combat-siege` (its waves, traps and last champion), without a picture: a city
// well defended still holds and beats all three, one left alone still falls. About 15 s a faction; all four by default.
import assert from 'node:assert/strict'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CombatSiege } from '../combat-siege/runtime.ts'
import { fakeCity, fakePage } from '../combat-siege/testing.ts'
import { SiegeChampions } from './works.ts'

const DT = 1 / 20
fakePage()

function play(faction: FactionId, well: boolean, champions = true): { ended: string; wave: number; gate: number; felled: number; seconds: number } {
  const { defense: d, frame } = fakeCity(faction)
  const siege = new CombatSiege()
  const page = globalThis as { document?: unknown }
  const { document } = page
  delete page.document
  const mine = champions ? new SiegeChampions(d) : null
  page.document = document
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
  assert.deepEqual(siege.stage?.failed, [], `${faction}: nothing of combat-siege broke`)
  const felled = mine?.felled ?? 0
  mine?.dispose()
  siege.end()
  d.dispose()
  return { ended: phase, wave, gate, felled, seconds: Math.round(t) }
}

const { argv } = (globalThis as unknown as { process: { argv: string[] } }).process
for (const faction of argv[2] ? [argv[2] as FactionId] : FACTION_IDS) {
  const alone = play(faction, false)
  const well = play(faction, true)
  const before = argv[3] ? play(faction, true, false) : null
  console.log(faction, 'alone:', alone.ended, 'in wave', alone.wave, '| well:', well.ended, 'in wave', well.wave, `gate ${well.gate.toFixed(2)}, ${well.seconds} s, ${well.felled} champions beaten`, before ? `| without them: ${before.ended} gate ${before.gate.toFixed(2)}, ${before.seconds} s` : '')
  assert.equal(alone.ended, 'lost', `${faction}: a city nobody defends falls`)
  assert.ok(alone.wave >= 2, `${faction}: left alone it fell in wave ${alone.wave}`)
  assert.equal(well.ended, 'held', `${faction}: well defended, it fell in wave ${well.wave}`)
  assert.equal(well.felled, 3, `${faction}: all three came and fell`)
}
console.log('siege-champion-bosses: balance ok')
