// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-wave-pacing/live.test.ts [faction]
// The raid as it is played now, without a picture: three waves (`war-gate-tactics`), its champions, its trebuchets and this
// pacing, and nobody at the controls. What must hold: a city whose player uses the gate (crews at the cannons, portcullis,
// braces, drops, traps) stands to the end and never loses much of the gate at once; the road is never empty for long;
// no wave drags; and a city nobody defends still falls. RAW=1 shows the same raids without the pacing. Half a minute for all four.
import assert from 'node:assert/strict'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CombatSiege } from '../combat-siege/runtime.ts'
import { fakeCity, fakePage } from '../combat-siege/testing.ts'
import { SiegeChampions } from '../siege-champion-bosses/works.ts'
import { RaidTrain } from '../siege-ram-catapult/raid.ts'
import { RaidTactic, layWaves } from '../war-gate-tactics/raid.ts'
import { PacingShow, type Parts } from './show.ts'

const DT = 1 / 20
/** the gate's lowest, the most of it lost within ten seconds, seconds of empty road at a stretch, seconds of a wave */
const FAIR = { gate: 0.2, burst: 0.25, empty: 4, wave: 130 } as const
const { argv, env } = (globalThis as unknown as { process: { argv: string[]; env: Record<string, string | undefined> } }).process
const quiet: Parts = { banner: null, horn: { setLevel: () => undefined, sound: () => true, dispose: () => undefined } }
fakePage()
layWaves()

function play(faction: FactionId, well: boolean) {
  const { defense: d, frame } = fakeCity(faction)
  const siege = new CombatSiege()
  // (the champions' plate would be painted on a real page)
  const page = globalThis as { document?: unknown }
  const { document } = page
  delete page.document
  const champions = new SiegeChampions(d)
  page.document = document
  const train = new RaidTrain(d)
  const show = env.RAW ? null : new PacingShow(d, { volumes: () => ({}) as never, muted: () => false, still: () => true }, quiet)
  if (well) new RaidTactic(d, 'hold')
  const past = new Float32Array(10 / DT).fill(1)
  const waves: number[] = []
  let gate = 1
  let burst = 0
  let empty = 0
  let bare = 0
  let n = 0
  for (; n * DT < 700 && !d.raid.over; n++) {
    const { raid } = d
    if (well) {
      if (d.gate.braces.standing === 0 && d.gate.doorsFree && raid.phase !== 'wave') d.brace()
      if (d.gate.portcullis.state === 'raised') d.portcullis()
      if (raid.living.filter((r) => r.z < 48).length >= 4) d.drop()
      siege.stage?.act('trap')
    }
    frame(DT, false)
    siege.update({ raid: d }, DT)
    show?.update(DT)
    const now = d.report().gate
    gate = Math.min(gate, now)
    burst = Math.max(burst, past[n % past.length] - now)
    past[n % past.length] = now
    if (raid.phase !== 'wave') bare = 0
    else {
      waves[raid.wave - 1] = (waves[raid.wave - 1] ?? 0) + DT
      bare = raid.raiders.some((r) => r.hp > 0) ? 0 : bare + DT
      empty = Math.max(empty, bare)
    }
  }
  const { phase, wave } = d.raid
  train.dispose()
  champions.dispose()
  siege.end()
  show?.dispose()
  d.dispose()
  return { phase, wave, gate, burst, empty, waves }
}

for (const faction of argv[2] ? [argv[2] as FactionId] : FACTION_IDS) for (const well of [true, false]) {
  const r = play(faction, well)
  const who = `${faction}, ${well ? 'well defended' : 'left alone'}`
  console.log(`${who}: ${r.phase} in wave ${r.wave} | gate ${r.gate.toFixed(2)}, worst ten seconds ${r.burst.toFixed(2)} | waves ${r.waves.map((s) => `${Math.round(s)} s`).join(', ')}, empty road ${r.empty.toFixed(1)} s`)
  if (env.RAW) continue
  assert.ok(r.empty <= FAIR.empty, `${who}: nobody on the road for ${r.empty.toFixed(1)} s`)
  assert.ok(r.waves.every((s) => s <= FAIR.wave), `${who}: a wave drags on: ${r.waves}`)
  if (!well) {
    assert.ok(r.phase === 'lost' && r.wave >= 2, `${who}: ${r.phase} in wave ${r.wave}`)
    continue
  }
  assert.equal(r.phase, 'held', `${who}: it fell in wave ${r.wave}`)
  assert.ok(r.gate >= FAIR.gate, `${who}: a gate at ${r.gate.toFixed(2)} is luck`)
  assert.ok(r.burst <= FAIR.burst, `${who}: ${r.burst.toFixed(2)} of the gate gone in ten seconds`)
  assert.ok(r.waves[0] < r.waves[1] && r.waves[1] < r.waves[2], `${who}: each wave is more than the last: ${r.waves}`)
}
console.log('siege-wave-pacing: live raids ok')
