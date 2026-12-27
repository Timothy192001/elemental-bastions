// node --expose-gc --experimental-strip-types --disable-warning=ExperimentalWarning src/features/ov69-attack-siege-planning/ov69-attack-siege-planning.test.ts
// The rules, what is said of each road against the field itself, and real sieges with the plan at work: which road the
// squads take, when shields drop, who has the last word, and what a tick leaves behind.
import assert from 'node:assert/strict'
import * as YUKA from 'yuka'
import { along, fireAt, planningSite, wayTo, type TargetId } from '../../bases/city-expansion/attack-siege-planning/deploymentZones.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { generateAiBase } from '../../bases/matchmaking/ai-bases/index.ts'
import { laneAt, siegeField } from '../../bases/siege/field/index.ts'
import { yukaSteering, type YukaLib } from '../../bases/siege/squads/index.ts'
import { SiegeFormations } from '../squad-formations/siege.ts'
import { SiegeTactic } from '../war-gate-tactics/siege.ts'
import { FORMATIONS, LANES, LANE_INFO, OTHER, START, laneOf, orderOf, roadsOf, standOf, startWith, summary, type LaneId, type Staging } from './rules.ts'
import { StagedAttack } from './siege.ts'

// ---- rules ----
assert.deepEqual(startWith(null, null), START)
assert.deepEqual(startWith({ lane: 'toString', formation: 7 }, 'x'), START, 'a broken save is no plan')
assert.deepEqual(startWith({ lane: 'left', formation: 'wall' }, null), { lane: 'left', formation: 'wall' }, 'the time before')
assert.deepEqual((['charge', 'hold', 'flank'] as const).map((t) => startWith({ lane: 'left', formation: 'wall' }, t).formation), ['wedge', 'wall', 'split'], 'the tactic just chosen sets the formation')
const goals = { left: 'l', center: 'c', right: 'r' }
const mouths = { left: 28, center: 0, right: -28 }
const every: Staging[] = LANES.flatMap((lane) => FORMATIONS.map((formation) => ({ lane, formation })))
for (const s of every) {
  assert.deepEqual(new Set([0, 1, 2, 3].map((i) => laneOf(s, i))), new Set(roadsOf(s)))
  assert.notEqual(OTHER[s.lane], s.lane)
  const at = [0, 1, 2, 3].map((i) => standOf(s, i, mouths, -58))
  for (let i = 0; i < 4; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(at[i].x - at[j].x, at[i].z - at[j].z) > 5, `${s.formation}: squads ${i} and ${j} stand in each other`)
  for (const f of FACTION_IDS) assert.equal(summary(s, f).warn, f === 'stone' && s.lane === 'center')
}
assert.deepEqual(orderOf({ lane: 'left', formation: 'wall' }, 0, goals, false), { command: 'shield-march', lane: 'left' })
assert.deepEqual(orderOf({ lane: 'left', formation: 'wall' }, 0, goals, true), { command: 'attack-wall', target: 'l' })
assert.deepEqual([0, 1].map((i) => orderOf({ lane: 'left', formation: 'split' }, i, goals, false).target), ['l', 'c'])

// ---- what the scouts say is so, at every base ----
for (const seed of [1, 77, 4242, 990_001]) for (const level of [1, 5, 10]) {
  const site = planningSite({ seed, attacker: 'flame', defender: 'tide', wallLevel: level, turretLevel: level })
  const fire = (l: LaneId): number => {
    const way = along(wayTo(site, l, site.field.lanes[l].goal as TargetId))
    return way.reduce((n, p) => n + fireAt(site, p.x, p.z), 0) / way.length
  }
  for (const l of LANES) {
    assert.equal(site.field.lanes[l].name, LANE_INFO[l].name)
    assert.equal(site.field.traps.filter((t) => t.lane === l).length, LANE_INFO[l].traps)
  }
  for (const l of LANES) assert.equal(LANE_INFO[l].fire, l === 'center' ? 'most' : 'less')
  assert.ok(fire('center') > 1.3 * Math.max(fire('left'), fire('right')), `the Gate Road is the hottest at level ${level}`)
  assert.ok(fire('right') < fire('left') + 0.05, `the Gully is no worse than the High Road at level ${level}`)
}

// ---- sieges ----
function siege(attacker: FactionId, defender: FactionId, seed: number, trophies = 500): SiegeMatch {
  const base = generateAiBase(trophies, seed, defender)
  return new SiegeMatch({
    seed, attacker, defender, attackers: generateAiBase(trophies + 300, seed + 77, attacker).garrison, defenders: base.garrison,
    wallLevel: base.wallLevel, turretLevel: base.turretLevel, player: 'attacker', trophies: { attack: trophies, defend: trophies },
    steering: yukaSteering(YUKA as unknown as YukaLib),
  })
}
const squads = (m: SiegeMatch) => [...m.bands.values()].filter((b) => b.q.side === 'attack' && b.q.members.length)
const field = siegeField(1)
/** The road a squad is on, in the field's own frame. */
const roadOf = (p: { x: number; z: number }): LaneId | null => laneAt(field, p.x, p.z - FACE + field.wall.faceZ)

let fell = 0
for (const [n, plan] of every.entries()) {
  const attacker = FACTION_IDS[n % 4]
  const what = `${attacker}, ${plan.formation} by ${plan.lane}`
  const m = siege(attacker, FACTION_IDS[(n + 1) % 4], 11 + n)
  // as in the game: whoever sets up every siege first, then the plan
  const formations = new SiegeFormations(m)
  const tactic = new SiegeTactic(m, 'charge')
  const staged = new StagedAttack(m, plan)
  for (const [i, b] of squads(m).entries()) {
    const mouth = m.ground.field.lanes[laneOf(plan, i)].line[0].x
    assert.ok(Math.abs(b.proxy.x - mouth) < 8, `${what}: squad ${i} waits before its road`)
    assert.ok(b.q.members.every((s) => s.z < FACE - 60), `${what}: and in the camp`)
  }
  assert.equal(m.commander.orders.size, 0, 'nothing is ordered in the walk-up')
  m.begin()
  assert.equal(m.stage, 'outer')
  assert.equal(m.commander.orders.size, squads(m).length, `${what}: everybody has an order as it starts`)
  const roads = new Map<string, Set<LaneId>>()
  let shields = false
  let struck = false
  for (let t = 0; t < 240 && m.stage === 'outer' && !m.result; t += 1 / 20) {
    m.step(1 / 20)
    formations.step(1 / 20)
    tactic.step(1 / 20)
    staged.step(1 / 20)
    m.events.length = 0
    for (const b of squads(m)) {
      const o = m.commander.orders.get(b.id)
      if (o?.shield) shields = true
      if (o?.command === 'attack-wall') struck = true
      const on = b.proxy.z < FACE - 40 && b.proxy.z > FACE - 65 ? roadOf(b.proxy) : null
      if (on) roads.set(b.id, (roads.get(b.id) ?? new Set()).add(on))
    }
  }
  assert.ok(roads.size >= 3, `${what}: they are on their way`)
  for (const [id, on] of roads) assert.ok([...on].every((l) => roadsOf(plan).includes(l)), `${what}: ${id} went by ${[...on]}`)
  const used = new Set([...roads.values()].flatMap((s) => [...s]))
  assert.deepEqual(used, new Set(roadsOf(plan)), `${what}: every road of the plan is used`)
  assert.equal(shields, plan.formation === 'wall', `${what}: shields`)
  assert.ok(struck, `${what}: they strike in the end`)
  assert.equal(tactic.hands, true, 'the tactic leaves the squads to the plan')
  if (!m.result) fell++
}
assert.ok(fell >= 7, `the wall falls to ${fell} of 9 plans`)

// the player's own word: that squad is theirs (here it goes back to the camp), the others go on, also when the shields drop
{
  const m = siege('tide', 'flame', 5)
  const staged = new StagedAttack(m, { lane: 'right', formation: 'wall' })
  m.begin()
  const [own, other] = squads(m).map((b) => b.id)
  assert.ok(m.command({ command: 'regroup', squads: [own] }).ok)
  for (let t = 0; t < 90 && m.stage === 'outer' && !(staged.info().storming); t += 1 / 20) { m.step(1 / 20); staged.step(1 / 20) }
  assert.equal(staged.info().storming, true)
  assert.deepEqual(staged.info().yours, [own])
  assert.notEqual(m.commander.orders.get(own)?.command, 'attack-wall', 'theirs stays theirs')
  assert.equal(m.commander.orders.get(other)?.command, 'attack-wall')
}

// ---- what a tick leaves behind: under the 6,000 bytes a feature may (AGENTS.md), and next to nothing ----
{
  const { gc, process } = globalThis as unknown as { gc?: () => void; process: { memoryUsage(): { heapUsed: number } } }
  assert.ok(gc, 'run it with --expose-gc')
  const m = siege('gale', 'stone', 3)
  const staged = new StagedAttack(m, { lane: 'left', formation: 'wall' })
  m.begin()
  const ticks = 6000
  const run = (): void => { for (let i = 0; i < ticks; i++) staged.step(1 / 60) }
  run()
  let least = Infinity
  for (let k = 0; k < 5; k++) {
    gc!()
    const was = process.memoryUsage().heapUsed
    run()
    least = Math.min(least, (process.memoryUsage().heapUsed - was) / ticks)
  }
  assert.ok(least < 200, `${least.toFixed(0)} bytes a tick`)
  console.log(`${Math.max(0, least).toFixed(1)} bytes a tick`)
}

console.log('attack siege planning: ok')
