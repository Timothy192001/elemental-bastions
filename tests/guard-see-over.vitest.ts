import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGuardSeeOver } from '../src/features/guard-see-over/register.ts'
import { SEE, seeOver } from '../src/features/guard-see-over/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { setConstructLook } from '../src/game/construct-look.ts'
import type { ElementId } from '../src/game/elements.ts'
import { FxBus } from '../src/game/fx.ts'
import { GUARD_LOOK } from '../src/game/guard-look.ts'
import { GuardWalls, type GuardView } from '../src/game/guard-wall.ts'
import type { KitFx } from '../src/game/kit-run.ts'

const { height, reach, slabs } = GUARD_LOOK
const cleanup: (() => void)[] = []
// (the rock's pictures: there is no page to load them)
beforeEach(() => void vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture()))
afterEach(() => {
  while (cleanup.length) cleanup.pop()!()
  setConstructLook(false)
  vi.restoreAllMocks()
})
/** Everything a wall throws about, kept quiet. */
const quiet = (): unknown => new Proxy(() => undefined, { get: (_t, k) => (k === 'count' ? (n: number) => n : quiet()), apply: () => undefined })

const view = (id: number, el: ElementId, x = 0, z = 0, yaw = 0): GuardView => ({ id, el, x, z, g: 0, y: 0, yaw, up: true })
function rig(on = true) {
  const camera = new THREE.PerspectiveCamera()
  camera.position.set(-1.87, 2.6, -5.2)
  const me = { x: 0, y: 0, z: 0, yaw: 0, hp: 100, maxHp: 100 }
  const ctx = { camera, player: () => me } as unknown as FeatureContext
  const plugin = createGuardSeeOver()
  const off = on ? (plugin.mount!(ctx) as () => void) : () => undefined
  cleanup.push(off)
  const walls = new GuardWalls(new THREE.Scene(), quiet() as KitFx)
  const inside = walls as unknown as { slots: { id: number; mesh: THREE.Mesh; u: { uLevel: { value: number } } }[]; rocks: THREE.InstancedMesh }
  const run = (list: GuardView[], n = 20): void => { for (let i = 0; i < n; i++) walls.update(1 / 60, list) }
  /** the top of each slab over the ground */
  const tops = (): number[] => {
    inside.rocks.geometry.computeBoundingBox()
    const peak = inside.rocks.geometry.boundingBox!.max.y
    const m = inside.rocks.instanceMatrix.array
    return Array.from({ length: inside.rocks.count }, (_, i) => m[i * 16 + 13] + Math.hypot(m[i * 16 + 4], m[i * 16 + 5], m[i * 16 + 6]) * peak)
  }
  const level = (id: number): number => inside.slots.find((s) => s.id === id)!.u.uLevel.value
  const mesh = (id: number): THREE.Mesh => inside.slots.find((s) => s.id === id)!.mesh
  return { camera, me, off, run, tops, level, mesh }
}

describe('how high the wall may stand', () => {
  const over = (side: number, ahead: number, up: number): number => seeOver(height, side, ahead, up, reach, 0, SEE.curtain)
  it('leaves an opponent in sight from the hips up, with both cameras of a phone', () => {
    for (const [s, a, u] of [[-1.87, -5.2, 2.6], [-1.33, -5.5, 3.2]]) {
      const top = over(s, a, u)
      expect(top).toBeLessThan(1.4)
      expect(top).toBeGreaterThan(1)
      // the look over its top, carried on to where they stand
      const far = Math.hypot(s, SEE.foe - a)
      const near = Math.hypot(s, a) + reach - 0.12
      expect(u + ((top - u) * far) / near).toBeLessThan(SEE.from + 0.1)
    }
  })
  it('is the full wall from the front and from the side', () => {
    expect(over(0, 5, 2.6)).toBe(height)
    expect(over(5, 0.9, 2.6)).toBe(height)
  })
  it('never goes for good, however low the camera', () => {
    expect(over(0, -3, -0.6)).toBe(SEE.least)
  })
  it('changes without a jump as the camera goes round', () => {
    let last = over(0, -5.5, 2.6)
    for (let a = 0; a <= Math.PI * 2; a += 0.01) {
      const now = over(Math.sin(a) * 5.5, -Math.cos(a) * 5.5, 2.6)
      expect(Math.abs(now - last)).toBeLessThan(0.05)
      last = now
    }
  })
})

describe('the walls', () => {
  it('Stone: the slab before the opponent sinks, the outer ones stay higher, none is squeezed', () => {
    setConstructLook(true)
    const was = rig(false)
    was.run([view(1, 'earth')])
    const before = was.tops()
    const now = rig()
    now.run([view(1, 'earth')])
    const after = now.tops()
    expect(after).toHaveLength(slabs)
    expect(Math.min(...before)).toBeGreaterThan(1.6)
    expect(after[1]).toBeLessThan(1.3)
    expect(Math.max(after[0], after[2])).toBeGreaterThan(after[1] + 0.2)
  })
  it.each(['fire', 'water', 'air'] as const)('%s: the curtain is lower', (el) => {
    const r = rig()
    r.run([view(1, el)])
    expect(r.level(1) * r.mesh(1).scale.y).toBeLessThan(0.75)
    expect(r.level(1) * r.mesh(1).scale.y).toBeGreaterThan(0.35)
  })
  it('leaves everybody else as they were, whatever stands before you in the list', () => {
    setConstructLook(true)
    const plain = rig(false)
    const list = [view(2, 'earth', 3, 4), view(3, 'fire', -3, 4), view(1, 'earth'), view(4, 'earth', 5, 5)]
    plain.run(list)
    const before = plain.tops()
    const r = rig()
    r.run(list)
    const after = r.tops()
    for (let i = 0; i < before.length; i++) {
      if (i === slabs + 1) expect(after[i]).toBeLessThan(before[i] - 0.3)
      else if (i < slabs || i >= slabs * 2) expect(after[i]).toBeCloseTo(before[i], 5)
    }
    expect(r.level(3)).toBe(1)
    expect(r.mesh(3).scale.y).toBe(1)
  })
  it('gives a shortened curtain back at its full height', () => {
    const r = rig()
    r.run([view(1, 'fire')])
    const mesh = r.mesh(1)
    expect(mesh.scale.y).toBeLessThan(1)
    r.me.x = 40
    r.run([view(7, 'fire')])
    expect(r.mesh(7)).toBe(mesh)
    expect(mesh.scale.y).toBe(1)
    r.me.x = 0
    r.run([view(7, 'fire')], 1)
    expect(mesh.scale.y).toBeLessThan(1)
    r.off()
    expect(mesh.scale.y).toBe(1)
  })
  it('carries the flames at its foot along with you, and touches no others', () => {
    const lit: number[][] = []
    vi.spyOn(FxBus.prototype, 'flame').mockImplementation((...a) => void lit.push(a))
    const bus = Object.create(FxBus.prototype) as FxBus
    const camera = new THREE.PerspectiveCamera()
    camera.position.set(-1.87, 2.6, -5.2)
    const me = { x: 0, y: 0, z: 0, yaw: 0, hp: 1, maxHp: 1 }
    const off = createGuardSeeOver().mount!({ camera, player: () => me } as unknown as FeatureContext) as () => void
    cleanup.push(off)
    const fxs = new Proxy({}, { get: (_t, k) => (k === 'fx' ? new Proxy(bus, { get: (b, n) => (n === 'flame' ? b.flame : () => undefined) }) : quiet()) })
    const walls = new GuardWalls(new THREE.Scene(), fxs as KitFx)
    const v = view(1, 'fire')
    walls.update(1 / 60, [v])
    lit.length = 0
    for (let i = 0; i < 120; i++) {
      me.z = v.z += 3 / 60
      camera.position.z += 3 / 60
      walls.update(1 / 60, [v])
    }
    expect(lit.length).toBeGreaterThan(10)
    const mean = lit.reduce((a, f) => a + f[5], 0) / lit.length
    expect(mean).toBeGreaterThan(2.6)
    lit.length = 0
    bus.flame(0, 0, 0, 1, 2, 3, 4, 5)
    expect(lit[0]).toEqual([0, 0, 0, 1, 2, 3, 4, 5, 0])
  })
  it('puts back what it changed', () => {
    const own = [GuardWalls.prototype.update, FxBus.prototype.flame]
    rig().off()
    expect([GuardWalls.prototype.update, FxBus.prototype.flame]).toEqual(own)
  })
  it('goes on without the feature if something is amiss', () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const r = rig()
    Object.defineProperty(r.me, 'x', { get: () => { throw new Error('no') } })
    r.run([view(1, 'water')])
    expect(r.level(1)).toBe(1)
    expect(said).toHaveBeenCalledTimes(1)
  })
})
