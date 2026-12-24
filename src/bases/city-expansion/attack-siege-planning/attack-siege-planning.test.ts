// The planning map's rules, and its plans played in real siege matches.
// node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/attack-siege-planning/attack-siege-planning.test.ts
import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../core/index.ts'
import { FACE } from '../../integration/stage3/ground.ts'
import { SiegeMatch } from '../../integration/stage3/match.ts'
import { TROOPS, companies } from '../../integration/stage3/troops.ts'
import type { MatchOptions } from '../../integration/stage3/types.ts'
import { orderUnit } from '../../siege/inner/index.ts'
import { isOpen } from '../../siege/field/index.ts'
import type { SquadSetup } from '../../siege/defense/lanes/index.ts'
import { PlanOrders, deploy, toWorldZ, type Deployment } from './deployment.ts'
import { LANE_IDS, TARGET_IDS, ZONES, planningSite, wayTo, type LaneId, type SiegeBrief, type TargetId } from './deploymentZones.ts'
import { groundArt, planArt } from './mapArt.ts'
import {
  INNER_GOALS, PLAN, aimLane, assessLane, assign, emptyPlan, engineTrain, enginesOn, normalizePlan, planArmy, planProblem, setInner, setMarch, squadText,
  squadsOn, suggestPlan, type AttackPlan, type PlanArmy,
} from './plan.ts'

const men = (id: string): SquadSetup => ({
  id, troops: [{ role: 'vanguard', tier: 1, count: 2 }, { role: 'ranged', tier: 2, count: 2 }, { role: 'breacher', tier: 1, count: 1 }, { role: 'shieldbearer', tier: 1, count: 1 }],
})
const FIVE = ['a', 'b', 'c', 'd', 'e'].map(men)
const brief = (o: Partial<SiegeBrief> = {}): SiegeBrief => ({ seed: 3, attacker: 'flame', defender: 'stone', wallLevel: 1, turretLevel: 1, ...o })
const options = (o: Partial<MatchOptions> = {}): MatchOptions =>
  ({ ...brief(), attackers: FIVE, defenders: FIVE.slice(0, 4), player: 'attacker', trophies: { attack: 0, defend: 0 }, ...o })
const count = (s: SquadSetup): number => s.troops.reduce((n, t) => n + t.count, 0)

// ---- the ground: the same turrets and walls as in the match, and room to stand ----
for (const seed of [1, 7, 42]) for (const level of [1, 4, 7, 10]) {
  const b = brief({ seed, wallLevel: level, turretLevel: level, defender: FACTION_IDS[level % 4] })
  const site = planningSite(b)
  const m = new SiegeMatch(options(b))
  assert.deepEqual(site.turrets.map((t) => t.id).sort(), m.turrets.turrets.map((t) => t.id).sort(), `turrets at level ${level}`)
  const hp = (id: string): number => m.walls.parts.find((p) => p.id === id)!.maxHp
  assert.ok(Math.abs(site.targets.gate.hp - hp('war-gate')) < 1e-6, 'the gate')
  assert.ok(Math.abs(site.targets['weak-left'].hp - hp('front-left-1')) < 1e-6, 'the wall')
  assert.deepEqual(TARGET_IDS.map((t) => site.targets[t].x), m.scene.sections.map((s) => s.x), 'the parts, from left to right')
  for (const lane of LANE_IDS) {
    const z = site.zones[lane]
    const { camp } = site.field
    assert.ok(z.area.minX >= camp.minX && z.area.maxX <= camp.maxX && z.area.minZ >= camp.minZ && z.area.maxZ <= camp.maxZ, `${lane} forms up in the camp`)
    assert.equal(z.squads.length, PLAN.field)
    for (const p of [...z.squads, ...z.engines]) {
      assert.ok(p.x > z.area.minX && p.x < z.area.maxX && p.z > z.area.minZ && p.z < z.area.maxZ, 'inside its ground')
      assert.ok(isOpen(site.field, p.x, p.z, ZONES.engineRadius))
    }
    assert.equal(z.posts.length, ZONES.engines.length, `${lane}: a post for every catapult`)
    for (const p of z.posts) {
      assert.ok(isOpen(site.field, p.x, p.z, ZONES.engineRadius), `${lane}: a post in the open`)
      assert.equal(p.underFire, 0, `${lane}: out of the turrets' reach`)
      assert.ok(p.z > -40 && p.z <= site.field.wall.faceZ - ZONES.standOff, `${lane}: ${p.z}`)
    }
    assert.equal(z.targets[0], site.field.lanes[lane].goal)
    assert.equal(z.targets.length, lane === 'center' ? 3 : 2)
    for (const t of z.targets) assert.equal(wayTo(site, lane, t).at(-1)!.x, site.targets[t].x)
  }
}
{
  // stone cracks stone walls less than its rival does, and a stronger base takes longer
  const at = (o: Partial<SiegeBrief>): number => planningSite(brief(o)).targets['weak-left'].effect
  assert.ok(at({ attacker: 'gale' }) > at({ attacker: 'tide' }))
  assert.ok(at({ wallLevel: 9 }) < at({}))
  assert.deepEqual(planningSite(brief({ wallLevel: NaN, turretLevel: 99 })).brief, brief({ turretLevel: 10 }))
}

// ---- the army: split and filled up just as the match does it ----
for (const list of [FIVE, FIVE.slice(0, 1), [], [{ id: 'x', troops: [{ role: 'vanguard', tier: 1, count: 15 }, { role: 'ranged', tier: 3, count: 1 }] } as SquadSetup, men('y')], Array.from({ length: 9 }, (_, i) => men(`${i}`))]) {
  const army = planArmy(list)
  const real = companies(list, 'a', TROOPS.least + 12)
  assert.deepEqual(army.squads.map((s) => s.band), real.map((c) => c.id))
  assert.deepEqual(army.squads.map((s) => s.soldiers), real.map((c) => c.men.length))
  assert.deepEqual(army.squads.map((s) => s.levies), real.map((c) => c.men.filter((k) => k.levy).length))
}
assert.equal(PLAN.field, TROOPS.squads)
assert.deepEqual(engineTrain(FIVE), { ram: 1, catapult: 2 })
assert.equal(squadText(planArmy([men('a')]).squads[0]), '2 Vanguard, 2 Ranged, 1 Shieldbearer, 1 Breacher')
assert.equal(squadText(planArmy([]).squads[0]), '6 levies')

// ---- changing the plan ----
const site = planningSite(brief())
const army = planArmy(FIVE)
const send = (plan: AttackPlan, lane: LaneId, ...ids: string[]): AttackPlan => ids.reduce((p, id) => {
  const c = assign(site, army, p, id, lane)
  assert.equal(c.problem, null, `${id} to ${lane}`)
  return c.plan
}, plan)
{
  const start = emptyPlan(site)
  const frozen = JSON.stringify(start)
  assert.equal(planProblem(army, start), 'nobody')
  assert.equal(deploy(site, army, start), null)
  let p = send(start, 'left', 'squad-1', 'squad-2')
  p = send(p, 'center', 'squad-3', 'squad-4', 'ram-1')
  assert.equal(JSON.stringify(start), frozen, 'the old plan is left alone')
  assert.equal(assign(site, army, p, 'squad-5', 'right').problem, 'field-full')
  assert.equal(assign(site, army, p, 'squad-1', 'right').problem, null, 'one already out can change roads')
  assert.equal(assign(site, army, p, 'nobody', 'left').problem, 'unknown')
  assert.equal(assign(site, army, p, 'ram-1', 'left').problem, 'ram-needs-gate')
  assert.equal(aimLane(site, army, p, 'left', 'weak-right').problem, 'out-of-reach')
  // a ram goes where the gate is the aim, and home when it no longer is
  const crossed = send(aimLane(site, army, p, 'left', 'gate').plan, 'left', 'ram-1')
  assert.equal(crossed.posts['ram-1'], 'left')
  const back = aimLane(site, army, crossed, 'left', 'weak-left')
  assert.deepEqual(back.returned, ['ram-1'])
  assert.equal(back.plan.posts['ram-1'], undefined)
  assert.equal(squadsOn(army, back.plan, 'left').length, 2, 'the squads stay')
  // engines need room and hands
  const full = send(p, 'center', 'catapult-1')
  assert.equal(assign(site, army, full, 'catapult-2', 'center').problem, 'no-pad')
  const alone = send(full, 'right', 'catapult-2')
  assert.equal(planProblem(army, alone), 'no-crew')
  assert.equal(deploy(site, army, alone), null)
  assert.equal(planProblem(army, assign(site, army, alone, 'catapult-2', null).plan), null)

  // saves: the same back again, and nonsense does no harm
  const saved = setInner(setMarch(crossed, 'left', 'rush'), 'forge')
  assert.deepEqual(normalizePlan(site, army, JSON.parse(JSON.stringify(saved))), saved)
  for (const bad of [null, 5, 'x', {}, { lanes: null, posts: null }, { lanes: { left: { target: 'moon', march: 3 } }, posts: { 'squad-1': 'up', x: 'left' }, inner: 'core' }]) {
    assert.deepEqual(normalizePlan(site, army, bad), start)
  }
  const small = planArmy(FIVE.slice(0, 1), { ram: 0, catapult: 0 })
  assert.equal(normalizePlan(site, small, saved).posts['ram-1'], undefined, 'an engine that is not there any more')
}

// ---- what the roads promise ----
{
  const all = ['squad-1', 'squad-2', 'squad-3', 'squad-4']
  const one = assessLane(site, army, send(emptyPlan(site), 'left', 'squad-1'), 'left')
  const four = assessLane(site, army, send(emptyPlan(site), 'left', ...all), 'left')
  assert.equal(four.odds, 'strong')
  assert.equal(one.odds, 'thin')
  assert.ok(four.risk < one.risk && four.seconds < one.seconds)
  const round = assessLane(site, army, aimLane(site, army, send(emptyPlan(site), 'left', ...all), 'left', 'gate').plan, 'left')
  assert.ok(round.length > four.length && round.exposure > four.exposure && round.risk > four.risk, 'the long way round costs')
  assert.equal(assessLane(site, army, emptyPlan(site), 'right').odds, null)
  const helped = assessLane(site, army, send(emptyPlan(site), 'left', ...all, 'catapult-1'), 'left')
  assert.ok(helped.seconds < four.seconds)
}
for (const a of FACTION_IDS) for (const d of FACTION_IDS) for (const n of [0, 1, 3, 8]) {
  const s = planningSite(brief({ attacker: a, defender: d, wallLevel: 1 + n, turretLevel: 1 + n }))
  const troops = planArmy(Array.from({ length: n }, (_, i) => men(`${i}`)))
  const p = suggestPlan(s, troops)
  assert.equal(planProblem(troops, p), null, 'a suggestion can always march')
  assert.equal(LANE_IDS.reduce((k, l) => k + squadsOn(troops, p, l).length, 0), PLAN.field)
  assert.deepEqual(normalizePlan(s, troops, p), p)
  const art = groundArt(s) + planArt(s, { plan: p, army: troops, lane: 'center' })
  assert.ok(!/NaN|undefined|Infinity/.test(art), 'a clean picture')
}

// ---- in the siege itself ----
const shift = toWorldZ(site, 0, FACE)
const placed = (d: Deployment): void => {
  assert.equal(new Set(d.squads.map((s) => s.band)).size, d.squads.length)
  assert.deepEqual(JSON.parse(JSON.stringify(d)), d, 'plain JSON')
}
/** Plays a deployment until the wall falls or time is up; what each squad was after on the way. */
function siege(troops: PlanArmy, plan: AttackPlan, seconds: number, o: Partial<MatchOptions> = {}) {
  const d = deploy(site, troops, plan)!
  placed(d)
  const m = new SiegeMatch(options({ ...o, attackers: d.attackers }))
  m.begin()
  const orders = new PlanOrders(d, shift)
  const aims = new Map<string, Set<string>>()
  const step = (): void => {
    if (m.stage === 'outer') orders.outside(m.scene.squads, (r) => m.command(r))
    else if (m.inner) orders.inside(m.inner.zones, m.inner.units.filter((u) => u.side === 'attacker'), (id, to) => orderUnit(m.inner!, id, to))
    for (let i = 0; i < 8; i++) m.step(1 / 30)
    m.events.length = 0
    for (const [id, c] of m.commander.orders) if (c.target) aims.set(id, (aims.get(id) ?? new Set()).add(c.target.id))
  }
  for (let t = 0; t < seconds && m.stage === 'outer'; t += 8 / 30) step()
  return { d, m, orders, aims, step }
}
{
  // two roads at once: every squad goes where the map says, and the reserve waits
  let p = send(emptyPlan(site), 'left', 'squad-5', 'squad-2', 'catapult-1')
  p = send(p, 'center', 'squad-3', 'ram-1')
  const { d, m, aims } = siege(army, setMarch(p, 'center', 'rush'), 40)
  assert.equal(d.attackers.length, 5)
  assert.equal(d.attackers.reduce((n, s) => n + count(s), 0), 30, 'nobody is lost on the way')
  assert.deepEqual(d.attackers.slice(0, 3).map((s) => s.id), ['squad-2', 'squad-5', 'squad-3'], 'who has a road marches first')
  assert.equal(d.squads.filter((s) => s.lane === null).length, 2)
  for (const l of d.lanes) for (const b of l.bands) assert.deepEqual([...aims.get(b)!], [l.target], `${b} on the ${l.lane} road`)
  const xOf = (id: string): number => m.scene.squads.find((s) => s.id === id)!.x
  assert.ok(d.lanes[0].bands.every((b) => xOf(b) > 20), 'the High Road is on the left, at +x')
  assert.ok(Math.abs(xOf(d.lanes[1].bands[0])) < 12, 'the Gate Road is in the middle')
  const ram = d.engines.find((e) => e.kind === 'ram')!
  assert.deepEqual([ram.target, ram.post.x], ['gate', 0])
  assert.ok(d.engines.every((e) => Math.hypot(e.start.x - e.post.x, e.start.z - e.post.z) > 20))
}
const everybody = (lane: LaneId, target: TargetId): AttackPlan => aimLane(site, army, send(emptyPlan(site), lane, 'squad-1', 'squad-2', 'squad-3', 'squad-4'), lane, target).plan
{
  // round to a neighbour's part of the wall: down their own road first, then over to it, and that part falls
  const { m, aims, d } = siege(army, everybody('left', 'gate'), 240)
  for (const b of d.lanes[0].bands) assert.deepEqual([...aims.get(b)!], ['weak-left', 'gate'])
  assert.equal(m.opening?.id, 'war-gate')
}
{
  // both stages: through the left wall, and the Training Ground first
  const { m, step } = siege(army, setInner(everybody('left', 'weak-left'), 'barracks'), 240)
  assert.equal(m.opening?.id, 'front-left-1')
  while (m.stage === 'closed' && !m.result) step()
  assert.equal(m.stage, 'inner')
  step()
  const units = (): { order: string }[] => m.inner!.units.filter((u) => u.side === 'attacker' && u.soldiers > 0)
  assert.ok(units().length > 0 && units().every((u) => u.order === 'barracks'))
  m.inner!.zones.find((z) => z.id === 'barracks')!.taken = true
  step()
  assert.ok(units().every((u) => u.order === 'auto'), 'then on to the Citadel')
}
{
  // the player's own word comes first, and a refused order is given again
  const d = deploy(site, army, everybody('right', 'gate'))!
  const orders = new PlanOrders(d)
  const seen = d.lanes[0].bands.map((id) => ({ id, x: -30, z: -50, soldiers: 6 }))
  const asked: string[] = []
  orders.takeOver(['a1'])
  orders.outside(seen, () => ({ ok: false, reason: 'cooldown', wait: 2 }))
  orders.outside(seen, (r) => {
    asked.push(`${r.command} ${r.squads?.join()}`)
    return { ok: true, squads: [...(r.squads ?? [])] }
  })
  orders.outside(seen, () => { throw new Error('once is enough') })
  assert.deepEqual(asked, ['shield-march a2,a3,a4'])
}
{
  // an army of levies alone can be sent as well; none of them is told to the match as the player's own
  const levies = planArmy([])
  const d = deploy(site, levies, suggestPlan(site, levies))!
  assert.deepEqual(d.attackers, [])
  assert.equal(d.lanes[0].bands.length, 4)
  // and own squads always come before them, as the match numbers them
  const mixed = planArmy(FIVE.slice(0, 2))
  const p = ['squad-4', 'squad-5', 'squad-1'].reduce((q, id) => assign(site, mixed, q, id, 'right').plan, emptyPlan(site))
  assert.deepEqual(deploy(site, mixed, p)!.squads.map((s) => `${s.squad} ${s.band}`), ['squad-1 a1', 'squad-4 a3', 'squad-5 a4', 'squad-2 a2', 'squad-3 a5'])
}
assert.equal(INNER_GOALS.length, 3)
assert.equal(enginesOn(army, emptyPlan(site), null).length, army.engines.length)
console.log('attack siege planning: ok')
