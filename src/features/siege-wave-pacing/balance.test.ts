// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-wave-pacing/balance.test.ts [faction]
// Whole raids without a picture, with `combat-siege` (who comes, and the champion) and this pacing on, and once with neither:
// a city well defended holds, one left alone falls. BASE=1 prints the same raids without the pacing, to compare.
import assert from 'node:assert/strict'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CombatSiege } from '../combat-siege/runtime.ts'
import { fakeCity, fakePage } from '../combat-siege/testing.ts'
import { PacingShow, type Parts } from './show.ts'

const DT = 1 / 20
fakePage()
const still: Parts = { banner: null, horn: { setLevel: () => undefined, sound: () => true, dispose: () => undefined } }

function play(faction: FactionId, well: boolean, paced: boolean, director: boolean): { ended: string; wave: number; gate: number; men: number; seconds: number } {
  const { defense: d, frame } = fakeCity(faction)
  const feature = director ? new CombatSiege() : null
  const show = paced ? new PacingShow(d, { volumes: () => ({}) as never, muted: () => false, still: () => true }, still) : null
  if (well) d.order('man-cannons')
  let gate = 1
  let t = 0
  for (; t < 1300 && !d.raid.over; t += DT) {
    if (well) {
      if (d.gate.braces.standing === 0 && d.gate.doorsFree && d.raid.phase !== 'wave') d.brace()
      if (d.gate.portcullis.state === 'raised') d.portcullis()
      if (d.raid.living.filter((r) => r.z < 48).length >= 4) d.drop()
      feature?.stage?.act('trap')
    }
    frame(DT, false)
    feature?.update({ raid: d }, DT)
    show?.update(DT)
    gate = Math.min(gate, d.report().gate)
  }
  const { phase, wave } = d.raid
  const men = d.report().men
  feature?.end()
  show?.dispose()
  d.dispose()
  return { ended: phase, wave, gate, men, seconds: Math.round(t) }
}

const { argv, env } = (globalThis as unknown as { process: { argv: string[]; env: Record<string, string | undefined> } }).process
for (const faction of argv[2] ? [argv[2] as FactionId] : FACTION_IDS) for (const director of [true, false]) {
  for (const paced of env.BASE ? [false, true] : [true]) {
    const alone = play(faction, false, paced, director)
    const well = play(faction, true, paced, director)
    console.log(faction, director ? 'director' : 'bare    ', paced ? 'paced  ' : 'unpaced', `| alone: ${alone.ended} in wave ${alone.wave}, ${alone.seconds} s | well: ${well.ended} in wave ${well.wave}, gate ${well.gate.toFixed(2)}, ${well.men} men, ${well.seconds} s`)
    if (!paced) continue
    assert.equal(alone.ended, 'lost', `${faction}: a city nobody defends falls`)
    assert.ok(alone.wave >= 2, `${faction}: left alone it fell in wave ${alone.wave}`)
    assert.equal(well.ended, 'held', `${faction}: well defended, it fell in wave ${well.wave}`)
  }
}
console.log('siege-wave-pacing: balance ok')
