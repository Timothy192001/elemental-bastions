// The base's people and the gate road's traps keep off each other: nothing of theirs is put down twice on one spot, nobody
// walks through anybody, and what stands still costs no upload and no rubbish in a frame. The folders' own plain node
// tests run here too, for no script names them (docs/LESSONS_LEARNED.md: such a test fails unseen).
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { FACTION_IDS, type FactionId } from '../src/bases/core/index.ts'
import { propColliders } from '../src/bases/city-details/street-props/index.ts'
import { CityWorld } from '../src/bases/integration/city-details/city.ts'
import { buildShapes } from '../src/bases/walker/index.ts'
import { CourtyardLife, reserve } from '../src/features/base-courtyard-life/life.ts'
import { Courtyard } from '../src/features/base-courtyard-npcs/city.ts'
import { castOf, corners, pose, room, schedule, type Corners } from '../src/features/base-courtyard-npcs/rules.ts'
import { LaneLooks } from '../src/features/buildable-defense-traps/looks.ts'
import { GROUND as LANE, LaneTraps, SOCKETS, nearestFree } from '../src/features/buildable-defense-traps/rules.ts'
import { store, store4 } from '../src/features/buildable-defense-traps/uploads.ts'
import { Town } from '../src/features/city-npc-crowds/town.ts'
import { TRAP_SPOTS } from '../src/features/combat-siege/adapters/traps.ts'
import { GateLooks } from '../src/features/gate-defense-traps/looks.ts'
import { GROUND as GATE, GateTraps, KINDS, SITES } from '../src/features/gate-defense-traps/rules.ts'
import opener from '../src/features/open-starter-courtyard/register.ts'
import { TrapLooks } from '../src/features/siege-tower-traps/looks.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { PADS, TRAPS as PAD_TRAPS, TRAP_KINDS, TrapField } from '../src/features/siege-tower-traps/rules.ts'

interface Ring { kind: 'citizen'; x: number; z: number; radius: number }
/** What the audit reads inside a courtyard; `rings` holds a circle for each resident whose model has come (none in node). */
interface Inside { layout: Corners; count: number; rings: Ring[]; root: THREE.Group }
const MINE = 'courtyard-watch-'
const DT = 1 / 20

/** `bare`: the outpost as the city makes it. `open`: as it is played, with `open-starter-courtyard`. `visit`: somebody's city. */
type Yard = 'bare' | 'open' | 'visit'
async function cityOf(faction: FactionId, kind: Yard, quality: 'low' | 'high' = 'high') {
  const visiting = kind === 'visit'
  const off = kind === 'open' ? opener.mount?.({ mode: 'city', hook: () => null } as unknown as FeatureContext) : null
  const world = new CityWorld({ faction, seed: 1, quality, time: 'goldenHour' })
  await world.build(async () => {})
  if (kind === 'open') expect(opener.yard?.world, 'the open yard is there').toBe(world)
  const usual = world.people
  const before = world.plan.waypoints.length
  const yard = new Courtyard(world, () => {}, visiting)
  if (visiting) world.switchView('city', { x: 0, z: 15 })
  return { world, yard, inside: yard as unknown as Inside, usual, before, close: () => {
    world.dispose()
    off?.()
  } }
}

describe('courtyard people', () => {
  it.each(FACTION_IDS)('%s: goods, visitor and sentry stand in nothing', async (faction) => {
    for (const kind of ['bare', 'open', 'visit'] as const) {
      const { world, yard, inside, usual, before, close } = await cityOf(faction, kind, 'low')
      const { layout, count } = inside
      expect(count, 'a phone is spared the twin recruit').toBe(3)
      const all = buildShapes(world.colliders())

      // the plan's market goods that are put back: each on ground of its own
      const district = world['districts'].outpost
      const had = district.props['items']
      const placed = world.plan.props.filter((p) => !had.some((q) => q.x === p.x && q.z === p.z) &&
        buildShapes(propColliders([p])).some((s) => all.some((o) => o.minX === s.minX && o.maxX === s.maxX && o.minZ === s.minZ && o.maxZ === s.maxZ)))
      if (kind === 'bare') expect(placed.length, 'some have room').toBeGreaterThan(0)
      if (kind === 'bare') for (const p of placed) {
        const own = buildShapes(propColliders([p]))[0]
        const on = all.filter((o) => o.minX < own.maxX && own.minX < o.maxX && o.minZ < own.maxZ && own.minZ < o.maxZ)
        expect(on.length, `${p.kind} at ${p.x}, ${p.z}: alone there`).toBe(1)
      }

      const p = pose()
      const q = pose()
      for (let t = 0; t < 20; t += DT) {
        schedule(layout, 0, t, p)
        expect(room(all, p.x, p.z, 0.32), `visitor at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBe(true)
        expect(Math.abs(p.x)).toBeGreaterThan(14)
        schedule(layout, 1, t, q)
        expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(1.5)
      }
      expect(room(all, q.x, q.z, 0.32), 'sentry').toBe(true)

      // their ground is told to whoever looks for a free place, and given back
      const kept = world.plan.waypoints.filter((w) => w.id.startsWith(MINE))
      for (let i = 0; i < count; i++) {
        schedule(layout, i, 0, p)
        expect(kept.some((w) => Math.hypot(w.x - p.x, w.z - p.z) < 0.01)).toBe(true)
      }
      const ring: Ring = { kind: 'citizen', x: 3, z: 4, radius: 0.36 }
      const others = world.people().length
      inside.rings.push(ring)
      expect(world.people()).toContain(ring)
      expect(world.people()).toHaveLength(others + 1)
      expect(world.people(), 'the same list each time').toBe(world.people())
      yard.dispose()
      expect(world.people).toBe(usual)
      expect(world.plan.waypoints).toHaveLength(before)
      close()
    }
  }, 60_000)

  it('the twin recruit is cast on computers only', () => {
    expect([castOf('low'), castOf('medium'), castOf('high')]).toEqual([3, 4, 4])
  })

  it('the usual places are where they were', () => {
    const c = corners(new CityWorld({ faction: 'stone', seed: 1, quality: 'low', time: 'goldenHour' }).plan.layout)
    const p = pose()
    schedule(c, 1, 0, p)
    expect([p.x * c.m, p.z - c.marketZ]).toEqual([26.3, 7])
  })

  it.each([['flame', 'open'], ['tide', 'open'], ['stone', 'visit']] as const)('%s, %s: a minute, and nobody walks through anybody', async (faction, kind) => {
    const visiting = kind === 'visit'
    const { world, yard, inside, close } = await cityOf(faction, kind)
    const shapes = buildShapes(world.colliders())
    if (!visiting) reserve(world)
    const life = visiting ? null : new CourtyardLife(world, 'high', shapes)
    const ours = Array.from({ length: inside.count }, (): Ring => ({ kind: 'citizen', x: 0, z: 0, radius: 0.36 }))
    inside.rings.push(...ours)
    const town = new Town(world, 'high')
    const active = world['active'] as unknown as Record<'citizens' | 'life', { update: (dt: number, player: unknown, eye?: unknown) => void } | null>
    const p = pose()
    const camera = new THREE.PerspectiveCamera()
    camera.position.set(0, 5, 50)
    const far = { x: 0, z: 40 }
    let steps = 0
    let met = 0
    let crowd = Infinity
    let residents = Infinity
    for (let t = 0; t < 60; t += DT) {
      ours.forEach((r, i) => {
        schedule(inside.layout, i, t, p)
        r.x = p.x
        r.z = p.z
      })
      active.citizens?.update(DT, null)
      active.life?.update(DT, { x: 0, y: 0, z: 0 }, { x: 0, y: 5, z: 0 })
      life?.update(DT, far, shapes)
      town.update(DT, far, camera, shapes)
      if (t < 3) continue
      for (const o of world.people()) {
        if (o.kind !== 'citizen') continue
        const own = ours.includes(o as Ring)
        for (const b of town.bodies.bodies) {
          const d = Math.hypot(b.x - o.x, b.z - o.z)
          steps++
          if (d < 0.55) met++
          if (own) crowd = Math.min(crowd, d)
        }
        if (!own) for (const r of ours) residents = Math.min(residents, Math.hypot(r.x - o.x, r.z - o.z))
      }
    }
    expect(crowd, 'the crowd keeps off the residents (0.02 m before)').toBeGreaterThan(0.6)
    expect(residents, 'and the residents off the townsfolk (0.09 m before)').toBeGreaterThan(0.7)
    expect(met / steps, 'and hardly anybody brushes past anybody').toBeLessThan(1e-4)
    town.dispose()
    life?.dispose()
    yard.dispose()
    close()
  }, 60_000)
})

describe('traps on the gate road', () => {
  it('no two features lay a trap on the same ground', () => {
    const ground = [
      ...SOCKETS.map((s) => ({ of: 'buildable', x: s.x, z: s.z, hx: LANE.hx, hz: LANE.hz })),
      ...SITES.map((s) => ({ of: 'gate', x: s.x, z: s.z, hx: GATE.hx, hz: GATE.hz })),
      ...PADS.map((s) => ({ of: 'pads', x: s.x, z: s.z, hx: Math.max(...TRAP_KINDS.map((k) => PAD_TRAPS[k].hx)), hz: Math.max(...TRAP_KINDS.map((k) => PAD_TRAPS[k].hz)) })),
    ]
    ground.forEach((a, i) => {
      for (const b of ground.slice(i + 1)) expect(Math.abs(a.x - b.x) >= a.hx + b.hx || Math.abs(a.z - b.z) >= a.hz + b.hz, `${a.of} ${a.x},${a.z} and ${b.of} ${b.x},${b.z}`).toBe(true)
      for (const t of TRAP_SPOTS) expect(Math.abs(a.x - t.x) >= a.hx || Math.abs(a.z - t.z) >= a.hz, `${a.of} ${a.x},${a.z} and the raid's own ${t.kind}`).toBe(true)
    })
  })

  it('the nearest free place is the nearest', () => {
    const { traps } = new LaneTraps('stone', { hurt() {} })
    const free = traps.filter((t) => t.phase === 'empty')
    for (const [x, z] of [[0, 80], [-9, 95], [9, 91], [2, 60]]) {
      const by = [...free].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0]
      expect(nearestFree(traps, x, z)).toBe(by)
    }
  })

  it('instance data is marked for the card only when it is news', () => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(32), 16)
    const m = new THREE.Matrix4().makeTranslation(0.1, 0.2, 0.3)
    expect(store(a, 1, m.elements)).toBe(true)
    expect(a.version).toBe(1)
    expect(store(a, 1, m.elements), 'a 64-bit 0.1 is the 32-bit one that is there').toBe(false)
    expect(a.version).toBe(1)
    expect(a.array[12], 'its neighbour is let be').toBe(0)
    const b = new THREE.InstancedBufferAttribute(new Float32Array(4), 2)
    expect(store4(b, 0, 0.7, 1)).toBe(true)
    expect(store4(b, 0, 0.7, 1)).toBe(false)
    expect(Array.from(b.array)).toEqual([Math.fround(0.7), 1, 0, 0])
  })

  /** All of a group's instance data, as one count of uploads. */
  const uploads = (root: THREE.Object3D): number => {
    let n = 0
    root.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return
      n += o.instanceMatrix.version
      for (const a of Object.values(o.geometry.attributes)) n += (a as THREE.BufferAttribute).version ?? 0
    })
    return n
  }

  /** The three of them armed on one road; `foe` steps on everything there is. */
  function road(faction: FactionId) {
    const root = new THREE.Group()
    const lanes = new LaneTraps(faction, { hurt() {} })
    const laneLooks = new LaneLooks(root, faction, lanes, null, false)
    const gate = new GateTraps({ hurt() {} })
    const gateLooks = new GateLooks(root, null, false)
    for (const k of KINDS) gate.lay(k, [])
    const field = new TrapField({ hurt() {} })
    const layout = Object.fromEntries(PADS.map((p, i) => [p.id, TRAP_KINDS[i % 3]]))
    field.lay(layout)
    field.setLive(true)
    // (three.js asks the page for a picture for the rock's textures)
    const g = globalThis as { document?: unknown }
    g.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }) }
    const padLooks = new TrapLooks(root, null, false)
    delete g.document
    const none: never[] = []
    const builder = { x: 0, y: 5, z: 70 }
    const step = (foes: Parameters<LaneTraps['update']>[1] = none): void => {
      lanes.update(1 / 60, foes, builder)
      laneLooks.update(1 / 60, true, builder)
      gate.update(1 / 60, foes)
      gateLooks.update(gate, 1 / 60)
      field.update(1 / 60, foes)
      padLooks.update(field.traps, 1 / 60)
    }
    return { root, step, lanes, gate, field, dispose: () => [laneLooks, gateLooks, padLooks].forEach((l) => l.dispose()) }
  }

  it('armed and waiting, they upload nothing; gone off, they do', () => {
    // (Gale's own turn all the time, and are left out here)
    for (const faction of ['flame', 'tide', 'stone'] as const) {
      const r = road(faction)
      for (let i = 0; i < 120; i++) r.step()
      const rest = uploads(r.root)
      for (let i = 0; i < 600; i++) r.step()
      expect(uploads(r.root) - rest, `${faction}: ten seconds at rest`).toBe(0)
      const foes = [...r.lanes.traps, ...r.gate.traps, ...r.field.traps].map((t, id) => ({ id, x: t.x, y: 0, z: t.z, r: 0.4, hp: 9e9 }))
      for (let i = 0; i < 30; i++) r.step(foes)
      expect(uploads(r.root) - rest, `${faction}: as they go off`).toBeGreaterThan(20)
      r.dispose()
    }
  })

  it('next to no rubbish in a frame', () => {
    const r = road('tide')
    for (let i = 0; i < 6000; i++) r.step()
    const tries: number[] = []
    for (let k = 0; k < 9; k++) {
      const was = process.memoryUsage().heapUsed
      for (let i = 0; i < 2000; i++) r.step()
      tries.push((process.memoryUsage().heapUsed - was) / 2000)
    }
    // (the middle of nine: a collection in between makes one of them negative)
    expect(tries.sort((a, b) => a - b)[4], 'bytes a frame, all three features').toBeLessThan(1500)
    r.dispose()
  })
})

describe('the folders\' own tests', () => {
  it.concurrent.each([
    'base-courtyard-life', 'faction-ambient-life', 'city-npc-crowds', 'buildable-defense-traps', 'gate-defense-traps', 'siege-tower-traps',
  ])('%s', async (name) => {
    // (fails with the test's own words when it ends badly)
    const { stdout } = await promisify(execFile)(process.execPath, [
      '--experimental-transform-types', '--disable-warning=ExperimentalWarning', `src/features/${name}/${name}.test.ts`,
    ])
    expect(stdout.replaceAll(' ', '-')).toContain(name)
  }, 120_000)

  it.concurrent('base-courtyard-npcs', async () => {
    const { stdout } = await promisify(execFile)(process.execPath, [
      'node_modules/vitest/vitest.mjs', 'run', '--config', 'src/features/base-courtyard-npcs/vitest.config.mjs',
    ])
    expect(stdout).toMatch(/6 passed/)
  }, 120_000)
})
