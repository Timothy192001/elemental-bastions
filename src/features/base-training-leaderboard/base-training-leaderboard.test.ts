// node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/base-training-leaderboard/base-training-leaderboard.test.ts
// The records, what counts for them, the plaque in all four starter bases, and what a tick costs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { plots } from '../../bases/integration/city-details/construction.ts'
import { outpostWaypoints } from '../../bases/integration/city-details/plan.ts'
import { distanceToSegment } from '../../bases/layout/index.ts'
import { buildShapes, pushOut, type BaseCollider } from '../../bases/walker/index.ts'
import type { MotionInput } from '../../game/motion-types.ts'
import { placesOf, solidOf } from '../base-growth-and-army-camp/rules.ts'
import { SPOT as DUMMY } from '../duel-practice-dummy/place.ts'
import { TestHero, fighter } from '../hero-locomotion-polish/testing.ts'
import { planYard } from '../open-starter-courtyard/yard-plan.ts'
import { SPOT as CAPTAIN } from '../training-yard-drills/drill.ts'
import type { FeatureContext } from '../types.ts'
import { FACE, HALF, HEIGHT, SOLID, SPOT, toYard } from './place.ts'
import { frame } from './plaque.ts'
import plugin from './register.ts'
import { Book, NONE, RECORDS_KEY, afterBout, afterDefend, afterDuel, afterSiege, clock, linesOf, readRecords, wavesBeaten, type Records, type Store } from './rules.ts'
import { FightWatch } from './watch.ts'

// ---- what is better
{
  const duel = { seconds: 40, rounds: 3, by: 'flame' } as const
  let r = afterDuel(NONE, duel)
  assert.deepEqual(r.duel, duel)
  assert.equal(afterDuel(r, { ...duel, seconds: 40 }), r, 'as fast is no record')
  for (const seconds of [0, -1, NaN, Infinity]) assert.equal(afterDuel(NONE, { ...duel, seconds }), NONE)
  assert.equal(afterDuel(r, { ...duel, seconds: 39.9 }).duel!.seconds, 39.9)

  const siege = { seconds: 200, foe: 'tide', by: 'gale' } as const
  r = afterSiege(r, siege)
  assert.equal(afterSiege(r, { ...siege, seconds: 201 }), r)
  assert.equal(afterSiege(r, { ...siege, seconds: 150 }).siege!.seconds, 150)

  const wave = (waves: number, seconds: number) => ({ waves, seconds, by: 'stone' as const })
  assert.equal(afterDefend(r, wave(0, 500)), r, 'no wave beaten')
  r = afterDefend(r, wave(3, 100))
  assert.equal(afterDefend(r, wave(2, 900)), r)
  assert.equal(afterDefend(r, wave(3, 100)), r)
  assert.equal(afterDefend(r, wave(3, 101)).defend!.seconds, 101)
  assert.equal(afterDefend(r, wave(4, 20)).defend!.waves, 4)

  for (const won of [true, true, true, false, true]) r = afterBout(r, won)
  assert.deepEqual(r.streak, { best: 3, now: 1 })
  assert.equal(afterBout(NONE, false), NONE)
  assert.deepEqual([['muster', 0], ['wave', 1], ['rest', 1], ['wave', 4], ['lost', 4], ['held', 5]].map(([p, w]) => wavesBeaten(p as string, w as number)), [0, 0, 1, 3, 3, 5])
}

// ---- the words
assert.deepEqual([7.34, 59.99, 60, 61.3, 754.2].map((s) => clock(s)), ['0:07.3', '0:59.9', '1:00.0', '1:01.3', '12:34.2'])
for (let t = 1; t < 9000; t++) assert.ok(clock(t / 10).endsWith(`.${t % 10}`), 'a tenth is never lost')
assert.equal(clock(75.9, false), '1:15')
const FULL: Records = { duel: { seconds: 21.4, rounds: 3, by: 'flame' }, streak: { best: 7, now: 2 }, defend: { waves: 5, seconds: 372, by: 'stone' }, siege: { seconds: 251.5, foe: 'tide', by: 'gale' } }
assert.deepEqual(linesOf(FULL).map((l) => `${l.name}: ${l.value} (${l.note})`), [
  'Fastest duel: 0:21.4 (Flame, best of 3)', 'Ladder streak: 7 (2 in a row now)', 'Longest defense: Wave 5 (Stone stood 6:12)', 'Fastest siege: 4:11.5 (Gale took Tide)',
])
assert.ok(linesOf(NONE).every((l) => !l.set && l.note))
assert.ok(!/undefined|NaN/.test(JSON.stringify([linesOf(NONE), linesOf(FULL)])))

// ---- kept on the device
{
  const kept = new Map<string, string>()
  let shut = false
  const store: Store = {
    getItem: (k) => { if (shut) throw new Error('shut'); return kept.get(k) ?? null },
    setItem: (k, v) => { if (shut) throw new Error('full'); kept.set(k, v) },
  }
  const book = new Book(store)
  assert.ok(book.change(() => FULL))
  assert.deepEqual(new Book(store).read(), FULL, 'there after a reload')
  assert.ok(!book.change((r) => afterBout(r, true) && r))
  shut = true
  assert.ok(book.change((r) => afterBout({ ...FULL, streak: r.streak }, true)))
  assert.equal(book.read().streak.now, 1, 'kept while the page is open (nothing could be read)')
  shut = false
  assert.ok(book.change((r) => afterBout(r, true)))
  assert.equal(new Book(store).read().streak.now, 2, 'and written with the next one')
  const none = new Book(null)
  none.change((r) => afterBout(r, true))
  assert.equal(none.read().streak.best, 1)

  for (const bad of [null, '', '{', '3', '[]', '{"version":2}', '{"version":1,"duel":3,"streak":[],"defend":"x"}']) assert.deepEqual(readRecords(bad), NONE)
  const half = JSON.stringify({ version: 1, ...FULL, duel: { seconds: -4, rounds: 3, by: 'flame' }, siege: { ...FULL.siege, foe: 'nobody' } })
  assert.deepEqual(readRecords(half), { ...FULL, duel: null, siege: null }, 'one damaged record does not take the others')
  assert.equal(readRecords('{"version":1,"streak":{"best":1,"now":4}}').streak.best, 4)
}

// ---- which fights count
{
  const told: string[] = []
  const s = {
    mode: 'menu', phase: 'menu', element: 'fire', size: 1, bout: null as object | null, fight: null as { state: string; what: object } | null,
    duel: { active: false } as Record<string, unknown>, setup: {} as Record<string, unknown>, raid: null as object | null, siege: null as object | null, result: 'win',
  }
  const hooks: Record<string, () => unknown> = {
    duelInfo: () => ({ ...s.duel }), snapshot: () => ({ setup: s.setup }), baseInfo: () => ({ fight: s.fight }),
    cityRaid: () => s.raid, cityInfo: () => ({ faction: 'stone' }), siegeMatch: () => s.siege,
  }
  const ctx = { get mode() { return s.mode }, get phase() { return s.phase }, get element() { return s.element }, hook: (n: string) => hooks[n]() } as unknown as FeatureContext
  const page = globalThis as { document?: unknown }
  page.document = { getElementById: () => ({ dataset: { result: s.result } }) }
  const watch = new FightWatch({
    duel: (d) => told.push(`duel ${d.seconds} ${d.rounds} ${d.by}`), bout: (won) => told.push(`bout ${won}`),
    defend: (d) => told.push(`defend ${d.waves} ${d.seconds} ${d.by}`), siege: (g) => told.push(`siege ${g.seconds} ${g.foe} ${g.by}`),
  }, { size: () => s.size, bout: () => s.bout })
  const go = (seconds: number, set: Partial<typeof s> = {}): string => {
    Object.assign(s, set)
    told.length = 0
    for (let t = 0; t < seconds; t += 0.05) watch.update(ctx, 0.05)
    return told.join('; ')
  }
  let id = 0
  const at = (round: number, phase: string, t: number, status = 'play') => ({ active: true, player: { id }, round, phase, t, status })
  /** a duel of three rounds: won, lost, won */
  const duel = (set: Partial<typeof s> = {}, status = 'won'): string => {
    id++
    let all = go(0.1, { mode: 'duel', phase: 'intro', setup: { duel: { rounds: 3, dojo: null } }, duel: at(1, 'intro', 0), ...set })
    all += go(1, { phase: 'play' })
    all += go(1, { duel: at(1, 'fight', 9) }) + go(1, { duel: at(1, 'outro', 10.1) })
    all += go(1, { duel: at(2, 'intro', 10.1) }) + go(1, { duel: at(2, 'outro', 20.2) }) + go(1, { duel: at(3, 'intro', 20.2) })
    all += go(1, { duel: at(3, 'fight', 4) })
    // (the last round ends between two looks at the clock)
    return all + go(0.5, { phase: 'ending', duel: at(3, 'outro', 5.4, status) }) + go(0.5, { phase: 'ended' })
  }
  assert.equal(duel(), 'duel 35.7 3 flame', 'all its rounds, told once')
  assert.equal(duel({}, 'lost'), '')
  assert.equal(duel({ size: 2 }), '', 'a team fight is no duel')
  assert.equal(duel({ size: 1, setup: { duel: { rounds: 3, dojo: 'stand' } } }), '', 'nor is practice')
  assert.equal(go(1, { phase: 'menu', mode: 'menu' }), '')
  // thrown away in its second round, and begun again: nothing of the first one is counted
  id++
  go(1, { mode: 'duel', phase: 'play', setup: { duel: { rounds: 1, dojo: null } }, duel: at(1, 'outro', 30) })
  id++
  go(0.1, { phase: 'ended', duel: at(1, 'fight', 3) })
  go(1, { phase: 'intro', duel: at(1, 'fight', 7) })
  go(1, { phase: 'play' })
  assert.equal(go(1, { phase: 'ending', duel: at(1, 'outro', 7.5, 'won') }), 'duel 7.5 1 flame')
  go(1, { phase: 'menu', mode: 'menu', duel: { active: false } })

  // the ladder: only the match the bout began, and only once it is settled
  const what = {}
  const begin = (phase = 'intro') => go(0.2, { mode: 'duel', phase, bout: what, fight: { state: 'queued', what } })
  const settle = (result: string) => go(0.2, { phase: 'ending' }) + go(0.5, { phase: 'ended', result, fight: { state: 'over', what } })
  assert.equal(begin() + go(0.2, { phase: 'play' }) + settle('win'), 'bout true')
  assert.equal(begin('play') + settle('loss'), 'bout false', 'a rematch, lost')
  assert.equal(go(0.5, { phase: 'menu' }), '', 'told once')
  begin()
  go(0.2, { phase: 'play' })
  assert.equal(go(0.1, { phase: 'ended', result: 'win' }), '', 'Restart is no victory')
  assert.equal(begin(), 'bout false', 'but the bout was given up')
  go(0.2, { phase: 'play' })
  assert.equal(go(0.5, { phase: 'menu', bout: null }), 'bout false', 'left before its end')
  go(0.2, { phase: 'intro', fight: { state: 'over', what } })
  assert.equal(settle('win'), '', 'any other match')
  go(0.2, { phase: 'menu', mode: 'menu', fight: null })

  // the walls
  const raid = { raid: { phase: 'muster', wave: 0, over: false }, time: 0 }
  const wave = (phase: string, n: number, time: number): string => {
    Object.assign(raid.raid, { phase, wave: n, over: phase === 'held' || phase === 'lost' })
    raid.time = time
    return go(0.2)
  }
  go(0.2, { mode: 'city', raid })
  assert.equal(wave('wave', 1, 14), '')
  assert.equal(wave('rest', 1, 60.7), 'defend 1 60 stone')
  assert.equal(go(0.2, { mode: 'base' }) + go(0.2, { mode: 'city' }), '', 'a screen over it changes nothing')
  assert.equal(wave('wave', 2, 80), 'defend 1 80 stone', 'the stand goes on')
  assert.equal(wave('lost', 2, 95), 'defend 1 95 stone')
  assert.equal(go(0.2, { raid: { raid: { phase: 'held', wave: 5, over: true } } }), '', 'one that was over when it was first seen')
  go(0.2, { mode: 'menu', raid: null })

  // the base siege
  const siege = (player: string | null, winner: string) => ({ o: { attacker: 'gale', defender: 'tide', player }, result: { winner, stage1Time: 100.04, stage2Time: 50.5 } })
  const fought = (player: string | null, winner: string): string => go(0.2, { mode: 'siege', phase: 'ended', siege: siege(player, winner) })
  assert.equal(fought('attacker', 'attacker'), 'siege 150.5 tide gale')
  assert.equal(go(0.5), '', 'told once')
  assert.equal(fought('attacker', 'defender') + fought('defender', 'defender') + fought('defender', 'attacker') + fought(null, 'attacker'), '')
  delete page.document
}

// ---- the shape
for (const f of FACTION_IDS) {
  const g = frame(f)
  const p = g.getAttribute('position')
  const n = g.getAttribute('normal')
  assert.ok(p.count / 3 < 4000, `${p.count / 3} triangles`)
  for (let i = 0; i < p.count; i++) {
    assert.ok([p.getX(i), p.getY(i), p.getZ(i)].every(Number.isFinite))
    assert.ok(p.getY(i) > -0.001 && p.getY(i) < HEIGHT + 0.05 && Math.abs(p.getX(i)) < HALF.w + 0.12 && Math.abs(p.getZ(i)) < HALF.d + 0.1, `${p.getX(i)}, ${p.getY(i)}, ${p.getZ(i)}`)
    assert.ok(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 0.02)
    // (nothing stands before the letters)
    if (Math.abs(p.getX(i)) < FACE.w / 2 - 0.05 && Math.abs(p.getY(i) - FACE.y) < FACE.h / 2 - 0.05) assert.ok(p.getZ(i) < 0.05)
  }
  g.dispose()
}

// ---- in the real bases
const ours = (o: THREE.Object3D): THREE.Mesh[] => {
  const out: THREE.Mesh[] = []
  o.traverse((m) => { if (m instanceof THREE.Mesh && m.name.startsWith('training-plaque')) out.push(m) })
  return out
}
const seen = (o: THREE.Object3D | null): boolean => !o || (o.visible && seen(o.parent))
const kept = new Map([[RECORDS_KEY, JSON.stringify({ version: 1, ...FULL })]])
Object.assign(globalThis, { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) } })
const now = { mode: 'city' }
const ctx = now as unknown as FeatureContext
const { build } = CityWorld.prototype
const front = toYard(0, 1)
for (const faction of FACTION_IDS as readonly FactionId[]) {
  const cleanup = plugin.mount!(ctx) as () => void
  const world = new CityWorld({ faction, seed: 1, quality: 'low', time: 'midday' })
  try {
    assert.ok(await world.build(async () => {}))
    ;(world as unknown as { sky: { mirror(): void } }).sky.mirror = () => undefined
    const made = ours(world.scene)
    assert.equal(made.length, 2, `${faction}: it stands, in two draw calls`)
    assert.ok(made.every(seen) && made[0].parent!.parent!.name === 'outpost')
    assert.deepEqual(plugin.running!.book.read(), FULL)

    // on free ground, in nobody's way, with room before it
    const isOurs = (c: BaseCollider): boolean => c === SOLID
    const all = world.colliders()
    assert.equal(all.filter(isOurs).length, 1)
    const yard = planYard(world.plan, 5)
    const rest = buildShapes(all.filter((c) => !isOurs(c)))
    const camp = buildShapes(placesOf(world.plan.layout).map(solidOf))
    for (let u = -1; u <= 1; u += 0.25) for (const z of [0, 1, 2, 3]) {
      const [x, y] = toYard(u * HALF.w, z)
      for (const shapes of [rest, camp]) {
        const free = pushOut(shapes, x, y, 0.4)
        assert.ok(free.x === x && free.z === y, `${faction}: something stands at ${x.toFixed(1)}, ${y.toFixed(1)}`)
      }
      for (const p of yard.props) assert.ok(Math.hypot(p.x - x, p.z - y) > 0.8, `${faction}: ${p.kind} at ${p.x}, ${p.z}`)
    }
    const whole = buildShapes(all)
    const blocked = pushOut(whole, SPOT.x, SPOT.z, 0.3)
    assert.ok(blocked.x !== SPOT.x || blocked.z !== SPOT.z, 'solid')
    for (const w of [...outpostWaypoints(world.plan), ...yard.waypoints, ...world.plan.points, DUMMY, CAPTAIN]) assert.ok(Math.hypot(w.x - SPOT.x, w.z - SPOT.z) > 2.2, `${faction}: in the way at ${w.x}, ${w.z}`)
    for (const p of plots) assert.ok(Math.hypot(p.x - SPOT.x, p.z - SPOT.z) > 5)
    // it is turned to the plaza's middle
    assert.ok(distanceToSegment({ x: SPOT.x, z: SPOT.z }, { x: SPOT.x + (front[0] - SPOT.x) * 30, z: SPOT.z + (front[1] - SPOT.z) * 30 }, 0, 0) < 7)

    // the Giant City shows and blocks nothing of it
    world.switchView('city', { x: 0, z: 17 })
    assert.ok(!made.some(seen) && !world.colliders().some(isOurs))
    world.switchView('outpost', { x: 0, z: 17 })
    assert.ok(made.every(seen) && world.colliders().some(isOurs))

    // everything goes, once, whoever goes first
    let freed = 0
    const owned = new Set<THREE.EventDispatcher<{ dispose: object }>>(made.flatMap((m) => [m.geometry, m.material as THREE.Material]))
    for (const o of owned) o.addEventListener('dispose', () => { freed++ })
    let heard = 0
    world.onColliders = () => { heard++ }
    if (faction === 'stone' || faction === 'gale') world.dispose()
    else {
      cleanup()
      assert.ok(heard > 0 && !world.colliders().some(isOurs) && !ours(world.scene).length)
    }
    assert.equal(freed, owned.size)
    assert.ok(!plugin.running?.plaque)
  } finally {
    cleanup()
    world.dispose()
  }
  assert.equal(CityWorld.prototype.build, build)
}
// in somebody else's base there is none
{
  now.mode = 'visit'
  const cleanup = plugin.mount!(ctx) as () => void
  const world = new CityWorld({ faction: 'stone', seed: 1, quality: 'low', time: 'midday' })
  await world.build(async () => {})
  assert.equal(ours(world.scene).length, 0)
  world.dispose()
  cleanup()
}

// ---- what a tick costs, beside the hero's motion graph
{
  const { gc, process: node } = globalThis as unknown as { gc(): void; process: { memoryUsage(): { heapUsed: number } } }
  const TICK = 1 / 60
  const hero = new TestHero(fighter('fire'), false)
  const { body: rig, place } = hero.drive
  let input!: MotionInput
  rig.update = (_dt, given) => void (input = given)
  hero.frame(0)
  delete (rig as Partial<typeof rig>).update
  const report = { active: true, player: { id: 1 }, round: 1, phase: 'fight', t: 3, status: 'play' }
  const raid = { raid: { phase: 'wave', wave: 1, over: false }, time: 3 }
  const place2 = { mode: 'duel', phase: 'play', element: 'fire', hook: (n: string) => (n === 'duelInfo' ? report : n === 'cityRaid' ? raid : null) }
  const cleanup = plugin.mount!(place2 as unknown as FeatureContext) as () => void
  const cost = (graph: boolean, feature: boolean): number => {
    const run = (): void => {
      for (let i = 0; i < 480; i++) {
        if (graph) rig.graph.update(TICK, input, place)
        if (feature) plugin.update!(place2 as unknown as FeatureContext, TICK)
      }
    }
    for (let i = 0; i < 30; i++) run()
    const list: number[] = []
    for (let k = 0; k < 15; k++) {
      gc()
      const heap = node.memoryUsage().heapUsed
      run()
      list.push((node.memoryUsage().heapUsed - heap) / 480)
    }
    return list.sort((a, b) => a - b)[7]
  }
  for (const mode of ['duel', 'city']) {
    place2.mode = mode
    const [own, both] = [cost(false, true), cost(true, true)]
    assert.ok(own < 100, `${mode}: ${own} bytes a tick of its own`)
    assert.ok(both > 0 && both < 6000, `${mode}: ${both} bytes a tick`)
    console.log(`${mode}: ${own.toFixed(0)} bytes a tick of its own, ${both.toFixed(0)} with the motion graph (limit 6,000)`)
  }
  cleanup()
}

console.log('base-training-leaderboard: ok')
