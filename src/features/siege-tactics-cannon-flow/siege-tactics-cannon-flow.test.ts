// The rules, and the real raid (walls, garrison, gate, cannons) without a picture, for every faction: with this feature the
// ways are the very same, no order costs a long frame, and a charge from a barred gate is out sooner. The page is
// lab/check.cjs.
// node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-tactics-cannon-flow/siege-tactics-cannon-flow.test.ts
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { RampartRoutes } from '../../bases/city-expansion/wall-defense/index.ts'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { createCityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CityDefense, type CityDefenseOptions } from '../../bases/integration/city-defense/index.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import type { FeatureContext } from '../types.ts'
import { Army } from '../war-gate-army-orders/army.ts'
import { ArmyFlow } from './army-flow.ts'
import { createSiegeFlow } from './register.ts'
import { musterSpots, percent, wavesDone } from './rules.ts'

const { gc, process: node } = globalThis as { gc?: () => void; process?: { memoryUsage(): { heapUsed: number } } }

// ---- where they form up ----
for (const n of [0, 1, 20, 33, 60]) {
  const at = musterSpots(n, 40)
  assert.equal(at.length, n)
  assert.ok(at.every((p) => p.z <= 40 - 4.8 && p.z > 40 - 16 && Math.abs(p.x) < 5), `${n}: clear of the doors, and near`)
  at.forEach((a, i) => at.forEach((b, j) => assert.ok(i >= j || Math.hypot(a.x - b.x, a.z - b.z) > 0.8, 'room for each')))
}

// ---- how far it has come ----
assert.deepEqual(wavesDone(5, 0, false, 0, 0), [0, 0, 0, 0, 0], 'before the first')
assert.deepEqual(wavesDone(5, 1, true, 12, 12), [0, 0, 0, 0, 0])
assert.deepEqual(wavesDone(5, 2, true, 5, 20), [1, 0.75, 0, 0, 0])
assert.deepEqual(wavesDone(5, 2, false, 0, 20), [1, 1, 0, 0, 0], 'a breath: the last one is beaten')
assert.deepEqual(wavesDone(5, 5, false, 0, 40), [1, 1, 1, 1, 1])
assert.deepEqual(wavesDone(2, 1, true, 0, 0), [0, 0], 'nobody seen yet')
assert.equal(percent(0.001), '1%', 'what stands never reads 0%')
assert.equal(percent(0.07), '7%')
assert.equal(percent(NaN), '0%')

// ---- on the real raid ----
const quiet = new Proxy({}, { get: () => () => undefined }) as unknown as CityDefenseOptions['cards']
const TICK = 1 / 30
const kits = new Map<FactionId, Pick<CityDefenseOptions, 'layout' | 'materials' | 'kit'>>()

function stand(faction: FactionId, flowing: boolean, withArmy = true) {
  let kit = kits.get(faction)
  if (!kit) {
    const layout = starterBaseLayout(faction, 1)
    const materials = new Map<string, THREE.Material>()
    buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' })).group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined
      if (m) materials.set(m.name, m)
    })
    kits.set(faction, (kit = { layout, materials, kit: createCityThemeKit({ faction, seed: 1, textureSize: 64 }) }))
  }
  const d = new CityDefense({ ...kit, faction, seed: 1, quality: 'low', shadows: false, colliders: [], cards: quiet })
  const flow = flowing ? new ArmyFlow(d) : null
  const army = withArmy ? new Army(d) : null
  /** Runs it until then; how long that took. */
  const run = (seconds: number, until: () => boolean = () => false): number => {
    let t = 0
    for (; t < seconds && !until(); t += TICK) {
      d.update(TICK, { player: null, camera: { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } } })
      army?.update(TICK)
    }
    return t
  }
  const { gate } = d.walls.space.plan
  const out = (): number => d.walls.garrison.living.filter((s) => s.z > gate.maxZ && !d.walls.space.isUp(s.y)).length
  const charge = (): void => void (army ? army.give('charge') : d.order('forward-sally'))
  const hold = (): void => void (army ? army.give('hold') : d.order('man-cannons'))
  /** Hold & Fire until all are at their posts, then timber and portcullis. */
  const barred = (): void => {
    hold()
    run(16)
    assert.equal(d.portcullis(), true)
    d.brace()
    run(4)
  }
  return { d, flow, army, run, out, charge, hold, barred, gate }
}

for (const faction of FACTION_IDS) {
  // the grid after a look at the gate alone is the very same as after a whole survey, open and shut
  const { d, flow, run, charge, hold, gate } = stand(faction, true)
  const grid = d.walls.garrison.routes as unknown as { open: Uint8Array; refresh(): void }
  assert.ok(Object.hasOwn(grid, 'refresh'), `${faction}: the quick survey is in place`)
  for (const way of [true, false, true, false]) {
    d.walls.space.gateWay = way
    grid.refresh()
    const whole = new RampartRoutes(d.walls.space) as unknown as { open: Uint8Array }
    const w = (grid as unknown as { w: number }).w
    const odd = [...whole.open].flatMap((v, i) => (v === grid.open[i] ? [] : [`${i % w},${Math.floor(i / w)}`]))
    assert.equal(odd.join(' '), '', `${faction}: gate ${way ? 'open' : 'shut'}`)
  }

  // back and forth as fast as a thumb can: everybody ends where the last order wants them
  hold()
  run(3)
  for (let i = 0; i < 4; i++) {
    charge()
    run(0.4)
    hold()
    run(0.4)
  }
  assert.equal(flow!.mustering, 0)
  run(22)
  const men = d.walls.garrison.living
  assert.ok(men.filter((s) => s.arrived).length >= men.length - 1, `${faction}: ${men.filter((s) => !s.arrived).length} never got there`)
  assert.ok(men.every((s) => s.z < gate.maxZ + 0.5 || d.walls.space.isUp(s.y)), `${faction}: all are in`)

  flow!.dispose()
  assert.ok(!Object.hasOwn(grid, 'refresh'), 'and it is taken off again')
  d.dispose()
}

for (const faction of FACTION_IDS) for (const withArmy of [true, false]) {
  // Charge with the gate barred: they are down and behind it by the time it is up, and out sooner
  const times = [true, false].map((flowing) => {
    const s = stand(faction, flowing, withArmy)
    s.barred()
    s.charge()
    if (flowing) {
      const { walls } = s.d
      s.run(1.5)
      assert.ok(s.flow!.mustering >= 15, `${faction}: ${s.flow!.mustering} form up`)
      assert.ok(walls.garrison.living.filter((m) => Math.hypot(m.vx, m.vz) > 1).length >= 12, `${faction}: they are on their way at once`)
      assert.equal(s.out(), 0, 'nobody goes out by the back')
    }
    const t = s.run(30, () => s.out() >= 14) + (flowing ? 1.5 : 0)
    if (flowing) assert.ok(s.out() >= 14 && !s.flow!.mustering, `${faction}: ${s.out()} out`)
    s.flow?.dispose()
    s.d.dispose()
    return t
  })
  // (without war-gate-army-orders the wall's own order sent them all round by the back of the city)
  assert.ok(times[0] < times[1] - 1.5, `${faction}: ${times.map((t) => t.toFixed(1))} s`)
  console.log(`${faction}${withArmy ? '' : ', orders of the wall alone'}: 14 out after ${times[0].toFixed(1)} s, without this ${times[1].toFixed(1)} s`)
}

{
  // the frame of an order: the work, not the clock, for a busy machine must not fail this
  const count = (flowing: boolean): number => {
    const { d, run, charge, flow } = stand('stone', flowing)
    run(2)
    const { space } = d.walls
    let looks = 0
    const { clearGround } = space
    space.clearGround = (...a: Parameters<typeof clearGround>) => {
      looks++
      return clearGround.apply(space, a)
    }
    let most = 0
    charge()
    for (let i = 0; i < 90; i++) {
      looks = 0
      run(TICK / 2)
      most = Math.max(most, looks)
    }
    flow?.dispose()
    d.dispose()
    return most
  }
  const [mine, was] = [count(true), count(false)]
  console.log(`cells looked at in the worst frame of an order: ${mine}, without this ${was}`)
  assert.ok(was > 10_000 && mine < was / 20, `${mine} / ${was}`)
}

if (gc && node) {
  // what it asks of memory while nothing is on: next to nothing
  const { d, flow } = stand('gale', true)
  const { garrison } = d.walls
  const muster = (flow as unknown as { muster(): void }).muster.bind(flow)
  assert.ok(garrison.living.length === 20)
  for (let i = 0; i < 3000; i++) muster()
  gc()
  const before = node.memoryUsage().heapUsed
  for (let i = 0; i < 10_000; i++) muster()
  const bytes = (node.memoryUsage().heapUsed - before) / 10_000
  assert.ok(bytes < 100, `${bytes} bytes a tick`)
  d.dispose()
}

// ---- the plugin ----
{
  const made: string[] = []
  const part = (what: string) => {
    made.push(`+${what}`)
    return { update: () => undefined, dispose: () => void made.push(`-${what}`) }
  }
  let card = false
  const plugin = createSiegeFlow(async () => ({ openRaid: () => part('raid'), openSiege: () => (card ? part('siege') : null) }))
  const now: { mode: string; phase: string; raid: object | null } = { mode: 'menu', phase: 'menu', raid: null }
  const match = {}
  const ctx = {
    get mode() { return now.mode }, get phase() { return now.phase },
    hook: (name: string) => (name === 'cityRaid' ? now.raid : name === 'siegeMatch' ? match : null),
  } as unknown as FeatureContext
  const turn = async (): Promise<void> => {
    plugin.update!(ctx, 0.016)
    await new Promise((r) => setTimeout(r, 0))
    plugin.update!(ctx, 0.016)
  }
  const off = plugin.mount!(ctx) as () => void
  await turn()
  assert.deepEqual(made, [], 'nothing in the menu')
  now.mode = 'city'
  await turn()
  assert.deepEqual(made, [], 'nor on the walk')
  now.raid = { group: { parent: {} } }
  await turn()
  now.mode = 'base'
  await turn()
  assert.deepEqual(made, ['+raid'], 'the same raid under a base screen')
  now.mode = 'city'
  now.raid = { group: { parent: {} } }
  await turn()
  now.raid = null
  await turn()
  assert.deepEqual(made.splice(0), ['+raid', '-raid', '+raid', '-raid'], 'Defend again is a new one')
  Object.assign(now, { mode: 'siege', phase: 'intro' })
  await turn()
  assert.deepEqual(made, [], 'it waits for the siege\'s card')
  card = true
  await turn()
  off()
  assert.deepEqual(made, ['+siege', '-siege'])
}
console.log('siege-tactics-cannon-flow: ok')
