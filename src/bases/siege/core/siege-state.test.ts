import assert from 'node:assert/strict'
import {
  LANE_IDS, SIEGE, SIEGE_FLOW, SIEGE_TICK, STARTER_FORT,
  createSiege, currentPost, outcomeFor, phaseTimeLeft, stepSiege, troopsLeft,
} from './index.ts'
import type { FortSetup, LaneId, SiegeCommand, SiegeEvent, SiegePhase, SiegeResult, SiegeState, SquadSetup } from './index.ts'

const squads = (...lanes: LaneId[]): SquadSetup[] => lanes.map((lane, i) => ({ id: `s${i}`, lane, soldiers: 6 }))
const skip: SiegeCommand = { type: 'skip-scene' }
const march = (squad: string, on = true): SiegeCommand => ({ type: 'shield-march', squad, on })
const wallBlow = (lane: LaneId, damage: number): SiegeCommand => ({ type: 'strike', target: { kind: 'wall', lane }, damage })
const guardBlow = (damage: number): SiegeCommand => ({ type: 'strike', target: { kind: 'guards' }, damage })

/** Ground without any defence, to look at one rule at a time. */
const bare = (over: Partial<FortSetup['lanes']['left']> = {}, posts: FortSetup['posts'] = []): FortSetup => {
  const lane = { length: 70, wall: 1e6, turrets: [], ...over }
  return { lanes: { left: lane, middle: lane, right: lane }, posts }
}

type Orders = (s: SiegeState) => SiegeCommand[]
function play(start: SiegeState, orders: Orders = () => [], dt = 0.25): { state: SiegeState; events: SiegeEvent[] } {
  let state = start
  const events: SiegeEvent[] = []
  for (let i = 0; state.phase !== 'results'; i++) {
    assert.ok(i === 0 || i * dt < 500, 'a siege always ends')
    const r = stepSiege(state, dt, orders(state))
    state = r.state
    events.push(...r.events)
  }
  return { state, events }
}
const phases = (events: SiegeEvent[]): SiegePhase[] => events.flatMap((e) => (e.type === 'phase' ? [e.to] : []))
const resultOf = (s: SiegeState): SiegeResult => {
  assert.ok(s.result, 'the siege has a result')
  return s.result as SiegeResult
}
const outer = (sq: SquadSetup[], fort?: FortSetup): SiegeState => stepSiege(createSiege(sq, fort), 0, [skip]).state
const inner = (sq: SquadSetup[], fort: FortSetup): SiegeState =>
  stepSiege(outer(sq, fort), 0, [wallBlow('left', 1e9), skip]).state
/** Shields up for the last 60 m. */
const shielded: Orders = (s) => s.squads.filter((q) => q.distance > 0 && q.distance < 60).map((q) => march(q.id))

// The whole way to a victory.
{
  const { state, events } = play(createSiege(squads('right', 'right', 'right')), shielded)
  assert.deepEqual(phases(events), ['stage1_outer_siege', 'breach_transition', 'stage2_inner_citadel', 'results'])
  const r = resultOf(state)
  assert.equal(r.winner, 'attacker')
  assert.equal(r.reason, 'citadel-captured')
  assert.equal(r.endedIn, 'stage2_inner_citadel')
  assert.equal(r.breachedLane, 'right')
  assert.equal(r.captured, 1)
  assert.equal(r.deployed, 18)
  assert.equal(r.survivors + r.fallen, r.deployed)
  assert.ok(r.survivors > 0 && r.fallen > 0)
  assert.equal(r.guardsFelled, STARTER_FORT.posts.reduce((n, p) => n + p.guards, 0))
  assert.equal(r.squads.reduce((n, q) => n + q.survivors, 0), r.survivors)
  assert.equal(events.reduce((n, e) => n + (e.type === 'soldiers-fell' ? e.count : 0), 0), r.fallen, 'events tell of every loss')
  assert.equal(events.filter((e) => e.type === 'post-cleared').length, STARTER_FORT.posts.length)
  assert.equal(events.filter((e) => e.type === 'breach').length, 1)
  assert.deepEqual(events[events.length - 1], { type: 'result', result: r })
  assert.equal(
    state.ticks * SIEGE_TICK,
    SIEGE.introTime + r.stage1Time + SIEGE.breachTime + r.stage2Time,
    'the phases fill the siege',
  )
  assert.equal(outcomeFor(r, 'attacker'), 'victory')
  assert.equal(outcomeFor(r, 'defender'), 'defeat')

  // Over is over.
  const again = stepSiege(state, 10, [{ type: 'retreat' }, skip])
  assert.equal(again.state, state)
  assert.deepEqual(again.events, [])
}

// The flow only runs forward, and every phase before the results can end there.
for (const [from, to] of Object.entries(SIEGE_FLOW)) assert.equal(to.includes('results'), from !== 'results', from)

// The same at any frame rate, and from a state that went through JSON.
{
  const end = play(createSiege(squads('right', 'right', 'right')))
  for (const dt of [1 / 144, 1 / 60, 1 / 30, 1, 1000]) {
    const other = play(createSiege(squads('right', 'right', 'right')), undefined, dt)
    assert.deepEqual(other.state, end.state, `steps of ${dt} s`)
    assert.deepEqual(other.events, end.events, `events in steps of ${dt} s`)
  }
  const stored = play(createSiege(squads('right', 'right', 'right')), undefined, 0.25)
  let s = createSiege(squads('right', 'right', 'right'))
  while (s.phase !== 'results') s = JSON.parse(JSON.stringify(stepSiege(s, 0.25).state)) as SiegeState
  assert.deepEqual(s, stored.state)
}

// A step leaves the state it was given alone.
{
  const s = outer(squads('left'))
  const before = JSON.stringify(s)
  stepSiege(s, 60, [march('s0'), wallBlow('left', 50)])
  assert.equal(JSON.stringify(s), before)
}

// Scenes end by themselves or are skipped; nobody fights in them.
{
  const s = createSiege(squads('left'))
  assert.equal(phaseTimeLeft(s), SIEGE.introTime)
  const waiting = stepSiege(s, SIEGE.introTime - SIEGE_TICK, [wallBlow('left', 1e9), march('s0'), { type: 'hurt-squad', squad: 's0', damage: 1e9 }])
  assert.equal(waiting.state.phase, 'intro_cutscene')
  assert.deepEqual(waiting.events, [])
  assert.deepEqual(waiting.state.squads, s.squads)
  assert.deepEqual(waiting.state.lanes, s.lanes)
  assert.equal(stepSiege(waiting.state, SIEGE_TICK).state.phase, 'stage1_outer_siege')
  assert.equal(stepSiege(outer(squads('left')), 0, [skip]).state.phase, 'stage1_outer_siege', 'a fight cannot be skipped')
}

// Shield March: slower, a quarter of the fire, no blows, and it breaks.
{
  const fort = bare({ turrets: [400] })
  const go = (on: boolean, seconds: number) => stepSiege(outer(squads('left'), fort), seconds, on ? [march('s0')] : [])
  const open = go(false, 10)
  const covered = go(true, 10)
  assert.ok(covered.state.squads[0].distance > open.state.squads[0].distance)
  const damage = (events: SiegeEvent[]) => events.flatMap((e) => (e.type === 'volley' ? [e.damage] : []))
  assert.equal(damage(open.events)[0], SIEGE.turret.damage)
  assert.equal(damage(covered.events)[0], SIEGE.turret.damage * SIEGE.shield.taken)

  const broken = go(true, SIEGE.shield.lasts + 0.5)
  assert.ok(broken.events.some((e) => e.type === 'shield-down' && e.broken))
  assert.equal(stepSiege(broken.state, 0, [march('s0')]).state.squads[0].shielded, false, 'not up again at once')
  const rested = stepSiege(broken.state, SIEGE.shield.recovers * SIEGE.shield.raiseAt).state
  assert.equal(stepSiege(rested, 0, [march('s0')]).state.squads[0].shielded, true)

  // At the wall the march ends; shields raised there shelter the squad and stop its blows.
  const there = stepSiege(outer(squads('left'), bare({ length: 5 })), 4, [march('s0')])
  assert.ok(there.events.some((e) => e.type === 'at-wall'))
  assert.equal(there.state.squads[0].shielded, false)
  assert.ok(there.state.lanes.left.wall < 1e6)
  const held = stepSiege(there.state, 2, [march('s0')]).state
  assert.equal(held.lanes.left.wall, there.state.lanes.left.wall)
}

// Turrets: only their own lane, only in range, the nearest squad, not when destroyed.
{
  const fort = bare({ length: 90, turrets: [400] })
  const far = stepSiege(outer(squads('left', 'left'), fort), (90 - SIEGE.turret.range) / SIEGE.soldier.speed - 0.5)
  assert.equal(far.events.length, 0, 'nobody in range yet')
  const near = stepSiege(far.state, 10, [march('s1')])
  const hit = near.events.flatMap((e) => (e.type === 'volley' ? [`${e.lane} ${e.squad}`] : []))
  assert.ok(hit.length >= 4)
  assert.ok(hit.every((h) => h === 'left s0'), hit.join())
  const shot: SiegeCommand = { type: 'strike', target: { kind: 'turret', lane: 'left', turret: 0 }, damage: 400 }
  const quiet = stepSiege(far.state, 10, [shot, shot])
  assert.deepEqual(quiet.events, [{ type: 'turret-down', lane: 'left', turret: 0 }])
  assert.equal(resultOf(stepSiege(quiet.state, 0, [{ type: 'retreat' }]).state).turretsDestroyed, 1)
}

// Any lane can be breached, and everybody left goes in, from every lane.
for (const lane of LANE_IDS) {
  const r = stepSiege(outer(squads('left', 'right')), 0, [{ type: 'hurt-squad', squad: 's1', damage: 250 }, wallBlow(lane, 1e9)])
  assert.equal(r.state.phase, 'breach_transition')
  assert.equal(r.state.breachedLane, lane)
  const inside = stepSiege(r.state, SIEGE.breachTime).state
  assert.equal(inside.phase, 'stage2_inner_citadel')
  assert.equal(troopsLeft(inside), 6 + 4)
}

// Inside: post by post, then the Citadel, faster with more soldiers; the wall no longer matters.
{
  const fort = bare({}, [{ guards: 2, approach: 3 }, { guards: 1, approach: 0 }])
  const s = inner(squads('left'), fort)
  assert.equal(currentPost(s), 0)
  assert.equal(stepSiege(s, 3).state.posts[0].guards, 2, 'still on the way')
  const first = stepSiege(s, 0, [guardBlow(1e9)])
  assert.deepEqual(first.events, [{ type: 'post-cleared', post: 0 }])
  assert.equal(currentPost(first.state), 1, 'one blow clears one post only')
  const clear = stepSiege(first.state, 0, [guardBlow(100)]).state
  assert.equal(currentPost(clear), null)
  assert.equal(clear.capture, 0)
  assert.equal(resultOf(stepSiege(clear, SIEGE.capture.time).state).reason, 'citadel-captured')
  const two = stepSiege(clear, SIEGE.capture.time, [{ type: 'hurt-squad', squad: 's0', damage: 400 }]).state
  assert.equal(two.phase, 'stage2_inner_citadel')
  assert.ok(Math.abs(two.capture - 2 / SIEGE.capture.crew) < 1e-9, `${two.capture}`)
}

// Every way to lose.
{
  const lost = resultOf(play(createSiege(squads('left', 'middle', 'right'))).state)
  assert.equal(lost.reason, 'troops-lost')
  assert.equal(lost.endedIn, 'stage1_outer_siege')
  assert.equal(lost.survivors, 0)
  assert.equal(lost.breachedLane, null)
  assert.equal(outcomeFor(lost, 'defender'), 'victory')

  const slow = resultOf(play(createSiege(squads('left'), bare({ wall: 1e9 }))).state)
  assert.equal(slow.reason, 'time-up')
  assert.equal(slow.stage1Time, SIEGE.stage1Limit)
  assert.equal(slow.survivors, 6)

  const stuck = resultOf(play(inner(squads('left'), bare({}, [{ guards: 1, approach: 1e4 }]))).state)
  assert.equal(stuck.reason, 'time-up')
  assert.equal(stuck.endedIn, 'stage2_inner_citadel')
  assert.equal(stuck.stage2Time, SIEGE.stage2Limit)

  const beaten = resultOf(play(inner(squads('left'), bare({}, [{ guards: 60, approach: 0 }]))).state)
  assert.equal(beaten.reason, 'troops-lost')
  assert.equal(beaten.endedIn, 'stage2_inner_citadel')
  assert.equal(beaten.breachedLane, 'left')

  const breach = stepSiege(outer(squads('left')), 0, [wallBlow('left', 1e9)]).state
  for (const s of [createSiege(squads('left')), outer(squads('left')), breach, inner(squads('left'), STARTER_FORT)]) {
    const r = resultOf(stepSiege(s, 0, [{ type: 'retreat' }]).state)
    assert.equal(r.reason, 'retreat')
    assert.equal(r.winner, 'defender')
    assert.equal(r.endedIn, s.phase)
    assert.equal(r.survivors, 6)
  }
  assert.equal(resultOf(play(createSiege([])).state).reason, 'troops-lost', 'nobody came')
}

// On the last tick the goal counts before the clock.
{
  const s = stepSiege(outer(squads('left'), bare({ length: 0, wall: 6 * SIEGE.soldier.damage * SIEGE.stage1Limit })), SIEGE.stage1Limit)
  assert.equal(s.state.phase, 'breach_transition')
}

// What the starter base asks for: the shields help, one lane together beats three alone, and a first army of twelve
// needs its hero.
{
  const run = (lanes: LaneId[], orders?: Orders) => resultOf(play(createSiege(squads(...lanes)), orders).state)
  const three: LaneId[] = ['right', 'right', 'right']
  assert.ok(run(three, shielded).survivors > run(three).survivors)
  assert.equal(run(['left', 'middle', 'right'], shielded).winner, 'defender')
  assert.equal(run(['middle', 'middle', 'middle']).winner, 'defender')
  assert.equal(run(['middle', 'middle', 'middle'], shielded).winner, 'attacker')
  assert.equal(run(['right', 'right'], shielded).winner, 'defender')
  const hero: Orders = (s) => [
    ...shielded(s),
    // 15 damage a second, in steps of a quarter
    s.phase === 'stage1_outer_siege' ? wallBlow('right', 15 / 4) : guardBlow(15 / 4),
  ]
  assert.equal(run(['right', 'right'], hero).winner, 'attacker')
}

// Bad numbers and unknown names do nothing; stronger soldiers are stronger.
{
  const s = outer(squads('left'))
  const odd = stepSiege(s, NaN, [
    wallBlow('left', NaN), wallBlow('left', -5), march('nobody'),
    { type: 'hurt-squad', squad: 'nobody', damage: 5 },
    { type: 'strike', target: { kind: 'turret', lane: 'left', turret: 9 }, damage: 5 },
  ])
  assert.deepEqual(odd.state, s)
  assert.deepEqual(odd.events, [])
  assert.throws(() => createSiege([...squads('left'), ...squads('right')]))
  assert.equal(createSiege([{ id: 'a', lane: 'left', soldiers: 0 }]).squads.length, 0)
  const strong = stepSiege(outer([{ id: 'a', lane: 'left', soldiers: 6, power: 2, toughness: 1.5 }], bare({ length: 0 })), 1).state
  assert.equal(1e6 - strong.lanes.left.wall, 6 * SIEGE.soldier.damage * 2)
  const hurt = stepSiege(strong, 0, [{ type: 'hurt-squad', squad: 'a', damage: 300 }]).state
  assert.equal(hurt.squads[0].soldiers, 4)
}

console.log('siege state: ok')
