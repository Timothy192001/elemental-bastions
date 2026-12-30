// Awakened fighters stay in sight (src/features/awakened-in-sight), on the game's own AwakenRunner: its glowing bell is never drawn,
// each element has its own shapes, they follow the body and are gone with it, and the game's rules are as they were.
import * as T from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { createAwakenedInSight } from '../src/features/awakened-in-sight/register.ts'
import { BODIES, LOOK, STONE, dice, hangs, stones } from '../src/features/awakened-in-sight/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { AwakenRunner, type AwakeView } from '../src/game/awaken-run.ts'
import type { ElementId } from '../src/game/elements.ts'
import { heightAt } from '../src/game/terrain.ts'

const dt = 1 / 60
const own = { update: AwakenRunner.prototype.update, clear: AwakenRunner.prototype.clear, particle: (AwakenRunner.prototype as unknown as { particle: unknown }).particle }
let off: (() => void) | undefined
afterEach(() => {
  off?.()
  off = undefined
  expect(AwakenRunner.prototype.update).toBe(own.update)
  expect(AwakenRunner.prototype.clear).toBe(own.clear)
  expect((AwakenRunner.prototype as unknown as { particle: unknown }).particle).toBe(own.particle)
})

const nothing = (): unknown => new Proxy(() => undefined, { get: (_, k) => (k === 'count' ? () => 0 : nothing()) })

function rig(on = true) {
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera()
  camera.position.set(0, 2, -6)
  if (on) off = createAwakenedInSight().mount!({ scene, camera } as unknown as FeatureContext) as () => void
  const flames: number[][] = []
  const fx = new Proxy({}, { get: (_, k) => (k === 'flame' ? (...a: number[]) => void flames.push(a) : () => undefined) })
  const host = { units: () => [], foe: () => true, hit() {}, far: () => false, shake() {}, pressGrass() {}, spike() {} }
  const run = new AwakenRunner(scene, host as never, { fx, smoke: nothing(), water: nothing(), earth: nothing(), fire: nothing(), air: nothing(), audio: nothing() } as never)
  const slots = (run as unknown as { slots: { id: number; shell: T.Mesh; glyph: T.Mesh; shellU: { uLevel: { value: number } } }[] }).slots
  const body = (id: number, x = 0, z = 0) => ({ id, x, z, yaw: 0, faction: 'fire', alive: true, radius: 0.4, mv: { y: 0 } })
  const view = (c: ReturnType<typeof body>, el: ElementId): AwakeView => ({ c: c as never, el, left: 9, dashing: false })
  /** the meshes in the order they are flushed: ground, rock, flame, wind, water */
  const mine = (): T.Mesh[] => scene.children.filter((o) => o.name === 'awakened-in-sight') as T.Mesh[]
  const drawn = (m: T.Mesh): number => (m.geometry as T.InstancedBufferGeometry).instanceCount
  const by = (name: string): T.Mesh => mine().find((m) => (m.material as T.Material).name === name)!
  const water = (): T.Mesh => mine().find((m) => m.geometry.hasAttribute('iP0'))!
  const row = (m: T.Mesh, a: string, i = 0): number[] => [...(m.geometry.getAttribute(a).array as Float32Array).slice(i * 4, i * 4 + 4)]
  return { scene, run, slots, body, view, mine, drawn, by, water, row, flames }
}

describe('an awakened body', () => {
  it('is in no glowing bell, and has its own element round it', () => {
    const want: Record<ElementId, [string, number]> = { earth: ['awakened-rock', LOOK.rock.pieces], air: ['awakened-wind', LOOK.wind.streaks], fire: ['awakened-flame', 1], water: ['', LOOK.water.strands] }
    for (const el of Object.keys(want) as ElementId[]) {
      const r = rig()
      const list = [r.view(r.body(1), el)]
      for (let i = 0; i < 60; i++) {
        r.run.update(dt, list)
        for (const s of r.slots) expect(s.shell.visible || s.glyph.visible).toBe(false)
      }
      const [name, n] = want[el]
      const shape = name ? r.by(name) : r.water()
      expect(r.drawn(shape)).toBe(n)
      // the mark on the ground, and nothing of another element
      expect(r.drawn(r.by('awakened-ground'))).toBe(1)
      expect(r.mine().filter((m) => r.drawn(m) > 0)).toHaveLength(2)
      off!()
      off = undefined
    }
  })

  it('without the feature stands in the bell', () => {
    const r = rig(false)
    r.run.update(dt, [r.view(r.body(1), 'earth')])
    expect(r.slots[0].shell.visible && r.slots[0].glyph.visible).toBe(true)
  })

  it('takes it along, and leaves nothing behind', () => {
    const r = rig()
    const c = r.body(1)
    const list = [r.view(c, 'earth')]
    for (let i = 0; i < 60; i++) {
      c.z += 6 * dt
      r.run.update(dt, list)
    }
    const g = r.row(r.by('awakened-ground'), 'iA')
    expect(g[0]).toBeCloseTo(c.x, 4)
    expect(g[2]).toBeCloseTo(c.z, 4)
    expect(g[1] - heightAt(c.x, c.z)).toBeCloseTo(0.05, 2)
    const at = Array.from({ length: LOOK.rock.pieces }, (_, i) => r.row(r.by('awakened-rock'), 'iA', i))
    for (const s of at) expect(Math.hypot(s[0] - c.x, s[2] - c.z)).toBeLessThan(LOOK.rock.far + LOOK.lean.most * 1.1 + 0.05)
    // (running toward +z, they hang back)
    expect(at.reduce((a, s) => a + s[2] - c.z, 0) / at.length).toBeLessThan(-0.03)
    // put elsewhere at once: no body runs that fast, so nothing is flung after it
    c.x += 40
    r.run.update(dt, list)
    expect(Math.abs(r.row(r.by('awakened-rock'), 'iA')[0] - c.x)).toBeLessThan(1.7)
    r.run.update(dt, [])
    expect(r.mine().every((m) => r.drawn(m) === 0)).toBe(true)
    r.run.update(dt, list)
    r.run.clear()
    expect(r.mine().every((m) => r.drawn(m) === 0)).toBe(true)
  })

  it('may be one of many: no more are drawn than the game draws itself', () => {
    const r = rig()
    expect(r.slots).toHaveLength(BODIES)
    r.run.update(dt, Array.from({ length: 7 }, (_, i) => r.view(r.body(i + 1, i * 3), 'earth')))
    expect(r.drawn(r.by('awakened-ground'))).toBe(BODIES)
    expect(r.drawn(r.by('awakened-rock'))).toBe(BODIES * LOOK.rock.pieces)
    for (const m of r.mine()) for (const a of Object.values(m.geometry.attributes)) for (const v of a.array) expect(Number.isFinite(v)).toBe(true)
  })

  it('of Flame burns behind its back, seen from the camera', () => {
    const r = rig()
    for (let i = 0; i < 240; i++) r.run.update(dt, [r.view(r.body(1), 'fire')])
    expect(r.flames.length).toBeGreaterThan(20)
    // the camera is at z = -6
    for (const [, , z] of r.flames) expect(z).toBeGreaterThan(0)
    expect((r.by('awakened-flame').material as T.Material).side).toBe(T.BackSide)
  })

  it('has its shapes in the scene from the start, so that no shader waits for the fight; they go with the feature', () => {
    const r = rig()
    expect(r.mine()).toHaveLength(5)
    const check = (): void => { for (const m of r.mine()) expect(m.visible && r.drawn(m) === 0 && !m.frustumCulled).toBe(true) }
    check()
    r.run.update(dt, [])
    check()
    off!()
    off = undefined
    expect(r.mine()).toHaveLength(0)
  })

  it('makes little garbage of its own', () => {
    const measure = (on: boolean): number => {
      const r = rig(on)
      const lists = (['earth', 'water', 'fire', 'air'] as ElementId[]).map((el, i) => r.view(r.body(i + 1, i * 3), el))
      for (let i = 0; i < 3000; i++) r.run.update(dt, lists)
      let best = Infinity
      for (let k = 0; k < 10; k++) {
        const from = process.memoryUsage().heapUsed
        for (let i = 0; i < 200; i++) r.run.update(dt, lists)
        const bytes = (process.memoryUsage().heapUsed - from) / 200
        if (bytes >= 0) best = Math.min(best, bytes)
      }
      off?.()
      off = undefined
      return best
    }
    const [without, withIt] = [measure(false), measure(true)]
    console.info(`awakened-in-sight: ${Math.round(withIt)} bytes a tick with four awakened, ${Math.round(without)} without the feature`)
    expect(withIt - without).toBeLessThan(1000)
  })
})

describe('the numbers', () => {
  it('keep heavy stones low and the face clear', () => {
    for (let i = 0; i < LOOK.rock.pieces; i++) {
      const [, , h, size] = stones.slice(i * STONE)
      expect(size).toBeGreaterThan(0.03)
      if (h > 1.3) expect(size).toBeLessThan(0.11)
    }
  })
  it('let what is higher hang further back, never further than a stride', () => {
    expect(hangs(0, 1)).toBeCloseTo(0)
    expect(hangs(5, 1)).toBeLessThan(hangs(5, 0.4))
    expect(hangs(50, 1)).toBeCloseTo(-LOOK.lean.most)
    expect(hangs(-50, 1)).toBeCloseTo(LOOK.lean.most)
  })
  it('come from a dice of their own', () => {
    const [a, b] = [dice(7), dice(7)]
    for (let i = 0; i < 50; i++) {
      const v = a()
      expect(v).toBe(b())
      expect(v >= 0 && v < 1).toBe(true)
    }
  })
})
