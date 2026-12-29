import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { Stage3, madeUp } from '../src/bases/integration/stage3/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { SiegeWorld } from '../src/bases/integration/stage3/siege-world.ts'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { resolveCircle } from '../src/game/sim.ts'
import { laneAt } from '../src/bases/siege/field/index.ts'
import { buildGroundChunks } from '../src/game/ground-chunks.ts'
import plugin, { trenchSegments } from '../src/features/siege-bf-trench-lines/register.ts'
import { Trenches } from '../src/features/siege-bf-trench-lines/looks.ts'
import { BOARD, nearest, plan } from '../src/features/siege-bf-trench-lines/plan.ts'

const match = (side: 'attacker' | 'defender' = 'attacker') => new SiegeMatch(madeUp(side, 'flame', 'stone').options)

function host() {
  const scene = new THREE.Scene()
  const heightAt = () => 0
  const ground = buildGroundChunks(190, new THREE.MeshStandardMaterial(), heightAt)
  scene.add(ground.group)
  return { scene, heightAt, surfaceAt: heightAt, tier: () => 'low' as const, reduceMotion: () => false, hero: () => null }
}

describe('Attack trenches', () => {
  it.each([0, 17])('keeps all three lane widths clear with %i metres of extra approach', extra => {
    const m = match()
    const f = m.ground.field
    f.camp.maxZ -= extra
    for (const road of Object.values(f.lanes)) road.line[0].z = f.camp.maxZ
    const cuts = plan(f)
    expect(plan(f)).toEqual(cuts)
    expect(Object.isFrozen(cuts) && cuts.every(Object.isFrozen)).toBe(true)
    for (const i of [0, 1, 2]) {
      const bays = cuts.filter(s => s.kind === 'bay' && s.line === i)
      expect(bays.length).toBeGreaterThan(7)
      expect(bays.every(s => s.side === (i ? 'defender' : 'attacker'))).toBe(true)
      expect(bays.some(s => s.uz > 0.2) && bays.some(s => s.uz < -0.2)).toBe(true)
    }
    const links = cuts.filter(s => s.kind === 'link')
    expect(links.length).toBeGreaterThan(5)
    for (const s of links) {
      for (const [x, z] of [[s.ax, s.az], [s.bx, s.bz]]) {
        expect(nearest(x, z, cuts.filter(t => t !== s))).toBeLessThan(0.001)
      }
    }
    const view = new Trenches(m, host(), cuts)
    for (const c of view.solid) {
      for (let i = 0; i < 8; i++) {
        expect(laneAt(f, c.x + Math.sin(i * 0.785) * (c.r + 0.5), c.z + Math.cos(i * 0.785) * (c.r + 0.5))).toBeNull()
      }
    }
    // Run into the middle of each parapet from the boards with a hero-sized body.
    for (const s of cuts) {
      if (s.kind !== 'bay') continue
      const x = (s.ax + s.bx) / 2, z = (s.az + s.bz) / 2
      const dir = s.side === 'attacker' ? 1 : -1
      let p = { x, z }
      for (let i = 0; i < 8; i++) {
        p = resolveCircle(p.x - dir * s.uz * 0.27, p.z + dir * s.ux * 0.27, 0.46, view.solid, 176)
        expect(dir * ((p.z - z) * s.ux - (p.x - x) * s.uz)).toBeLessThan(0.8)
      }
    }
    view.dispose()
  })

  it('cuts the actual ground below boards and boots, shares five draws and puts the original chunks back', () => {
    const m = match(), h = host()
    const ground = h.scene.getObjectByName('ground')!.children as THREE.Mesh[]
    const original = ground.map(o => o.geometry)
    const cuts = plan(m.ground.field)
    const view = new Trenches(m, h, cuts)
    const meshes = view.root.children as THREE.InstancedMesh[]
    expect(meshes).toHaveLength(5)
    expect(meshes.every(o => o.isInstancedMesh && !o.castShadow)).toBe(true)
    const crew = meshes[3].count
    expect(crew).toBeGreaterThan(45)
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0))
    for (const s of cuts) {
      const x = (s.ax + s.bx) / 2, z = (s.az + s.bz) / 2
      ray.ray.origin.set(x, 5, z)
      const hit = ray.intersectObjects(ground)[0]
      expect(hit.point.y).toBeLessThan(BOARD)
      expect(view.offset(x, z)).toBe(BOARD)
    }
    const matrix = new THREE.Matrix4()
    for (let i = 0; i < crew; i++) {
      meshes[3].getMatrixAt(i, matrix)
      expect(matrix.elements[13]).toBeCloseTo(BOARD)
      expect(matrix.getMaxScaleOnAxis()).toBeLessThan(1.04)
    }
    const sacks = meshes[1]
    for (const wall of view.solid) {
      let found = false
      for (let i = 0; i < sacks.count; i++) {
        sacks.getMatrixAt(i, matrix)
        if (Math.abs(wall.x - matrix.elements[12]) + Math.abs(wall.z - matrix.elements[14]) < 0.12) found = true
      }
      expect(found).toBe(true)
    }
    view.frame(1, 0, -120, 'low', true)
    expect(view.clock.value).toBe(-1)
    expect(meshes[3].count + meshes[4].count).toBe(crew)
    expect(meshes[3].count).toBeLessThan(crew)
    view.frame(0.1, 0, -120, 'high', false)
    expect(view.clock.value).toBe(100)
    view.dispose()
    expect(view.root.parent).toBeNull()
    ground.forEach((o, i) => expect(o.geometry).toBe(original[i]))
  })

  it('publishes only the active attack, adds only hero circles and returns every wrap', async () => {
    const h = host(), ctx = { mode: 'stand' }
    const m = match(), defense = match('defender')
    const stage = Object.assign(Object.create(Stage3.prototype), { match: m, h })
    const world = Object.assign(Object.create(SiegeWorld.prototype), { match: m })
    const init = vi.spyOn(Stage3.prototype, 'init').mockImplementation(() => { followersOf(m) })
    const ready = vi.spyOn(Stage3.prototype, 'ready').mockResolvedValue()
    const circles = vi.spyOn(Stage3.prototype, 'circles').mockReturnValue([])
    const dispose = vi.spyOn(SiegeWorld.prototype, 'dispose').mockImplementation(() => {})
    const update = SiegeWorld.prototype.update
    const old = h.heightAt
    const before = m.ground.field.obstacles.slice()
    const undo = plugin.mount!(ctx as never)!
    try {
      expect(followersOf(m)).toHaveLength(0)
      ctx.mode = 'siege'
      expect(followersOf(defense)).toHaveLength(0)
      expect(trenchSegments(defense)).toHaveLength(0)
      stage.init()
      await stage.ready()
      expect(trenchSegments(m).length).toBeGreaterThan(30)
      expect(stage.circles().length).toBeGreaterThan(100)
      expect(m.ground.field.obstacles).toEqual(before)
      world.dispose()
      expect(trenchSegments(m)).toHaveLength(0)
      expect(h.heightAt).toBe(old)
    } finally {
      undo()
      expect(Stage3.prototype.init).toBe(init)
      expect(Stage3.prototype.ready).toBe(ready)
      expect(Stage3.prototype.circles).toBe(circles)
      expect(SiegeWorld.prototype.dispose).toBe(dispose)
      vi.restoreAllMocks()
    }
    expect(SiegeWorld.prototype.update).toBe(update)
    expect(followersOf(m)).toHaveLength(0)
  })

  it('holds the frame budget while changing detail and sampling moving troops', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc')
    const m = match(), view = new Trenches(m, host(), plan(m.ground.field))
    let sum = 0
    function run(n: number) {
      for (let i = 0; i < n; i++) {
        const z = -146 + (i % 400) * 0.21
        view.frame(1 / 60, 0, z, 'low', false)
        for (let j = 0; j < 90; j++) sum += view.offset(j - 45, z)
      }
    }
    run(1000)
    let least = Infinity
    for (let i = 0; i < 4; i++) {
      gc()
      const start = process.memoryUsage().heapUsed
      run(400)
      const bytes = (process.memoryUsage().heapUsed - start) / 400
      if (bytes >= 0) least = Math.min(bytes, least)
    }
    console.info('Trenches', least.toFixed(1), 'bytes per tick')
    expect(sum).not.toBe(0)
    expect(least).toBeLessThan(2000)
    view.dispose()
  })
})
