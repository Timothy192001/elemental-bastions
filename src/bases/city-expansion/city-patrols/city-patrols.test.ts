import assert from 'node:assert/strict'
import { FACTION_IDS } from '../../core/index.ts'
import { isWalkable, starterBaseLayout } from '../../layout/index.ts'
import { CityWatch, WATCH, type PlayerAt, type Soldier, type WatchEvent } from './cityWatch.ts'
import { BUDGETS, DRILL_RIPPLE, DRILL_SECONDS, PATROL_QUALITIES, WATCHES, drillAt, torchLight, watchAt, watchPlan } from './drillSchedules.ts'
import { GATE, gatePosts, patrolKind, postKind } from './gatehouseGuards.ts'
import { laneLoop, makePath, patrolSiteFromLayout, roundCorners, samplePath, zoneSpans } from './patrolPaths.ts'

const near = (a: number, b: number, by: number, what: string): void => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`)

// ---- paths
{
  const line = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 20 }, { x: 10, y: 0, z: 20 }]
  const open = makePath(line, false)
  assert.equal(open.length, 30)
  near(samplePath(open, 5).z, 5, 1e-9, 'five metres on')
  near(samplePath(open, 5).yaw, 0, 1e-9, 'looking along +z')
  near(samplePath(open, 5, 1).x, -1, 1e-9, 'right of +z is -x')
  near(samplePath(open, 25).yaw, Math.PI / 2, 1e-9, 'round the corner')
  const round = makePath(roundCorners(line, 3, false), false)
  assert.ok(round.length < 30 && round.length > 27)
  const loop = laneLoop(line, 1)
  assert.ok(loop.closed)
  near(samplePath(loop, loop.length + 3).x, samplePath(loop, 3).x, 1e-6, 'a loop comes round')
  for (let s = 0; s < loop.length; s += 0.1) {
    const a = samplePath(loop, s)
    const b = samplePath(loop, s + 0.1)
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) <= 0.1001, 'no gap in a loop')
  }
  const spans = zoneSpans(loop, [{ id: 'z', from: { x: 0, z: 10 }, to: { x: 0, z: 10 }, radius: 2 }])
  assert.equal(spans.length, 2, 'crossed on the way out and on the way back')
}

// ---- how many
{
  let last = 0
  for (let level = 1; level <= 5; level++) {
    let of = 0
    for (const armySize of [0, 6, 12, 18, 30, 42, 54, 66, 200]) {
      const p = watchPlan({ cityLevel: level, armySize })
      assert.ok(p.onDuty >= of, `level ${level}: a larger army never shows fewer`)
      of = p.onDuty
    }
    const few = watchPlan({ cityLevel: level, armySize: 0 }).onDuty
    assert.ok(few > last * 0.7, `level ${level} starts near where the one before ends`)
    const full = watchPlan({ cityLevel: level, armySize: 999 })
    assert.ok(full.onDuty > last)
    last = full.onDuty
  }
  assert.ok(watchPlan({ cityLevel: 1 }).most <= 20, 'a small squad')
  assert.ok(watchPlan({ cityLevel: 5, armySize: 66 }).most >= 140, 'a giant army')
  assert.equal(watchPlan({ cityLevel: NaN, armySize: NaN }).level, 1)
}

// ---- when
{
  assert.deepEqual([5.9, 6, 11.9, 12, 17.9, 18, 23.9, 0, 24, -1].map((h) => watchAt(h).id), [
    'deep-night', 'first-light', 'first-light', 'high-sun', 'high-sun', 'lamplighter', 'lamplighter', 'deep-night', 'deep-night', 'lamplighter',
  ])
  assert.equal(new Set(WATCHES.map((w) => w.name)).size, 4)
  assert.deepEqual([torchLight(12), torchLight(17), torchLight(20), torchLight(2), torchLight(8)], [0, 0, 1, 1, 0])
  assert.equal(drillAt(-1, 0), null)
  assert.equal(drillAt(0.1, 0)?.action, 'salute')
  assert.equal(drillAt(DRILL_SECONDS + 1, 0), null)
  assert.equal(drillAt(DRILL_RIPPLE * 2.5, 3), null, 'it runs down the line')
  assert.equal(postKind(1, true), 'torch')
  assert.equal(postKind(1, false), 'guard')
  assert.equal(patrolKind(0, 6), 'officer')
  assert.equal(patrolKind(1, 2), 'torch')
  for (const q of PATROL_QUALITIES) assert.ok(BUDGETS[q].near < BUDGETS[q].mid && BUDGETS[q].reach > BUDGETS[q].midReach)
}

// ---- a city at work, for every faction, on several seeds
const legs = (s: Soldier): boolean => s.action.startsWith('walk')
/** Smallest distance between two soldiers, both of them fully there. */
function closest(all: readonly Soldier[]): { d: number; a: Soldier; b: Soldier } {
  let best = { d: Infinity, a: all[0], b: all[0] }
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const [a, b] = [all[i], all[j]]
      if (Math.abs(a.y - b.y) > 1) continue
      const d = Math.hypot(a.x - b.x, a.z - b.z)
      if (d < best.d) best = { d, a, b }
    }
  }
  return best
}

for (const [f, faction] of FACTION_IDS.entries()) {
  for (const seed of [1, 2, 3, 4]) {
    const level = ((f + seed) % 5) + 1
    const layout = starterBaseLayout(faction, seed)
    const site = patrolSiteFromLayout(layout)
    const name = `${faction} ${seed} level ${level}`
    assert.equal(gatePosts(site, 6).length, 12, `${name}: room for the whole line`)
    for (const beat of site.beats) {
      if (beat.kind === 'rampart') continue
      const loop = laneLoop(beat.line, beat.lane)
      for (let s = 0; s < loop.length; s += 0.4) {
        const p = samplePath(loop, s)
        assert.ok(isWalkable(layout, p.x, p.z, 0.3), `${name}: ${beat.id} is clear at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`)
        for (const n of layout.npcs) assert.ok(Math.hypot(n.x - p.x, n.z - p.z) > 0.8, `${name}: ${beat.id} keeps off ${n.id}`)
      }
    }

    const events: WatchEvent[] = []
    const city = new CityWatch(site, { cityLevel: level, armySize: 60 }, (e) => events.push(e), 10)
    const plan = city.info().plan
    assert.equal(city.soldiers.length, plan.onDuty, name)
    const was = new Map<Soldier, { x: number; z: number; yaw: number }>()
    const walked = new Map<Soldier, number>()
    let most = 0
    const dt = 1 / 20
    let frame = 0
    const run = (seconds: number, player: PlayerAt | null): void => {
      for (let t = 0; t < seconds; t += dt) {
        city.update(dt, player)
        most = Math.max(most, city.soldiers.length)
        for (const m of city.soldiers) {
          const w = was.get(m)
          if (w) {
            const d = Math.hypot(m.x - w.x, m.z - w.z)
            assert.ok(d <= WATCH.topPace * dt + 1e-6, `${name}: nobody jumps`)
            walked.set(m, (walked.get(m) ?? 0) + d)
          }
          was.set(m, { x: m.x, z: m.z, yaw: m.yaw })
        }
        if (++frame % 8 === 0) {
          for (const m of city.soldiers) {
            if (m.y < 1) assert.ok(isWalkable(layout, m.x, m.z, 0.2) || (m.z > 38.5 && Math.abs(m.x) < 4.5), `${name}: ${m.kind} stands inside something at ${m.x.toFixed(1)}, ${m.z.toFixed(1)}`)
          }
          const c = closest(city.soldiers)
          assert.ok(c.d > 0.42, `${name}: ${c.a.kind} and ${c.b.kind} walk through each other (${c.d.toFixed(2)}) at ${c.a.x.toFixed(1)}, ${c.a.z.toFixed(1)}, ${city.info().shift}`)
        }
      }
    }
    // Two whole shift changes, called by the hour.
    run(20, null)
    const before = new Set(city.soldiers)
    city.setHour(18.5)
    run(215, null)
    assert.equal(city.info().shift, null, `${name}: the shift change comes to its end`)
    assert.equal(events.filter((e) => e.kind === 'shift-done').length, 1, name)
    assert.equal(city.soldiers.length, plan.onDuty, `${name}: as many as before`)
    assert.ok(most <= plan.most, `${name}: ${most} at most ${plan.most}`)
    const fresh = city.soldiers.filter((m) => !before.has(m))
    assert.equal(fresh.length, plan.gate * 2, `${name}: every guard was relieved`)
    assert.equal(fresh.filter((m) => m.kind === 'torch').length, 2 * Math.ceil((plan.gate - 1) / 3), `${name}: the lamplighters bring torches`)
    const posts = gatePosts(site, plan.gate)
    for (const p of posts) assert.ok(fresh.some((m) => Math.hypot(m.x - p.x, m.z - p.z) < 0.05 && Math.abs(Math.sin((m.yaw - p.yaw) / 2)) < 0.05), `${name}: ${p.id} is manned`)
    for (const m of city.soldiers) if (!fresh.includes(m)) assert.ok(walked.get(m)! > 60, `${name}: nobody on patrol is stuck (${walked.get(m)!.toFixed(0)} m)`)
    assert.ok(events.some((e) => e.kind === 'torches-lit') && events.some((e) => e.kind === 'march-step'))
    city.setHour(3)
    run(215, null)
    assert.equal(events.filter((e) => e.kind === 'shift-done').length, 2, name)

    // The player walks up to the gate guards, stays, goes and comes back.
    const post = posts[0]
    const guard = city.soldiers.find((m) => Math.hypot(m.x - post.x, m.z - post.z) < 0.05)!
    run(1, { x: 0, z: 0 })
    events.length = 0
    run(0.9, { x: 0, z: post.z - 1 })
    assert.equal(guard.action, 'salute', `${name}: a guard salutes`)
    assert.ok(Math.abs(guard.look) < 1.06)
    run(20, { x: 0, z: post.z - 1 })
    const salutes = (): number => events.filter((e) => e.kind === 'salute' && Math.hypot(e.x, e.z - post.z) < 14 && e.y < 1).length
    const once = salutes()
    assert.ok(once >= 1)
    assert.equal(guard.action, 'stand', `${name}: and stands easy again`)
    assert.ok(Math.abs(guard.look) > 0.1, `${name}: still watching`)
    run(3, { x: 0, z: -30 })
    run(2, { x: 0, z: post.z - 1 })
    assert.ok(salutes() > once, `${name}: whoever comes back is saluted again`)
  }
}

// ---- the player in a patrol's way: it halts, then goes round
{
  const layout = starterBaseLayout('stone', 1)
  const city = new CityWatch(patrolSiteFromLayout(layout), { cityLevel: 1, armySize: 12 }, undefined, 9)
  const wall = city.soldiers.find((m) => m.y > 1)!
  city.update(1 / 30, null)
  const at = { x: wall.x + Math.sin(wall.yaw) * 4, y: wall.y, z: wall.z + Math.cos(wall.yaw) * 4 }
  let halted = 0
  let closestTo = Infinity
  for (let t = 0; t < 14; t += 1 / 30) {
    city.update(1 / 30, at)
    if (!legs(wall)) halted += 1 / 30
    closestTo = Math.min(closestTo, Math.hypot(wall.x - at.x, wall.z - at.z))
  }
  assert.ok(halted > 3 && halted < 7, `halted ${halted}`)
  assert.ok(closestTo > 0.48, `passes at ${closestTo}`)
  assert.ok(Math.hypot(wall.x - at.x, wall.z - at.z) > 1.5, 'and is past')

  // Growing, and a drill.
  const small = city.soldiers.length
  city.setState({ cityLevel: 5, armySize: 66 })
  assert.ok(city.soldiers.length > small * 8)
  const same = city.soldiers[0]
  city.setState({ cityLevel: 5, armySize: 66 })
  assert.equal(city.soldiers[0], same, 'the same numbers leave the city alone')
  const seen = new Set<string>()
  for (let t = 0; t < 60; t += 1 / 30) {
    city.update(1 / 30, null)
    for (const m of city.soldiers) seen.add(m.action)
  }
  for (const a of ['stand', 'salute', 'brace', 'thrust', 'walk']) assert.ok(seen.has(a), a)
  assert.ok(city.colliders().length > 0 && GATE.spacing > 1)
  city.update(0, null)
  city.update(60, null)
  assert.ok(city.soldiers.every((m) => [m.x, m.y, m.z, m.yaw, m.phase, m.look].every(Number.isFinite)))
}

console.log('city patrols: ok')
