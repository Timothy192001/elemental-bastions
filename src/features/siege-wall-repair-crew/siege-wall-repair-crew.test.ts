// node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-wall-repair-crew/siege-wall-repair-crew.test.ts
// The crew's rules, then the crew on real raids without a picture. The button and its places: lab/check.cjs.
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { buildCityPerimeter, perimeterFromLayout } from '../../bases/city-details/walls-gates-towers/index.ts'
import { createCityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import { WALL_DAMAGE } from '../../bases/city-expansion/wall-damage-repair/index.ts'
import { RampartSpace, planRamparts } from '../../bases/city-expansion/wall-defense/index.ts'
import { FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { CityDefense, type CityDefenseOptions } from '../../bases/integration/city-defense/index.ts'
import { starterBaseLayout } from '../../bases/layout/index.ts'
import type { FeatureContext } from '../types.ts'
import { words } from './button.ts'
import { RepairDetail } from './detail.ts'
import { MARKS } from './marks.ts'
import plugin, { running } from './register.ts'
import { CREW, RampartCrew, type CrewWorld, type Section } from './rules.ts'

const layout = starterBaseLayout('stone', 1)
const plan = planRamparts(layout)
const space = new RampartSpace(plan)
const H = plan.height

/** Six stretches and the gate, as the raid has them; `share` of health each. */
function wall(share: Record<string, number>) {
  const w = (37 - 5) / 3
  const sections: Section[] = [{ id: 'gate', gate: true, minX: -5, maxX: 5, maxHp: 1950, hp: 1950 * (share.gate ?? 1) }]
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
    const id = `${s < 0 ? 'l' : 'r'}${i + 1}`
    const [a, b] = [s * (5 + i * w), s * (5 + (i + 1) * w)]
    sections.push({ id, gate: false, minX: Math.min(a, b), maxX: Math.max(a, b), maxHp: 1300, hp: 1300 * (share[id] ?? 1) })
  }
  const of = (id: string): Section => sections.find((s) => s.id === id)!
  const onWall: { x: number }[] = []
  const world: CrewWorld = {
    sections, onWall,
    workLeft: (id) => Math.max(0, of(id).maxHp * (id === 'gate' ? 0.75 : 0.8) - of(id).hp),
    mend: (id, n) => void (of(id).hp += n),
  }
  return { world, of, onWall }
}

{
  // nothing to do: refused, and it costs nothing; a scratch is nothing
  const crew = new RampartCrew(plan)
  const { world } = wall({ l1: 0.79 })
  assert.equal(crew.workers.length, 4)
  assert.equal(crew.order(world), 0)
  assert.equal(crew.wait, 0)
  assert.ok(crew.pairs.every((p) => p.state === 'ready'))
}

{
  // each pair to a section of its own, the worst first, on foot, never through stone, and back again
  const crew = new RampartCrew(plan)
  const { world, of } = wall({ l1: 0.3, r2: 0.5, r3: 0.6, gate: 0.4 })
  const home = crew.workers.map((m) => [m.x, m.z])
  assert.equal(crew.order(world), null)
  assert.ok((crew.order(world) ?? 0) > CREW.cooldown - 1, 'not twice at once')
  assert.deepEqual(crew.pairs.map((p) => p.job!.id).sort(), ['gate', 'l1'])
  const visited = new Set<string>()
  let strokes = 0
  let fastest = 0
  let rings = 0
  for (let t = 0; t < 60; t += 1 / 60) {
    const was = crew.workers.map((m) => [m.x, m.z])
    crew.update(1 / 60, world)
    strokes += crew.strokes.length
    rings = Math.max(rings, crew.finished.length)
    const jobs = crew.pairs.flatMap((p) => (p.job ? [p.job.id] : []))
    assert.equal(new Set(jobs).size, jobs.length, 'one pair to a section')
    jobs.forEach((j) => visited.add(j))
    crew.workers.forEach((m, i) => {
      fastest = Math.max(fastest, Math.hypot(m.x - was[i][0], m.z - was[i][1]) * 60)
      assert.equal(space.floorAt(m.x, m.z, H), H, `${m.id} stands on the wall at ${m.x}, ${m.z}`)
      assert.ok(!space.solidAt(m.x, H + 1, m.z), `${m.id} is in the stone at ${m.x}, ${m.z}`)
      if (m.task === 'mending') {
        assert.equal(m.speed, 0)
        // at a merlon, not in an archer's place
        assert.ok(plan.embrasures.every((e) => Math.hypot(e.x - m.x, e.z - m.z) > 0.8))
        assert.ok(space.solidAt(m.x, H + 1.22, 42.5), 'there is stone under the hammer')
      }
    })
  }
  assert.ok(fastest <= CREW.run * 1.01, `nobody jumps: ${fastest}`)
  assert.ok(strokes > 40 && rings > 0)
  assert.ok(crew.pairs.every((p) => p.state === 'ready' && !p.job))
  crew.workers.forEach((m, i) => assert.ok(Math.hypot(m.x - home[i][0], m.z - home[i][1]) < 1e-6, 'home'))
  assert.equal(visited.size, 4, [...visited].join())
  assert.ok(Math.abs(of('gate').hp - 1950 * (0.4 + CREW.gate.gives)) < 0.01, 'the gate gets its share once')
  assert.ok(Math.abs(of('l1').hp - 1300 * (0.3 + CREW.wall.gives)) < 0.01)
  assert.ok(of('r2').hp <= 1300 * 0.8 + 0.01, 'and no wall more than it can hold')
  assert.equal(crew.wait, 0)
  assert.equal(crew.order(world), null, 'and again')
}

{
  // the same work whatever the frame rate; a raider on the wall beside them stops it; a recall sends them home
  const done = [1 / 60, 1 / 20, 0.5].map((dt) => {
    const crew = new RampartCrew(plan)
    const { world, of } = wall({ l2: 0.2 })
    crew.order(world)
    for (let t = 0; t < 30 - 1e-6; t += dt) crew.update(dt, world)
    return of('l2').hp
  })
  assert.ok(Math.max(...done) - Math.min(...done) < 1, done.join())
  const crew = new RampartCrew(plan)
  const { world, of, onWall } = wall({ l2: 0.2 })
  onWall.push({ x: -20 })
  crew.order(world)
  crew.update(15, world)
  assert.equal(of('l2').hp, 1300 * 0.2)
  assert.ok(crew.busy)
  onWall.length = 0
  crew.update(1, world)
  assert.ok(of('l2').hp > 1300 * 0.2)
  crew.recall()
  assert.ok(!crew.busy)
  crew.update(15, world)
  assert.ok(crew.pairs.every((p) => p.state === 'ready'))
}

{
  // what the button says
  const v = { hurt: 0, worst: 0, wait: 0, busy: false, progress: 0 }
  assert.deepEqual([words(v).state, words(v).off], ['OK', true])
  assert.deepEqual([words({ ...v, hurt: 2, worst: 0.6 }).state, words({ ...v, hurt: 2, worst: 0.6 }).pips], ['', 3])
  assert.equal(words({ ...v, hurt: 1, wait: 11.2 }).state, '12 s')
  assert.equal(words({ ...v, busy: true, wait: 20, progress: 0.456 }).state, '46%')
}

// ---- on the raid itself ----

const quiet = new Proxy({}, { get: () => () => undefined }) as unknown as CityDefenseOptions['cards']
const frame = { player: null, camera: { from: { x: 0, y: 5, z: 20 }, dir: { x: 0, y: 0, z: 1 } } }

function city(faction: FactionId, more: Partial<CityDefenseOptions> = {}): CityDefense {
  const base = starterBaseLayout(faction, 1)
  const walls = buildCityPerimeter(perimeterFromLayout(base, { textureSize: 64, detail: 'lite' }))
  const materials = new Map<string, THREE.Material>()
  walls.group.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (m) materials.set(m.name, m)
  })
  return new CityDefense({ faction, layout: base, seed: 1, quality: 'low', shadows: false, colliders: [], materials, kit: createCityThemeKit({ faction, seed: 1, textureSize: 64 }), cards: quiet, ...more })
}

{
  const d = city('tide')
  new THREE.Scene().add(d.group)
  const before = d.group.children.length
  const part = d.city.walls.parts.find((p) => p.id === 'front-right-2')!
  part.hp = part.maxHp * 0.3
  const r = new RepairDetail(d)
  assert.equal(d.group.children.length, before + 1)
  assert.equal(r.view().hurt, 1)
  assert.equal(r.order(), null)
  let sparks = 0
  let rings = 0
  for (let t = 0; t < 14; t += 1 / 30) {
    d.update(1 / 30, frame)
    r.update()
    const i = r.info()
    sparks = Math.max(sparks, i.sparks)
    rings = Math.max(rings, i.rings)
  }
  assert.ok(sparks > 0 && sparks <= MARKS.sparks.low && rings === 1, `${sparks} sparks, ${rings} rings`)
  assert.ok(Math.abs(part.hp / part.maxHp - 0.65) < 0.02, `${part.hp / part.maxHp}`)
  // the raid stands still: so do they
  const at = JSON.stringify(r.info().at)
  r.update()
  assert.equal(JSON.stringify(r.info().at), at)
  // the gate falls: they leave their work
  d.city.hitWall('war-gate', 1e6)
  for (let t = 0; t < 1; t += 1 / 30) {
    d.update(1 / 30, frame)
    r.update()
  }
  assert.equal(r.order(), 0)
  assert.equal(r.view().busy, false)
  r.dispose()
  assert.equal(d.group.children.length, before)
  d.dispose()
}

{
  // the plugin: one crew a raid, a new one for the next, none outside the city
  let raid: CityDefense | null = null
  let mode = 'city'
  const ctx = { get mode() { return mode }, hook: () => raid } as unknown as FeatureContext
  const on = globalThis as unknown as { window?: unknown }
  on.window = { addEventListener: () => undefined, removeEventListener: () => undefined }
  const off = plugin.mount!(ctx) as () => void
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 50; i++) {
      plugin.update!(ctx, 1 / 60)
      await new Promise((r) => setTimeout(r, 2))
    }
  }
  plugin.update!(ctx, 1 / 60)
  assert.equal(running(), null)
  raid = city('flame')
  new THREE.Scene().add(raid.group)
  await settle()
  const first = running()
  assert.ok(first && first.raid === raid)
  raid = city('gale')
  new THREE.Scene().add(raid.group)
  await settle()
  assert.ok(running() && running() !== first)
  mode = 'menu'
  plugin.onModeChange!(ctx, mode)
  assert.equal(running(), null)
  off()
  delete on.window
}

// ---- whole raids: a help, not a shield. Nobody else is given an order, and the crew is sent whenever it can be ----

/** Seconds until the gate fell, or Infinity. */
function alone(faction: FactionId, crew: boolean): { wave: number; time: number; lowest: number } {
  const d = city(faction)
  const r = crew ? new RepairDetail(d) : null
  let t = 0
  let lowest = 1
  for (; t < 900 && !d.raid.over; t += 1 / 20) {
    r?.order()
    d.update(1 / 20, frame)
    r?.update()
    for (const p of d.city.walls.parts) {
      const share = p.hp / p.maxHp
      if (p.id.startsWith('front-')) lowest = Math.min(lowest, share)
      if (crew && share < 1) assert.ok(share <= 1 && Number.isFinite(share))
    }
  }
  const out = { wave: d.raid.phase === 'lost' ? d.raid.wave : 99, time: t, lowest }
  r?.dispose()
  d.dispose()
  return out
}

for (const faction of FACTION_IDS) {
  const without = alone(faction, false)
  const w = alone(faction, true)
  console.log(`${faction}: gate lost in wave ${without.wave} at ${without.time.toFixed(0)} s, with the crew in wave ${w.wave} at ${w.time.toFixed(0)} s`)
  assert.ok(w.time > without.time, `${faction}: the crew buys time`)
  assert.ok(w.wave <= 5, `${faction}: but does not hold a city by itself`)
}
assert.ok(CREW.gate.gives < WALL_DAMAGE.mendTo.gate)

console.log('siege wall repair crew: rules, raid and plugin ok')
