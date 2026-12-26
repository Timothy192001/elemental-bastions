// What the squads' row, the rings and the warnings say on real sieges and a real raid, and what they cost.
// node --expose-gc --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-minimap-orders/siege-minimap-orders.test.ts
import assert from 'node:assert/strict'
import type * as THREE from 'three'
import * as YUKA from 'yuka'
import { SOLDIER_ORDERS } from '../../bases/city-expansion/wall-defense/soldierOrders.ts'
import { createCityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { CityDefense, type CityDefenseOptions } from '../../bases/integration/city-defense/defense.ts'
import { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import { COMMAND_IDS } from '../../bases/siege/commands/index.ts'
import { yukaSteering, type YukaLib } from '../../bases/siege/squads/index.ts'
import { BEACON, Beacons } from './beacons.ts'
import { BreachWatch, RAM, SiegeReader, VIEW, readRaid, ringOfCommand, ringOfOrder, ringsOf, warningOf, type Goal, type Ring } from './rules.ts'

const { gc, process: node } = globalThis as { gc?: () => void; process?: { memoryUsage(): { heapUsed: number } } }
const goal = (x: number, z: number, o: Partial<Goal> = {}): Goal => ({ kind: 'hold', x, z, yaw: 0, there: false, ...o })

// ---- orders to rings: the drawer's Charge, Hold Line and Flank are push, hold and flank on every battlefield ----
assert.deepEqual([ringOfCommand('attack-wall'), ringOfCommand('regroup'), ringOfCommand('flank-left'), ringOfCommand('flank-right'), ringOfCommand('follow-hero')], ['push', 'hold', 'flank', 'flank', null])
assert.deepEqual([ringOfOrder('forward-sally'), ringOfOrder('lockdown-gate'), ringOfOrder('focus-breachers')], ['push', 'hold', 'flank'])
for (const c of COMMAND_IDS) assert.ok(c === 'follow-hero' || ringOfCommand(c), c)

// ---- one ring for one place ----
{
  const [r, ...more] = ringsOf([goal(0, 0, { there: true }), goal(6, 0), goal(12, 0)])
  assert.equal(more.length, 0, 'side by side: one ring')
  assert.deepEqual([r.x, r.z, r.there], [6, 0, false], 'whole only once all are there')
  assert.equal(r.r, VIEW.widest)
  assert.equal(ringsOf([goal(0, 0)])[0].r, VIEW.ring)
  assert.equal(ringsOf([goal(0, 0), goal(1, 0, { kind: 'push' })]).length, 2, 'another order is another ring')
  assert.equal(ringsOf(Array.from({ length: 20 }, (_, i) => goal(i * 20, 0))).length, VIEW.rings)
  assert.deepEqual(ringsOf([]), [])
}

// ---- the warnings ----
{
  const w = new BreachWatch('raid')
  const hear = (s: number): string[] => {
    const out: string[] = []
    for (let t = 0; t < s; t += 0.1) {
      w.step(0.1)
      if (w.now && out[out.length - 1] !== w.now.title) out.push(w.now.title)
    }
    return out
  }
  w.wall('gate', 1)
  assert.deepEqual(hear(1), [])
  w.wall('gate', 0.58)
  assert.deepEqual(hear(12), ['Gate at 58%'], 'once, and then it goes')
  w.wall('gate', 0.55)
  w.wall('gate', 0.63)
  w.wall('gate', 0.59)
  assert.deepEqual(hear(3), [], 'a little mending does not make it news')
  w.wall('gate', 0.8)
  w.wall('gate', 0.6)
  assert.deepEqual(hear(1), ['Gate at 60%'], 'mended, and hurt again')
  w.wall('gate', 0.2)
  assert.equal(w.now?.grade, 2, 'worse news does not wait')
  assert.deepEqual(hear(12), ['Gate at 20%'])
  w.wall('gate', 0)
  assert.deepEqual(hear(3), ['Gate at 20%'].slice(1), 'its fall is the raid\'s own to tell')
  w.ram(7)
  w.ram(7)
  assert.deepEqual(hear(12), [RAM.title])
  w.ram(7)
  assert.deepEqual(hear(3), [])
  // two walls at once: one after the other
  const two = new BreachWatch('defend')
  for (const id of ['left', 'right'] as const) two.wall(id, 1)
  for (const id of ['left', 'right'] as const) two.wall(id, 0.5)
  two.step(0.1)
  assert.ok(two.now)
  // found cracked: no news
  const late = new BreachWatch('attack')
  late.wall('gate', 0.4)
  late.step(0.1)
  assert.equal(late.now, null)
  for (const side of ['raid', 'attack', 'defend'] as const) for (const wall of ['gate', 'left', 'right'] as const) for (const g of [1, 2] as const) {
    const o = warningOf(side, wall, 0.3, g)
    assert.ok(o.title.length <= 24 && o.text.length <= 34, `${o.title} / ${o.text}`)
  }
}

// ---- a base siege ----
const men = (id: string) => ({ id, troops: [{ role: 'vanguard' as const, tier: 1 as const, count: 3 }, { role: 'ranged' as const, tier: 1 as const, count: 2 }] })
const siege = (player: 'attacker' | 'defender' | null): SiegeMatch => {
  const m = new SiegeMatch({
    seed: 3, attacker: 'flame', defender: 'stone', attackers: ['a', 'b', 'c', 'd'].map(men), defenders: ['e', 'f', 'g', 'h'].map(men), wallLevel: 1, turretLevel: 1,
    player, trophies: { attack: 0, defend: 0 }, steering: yukaSteering(YUKA as unknown as YukaLib),
  })
  m.begin()
  return m
}
const go = (m: SiegeMatch, s: number): void => {
  for (let t = 0; t < s; t += 1 / 30) m.step(1 / 30)
}
const kinds = (r: readonly Ring[]): string => [...new Set(r.map((o) => o.kind))].join()

{
  const m = siege('attacker')
  const read = new SiegeReader(m)
  const { lanes, wall } = m.ground.field
  m.hero = { x: 0, z: lanes.center.line[0].z, yaw: 0, up: true }
  go(m, 1)
  const first = read.read()
  assert.ok(first.squads.length >= 3 && first.goals.length === 0, 'nothing ordered, nothing marked')
  assert.deepEqual(first.squads.map((s) => s.name).slice(0, 3), ['Squad 1', 'Squad 2', 'Squad 3'])
  assert.ok(m.command({ command: 'flank-left' }).ok)
  go(m, 0.2)
  let now = read.read()
  let rings = ringsOf(now.goals)
  assert.equal(kinds(rings), 'flank')
  assert.ok(rings.length <= 2 && !rings[0].there)
  const foot = lanes.left.line[lanes.left.line.length - 1]
  assert.ok(Math.hypot(rings[0].x - foot.x, rings[0].z - foot.z) < 9, 'where the left road meets the wall')
  assert.ok(rings.every((r) => r.z < wall.faceZ), 'before the wall')
  assert.ok(now.squads.every((s) => s.doing === 'moving' && s.place === 'Left wall'), JSON.stringify(now.squads))
  go(m, 4.5)
  assert.ok(m.command({ command: 'regroup' }).ok)
  // (looked at as the game does, five times a second)
  for (let t = 0; t < 40; t += 0.2) {
    go(m, 0.2)
    now = read.read()
  }
  rings = ringsOf(now.goals)
  assert.equal(kinds(rings), 'hold', 'they gathered, and the ring stays while they wait there')
  assert.ok(rings.every((r) => r.there) && now.squads.every((s) => s.place === 'Rally'), JSON.stringify(now))
  assert.ok(m.command({ command: 'follow-hero' }).ok)
  go(m, 0.2)
  now = read.read()
  assert.ok(now.goals.length === 0 && now.squads.every((s) => s.place === 'With you'))
  go(m, 4)
  assert.ok(m.command({ command: 'attack-wall' }).ok)
  go(m, 0.2)
  assert.equal(kinds(ringsOf(read.read().goals)), 'push')
  // to the end, whatever happens
  const watch = new BreachWatch('attack')
  const heard = new Set<string>()
  for (let t = 0; t < 900 && !m.result; t += 0.2) {
    go(m, 0.2)
    if (m.stage === 'outer') {
      watch.wall('gate', m.sectionShare('gate'))
      watch.wall('left', m.sectionShare('weak-left'))
      watch.wall('right', m.sectionShare('weak-right'))
    }
    watch.step(0.2)
    if (watch.now) heard.add(watch.now.title)
    const r = read.read()
    for (const s of r.squads) assert.ok(s.men > 0 && s.men <= s.of && s.place.length <= 12, JSON.stringify(s))
    for (const g of ringsOf(r.goals)) assert.ok([g.x, g.z, g.yaw, g.r].every(Number.isFinite))
    if (m.stage !== 'outer') assert.equal(r.goals.length, 0)
  }
  assert.ok(m.result)
  console.log('attack:', m.result!.winner, '| heard:', [...heard].join(', '))
}

{
  const m = siege('defender')
  const read = new SiegeReader(m)
  go(m, 4)
  let now = read.read()
  assert.ok(now.squads.length > 0)
  assert.ok(ringsOf(now.goals).every((r) => r.kind === 'hold'), 'a base begins by holding')
  assert.ok(now.goals.length > 0 && now.squads.some((s) => s.place === 'Wall') && now.goals.every((g) => g.z > m.ground.field.wall.faceZ), 'on the yard\'s side, those on the wall too')
  const [e, f] = m.lanes.squads.map((q) => q.id)
  assert.equal(m.send(e, 'left', true), null)
  go(m, 0.3)
  now = read.read()
  assert.equal(now.squads.find((s) => s.id === e)?.place, 'Left road')
  assert.ok(ringsOf(now.goals).some((r) => r.kind === 'flank' && r.z < m.ground.field.wall.faceZ), 'out on the road')
  assert.equal(m.send(f, 'center', false), null)
  go(m, 15)
  now = read.read()
  assert.equal(now.squads.find((s) => s.id === f)?.place, 'Center wall')
  m.recall(e)
  m.recall(f)
  assert.equal(m.setStance('sally'), null)
  go(m, 6)
  assert.ok(ringsOf(read.read().goals).some((r) => r.kind === 'push'))
}
{
  const m = siege(null)
  go(m, 1)
  assert.deepEqual(new SiegeReader(m).read(), { squads: [], goals: [] }, 'nobody\'s army: nothing to tell')
}

// ---- the raid on the base ----
{
  const layout = starterBaseLayout('stone', 1)
  const materials = new Map<string, THREE.Material>()
  buildCityPerimeter(perimeterFromLayout(layout, { textureSize: 64, detail: 'lite' })).group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (m) materials.set(m.name, m)
  })
  const cards = new Proxy({}, { get: () => () => undefined }) as unknown as CityDefenseOptions['cards']
  const d = new CityDefense({ faction: 'stone', layout, seed: 1, quality: 'low', shadows: false, colliders: [], materials, kit: createCityThemeKit({ faction: 'stone', seed: 1, textureSize: 64 }), cards })
  const run = (s: number): void => {
    for (let t = 0; t < s; t += 1 / 20) d.update(1 / 20, { player: null, camera: { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } } })
  }
  const gate = d.walls.space.plan.gate
  for (const o of SOLDIER_ORDERS) {
    d.order(o)
    run(0.1)
    const now = readRaid(d)
    const rings = ringsOf(now.goals)
    assert.deepEqual(now.squads.map((s) => s.name), ['Bows', 'Staffs', 'Spears'])
    assert.equal(now.squads.reduce((n, s) => n + s.of, 0), d.walls.garrison.soldiers.length)
    for (const r of rings) assert.equal(r.kind, ringOfOrder(o))
    if (o === 'forward-sally') assert.ok(rings.length === 1 && rings[0].z > gate.maxZ, 'out in the field')
    if (o === 'focus-breachers') assert.ok(rings.length === 2 && rings[0].x * rings[1].x < 0, 'one ring each side')
    if (o === 'lockdown-gate') assert.ok(rings.length === 1 && rings[0].z < gate.minZ, 'behind the doors')
  }
  d.order('lockdown-gate')
  run(12)
  const now = readRaid(d)
  assert.ok(now.goals[0].there && now.squads[2].doing === 'there', JSON.stringify(now))
  assert.equal(now.squads[2].place, 'Gate')
  d.walls.garrison.soldiers.filter((s) => s.role === 'caster').forEach((s) => d.walls.garrison.hurt(s.id, 1e4))
  assert.deepEqual(readRaid(d).squads.map((s) => s.name), ['Bows', 'Spears'], 'a troop that has fallen is not shown')
  d.dispose()
}

// ---- the rings as they are laid ----
{
  const slope = (x: number, z: number): number => x * 0.1 - z * 0.05
  const b = new Beacons(slope)
  const { geometry } = b.mesh
  const at = geometry.getAttribute('position') as THREE.BufferAttribute
  b.update(0.1, false)
  assert.equal(geometry.drawRange.count, 0, 'nothing ordered, nothing drawn')
  const ring = (x: number, o: Partial<Ring> = {}): Ring => ({ ...goal(x, 5), r: 2.6, ...o })
  b.set([ring(0), ring(20, { kind: 'push' })])
  b.update(1, false)
  assert.equal(b.shown, 2)
  for (let i = 0; i < (BEACON.grid + 1) ** 2; i++) assert.ok(Math.abs(at.getY(i) - slope(at.getX(i), at.getZ(i)) - BEACON.lift) < 1e-4, 'on the ground everywhere')
  const was = at.version
  b.set([ring(0.3), ring(20, { kind: 'push', there: true })])
  assert.equal(at.version, was, 'a step aside does not lay it anew')
  b.set([ring(2)])
  assert.ok(at.version > was)
  b.update(1, false)
  assert.equal(b.shown, 1, 'the other one has faded')
  for (let i = 0; i < 40; i++) b.set(Array.from({ length: VIEW.rings }, (_, k) => ring(i * 50 + k * 10)))
  b.update(1, true)
  assert.equal(b.shown, VIEW.rings)
  b.set([])
  b.update(1, true)
  assert.equal(geometry.drawRange.count, 0)
  if (gc && node) {
    b.set([ring(0), ring(20)])
    const w = new BreachWatch('raid')
    const measure = (): number => {
      gc()
      const from = node.memoryUsage().heapUsed
      for (let i = 0; i < 4000; i++) {
        b.update(1 / 60, false)
        w.step(1 / 60)
      }
      return (node.memoryUsage().heapUsed - from) / 4000
    }
    measure()
    const bytes = Math.min(measure(), measure(), measure())
    // (and a look at the battle, five times a second)
    const m = siege('attacker')
    go(m, 1)
    m.command({ command: 'attack-wall' })
    const read = new SiegeReader(m)
    const looks = (): number => {
      gc()
      const from = node.memoryUsage().heapUsed
      for (let i = 0; i < 500; i++) ringsOf(read.read().goals)
      return (node.memoryUsage().heapUsed - from) / 500
    }
    looks()
    const look = Math.min(looks(), looks(), looks())
    console.log(`a frame: ${bytes.toFixed(0)} bytes; a look (5 a second): ${look.toFixed(0)} bytes, ${(look / 12).toFixed(0)} a frame at 60`)
    assert.ok(bytes < 120 && bytes + look / 12 < 1500)
  }
  b.dispose()
}
console.log('siege minimap orders: ok')
