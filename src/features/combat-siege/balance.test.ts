// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/combat-siege/balance.test.ts [faction]
// Whole raids with everything of this feature on, without a picture (about 10 s a faction; all four by default): a city well
// defended still holds, one left alone still falls, and the champion is met.
import assert from 'node:assert/strict'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CombatSiege } from './runtime.ts'
import { fakeCity, fakePage } from './testing.ts'

const DT = 1 / 20
fakePage()

function play(faction: FactionId, well: boolean): { ended: string; wave: number; gate: number; met: boolean; beaten: boolean; seconds: number } {
  const { defense: d, frame, scene } = fakeCity(faction)
  const feature = new CombatSiege()
  const ctx = { raid: d }
  if (well) d.order('man-cannons')
  let gate = 1
  let met = false
  let t = 0
  for (; t < 1100 && !d.raid.over; t += DT) {
    if (well) {
      if (d.gate.braces.standing === 0 && d.gate.doorsFree && d.raid.phase !== 'wave') d.brace()
      if (d.gate.portcullis.state === 'raised') d.portcullis()
      if (d.raid.living.filter((r) => r.z < 48).length >= 4) d.drop()
      feature.stage?.act('trap')
    }
    frame(DT, false)
    feature.update(ctx, DT)
    met ||= d.raid.living.some((r) => r.id > 9e5)
    gate = Math.min(gate, d.report().gate)
  }
  const { phase, wave } = d.raid
  assert.deepEqual(feature.stage?.failed, [], `${faction}: nothing broke`)
  assert.equal(feature.stage?.adapters.length, 8)
  const beaten = met && !d.raid.living.some((r) => r.id > 9e5)
  feature.end()
  assert.equal(scene.getObjectByName('combat-siege'), undefined)
  d.dispose()
  return { ended: phase, wave, gate, met, beaten, seconds: Math.round(t) }
}

const arg = (globalThis as unknown as { process: { argv: string[] } }).process.argv[2]
for (const faction of arg ? [arg as FactionId] : FACTION_IDS) {
  const alone = play(faction, false)
  const well = play(faction, true)
  console.log(faction, 'alone:', alone.ended, 'in wave', alone.wave, '| well:', well.ended, 'in wave', well.wave, `gate ${well.gate.toFixed(2)}, ${well.seconds} s, champion ${well.beaten ? 'beaten' : well.met ? 'met' : 'never seen'}`)
  assert.equal(alone.ended, 'lost', `${faction}: a city nobody defends falls`)
  assert.ok(alone.wave >= 2 && alone.wave <= 5, `${faction}: left alone it fell in wave ${alone.wave}`)
  assert.equal(well.ended, 'held', `${faction}: well defended, it fell in wave ${well.wave}`)
  assert.ok(well.beaten, `${faction}: the champion came and fell`)
}
console.log('combat-siege: balance ok')
