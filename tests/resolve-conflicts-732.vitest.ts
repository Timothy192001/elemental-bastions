import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGuardSlabFooting } from '../src/features/resolve-conflicts-732/register.ts'
import { FOOT, footedSlab, heavedGround } from '../src/features/resolve-conflicts-732/shape.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { setConstructLook } from '../src/game/construct-look.ts'
import { rockGeometry } from '../src/game/earth-visuals.ts'
import type { ElementId } from '../src/game/elements.ts'
import { GUARD_LOOK } from '../src/game/guard-look.ts'
import { GuardWalls, type GuardView } from '../src/game/guard-wall.ts'
import type { KitFx } from '../src/game/kit-run.ts'
import * as settings from '../src/game/settings.ts'
import { heightAt } from '../src/game/terrain.ts'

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

const view = (id: number, el: ElementId, x = 0, z = 0, yaw = 0): GuardView => ({ id, el, x, z, g: heightAt(x, z), y: 0, yaw, up: true })
function rig() {
  const scene = new THREE.Scene()
  const walls = new GuardWalls(scene, quiet() as KitFx)
  const rocks = (walls as unknown as { rocks: THREE.InstancedMesh }).rocks
  const old = rocks.geometry
  const off = createGuardSlabFooting().mount!({ scene } as unknown as FeatureContext) as () => void
  cleanup.push(off)
  const ground = scene.getObjectByName('guard-slab-footing') as THREE.InstancedMesh
  const run = (list: GuardView[], n = 20): void => { for (let i = 0; i < n; i++) walls.update(1 / 60, list) }
  return { scene, walls, rocks, old, ground, off, run }
}
/** How far a shape reaches sideways where it crosses a height. */
function width(geo: THREE.BufferGeometry, y: number, m = new THREE.Matrix4()): number {
  const p = geo.getAttribute('position')
  const w = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  let far = 0
  for (let t = 0; t < p.count; t += 3) {
    for (let c = 0; c < 3; c++) w[c].fromBufferAttribute(p, t + c).applyMatrix4(m)
    for (let c = 0; c < 3; c++) {
      const [a, b] = [w[c], w[(c + 1) % 3]]
      if ((a.y - y) * (b.y - y) > 0 || a.y === b.y) continue
      const k = (y - a.y) / (b.y - a.y)
      far = Math.max(far, Math.hypot(a.x + (b.x - a.x) * k - m.elements[12], a.z + (b.z - a.z) * k - m.elements[14]))
    }
  }
  return far
}

describe('the shapes', () => {
  const rock = rockGeometry(1, 7)
  const foot = footedSlab(rock)
  it('keeps the top of the slab, and so its height, just as it was', () => {
    const [a, b] = [rock.getAttribute('position'), foot.getAttribute('position')]
    let same = 0
    for (let i = 0; i < a.count; i++) {
      if (a.getY(i) < FOOT.from) continue
      same++
      expect([b.getX(i), b.getY(i), b.getZ(i)]).toEqual([a.getX(i), a.getY(i), a.getZ(i)])
    }
    expect(same).toBeGreaterThan(300) // (of 960 corners)
    rock.computeBoundingBox()
    expect(foot.boundingBox!.max.y).toBe(rock.boundingBox!.max.y)
  })
  it('goes on down at full girth where the old one came to a point', () => {
    for (const y of [-0.5, -0.7, -0.85, -0.95]) expect(width(foot, y)).toBeGreaterThan(width(foot, 0) * 0.9)
    expect(width(rock, -0.85)).toBeLessThan(width(rock, 0) * 0.5)
    expect(foot.boundingBox!.min.y).toBeLessThan(-1.1)
  })
  it('has sound numbers and normals of length 1', () => {
    for (const geo of [foot, heavedGround()]) {
      for (const name of ['position', 'normal', 'uv', 'aRock']) for (const v of geo.getAttribute(name).array) expect(Number.isFinite(v)).toBe(true)
      const n = geo.getAttribute('normal')
      for (let i = 0; i < n.count; i++) expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 2)
    }
  })
  it('breaks the ground low round the foot, and alike each time', () => {
    const a = heavedGround()
    expect(a.boundingBox!.max.y).toBeLessThan(0.3)
    expect(a.boundingBox!.min.y).toBeLessThan(0)
    expect(a.getAttribute('position').count / 3).toBeLessThan(800)
    expect([...heavedGround().getAttribute('position').array]).toEqual([...a.getAttribute('position').array])
  })
})

describe('a guard', () => {
  it.each([false, true])('stands in the ground (a duel: %s)', (duel) => {
    setConstructLook(duel)
    const r = rig()
    r.run([view(1, 'earth', 3, 4, 0.7)])
    const m = new THREE.Matrix4()
    expect(r.rocks.count).toBe(GUARD_LOOK.slabs)
    for (let i = 0; i < r.rocks.count; i++) {
      r.rocks.getMatrixAt(i, m)
      const g = heightAt(3, 4)
      expect(width(r.rocks.geometry, g + 0.02, m)).toBeGreaterThan(width(r.rocks.geometry, g + 0.8, m) * 0.85)
      expect(width(r.old, g + 0.02, m)).toBeLessThan(width(r.old, g + 0.8, m) * 0.5)
    }
  })
  it('breaks the ground open under each slab as it comes, and closes it after', () => {
    const r = rig()
    const v = view(1, 'earth', 3, 4, 0.7)
    r.run([v])
    expect(r.ground.count).toBe(GUARD_LOOK.slabs)
    const [a, b] = [new THREE.Matrix4(), new THREE.Matrix4()]
    for (let i = 0; i < GUARD_LOOK.slabs; i++) {
      r.rocks.getMatrixAt(i, a)
      r.ground.getMatrixAt(i, b)
      expect(b.elements[12]).toBeCloseTo(a.elements[12], 5)
      expect(b.elements[14]).toBeCloseTo(a.elements[14], 5)
      expect(b.elements[13]).toBeCloseTo(heightAt(a.elements[12], a.elements[14]), 5)
      expect(b.determinant()).toBeGreaterThan(0)
    }
    r.run([{ ...v, up: false }])
    expect(r.ground.count).toBe(0)
    r.run([v])
    r.walls.clear()
    expect(r.ground.count).toBe(0)
  })
  it('leaves the ground alone in the air, and with the other elements', () => {
    const r = rig()
    r.run([{ ...view(1, 'earth'), y: 1 }])
    expect(r.rocks.count).toBe(GUARD_LOOK.slabs)
    expect(r.ground.count).toBe(0)
    r.run([{ ...view(1, 'earth'), y: 1, up: false }, view(2, 'fire', 4), view(3, 'water', 8), view(4, 'air', 12)])
    expect(r.ground.count).toBe(0)
  })
  it('serves as many at once as the game draws', () => {
    const r = rig()
    r.run([0, 1, 2, 3, 4, 5].map((i) => view(i, 'earth', i * 5)))
    expect(r.ground.count).toBe(GUARD_LOOK.most * GUARD_LOOK.slabs)
  })
  it('follows the middle slab first, then the sides, even as the fighter turns', () => {
    const r = rig()
    const v = view(1, 'earth')
    r.run([v], 1)
    expect(r.ground.count).toBe(1)
    expect(r.ground.instanceMatrix.array[14]).toBe(r.rocks.instanceMatrix.array[30])
    v.yaw = 1.5
    v.x = 7
    r.run([v])
    for (let i = 0; i < GUARD_LOOK.slabs; i++) {
      const offset = i * 16
      const a = r.rocks.instanceMatrix.array
      const b = r.ground.instanceMatrix.array
      expect(b[offset + 12]).toBe(a[offset + 12])
      expect(b[offset + 14]).toBe(a[offset + 14])
      expect(b[offset + 13]).toBeCloseTo(heightAt(a[offset + 12], a[offset + 14]), 5)
    }
  })
  it('keeps adjacent wall owners separate at the same position and across scenes', () => {
    const r = rig()
    const other = new GuardWalls(new THREE.Scene(), quiet() as KitFx)
    const onFloor = view(1, 'earth')
    const jumping = { ...view(2, 'earth', 0, 0, 1), y: 1 }
    const down = { ...view(3, 'earth'), up: false }
    r.run([down, jumping, onFloor])
    expect(r.rocks.count).toBe(6)
    expect(r.ground.count).toBe(3)
    expect(r.ground.instanceMatrix.array[12]).toBe(r.rocks.instanceMatrix.array[60])
    other.update(1 / 60, [])
    other.clear()
    expect(r.ground.count).toBe(3)
    r.run([], 1)
    expect(r.ground.count).toBe(0)
  })
  it('keeps the footing when quality or motion settings hide the extra pieces', () => {
    const listen = vi.spyOn(settings, 'onSettingsChange')
    const r = rig()
    const change = listen.mock.calls[0][0]
    const v = view(1, 'earth')
    for (const option of [{ quality: 'low' as const }, { reduceMotion: true }]) {
      change({ ...settings.getSettings(), ...option })
      r.run([v])
      expect(r.ground.count).toBe(0)
      expect(r.rocks.geometry).not.toBe(r.old)
      change({ ...settings.getSettings(), quality: 'medium', reduceMotion: false })
      r.run([v], 1)
      expect(r.ground.count).toBe(3)
    }
  })
  it('reuses the pool and cached heights for six held guards', () => {
    // Prepare actual matrices once. Exclude GuardWalls' own simulation and
    // allocations from the measurement of the extra work after placement.
    const scene = new THREE.Scene()
    const walls = new GuardWalls(scene, quiet() as KitFx)
    const list = Array.from({ length: GUARD_LOOK.most }, (_, i) => view(i, 'earth', i * 5))
    walls.update(1, list)
    const update = GuardWalls.prototype.update
    cleanup.push(() => { GuardWalls.prototype.update = update })
    GuardWalls.prototype.update = () => {}
    cleanup.push(createGuardSlabFooting().mount!({ scene } as FeatureContext) as () => void)
    const run = (n: number) => {
      for (let i = 0; i < n; i++) walls.update(1 / 60, list)
    }
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    run(3000)
    let least = Infinity
    for (let i = 0; i < 4; i++) {
      gc()
      const before = process.memoryUsage().heapUsed
      run(400)
      least = Math.min(least, (process.memoryUsage().heapUsed - before) / 400)
    }
    const ground = scene.getObjectByName('guard-slab-footing') as THREE.InstancedMesh
    expect(ground.count).toBe(GUARD_LOOK.most * GUARD_LOOK.slabs)
    console.info(`Stone footing with six guards: ${least.toFixed(0)} bytes a tick`)
    expect(least).toBeLessThan(2000)
  })
  it('wears the slabs’ own material, so no shader is added', () => {
    const r = rig()
    expect(r.ground.material).toBe(r.rocks.material)
  })
  it('takes everything away again', () => {
    const { update, clear } = GuardWalls.prototype
    const r = rig()
    r.run([view(1, 'earth')])
    r.off()
    expect(r.rocks.geometry).toBe(r.old)
    expect(r.scene.getObjectByName('guard-slab-footing')).toBeUndefined()
    expect(GuardWalls.prototype.update).toBe(update)
    expect(GuardWalls.prototype.clear).toBe(clear)
    r.run([view(1, 'earth')])
    expect(r.rocks.geometry).toBe(r.old)
  })
})
