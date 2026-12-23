// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/game/bending-combos.test.ts
import { isFireAir } from './bending-fireair-moves.ts'
import assert from 'node:assert/strict'
import { BENDING, followNow, hudState, press, type BendCtx } from './bending.ts'
import { BEND_FOLLOW, FOLLOWS, followWindow } from './bending-follow.ts'
import { defaultPlan, markDelay, markFrame, type BendMoveId } from './bending-moves.ts'
import { FIGHT, carryFighter, newBendFighter, newCarry, stepFighter, type BendFighter } from './bending-fight.ts'
import { newBendWorld, stepBendWorld, type BendBody, type BendHit, type BendWorld } from './bending-world.ts'
import { COMBO } from './bending-combos.ts'
import { isRole } from './motion-roles.ts'

const DT = 1 / 60
const ok: BendCtx = { grounded: true, stun: 0, live: true }
const IDS = (Object.keys(BEND_FOLLOW) as BendMoveId[]).filter((id) => !isFireAir(id)) // (theirs: bending-fireair.test.ts)

interface Run {
  w: BendWorld
  f: BendFighter
  foe: BendBody
  hits: BendHit[]
  began: string[]
  kinds: Set<string>
  most: number
}

/** One fighter does `id`, presses again at `again` seconds, against a foe who stands `d` metres off and heals. */
function play(id: BendMoveId, d: number, again: number | null, sec = 3.2, each?: (r: Run, t: number) => void): Run {
  const w = newBendWorld(3)
  const f = newBendFighter(1, 0)
  const foe = newBendFighter(2, 1).body
  foe.z = d
  const r: Run = { w, f, foe, hits: [], began: [], kinds: new Set(), most: 0 }
  const c = newCarry()
  press(f.state, id)
  for (let t = 0; t < sec; t += DT) {
    if (again !== null && t >= again && t - DT < again) press(f.state, id)
    const out = stepFighter(w, f, DT, ok, Math.atan2(foe.x - f.body.x, foe.z - f.body.z), [f.body, foe])
    if (out.started) r.began.push(out.followed ? `${out.started}+` : out.started)
    carryFighter(w, f, DT, 0, 0, foe, c)
    f.body.x += c.vx * DT
    f.body.z += c.vz * DT
    f.body.y = Math.max(0, c.y)
    stepBendWorld(w, DT, [f.body, foe])
    r.hits.push(...w.hits)
    w.hits.length = w.fx.length = 0
    for (const o of w.things) r.kinds.add(o.kind)
    r.most = Math.max(r.most, w.things.filter((o) => o.phase !== 'end').length)
    each?.(r, t)
  }
  return r
}

/** Seconds from the press to the middle of the first part of a move's window. */
const inside = (id: BendMoveId): number => {
  const p = defaultPlan(id)
  return (followWindow(id, p)[0] + 1) / 30 / p.rate
}

// ---- 1. the table: every follow-up is one of the 100 roles, costs less than the move, and has its blow
{
  assert.equal(IDS.length, 11)
  assert.equal(new Set(IDS.map((id) => BEND_FOLLOW[id]!.role)).size, 11)
  for (const id of IDS) {
    const f = BEND_FOLLOW[id]!
    assert.ok(isRole(f.role) && f.plan.clip === f.role)
    assert.ok(f.plan.cost! > 0 && f.plan.cost! <= 24, `${id}: ${f.plan.cost}`)
    assert.ok(markFrame(f.plan, f.main) > 0)
    let was = 0
    for (const [m, at] of f.plan.marks) {
      assert.ok(at > was && at < f.plan.frames, `${id} ${m}`)
      was = at
    }
    assert.ok(f.plan.cancel >= was || f.plan.marks[f.plan.marks.length - 1][0] === 'jetoff')
    const [from, to] = followWindow(id, defaultPlan(id))
    assert.ok(from > 1 && to > from, `${id}: ${from}..${to}`)
  }
  assert.ok(FOLLOWS.recruit < FOLLOWS.samurai && FOLLOWS.samurai < FOLLOWS.shogun)
}

// ---- 2. the same button again: too early it waits, in the window it flows on at once, later it is just on cooldown
{
  for (const id of IDS) {
    const r = play(id, 4, inside(id))
    assert.deepEqual(r.began, [id, `${id}+`], `${id}: ${r.began}`)
    const once = play(id, 4, null)
    assert.deepEqual(once.began, [id])
    assert.ok(r.f.state.stamina < once.f.state.stamina || r.f.state.stamina === BENDING.stamina.max || BEND_FOLLOW[id]!.plan.cost! < 13)
  }
  const early = play('slab-shot', 4, inside('slab-shot') - 0.25)
  assert.deepEqual(early.began, ['slab-shot', 'slab-shot+'], 'pressed a little early it is remembered')
  assert.deepEqual(play('slab-shot', 4, 0.1).began, ['slab-shot'], 'far too early it is not')
  // one follow-up, not a chain of them
  const w = play('water-jet', 5, inside('water-jet'), 1.4, (q) => {
    if (q.f.state.follow) assert.equal(followNow(q.f.state), null)
  })
  assert.equal(w.began.length, 2)
}

// ---- 3. what they do to a foe in reach: they land, and more than the move alone
{
  const at: Partial<Record<BendMoveId, number>> = { 'rock-gauntlets': 2.4, 'stone-ride': 6, 'ice-wall': -3, 'stone-wall': 4.5, splitstone: 4.4, 'mountain-spikes': 6 }
  for (const id of IDS) {
    const d = at[id] ?? 5
    const one = play(id, d, null)
    // (off the slab once it has rammed them: the stomp comes on top of the ram)
    const two = play(id, d, inside(id) + (id === 'stone-ride' ? 0.45 : 0))
    const sum = (r: Run): number => r.hits.reduce((s, h) => s + h.damage, 0)
    assert.ok((id === 'rock-gauntlets' || two.hits.length > one.hits.length) && sum(two) > sum(one) + 3, `${id}: ${sum(one).toFixed(0)} -> ${sum(two).toFixed(0)}`)
    assert.ok(sum(two) < 125, `${id} does not end a round by itself: ${sum(two).toFixed(0)} of ${FIGHT.health}`)
    assert.ok(two.most < 26, `${id}: ${two.most} things at once`)
  }
  // the hook takes the hammer's place: the uppercut, then the side of the fist, and nothing more
  assert.deepEqual(play('rock-gauntlets', 2.2, inside('rock-gauntlets')).hits.map((h) => h.kind), ['gauntlets', 'gauntlets'])
  // the long row reaches where the big rows do not, the pillar throws high, the nova catches whoever came round the wall
  assert.equal(play('mountain-spikes', 15, null).hits.length, 0)
  assert.ok(play('mountain-spikes', 15, inside('mountain-spikes')).hits.length > 0)
  assert.ok(Math.max(...play('earth-block', 6, inside('earth-block')).hits.map((h) => h.launch)) >= COMBO.pillar.up)
  // ... and runs on from the wall to whoever waits beyond it: one blow for all its lines
  for (const d of [-3, 8]) assert.equal(play('ice-wall', d, inside('ice-wall')).hits.length, 1, `the nova at ${d} m`)
  assert.equal(play('ice-wall', 13.5, inside('ice-wall')).hits.length, 0)
}

// ---- 4. the sweep really swings across, and everything it held is gone at the end
{
  let least = 9
  let most = -9
  const r = play('water-jet', 6, inside('water-jet'), 3, (q) => {
    if (!q.f.state.follow || !q.w.things.some((t) => t.kind === 'jet' && t.phase !== 'end')) return
    least = Math.min(least, q.f.body.yaw)
    most = Math.max(most, q.f.body.yaw)
  })
  assert.ok(most > 0.4 && least < -0.4, `from ${most.toFixed(2)} to ${least.toFixed(2)}`)
  assert.ok(Math.abs(r.f.body.yaw) < 0.15, 'and faces them again')
  for (const id of IDS) assert.equal(play(id, 5, inside(id), 4).w.things.filter((t) => ['jet', 'orb', 'pull', 'gauntlets', 'ride', 'face'].includes(t.kind)).length, 0, `${id} leaves nothing in the hands`)
}

// ---- 5. the HUD is told: the name of what comes next while it can be had, and of what is under way
{
  const f = newBendFighter(1, 0)
  const w = newBendWorld(1)
  press(f.state, 'slab-shot')
  const names = new Set<string | null>()
  for (let t = 0; t < markDelay(defaultPlan('slab-shot'), 'launch') + 0.2; t += DT) {
    stepFighter(w, f, DT, ok, 0, [f.body])
    names.add(hudState(f.state, ok).moves.find((m) => m.id === 'slab-shot')!.next)
  }
  assert.deepEqual([...names], [null, 'Boulder Hurl'])
  assert.equal(hudState(f.state, ok).doing, 'Slab Shot')
  f.state.stamina = 3
  assert.equal(hudState(f.state, ok).moves.find((m) => m.id === 'slab-shot')!.next, null, 'not when it cannot be paid')
}

console.log('bending combos: ok')
