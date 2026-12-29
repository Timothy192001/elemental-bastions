// The siege engines' timber (src/features/siege-engine-timber): that it fills the place of the blocks it stands for, goes, rolls,
// breaks and is let go of with them, and what of the engines' private parts the feature reads.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { FACTION_IDS } from '../src/bases/core/index.ts'
import { surfaceMaterial } from '../src/bases/city-details/modular-buildings/surfaces.ts'
import { RAM_SWING } from '../src/bases/city-expansion/siege-engines-props/rules.ts'
import { over, type Looks } from '../src/features/siege-engine-timber/dress.ts'
import plugin from '../src/features/siege-engine-timber/register.ts'
import { SLINGS, WHEEL, WHEELS, lostWheel } from '../src/features/siege-engine-timber/rules.ts'
import { parts, type Made } from '../src/features/siege-engine-timber/shapes.ts'
import { EngineLooks } from '../src/features/siege-ram-catapult/looks.ts'
import { ShotField, makeEngine, tip, type Engine, type EngineKind } from '../src/features/siege-ram-catapult/rules.ts'

const P = EngineLooks.prototype as unknown as Looks
const kept = { engine: P.engine, update: P.update, dispose: P.dispose }
const none = new ShotField('stone', {} as never)
const engine = (kind: EngineKind, index = 0, set: Partial<Engine> = {}): Engine => Object.assign(makeEngine(index, kind, [{ x: 4, z: -7 }], 0.6), set)
const shapes = (m: Made): THREE.BufferGeometry[] => [m.wood, m.metal, m.cloth].filter((g): g is THREE.BufferGeometry => !!g)
const count = (g: THREE.BufferGeometry): number => (g.index?.count ?? g.getAttribute('position').count) / 3
const named = (l: Looks, name: string): THREE.InstancedMesh => l.group.getObjectByName(name) as THREE.InstancedMesh
const place = (m: THREE.InstancedMesh, i: number): THREE.Matrix4 => {
  const at = new THREE.Matrix4()
  m.getMatrixAt(i, at)
  return at
}

const undo: (() => void)[] = []
const looksOf = (list: Engine[], dressed = true): Looks => {
  if (dressed && P.engine === kept.engine) undo.push(over(P, () => ['flame', 0]).undo)
  const l = new EngineLooks('stone', 'flame', () => 0.3)
  l.update(1 / 60, list, none)
  undo.unshift(() => l.dispose())
  return l as unknown as Looks
}
beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}))
afterEach(() => {
  undo.splice(0).forEach((f) => f())
  expect({ engine: P.engine, update: P.update, dispose: P.dispose }).toEqual(kept)
  vi.restoreAllMocks()
})

describe('the shapes', () => {
  it('are sound for every side, fine and coarse: numbers, surfaces, no corner without a facing', () => {
    for (const f of FACTION_IDS) for (const level of [0, 1]) for (const m of Object.values(parts(f, level)).flat()) for (const g of shapes(m)) {
      for (const k of ['position', 'normal', 'color', 'uv']) expect([...g.getAttribute(k).array].every(Number.isFinite), k).toBe(true)
      const n = g.getAttribute('normal')
      let flat = 0
      for (let i = 0; i < n.count; i++) if (Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) < 0.9) flat++
      expect(flat).toBe(0)
    }
  })

  it('stay within what a phone can draw', () => {
    for (const f of FACTION_IDS) for (const kind of ['ram', 'trebuchet'] as const) {
      const all = (level: number): number => parts(f, level)[kind].flatMap(shapes).reduce((n, g) => n + count(g), 0)
      expect(all(0), `${f} ${kind}`).toBeLessThan(7500)
      expect(all(1), `${f} ${kind}, coarse`).toBeLessThan(all(0) * 0.6)
    }
  })

  it('are as large as the blocks, which is where blows and bodies stop', () => {
    const box = (list: THREE.Object3D[]): THREE.Box3 => list.reduce((b, o) => b.union((o as THREE.Mesh).geometry.boundingBox!), new THREE.Box3())
    const old = looksOf([], false)
    for (const m of [...old.rams, ...old.trebs]) m.geometry.computeBoundingBox()
    const was = [...old.rams, ...old.trebs].map((m) => m.geometry.boundingBox!.clone())
    const l = looksOf([])
    ;[...l.rams, ...l.trebs].forEach((m, i) => {
      const now = box([m, ...l.group.children.filter((c) => c.name === `${m.name}-metal`)])
      // (the wheels are parts of their own now, the frame's pennants stand over it)
      for (const [e, c] of [['min', 'z'], ['max', 'z'], ['min', 'x'], ['max', 'x']] as const) expect(Math.abs(now[e][c] - was[i][e][c]), `${m.name} ${e}.${c}`).toBeLessThan(0.45)
    })
    // the ram's point and the cup are where the rules strike from and throw from
    const [, trunk] = l.rams
    expect(Math.max(trunk.geometry.boundingBox!.max.z, named(l, 'ram-log-metal').geometry.boundingBox!.max.z)).toBeCloseTo(3.7, 1)
  })
})

describe('the engines on the field', () => {
  it('wear the shared surfaces, in as many places as there are engines', () => {
    const l = looksOf([engine('ram'), engine('trebuchet', 1), engine('trebuchet', 2)])
    for (const m of [...l.rams, ...l.trebs]) expect(m.material).toBe(surfaceMaterial('wood'))
    for (const [name, n] of [['ram-carriage-metal', 1], ['ram-carriage-cloth', 1], ['ram-log-metal', 1], ['trebuchet-frame-metal', 2], ['trebuchet-frame-cloth', 2], ['trebuchet-arm-metal', 2], ['trebuchet-weight-metal', 2]] as const) {
      expect(named(l, name).count, name).toBe(n)
      expect(named(l, name).instanceMatrix).toBe(named(l, name.replace(/-(metal|cloth)$/, '')).instanceMatrix)
    }
    expect(named(l, 'ram-wheels-wood').count).toBe(WHEELS.ram.at.length)
    expect(named(l, 'trebuchet-wheels-metal').count).toBe(2 * WHEELS.trebuchet.at.length)
    expect(named(l, 'ram-slings-wood').count).toBe(SLINGS.at.length)
    l.update(1 / 60, [], none)
    for (const m of l.group.children as THREE.InstancedMesh[]) expect(m.count, m.name).toBe(0)
  })

  it('have wheels that turn by just the ground they cover, and stand on it', () => {
    const e = engine('ram')
    const l = looksOf([e])
    const wheels = named(l, 'ram-wheels-wood')
    const up = (i: number): THREE.Vector3 => new THREE.Vector3(0, 1, 0).transformDirection(place(wheels, i))
    expect(up(0).y).toBeCloseTo(1, 5)
    const { r } = WHEELS.ram
    // a quarter of a turn: what was on top now looks the way the engine goes
    e.rolled = (r * Math.PI) / 2
    l.update(1 / 60, [e], none)
    expect(up(0).x).toBeCloseTo(Math.sin(e.yaw), 2)
    expect(up(0).z).toBeCloseTo(Math.cos(e.yaw), 2)
    for (let i = 0; i < wheels.count; i++) expect(place(wheels, i).elements[13] - r).toBeCloseTo(0.3, 2)
    expect(WHEEL.r).toBe(r)
  })

  it('swing the trunk on its ropes: their loops stay round it', () => {
    for (const angle of [RAM_SWING.back, 0, RAM_SWING.contact]) {
      const e = engine('ram')
      e.log.angle = angle
      const l = looksOf([e])
      const trunk = place(l.rams[1], 0)
      SLINGS.at.forEach((z, i) => {
        const loop = new THREE.Vector3(0, 1.4 - SLINGS.y, 0).applyMatrix4(place(named(l, 'ram-slings-wood'), i))
        expect(loop.distanceTo(new THREE.Vector3(0, 1.4, z).applyMatrix4(trunk))).toBeLessThan(0.02)
      })
    }
  })

  it('hold the shot over the cup as the ground is marked', () => {
    const e = engine('trebuchet', 0, { arm: 0 })
    const l = looksOf([e])
    const at = { x: 0, y: 0, z: 0 }
    tip(e, at)
    const g = l.trebs[1].geometry.getAttribute('position')
    const m = place(l.trebs[1], 0)
    const ball = new THREE.Vector3(at.x, at.y + 0.3 + 0.5, at.z)
    let low = Infinity
    for (let i = 0; i < g.count; i++) low = Math.min(low, new THREE.Vector3().fromBufferAttribute(g, i).applyMatrix4(m).distanceTo(ball))
    // (the rim closes round it, and nothing of the cup goes through its middle)
    expect(low).toBeGreaterThan(0.2)
    expect(low).toBeLessThan(0.62)
  })

  it('lose a wheel as they break, and sink away with all their parts', () => {
    const e = engine('trebuchet', 1, { state: 'down', t: 2 })
    const l = looksOf([e])
    const wheels = named(l, 'trebuchet-wheels-wood')
    const axle = (i: number): number => Math.abs(new THREE.Vector3(1, 0, 0).transformDirection(place(wheels, i)).y)
    for (let i = 0; i < wheels.count; i++) i === lostWheel(e) ? expect(axle(i)).toBeGreaterThan(0.8) : expect(axle(i)).toBeLessThan(0.55)
    const before = place(wheels, 0).elements[13]
    e.t = 5.9
    l.update(1 / 60, [e], none)
    expect(before - place(wheels, 0).elements[13]).toBeGreaterThan(2.5)
  })

  it('that are out already are dressed with their next frame', () => {
    const e = engine('ram')
    const l = looksOf([e], false)
    expect(named(l, 'ram-wheels-wood')).toBeUndefined()
    undo.push(over(P, () => ['tide', 1]).undo)
    l.update(1 / 60, [e], none)
    expect(named(l, 'ram-wheels-wood').count).toBe(6)
  })

  it('stay blocks if their timber cannot be made', () => {
    undo.push(over(P, () => { throw new Error('no tier') }).undo)
    const l = looksOf([engine('ram')])
    expect(l.rams[0].material).not.toBe(surfaceMaterial('wood'))
    expect(l.rams[0].count).toBe(1)
    expect(console.warn).toHaveBeenCalledTimes(1)
  })

  it('let go of every shape and never of the shared surfaces, also when switched off in the middle of a fight', () => {
    const o = over(P, () => ['flame', 0])
    const l = new EngineLooks('stone', 'flame', () => 0) as unknown as Looks
    l.update(1 / 60, [engine('ram')], none)
    const gone = new Set<object>()
    const all = l.group.children.map((c) => (c as THREE.Mesh).geometry)
    for (const g of all) g.addEventListener('dispose', () => gone.add(g))
    const shared = vi.fn()
    for (const s of ['wood', 'metal', 'cloth'] as const) surfaceMaterial(s).addEventListener('dispose', shared)
    o.undo()
    l.update(1 / 60, [engine('ram')], none)
    expect(named(l, 'ram-wheels-wood').count).toBe(6)
    l.dispose()
    expect(gone.size).toBe(new Set(all).size)
    expect(shared).not.toHaveBeenCalled()
  })

  it('leave next to nothing behind in a frame', () => {
    const list = [engine('ram'), engine('trebuchet', 1), engine('trebuchet', 2)]
    const l = looksOf(list)
    const step = (n: number): void => {
      for (let i = 0; i < n; i++) {
        for (const e of list) e.rolled += 0.05
        l.update(1 / 60, list, none)
      }
    }
    step(3000)
    let best = Infinity
    for (let k = 0; k < 6; k++) {
      const from = process.memoryUsage().heapUsed
      step(1000)
      const used = (process.memoryUsage().heapUsed - from) / 1000
      if (used >= 0) best = Math.min(best, used)
    }
    // (the engines' own drawing included)
    expect(best).toBeLessThan(1500)
  })
})

it('is a plugin that puts nothing on the page', () => {
  expect(plugin.id).toBe('siege-engine-timber')
  expect(plugin.update).toBeUndefined()
})
