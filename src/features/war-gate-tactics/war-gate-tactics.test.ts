// node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/war-gate-tactics/war-gate-tactics.test.ts [faction]
// The rules, the question at the gate's edges, whole raids and whole sieges without a picture. FULL=1: every pair of factions.
import assert from 'node:assert/strict'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { RAID, waveMen, waveRams } from '../../bases/integration/city-defense/raid.ts'
import { hurtChampion, makeChampion } from '../../bases/integration/stage3/champion.ts'
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { simulate } from '../../bases/integration/stage3/simulate.ts'
import { fakeCity, fakePage } from '../combat-siege/testing.ts'
import type { FeatureContext } from '../types.ts'
import { RaidTactic, layWaves } from './raid.ts'
import { createWarGateTactics } from './register.ts'
import {
  RAID_ORDER, RAID_WAVES, TACTICS, TACTIC_INFO, ambushSpot, attackOrder, attackStand, defendStand, insideOrder, siegeWave, tacticOf, verdictLine,
  type Tactic,
} from './rules.ts'
import { SiegeTactic, type SiegeWords } from './siege.ts'

const { argv, env } = (globalThis as unknown as { process: { argv: string[]; env: Record<string, string | undefined> } }).process
const factions: readonly FactionId[] = argv[2] ? [argv[2] as FactionId] : FACTION_IDS

// ---- rules ----
assert.deepEqual(TACTICS.map((t) => TACTIC_INFO[t].name), ['All-Out Charge', 'Hold the Line', 'Flank Assault'])
assert.equal(tacticOf('flank'), 'flank')
assert.equal(tacticOf('toString'), null)
const goals = { left: 'l', center: 'c', right: 'r' }
for (const n of [1, 2, 3, 4]) for (const t of TACTICS) {
  const at = Array.from({ length: n }, (_, i) => attackStand(t, i, n, -58))
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(at[i].x - at[j].x, at[i].z - at[j].z) > 5, `${t}: squads ${i} and ${j} of ${n} stand in each other`)
}
const wide = (t: Tactic): number => { const x = [0, 1, 2, 3].map((i) => attackStand(t, i, 4, -58).x); return Math.max(...x) - Math.min(...x) }
assert.ok(wide('hold') < wide('charge') && wide('charge') < wide('flank'), 'three formations that look different')
assert.deepEqual([0, 1, 2].map((i) => attackOrder('flank', i, 'gale', goals).command), ['flank-left', 'flank-right', 'flank-left'])
assert.equal(attackOrder('charge', 0, 'gale', goals).target, 'c')
assert.equal(attackOrder('charge', 0, 'stone', goals).target, 'r', 'Stone goes for stone, not for the timber gate')
assert.equal(insideOrder('flank', 1, new Set()), 'barracks')
assert.equal(insideOrder('flank', 1, new Set(['barracks'])), 'auto')
assert.equal(insideOrder('hold', 0, new Set()), 'gate-court')
assert.equal(defendStand('charge', 1, 3).x, 0)
assert.ok(ambushSpot(1, 0, 45, false).x - 9.3 > 9, 'out of a raider\'s sight')
assert.deepEqual([siegeWave({ stage: 'closed', plaza: false }, 0), siegeWave({ stage: 'outer', plaza: false }, 0), siegeWave({ stage: 'closed', plaza: false }, 1), siegeWave({ stage: 'inner', plaza: false }, 1), siegeWave({ stage: 'inner', plaza: true }, 2)], [0, 1, 1, 2, 3])
assert.equal(verdictLine('defeat', 'attack', 2, 3), 'Lost in wave 2 of 3')
assert.equal(verdictLine('victory', 'defend', 1, 3), 'Stopped in wave 1 of 3')

// ---- the waves are laid over the raid's numbers and taken off again ----
{
  const was = JSON.stringify(RAID)
  const undo = layWaves()
  assert.equal(RAID.waves, 3 as number)
  const men = [1, 2, 3].map(waveMen)
  assert.ok(men[0] < men[1] && men[1] < men[2], 'each wave is bigger')
  assert.deepEqual([1, 2, 3].map(waveRams), [0, 1, 2])
  undo()
  assert.equal(JSON.stringify(RAID), was)
}

// ---- the plugin: nothing is loaded before the base, a failed load is told once and tried again ----
{
  const heard: string[] = []
  const fake = globalThis as { window?: unknown }
  const { window } = fake
  let listeners = 0
  fake.window = { addEventListener: () => listeners++, removeEventListener: () => listeners-- }
  const works = { key: () => false, moved: (m: string) => void heard.push(m), update: () => undefined, dispose: () => void heard.push('gone') }
  let loads = 0
  const p = createWarGateTactics(async () => (loads++, works))
  const ctx = { mode: 'menu', hook: () => null } as unknown as FeatureContext
  assert.equal(p.id, 'war-gate-tactics')
  const off = p.mount!(ctx) as () => void
  p.onModeChange!(ctx, 'menu')
  p.update!(ctx, 0.016)
  assert.equal(loads, 0)
  p.onModeChange!(ctx, 'city')
  p.onModeChange!(ctx, 'base')
  await new Promise((r) => setTimeout(r))
  assert.equal(loads, 1)
  assert.deepEqual(heard, ['base'])
  off()
  assert.deepEqual(heard, ['base', 'gone'])
  assert.equal(listeners, 0)
  fake.window = window
}

// ---- whole raids ----
const DT = 1 / 20

/** `hero`: somebody throws from the wall now and then, drops what hangs over the gate, and bars it if the tactic lets them. */
function raid(faction: FactionId, tactic: Tactic | null, hero: boolean): { d: CityDefense; seconds: number; t: RaidTactic | null; ambush: number; sprung: boolean } {
  const { defense: d, frame } = fakeCity(faction)
  const t = tactic && new RaidTactic(d, tactic)
  if (tactic) assert.equal(d.walls.order, RAID_ORDER[tactic])
  let seconds = 0
  let next = 0
  let ambush = 0
  let sprung = false
  for (; seconds < 600 && !d.raid.over; seconds += DT) {
    if (hero) {
      if (tactic === 'hold') {
        if (d.gate.braces.standing === 0 && d.gate.doorsFree && d.raid.phase !== 'wave') d.brace()
        if (d.gate.portcullis.state === 'raised') d.portcullis()
      }
      if (d.raid.living.filter((r) => r.z < 48).length >= 4) d.drop()
      if ((next -= DT) <= 0) {
        next = 2.4
        const at = d.raid.living.filter((r) => r.z < 82).sort((a, b) => a.z - b.z)[0]
        if (at) for (const r of d.raid.living) if (Math.hypot(r.x - at.x, r.z - at.z) < 2.8) d.raid.hurt(r.id, { damage: 38, knock: 2, dirZ: 1 })
      }
    }
    frame(DT, false)
    t?.update(DT)
    if (tactic === 'flank' && d.raid.phase === 'wave' && !t!.sprung) ambush = Math.max(ambush, d.walls.garrison.living.filter((s) => s.role === 'guard' && Math.abs(s.x) > 18 && s.z > 60).length)
    sprung ||= !!t?.sprung
  }
  return { d, seconds, t, ambush, sprung }
}

fakePage()
const lift = layWaves()
let held = 0
let fought = 0
for (const f of factions) {
  const alone = raid(f, null, false)
  assert.equal(alone.d.raid.phase, 'lost', `${f}: a base nobody defends falls`)
  assert.ok(alone.d.raid.wave >= 2, `${f}: but not in the first wave`)
  alone.d.dispose()
  for (const t of TACTICS) {
    const r = raid(f, t, true)
    console.log(`raid  ${f.padEnd(5)} ${t.padEnd(6)} ${r.d.raid.phase} in wave ${r.d.raid.wave} of ${RAID_WAVES.waves}, gate ${r.d.report().gate.toFixed(2)}, ${r.d.report().men} men, ${Math.round(r.seconds)} s`)
    fought++
    if (r.d.raid.phase === 'held') held++
    assert.equal(r.d.raid.wave, 3, `${f} ${t}: it gets as far as the last wave`)
    assert.ok(r.seconds > 80 && r.seconds < 300, `${f} ${t}: ${r.seconds} s`)
    if (t === 'flank') assert.ok(r.ambush >= 6 && r.sprung, `${f}: the ambush lay in wait (${r.ambush}) and sprang (${r.sprung})`)
    r.d.dispose()
  }
  assert.ok(held > 0)
}
if (!argv[2]) assert.ok(held >= fought * 0.6, `${held} of ${fought} raids held`)

// another order takes the flank out of our hands
{
  const { defense: d, frame } = fakeCity('stone')
  const t = new RaidTactic(d, 'flank')
  assert.ok(t.stands)
  d.order('hold-ramparts')
  assert.ok(!t.stands)
  const posts = JSON.stringify(d.walls.posts)
  for (let i = 0; i < 40; i++) { frame(DT, false); t.update(DT) }
  assert.equal(JSON.stringify(d.walls.posts), posts)
  d.dispose()
}
lift()

// ---- whole sieges: the computer's champion stands in for the player's hero ----
const waves: number[] = []
const verdicts: string[] = []
const words: SiegeWords = { wave: (n) => void waves.push(n), over: (v) => void verdicts.push(v) }

function siege(attacker: FactionId, defender: FactionId, side: 'attacker' | 'defender', tactic: Tactic, seed: number, player = false) {
  let st: SiegeTactic | null = null
  let m: SiegeMatch | null = null
  const proto = Object.getPrototypeOf(simulateMatch) as SiegeMatch
  const { begin, step } = proto
  waves.length = verdicts.length = 0
  proto.begin = function (this: SiegeMatch) {
    m = this
    const attack = side === 'attacker'
    const c = makeChampion(side, 0, attack ? this.ground.field.camp.maxZ + 6 : 51, attack ? 0 : Math.PI, 3)
    this.champions.push(c)
    this.hero = c as never
    this.onHero = (d, x, z, k) => void hurtChampion(c, d, k, x, z)
    st = new SiegeTactic(this, tactic, words)
    begin.call(this)
    if (player && attack) this.command({ command: 'regroup' })
  }
  proto.step = function (this: SiegeMatch, dt: number) {
    step.call(this, dt)
    st?.step(dt)
  }
  try {
    const { r } = simulate(attacker, defender, seed, 700, { player: side })
    return { r, st: st as SiegeTactic | null, m: m as SiegeMatch | null }
  } finally {
    proto.begin = begin
    proto.step = step
  }
}
const simulateMatch = simulate('gale', 'stone', 11, 700).m

const pairs: [FactionId, FactionId][] = env.FULL
  ? FACTION_IDS.flatMap((a) => FACTION_IDS.filter((d) => d !== a).map((d): [FactionId, FactionId] => [a, d]))
  : [['flame', 'gale'], ['stone', 'tide'], ['tide', 'flame'], ['gale', 'stone']]
for (const side of ['attacker', 'defender'] as const) for (const t of TACTICS) {
  let won = 0
  let time = 0
  for (const [a, d] of pairs) {
    const { r, st } = siege(a, d, side, t, 11)
    if (r.winner === side) won++
    time += (r.stage1Time + r.stage2Time) / pairs.length
    assert.deepEqual(waves, [1, 2, 3].slice(0, waves.length), `${a} v ${d}: the waves come in order`)
    assert.deepEqual(verdicts, [r.winner === side ? 'victory' : 'defeat'], 'one word at the end')
    assert.ok(!st!.hands, 'only the tactic gave orders')
  }
  console.log(`siege ${side} ${t.padEnd(6)} won ${won} of ${pairs.length}, ${Math.round(time)} s`)
  if (side === 'attacker') assert.ok(won >= pairs.length / 2, `${t}: an attack has a fair chance`)
}
// the player's own word counts from then on
assert.ok(siege('gale', 'stone', 'attacker', 'charge', 11, true).st!.hands)

console.log('war-gate-tactics: ok')
