// Run: node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/training/training.test.ts
import assert from 'node:assert/strict'
import { FACTION_IDS, type Resources } from '../core/index.ts'
import {
  DRILL, SOLDIERS, SOLDIER_IDS, TRAINING, cancelTraining, drillCounts, drillsAt, newTrainingGround, queueTraining,
  roomQueued, roomUsed, soldiersOf, tickTraining, timesLeft, trainBlock, trainShare, troopCount,
  type SoldierId, type TrainingGround,
} from './index.ts'

const RICH: Resources = { gold: 10000, essence: 10000 }

/** Queue them all or fail. */
function queued(g: TrainingGround, ...ids: SoldierId[]): TrainingGround {
  for (const id of ids) {
    const r = queueTraining(g, id, RICH)
    assert.ok(r.ok, `${id} can be queued`)
    if (r.ok) g = r.ground
  }
  return g
}

// The table: two soldiers a faction, each its own name.
assert.equal(SOLDIER_IDS.length, FACTION_IDS.length * 2)
assert.equal(new Set(SOLDIER_IDS.map((id) => SOLDIERS[id].name)).size, SOLDIER_IDS.length)
for (const id of SOLDIER_IDS) {
  const s = SOLDIERS[id]
  assert.equal(s.id, id)
  assert.ok(s.time > 0 && s.room > 0 && s.cost.gold > 0 && s.cost.essence >= 0, id)
}

for (const faction of FACTION_IDS) {
  const [guard, caller] = soldiersOf(faction)

  // Queueing: exactly what it costs is enough, and is all taken. What went in is not changed.
  const empty = newTrainingGround(faction)
  const before = JSON.stringify(empty)
  const purse = { ...caller.cost }
  const r = queueTraining(empty, caller.id, purse)
  assert.ok(r.ok)
  if (r.ok) {
    assert.deepEqual(r.resources, { gold: 0, essence: 0 })
    assert.deepEqual(r.ground.queue.map((o) => o.soldier), [caller.id])
  }
  assert.equal(JSON.stringify(empty), before)
  assert.deepEqual(purse, caller.cost)

  // Refusals.
  assert.equal(trainBlock(empty, guard.id, { gold: guard.cost.gold - 1, essence: 999 }), 'gold')
  assert.equal(trainBlock(empty, caller.id, { gold: 999, essence: caller.cost.essence - 1 }), 'essence')
  const other = FACTION_IDS.find((f) => f !== faction)!
  assert.deepEqual(queueTraining(empty, `${other}-guard`, RICH), { ok: false, reason: 'faction' })
  const full = queued(empty, ...Array.from({ length: TRAINING.queue }, () => guard.id))
  assert.deepEqual(queueTraining(full, guard.id, RICH), { ok: false, reason: 'queue' })

  // Completion: not a moment early, in order, and only the first is worked on.
  let g = queued(empty, guard.id, caller.id)
  assert.deepEqual(timesLeft(g), [guard.time, guard.time + caller.time])
  let t = tickTraining(g, guard.time - 0.5)
  assert.deepEqual(t.trained, [])
  assert.equal(trainShare(t.ground), (guard.time - 0.5) / guard.time)
  t = tickTraining(t.ground, 1.5)
  assert.deepEqual(t.trained, [guard.id])
  assert.equal(troopCount(t.ground, guard.id), 1)
  assert.equal(t.ground.progress, 1, 'the second left over goes to the next')
  assert.deepEqual(timesLeft(t.ground), [caller.time - 1])

  // One long absence does the same as many frames, and nothing is left over once the queue is empty.
  const long = tickTraining(g, 100000)
  assert.deepEqual(long.trained, [guard.id, caller.id])
  assert.equal(long.ground.progress, 0)
  const frames: SoldierId[] = []
  for (let i = 0; i < (guard.time + caller.time + 1) * 60; i++) {
    const step = tickTraining(g, 1 / 60)
    g = step.ground
    frames.push(...step.trained)
  }
  assert.deepEqual(frames, long.trained)
  assert.deepEqual(g, long.ground)
}

// Time that makes no sense changes nothing.
{
  const g = queued(newTrainingGround('flame'), 'flame-guard')
  for (const dt of [0, -5, NaN]) assert.equal(tickTraining(g, dt).ground, g)
}

// The cap counts soldiers in the queue too, by the room each takes, and holds through training.
{
  let g = queued(newTrainingGround('tide', 4), 'tide-guard', 'tide-caller')
  assert.equal(roomQueued(g), 3)
  assert.equal(trainBlock(g, 'tide-caller', RICH), 'cap', 'one place left, two needed')
  g = queued(g, 'tide-guard')
  assert.equal(trainBlock(g, 'tide-guard', RICH), 'cap')
  g = tickTraining(g, 1000).ground
  assert.equal(roomUsed(g), 4)
  assert.equal(roomQueued(g), 0)
  assert.equal(trainBlock(g, 'tide-guard', RICH), 'cap')
  assert.equal(trainBlock({ ...g, cap: 5 }, 'tide-guard', RICH), null, 'a bigger camp has room again')
}

// Cancelling: all of what was paid comes back, places come free, and the rest of the queue is as it was.
{
  const start: Resources = { gold: 200, essence: 50 }
  let g = newTrainingGround('stone', 4)
  let have = start
  for (const id of ['stone-guard', 'stone-caller', 'stone-guard'] as const) {
    const r = queueTraining(g, id, have)
    assert.ok(r.ok)
    if (r.ok) [g, have] = [r.ground, r.resources]
  }
  g = tickTraining(g, 5).ground
  const [first, second, third] = g.queue

  const waiting = cancelTraining(g, second.id, have)!
  assert.deepEqual(waiting.resources, { gold: have.gold + second.paid.gold, essence: have.essence + second.paid.essence })
  assert.deepEqual(waiting.ground.queue, [first, third])
  assert.equal(waiting.ground.progress, 5, 'the one in training keeps its time')
  assert.equal(trainBlock(waiting.ground, 'stone-caller', RICH), null)

  const running = cancelTraining(waiting.ground, first.id, waiting.resources)!
  assert.equal(running.ground.progress, 0, 'the next starts from nothing')
  assert.equal(cancelTraining(running.ground, first.id, running.resources), null, 'never paid back twice')
  const last = cancelTraining(running.ground, third.id, running.resources)!
  assert.deepEqual(last.resources, start)
  assert.equal(last.ground.queue.length, 0)

  // An order is paid back at the price it was bought for, and its number is not used again.
  const old = { ...g, queue: [{ ...first, paid: { gold: 7, essence: 3 } }] }
  assert.deepEqual(cancelTraining(old, first.id, { gold: 0, essence: 0 })!.resources, { gold: 7, essence: 3 })
  assert.equal(queued(last.ground, 'stone-guard').queue[0].id, 4)
}

// A camp comes back from a save as it was.
{
  const g = tickTraining(queued(newTrainingGround('gale'), 'gale-guard', 'gale-caller'), 15).ground
  assert.deepEqual(JSON.parse(JSON.stringify(g)), g)
}

// Drills.
{
  assert.deepEqual(drillsAt(newTrainingGround('stone'), 3), [])
  const g: TrainingGround = { ...newTrainingGround('stone'), troops: { 'stone-guard': 5, 'stone-caller': 3 } }
  assert.deepEqual(drillsAt(g, 12.3), drillsAt(g, 12.3))
  const seen = new Set<string>()
  let struck = 0
  for (let time = 0; time < 60; time += 0.1) {
    const yard = drillsAt(g, time)
    const by = new Map(yard.map((p) => [p.key, p]))
    assert.equal(by.size, 8)
    const n = drillCounts(yard)
    assert.equal(n.idle + n.sparring + n.channeling, 8)
    for (const p of yard) {
      seen.add(`${SOLDIERS[p.soldier].role} ${p.activity}`)
      assert.ok(p.phase >= 0 && p.phase < 1 && p.glow >= 0 && p.glow <= 1)
      if (p.activity !== 'sparring') {
        assert.ok(p.partner === null && p.turn === null)
        continue
      }
      // partners are in the same exchange, one striking and one blocking, face to face
      const mate = by.get(p.partner!)!
      assert.equal(mate.partner, p.key)
      assert.equal(mate.phase, p.phase)
      assert.notEqual(mate.turn, p.turn)
      assert.ok(Math.abs(Math.atan2(mate.x - p.x, mate.z - p.z) - p.yaw) < 1e-9)
      if (p.key === 'stone-guard-0' && p.turn === 'strike') struck++
    }
    assert.equal(by.get('stone-guard-4')!.activity, 'idle', 'nobody to spar with')
    for (const a of yard) for (const b of yard) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 1, 'nobody overlaps')
  }
  assert.deepEqual([...seen].sort(), ['caller channeling', 'caller idle', 'guard idle', 'guard sparring'])
  assert.ok(struck > 0)

  // A crowded camp shows both kinds; one kind alone fills the yard.
  const crowd = (guards: number, callers: number): number[] => {
    const yard = drillsAt({ ...g, troops: { 'stone-guard': guards, 'stone-caller': callers } }, 0)
    return ['guard', 'caller'].map((role) => yard.filter((p) => SOLDIERS[p.soldier].role === role).length)
  }
  assert.deepEqual(crowd(40, 40), [DRILL.shown / 2, DRILL.shown / 2])
  assert.deepEqual(crowd(40, 0), [DRILL.shown, 0])
  assert.deepEqual(crowd(2, 40), [2, DRILL.shown - 2])
}

console.log('bases training: ok')
