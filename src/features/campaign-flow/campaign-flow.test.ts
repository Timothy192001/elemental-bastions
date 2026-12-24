// The engines in real matches without a picture, the summary, the way a siege is followed, and mounting.
import assert from 'node:assert/strict'
import { PLAN, aimLane, assign, deploy, planArmy, planningSite, suggestPlan, toWorldZ, PlanOrders, type AttackPlan } from '../../bases/city-expansion/attack-siege-planning/index.ts'
import { missionBase, missionOf } from '../../bases/city-expansion/single-player-campaign/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { MATCH, SiegeMatch } from '../../bases/integration/stage3/match.ts'
import type { MatchOptions } from '../../bases/integration/stage3/types.ts'
import { ENGINES, EngineTrain, buildEngines, engineLine, engineReport, type Engine } from './engines.ts'
import { moreTowers, runState, summarize, towersOf, type Holdings, type Outcome } from './flow.ts'
import { createCampaignFlow } from './register.ts'

const ok = (what: string): void => console.log(`ok ${what}`)

// ---- sieges ----

const mission = missionOf('stone-outpost')!
const base = missionBase(mission)
const men = (id: string): MatchOptions['attackers'][number] => ({
  id, troops: [{ role: 'vanguard', tier: 1, count: 2 }, { role: 'ranged', tier: 1, count: 2 }, { role: 'breacher', tier: 1, count: 1 }, { role: 'shieldbearer', tier: 1, count: 1 }],
})
const brief = (): MatchOptions => ({
  seed: 77, attacker: 'tide', defender: mission.faction, attackers: ['a', 'b', 'c', 'd', 'e'].map(men), defenders: base.garrison,
  wallLevel: base.wallLevel, turretLevel: base.turretLevel, player: 'attacker', trophies: { attack: base.trophies, defend: base.trophies },
})

/** Every squad and the ram down the middle to the gate, the catapults with them as far as the road has room. */
function gatePlan(site: ReturnType<typeof planningSite>, army: ReturnType<typeof planArmy>): AttackPlan {
  let plan = suggestPlan(site, army)
  for (const s of [...army.squads, ...army.engines]) plan = assign(site, army, plan, s.id, null).plan
  plan = aimLane(site, army, plan, 'center', 'gate').plan
  for (const s of [...army.squads, ...army.engines.filter((e) => e.kind === 'ram'), ...army.engines]) plan = assign(site, army, plan, s.id, 'center').plan
  return plan
}

interface Played { m: SiegeMatch; engines: readonly Engine[]; breach: number; thrown: number; bolts: number; states: Set<string> }
const TICK = 1 / 30

function play(o: { engines: boolean; own?: MatchOptions['attacker']; gate?: boolean; towers?: string[]; seconds: number }): Played {
  const from = { ...brief(), attacker: o.own ?? 'tide' }
  const site = planningSite(from)
  const army = planArmy(from.attackers)
  const d = deploy(site, army, o.gate ? gatePlan(site, army) : suggestPlan(site, army))!
  const m = new SiegeMatch({ ...from, attackers: d.attackers })
  m.begin()
  const orders = new PlanOrders(d, toWorldZ(site, 0, FACE))
  const engines = buildEngines(m.o, d, FACE, new Set(o.towers))
  const train = o.engines ? new EngineTrain(m, engines) : null
  const out: Played = { m, engines, breach: Infinity, thrown: 0, bolts: 0, states: new Set() }
  let t = 0
  for (let i = 0; t < o.seconds && !m.result; i++, t += TICK) {
    if (i % 9 === 0 && m.stage === 'outer') orders.outside(m.scene.squads, (r) => m.command(r))
    m.step(TICK)
    train?.step(TICK)
    for (const { e } of m.events as { e?: { type?: string; y?: number } }[]) {
      if (e?.type !== 'thrown') continue
      out.thrown++
      if (e.y === 6) out.bolts++
    }
    m.events.length = 0
    for (const e of engines) out.states.add(e.state)
    if (out.breach === Infinity && m.stage === 'inner') out.breach = t
  }
  return out
}

{
  const site = planningSite(brief())
  const army = planArmy(brief().attackers)
  const d = deploy(site, army, gatePlan(site, army))!
  assert.ok(d.engines.some((e) => e.kind === 'ram') && d.engines.some((e) => e.kind === 'catapult'))
  const all = buildEngines(brief(), d, FACE, new Set(['catapult-1']))
  const wall = toWorldZ(site, site.targets.gate.z, FACE)
  for (const e of all) {
    const end = e.way[e.way.length - 1]
    assert.ok(e.length > 10 && e.way.every((p, i) => !i || p.z > e.way[i - 1].z), `${e.id} goes forward`)
    assert.ok(end.z < wall + 0.01, `${e.id} stops before the wall`)
    assert.ok(e.bands.length > 0, `${e.id} has a crew`)
  }
  const tower = all.find((e) => e.id === 'catapult-1')!
  assert.equal(tower.role, 'tower')
  assert.ok(Math.abs(wall - tower.way[tower.way.length - 1].z - ENGINES.tower.standOff) < 0.01)
  ok('a plan becomes engines on its roads')
}

{
  // (what a blow of the hero's counts for on a wall is the match's own number: the engines divide by it)
  assert.equal(MATCH.siege, 2.2)
  // (Stone cannot channel at a gate: it is timber. Its squads are at it for minutes without a ram.)
  const without = play({ engines: false, gate: true, own: 'stone', seconds: 130 })
  const withThem = play({ engines: true, gate: true, own: 'stone', seconds: 130 })
  const ram = withThem.engines.find((e) => e.role === 'ram')!
  assert.ok(ram.wall > 200, `the ram did ${ram.wall}`)
  assert.ok(withThem.breach < without.breach - 5, `the wall fell at ${withThem.breach} s, without engines at ${without.breach}`)
  assert.ok(without.engines.every((e) => e.wall === 0 && e.gone === 0))
  assert.ok(withThem.states.has('rolling') && withThem.states.has('working'))
  // `strikeAt` and back: never more than the gate had
  const whole = planningSite(brief()).targets.gate.hp
  assert.ok(ram.wall <= whole + 1)
  ok(`the ram breaks the gate: ${withThem.breach.toFixed(0)} s, not ${without.breach === Infinity ? 'at all' : `${without.breach.toFixed(0)} s`}`)
}

{
  const p = play({ engines: true, seconds: 150 })
  const cats = p.engines.filter((e) => e.role === 'catapult')
  assert.ok(cats.length > 0)
  assert.ok(cats.reduce((n, e) => n + e.wall, 0) > 150)
  assert.ok(cats.reduce((n, e) => n + e.felled, 0) > 0, 'they thin out the defenders')
  assert.ok(p.thrown > 3, 'their shots are told to the match, which shows them')
  ok('catapults wear down the wall and the wave behind it')
}

{
  const p = play({ engines: true, towers: ['catapult-1'], seconds: 150 })
  const tower = p.engines.find((e) => e.role === 'tower')!
  assert.ok(tower.mended > 50, `the tower gave ${tower.mended}`)
  assert.ok(p.states.has('inside') && p.bolts > 3, 'it goes in with them, and fights there')
  assert.equal(tower.wall, 0)
  for (const b of p.m.bands.values()) {
    assert.ok(b.pool <= b.poolMax + 1e-6)
    for (const s of b.q.members) assert.ok(s.hp <= s.maxHp + 1e-6)
  }
  for (const u of p.m.inner?.units ?? []) assert.ok(u.hp <= u.soldiers * u.each + 1e-3)
  ok('a tower mends the squads, never past whole')
}

{
  // nobody left on its road or near it: it stands still
  const p = play({ engines: false, gate: true, seconds: 1 })
  const crewless = new EngineTrain({
    stage: 'outer', bands: new Map(), scene: p.m.scene, events: [], o: p.m.o, inner: null,
    heroTargets: () => [], strikeAt: () => { throw new Error('an engine without a crew struck') }, sectionShare: () => 1, own: () => ({ left: 0, total: 0 }),
  }, p.engines)
  for (let i = 0; i < 300; i++) crewless.step(0.1)
  assert.ok(p.engines.every((e) => e.state === 'no-crew' && e.gone === 0))
  assert.equal(engineLine(p.engines[0], 1), 'No crew')
  assert.deepEqual(engineReport(p.engines), [])
  ok('no crew, no engine')
}

{
  const one = buildEnginesOnce()
  const e = { ...one, state: 'working' as const, gone: one.length }
  assert.equal(engineLine({ ...e, role: 'ram', target: 'gate', wall: 1326 }, 0.424), 'Gate \u22121,326')
  assert.equal(engineLine({ ...e, role: 'ram', target: 'gate' }, 1), 'At the gate')
  assert.equal(engineLine({ ...e, role: 'catapult', target: 'weak-left', wall: 96, felled: 1 }, 0.5), 'Wall \u221296 \u00b7 1 foe')
  assert.equal(engineLine({ ...e, role: 'catapult', felled: 0 }, 0), 'Over the wall')
  assert.equal(engineLine({ ...e, role: 'tower', mended: 1234.4 }, 1), '+1,234 health')
  assert.equal(engineLine({ ...e, state: 'waiting', gone: e.length / 2 }, 1), '50% there')
  assert.equal(engineLine({ ...e, gone: 0 }, 1), 'In camp')
  assert.deepEqual(engineReport([{ ...e, role: 'ram', wall: 640 }, { ...e, role: 'catapult', wall: 0, felled: 3 }]), [
    { label: 'Ram', value: '640 gate damage' }, { label: 'Catapults', value: '3 foes felled' },
  ])
  ok('what the HUD and the summary say of them')
}

function buildEnginesOnce(): Engine {
  const site = planningSite(brief())
  const army = planArmy(brief().attackers)
  return buildEngines(brief(), deploy(site, army, gatePlan(site, army))!, FACE)[0]
}

// ---- the end ----

{
  const was: Holdings = { gold: 900, essence: 200, shards: 5, stars: ['win'] }
  const r: Outcome = {
    winner: 'attacker', reason: 'citadel-captured', stage1Time: 80, stage2Time: 45.6, survivors: { attacker: 21 }, deployed: { attacker: 30 }, destroyed: 0.754,
  }
  const s = summarize(mission, r, was, { gold: 2150, essence: 200, shards: 6, stars: ['win', 'swift'] }, [{ label: 'Ram', value: '640 gate damage' }])
  assert.ok(s.won && s.title.includes(mission.name))
  assert.deepEqual(s.rewards, [{ text: '+1,250 gold', loss: false }, { text: '+1 Shard', loss: false }])
  assert.deepEqual(s.stars.map((x) => [x.id, x.held, x.fresh]), [['win', true, false], ['swift', true, true], ['spared', false, false]])
  assert.deepEqual(s.facts.map((f) => f.value), ['2:05', '21 of 30', '75%', '640 gate damage'])

  const lost = summarize(mission, { ...r, winner: 'defender', reason: 'troops-lost' }, was, { ...was, gold: 880 }, [])
  assert.ok(!lost.won && lost.rewards[0].loss && lost.rewards[0].text === '\u221220 gold')
  ok('the summary, won and lost')
}

{
  assert.equal(runState({ phase: 'play', here: true, result: false }), 'on')
  assert.equal(runState({ phase: 'ending', here: true, result: true }), 'on')
  assert.equal(runState({ phase: 'ended', here: true, result: false }), 'on', 'a restart from the pause menu')
  assert.equal(runState({ phase: 'ended', here: true, result: true }), 'over')
  assert.equal(runState({ phase: 'menu', here: false, result: true }), 'gone')
  ok('where a siege stands')
}

{
  assert.deepEqual(towersOf(['catapult-2', 'catapult-1', 'catapult-3'], 2), ['catapult-2', 'catapult-3'])
  assert.deepEqual(towersOf(['catapult-1'], 0), [])
  assert.deepEqual(towersOf(['catapult-1'], 5), ['catapult-1'])
  assert.deepEqual([0, 1, 2, 3].map((n) => moreTowers(n, PLAN.train.most)), [1, 2, 3, 0])
  assert.equal(moreTowers(0, 0), 0)
  ok('which catapults are towers')
}

// ---- mounting ----

{
  const log: string[] = []
  let let1!: () => void
  const live = (name: string) => ({ startCampaignFlow: () => ({ update: () => void log.push(`${name} update`), info: () => ({ mission: null, engines: [], banner: false, towers: [] }), dispose: () => void log.push(`${name} off`) }) })
  let n = 0
  const f = createCampaignFlow(() => (n++ ? Promise.resolve(live('second')) : new Promise((go) => { let1 = () => go(live('first')) })))
  const ctx = {} as Parameters<NonNullable<typeof f.mount>>[0]
  assert.equal(f.id, 'campaign-flow')
  f.update!(ctx, 0.1) // (before it is mounted, and while it loads: nothing)
  const off1 = f.mount!(ctx) as () => void
  f.update!(ctx, 0.1)
  off1()
  const off2 = f.mount!(ctx) as () => void
  let1()
  await new Promise((go) => setTimeout(go, 0))
  off1() // (an old clean-up leaves the new mount alone)
  f.update!(ctx, 0.1)
  off2()
  assert.equal(f.live, null)
  assert.deepEqual(log, ['second update', 'second off'])
  ok('mounts, and comes off clean')
}
