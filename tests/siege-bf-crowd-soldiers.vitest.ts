import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import * as T from 'three'
import plugin from '../src/features/siege-bf-crowd-soldiers/register.ts'
import { Ranks } from '../src/features/siege-bf-crowd-soldiers/ranks.ts'
import { clear, companies } from '../src/features/siege-bf-crowd-soldiers/field.ts'
import { Stage3, madeUp, type Stage3Host } from '../src/bases/integration/stage3/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { SiegeWorld } from '../src/bases/integration/stage3/siege-world.ts'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { Crowd, GRIPS } from '../src/game/crowd.ts'
import { siegeField } from '../src/bases/siege/field/index.ts'
import type { FeatureContext } from '../src/features/types.ts'

function setup() {
  const scene = new T.Scene()
  const crowd = new Crowd(scene)
  const host = { scene, crowd, surfaceAt: (x: number) => 0.01 * x, reduceMotion: () => false, tier: () => 'medium' } as Stage3Host
  const geo = new T.BoxGeometry()
  geo.setAttribute('aVid', new T.BufferAttribute(new Float32Array(24), 1))
  const mat = new T.MeshStandardMaterial()
  mat.userData.vat = {}
  const mesh = new T.InstancedMesh(geo, mat, 1)
  const span = { start: 0, frames: 10, loop: true }
  const data = {
    bands: [{}, { meshes: [mesh] }], grips: new Float32Array(GRIPS * 16 * 10),
    spans: { idle: span, punch: span, walk: span }, dur: { idle: 1.5, walk: 1.8 },
  }
  const els = (crowd as unknown as { els: Map<string, unknown> }).els
  els.set('earth', data)
  els.set('fire', data)
  const m = new SiegeMatch(madeUp('attacker', 'flame', 'stone').options)
  m.begin()
  const camera = new T.PerspectiveCamera(85, 2.16, 0.1, 300)
  camera.position.set(10, 3, m.ground.field.camp.maxZ + 7)
  camera.lookAt(10, 1, m.ground.field.wall.faceZ)
  camera.updateMatrixWorld()
  return { host, camera, m }
}

describe('Battlefield ranks', () => {
  it('keeps both sides and the whole march clear of every road and rock', () => {
    for (const seed of [1, 7, 23, 91]) {
      const f = siegeField(seed)
      const posts = companies(f, () => 0)
      expect(posts.length).toBeGreaterThan(240)
      expect(posts.some(p => p.travel > 0)).toBe(true)
      expect(posts.some(p => p.trench)).toBe(true)
      for (const d of [1, -1]) expect(posts.filter(p => p.direction === d && p.fight).length).toBeGreaterThan(16)
      for (const p of posts) {
        expect(p.scale).toBeLessThanOrEqual(1.015)
        if (p.travel) expect(p.z + p.travel).toBeLessThan(f.wall.faceZ - 84.5)
        for (let j = 0; j <= p.travel * 4; j++) expect(clear(f, p.x, p.z + j * 0.25 * p.direction)).toBe(true)
      }
      expect(companies(f, () => 0)).toEqual(posts)
    }
  })

  it('forms up before the breastworks when the approach is extended', () => {
    const field = siegeField(7)
    field.camp.maxZ -= 17
    for (const lane of Object.values(field.lanes)) lane.line[0].z = field.camp.maxZ
    const z = field.camp.maxZ + 19
    for (const side of [-1, 1]) {
      const x = -2.11 + side * 8
      field.obstacles = [...field.obstacles, { id: 'works' + side, kind: 'rock', radius: 1.12,
        height: 1.55, a: { x, z }, b: { x: x + side * 2.4, z } }]
    }
    const moving = companies(field, () => 0).filter(p => p.travel)
    expect(moving.every(p => p.z + p.travel < field.wall.faceZ - 84.5)).toBe(true)
    const near = moving.filter(p => p.z < z && Math.abs(p.x) < 20)
    expect(near.length).toBeGreaterThanOrEqual(36)
    expect(near.every(p => p.z + p.travel < z - 2)).toBe(true)
  })

  it('holds the previous level through small camera moves near the horizon', () => {
    const { m, host, camera } = setup()
    const ranks = new Ranks(m, host, { army: false })
    const at = ranks.posts.findIndex(p => p.trench && p.density < 4)
    const post = ranks.posts[at]
    const view = (metres: number) => {
      camera.position.set(post.x, post.heights[0], post.z - metres)
      camera.lookAt(post.x, 1, post.z)
      camera.updateMatrixWorld()
      ranks.update(0, camera, 'medium', true)
      return ranks.levels[at]
    }
    expect([view(60), view(63), view(60), view(58), view(56), view(60)]).toEqual([1, 2, 2, 2, 1, 1])
    ranks.dispose()
  })

  it('keeps the same planted foot across the billboard switch and rests both feet after marching', () => {
    const { m, host, camera } = setup()
    const ranks = new Ranks(m, host, { army: false })
    const post = ranks.posts.find(p => p.travel > 1 && p.density < 4)!
    // Isolate a single file so its instance slot is known in both batches.
    ranks.posts.splice(0, ranks.posts.length, post)
    post.phase = 0
    const view = (distance: number, dt: number) => {
      camera.position.set(post.x, 2, post.z - distance)
      camera.lookAt(post.x, 1, post.z)
      camera.updateMatrixWorld()
      ranks.update(dt, camera, 'medium', false)
    }
    const bootZ = (mesh: T.InstancedMesh, key: string) => {
      expect(mesh.count).toBe(1)
      const attr = mesh.geometry.getAttribute(key)
      expect(attr.getX(0)).toBeLessThan(0.5)
      expect(attr.getY(0)).toBeGreaterThan(0)
      const matrix = mesh.instanceMatrix.array
      return matrix[14] + matrix[10] * attr.getY(0) * (0.25 - attr.getX(0))
    }
    view(40, post.start + 0.1)
    const planted = bootZ(ranks.sides[0].middle, 'stride')
    view(65, 0.2)
    expect(bootZ(ranks.far, 'march')).toBeCloseTo(planted, 4)
    view(65, post.travel)
    expect(ranks.far.geometry.getAttribute('march').getY(0)).toBe(0)
    view(40, 0)
    expect(ranks.sides[0].march.getY(0)).toBe(0)
    ranks.dispose()
  })

  it('leaves Defend alone, joins with no combatants and releases the world and hooks', async () => {
    const { host, m, camera } = setup()
    const world = SiegeWorld.prototype
    const stage = Stage3.prototype
    const { update, dispose } = world
    const { init, ready } = stage
    const ctx = { mode: 'siege' } as FeatureContext
    world.update = () => {}
    world.dispose = () => {}
    stage.init = () => {}
    stage.ready = async () => {}
    const reset = [world.update, world.dispose, stage.init, stage.ready]
    const off = plugin.mount!(ctx) as () => void
    try {
      const defend = new SiegeMatch(madeUp('defender', 'flame', 'stone').options)
      expect(followersOf(defend)).toHaveLength(0)
      const before = m.figures().length
      const extras = followersOf(m)
      expect(extras[0].figures).toHaveLength(0)
      const w = Object.assign(Object.create(world), { root: new T.Group() })
      host.crowd.prepare = async () => true
      const current = { h: host, world: w, match: m, side: 'attacker' } as unknown as Stage3
      stage.init.call(current)
      await stage.ready.call(current)
      w.update(0.05, camera)
      expect(w.root.children[0].visible).toBe(true)
      expect(m.figures().length).toBe(before)
      Object.assign(ctx, { mode: 'city' })
      w.update(0.05, camera)
      expect(w.root.children[0].visible).toBe(false)
      w.dispose()
      expect(w.root.children).toHaveLength(0)
    } finally {
      off()
      const actual = [world.update, world.dispose, stage.init, stage.ready]
      Object.assign(world, { update, dispose })
      stage.init = init
      stage.ready = ready
      expect(actual).toEqual(reset)
    }
    expect(followersOf(m)).toHaveLength(0)
  })

  it('thins deterministically, holds poses with motion reduced, and never consumes live crowd slots', () => {
    const { m, host, camera } = setup()
    const ranks = new Ranks(m, host, { army: false })
    expect(ranks.root.children.length).toBeLessThan(8)
    ranks.update(1, camera, 'medium', false)
    expect(ranks.sides[0].close!.count).toBeGreaterThan(0)
    expect(ranks.sides[0].middle.count).toBeGreaterThan(0)
    const count = ranks.far.count
    expect(count).toBeGreaterThan(60)
    const near = ranks.sides[0].close!.instanceMatrix.array.slice()
    ranks.update(3, camera, 'medium', true)
    expect(ranks.sides[0].close!.instanceMatrix.array).toEqual(near)
    ranks.update(1, camera, 'low', false)
    expect(ranks.far.count).toBeLessThan(count)
    expect(host.crowd.drawn).toBe(0)
    ranks.dispose()
  })

  it('reuses the buffers in a full view', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc') as () => void
    const { m, host, camera } = setup()
    const ranks = new Ranks(m, host, { army: false })
    const run = (n: number) => {
      for (let i = 0; i < n; i++) ranks.update(0.001, camera, 'medium', false)
    }
    run(3000)
    let least = Infinity
    for (let k = 0; k < 4; k++) {
      gc()
      const before = process.memoryUsage().heapUsed
      run(400)
      least = Math.min(least, (process.memoryUsage().heapUsed - before) / 400)
    }
    console.info(ranks.info(), least.toFixed(0) + ' bytes per tick')
    ranks.dispose()
    expect(least).toBeLessThan(6000)
  })
})
