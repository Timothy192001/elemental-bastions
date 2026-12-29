// Archers in the trenches (src/features/siege-trench-archers): where they stand, the shot on the real fighters' skeletons, what
// is drawn of them, what a blow does, and what they leave behind in a frame. No browser.
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { followersOf } from '../src/bases/integration/stage3/followers.ts'
import { Stage3, madeUp } from '../src/bases/integration/stage3/index.ts'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { SiegeWorld } from '../src/bases/integration/stage3/siege-world.ts'
import type { Baked } from '../src/features/ai-soldier-realism-armies/refit.ts'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import { BOARD, nearest, plan } from '../src/features/siege-bf-trench-lines/plan.ts'
import trenches from '../src/features/siege-bf-trench-lines/register.ts'
import { HANDS, bowmanOf, takeShot } from '../src/features/siege-trench-archers/bake.ts'
import { clod, dress } from '../src/features/siege-trench-archers/earth.ts'
import { ARROW, BOW, QUIVER } from '../src/features/siege-trench-archers/gear.ts'
import plugin, { man } from '../src/features/siege-trench-archers/register.ts'
import { FALL, PICTURES, SHOT, TIMES, earthen, flownFor, pictureAt, postsOf, roundOf, shotAt } from '../src/features/siege-trench-archers/rules.ts'
import { Trench, type Side } from '../src/features/siege-trench-archers/trench.ts'
import type { FeatureContext } from '../src/features/types.ts'
import type { Crowd } from '../src/game/crowd.ts'
import { ORDER } from '../src/game/elements.ts'

const match = () => new SiegeMatch(madeUp('attacker', 'flame', 'stone').options)
const cleanup: (() => void)[] = []
afterEach(() => {
  while (cleanup.length) cleanup.pop()!()
  vi.restoreAllMocks()
})

describe('the rules', () => {
  const cuts = plan(match().ground.field)
  it('puts everybody on the boards of a firing bay, facing the other army, the same each time', () => {
    const posts = postsOf(cuts, 5)
    expect(posts.length).toBeGreaterThan(45)
    expect(postsOf(cuts, 5)).toEqual(posts)
    for (const p of posts) {
      expect(nearest(p.x, p.z, cuts)).toBeLessThan(0.6)
      expect(Math.cos(p.yaw) * (p.side === 'attacker' ? 1 : -1)).toBeGreaterThan(0.6)
    }
    for (const side of ['attacker', 'defender']) expect(posts.some((p) => p.side === side)).toBe(true)
  })
  it('keeps the pictures in order and the arrow on the string until it is loosed', () => {
    expect(pictureAt(0)).toBe(0)
    TIMES.forEach((t, i) => expect(pictureAt(t)).toBeCloseTo(i))
    expect(pictureAt(99)).toBe(PICTURES - 1)
    for (let time = 0; time < 40; time += 0.03) {
      const t = shotAt(time, 0.4)
      const gone = flownFor(time, 0.4)
      if (gone >= 0 && gone < SHOT.over - SHOT.loose) expect(t).toBeCloseTo(SHOT.loose + gone)
      if (t > SHOT.nock && t < SHOT.loose) expect(gone === -1 || gone > roundOf(0.4) - SHOT.loose).toBe(true)
    }
    expect(flownFor(0, 0.7)).toBe(-1)
  })
  it('turns dug soil from orange to brown and leaves grass alone', () => {
    const soil = [0.6, 0.33, 0.21]
    earthen(soil, 0)
    expect(soil[0]).toBeGreaterThan(soil[1])
    expect(soil[1]).toBeGreaterThan(soil[2])
    expect(soil[1] / soil[0]).toBeGreaterThan(0.75)
    const grass = [1, 1, 1]
    earthen(grass, 0)
    expect(grass).toEqual([1, 1, 1])
  })
})

/** A crowd's soldier with one corner at each of three joints, on a real fighter's skeleton. */
function soldier(el: (typeof ORDER)[number]) {
  const hero = new TestHero(fighter(el), false)
  const { holder, state, drive } = hero
  drive.element = el
  holder.updateMatrixWorld(true)
  const bones: THREE.Bone[] = []
  holder.traverse((o) => void ((o as THREE.Bone).isBone && bones.push(o as THREE.Bone)))
  const joints = ['Head', 'hand_l', 'hand_r']
  const geo = new THREE.BufferGeometry()
  const set = (n: string, a: ArrayLike<number>, size: number) => geo.setAttribute(n, new THREE.BufferAttribute(Float32Array.from(a), size))
  set('position', joints.flatMap((j) => new THREE.Vector3().setFromMatrixPosition(holder.getObjectByName(j)!.matrixWorld).toArray()), 3)
  set('normal', [0, 1, 0, 0, 1, 0, 0, 1, 0], 3)
  set('uv', [0, 0, 0.1, 0, 0.2, 0], 2)
  set('aVid', [0, 1, 2], 1)
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(Uint16Array.from(joints.flatMap((j) => [bones.findIndex((b) => b.name === j), 0, 0, 0])), 4))
  set('skinWeight', [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4)
  const mat = new THREE.MeshStandardMaterial({ name: 'cloth' })
  const mesh = new THREE.SkinnedMesh(geo, mat)
  holder.add(mesh)
  mesh.bind(new THREE.Skeleton(bones))
  const had = 4
  const tex = () => new THREE.DataTexture(new Uint16Array(1024 * had * 4).fill(7), 1024, had, THREE.RGBAFormat, THREE.HalfFloatType)
  mat.userData.vat = { uVatPos: { value: tex() }, uVatNrm: { value: tex() }, uVatRows: { value: 1 } }
  const baked = { spans: { punch: { start: 0, frames: 4, loop: false } }, dur: {}, bands: [{ meshes: [new THREE.InstancedMesh(geo, mat, 1)] }], grips: new Float32Array(had * 48).fill(3), vatBytes: 0, verts: 3 } as unknown as Baked
  const step = (dt: number) => {
    holder.updateMatrixWorld(true)
    drive.follow(holder.matrixWorld.elements, dt)
    drive.update(dt, state)
  }
  return { hero, baked, vat: mat.userData.vat, had, bowman: () => bowmanOf({ holder, body: drive.body, state, step }) }
}

describe.each(ORDER)('the shot on the real body of %s', (el) => {
  it('ducks, rises, draws to the cheek and looses, on the same two boots', () => {
    const { hero, bowman } = soldier(el)
    const who = bowman()
    const y = (n: string) => hero.at(n, true)
    const pose = (i: number) => {
      who.pose(i)
      hero.holder.updateMatrixWorld(true)
    }
    const drawn = TIMES.indexOf(SHOT.loose as 2.45)
    pose(drawn)
    const top = y('Head').y
    const boots = ['foot_l', 'foot_r'].map((n) => y(n).clone())
    // the bow arm is out ahead at the height of the shoulders, the other hand by the cheek
    expect(y('hand_l').z).toBeGreaterThan(0.45)
    expect(Math.abs(y('hand_l').y - y('upperarm_l').y)).toBeLessThan(0.2)
    expect(y('hand_r').distanceTo(y('Head'))).toBeLessThan(0.3)
    expect(y('hand_l').distanceTo(y('hand_r'))).toBeGreaterThan(0.45)
    pose(0)
    expect(top - y('Head').y).toBeGreaterThan(0.25)
    expect(y('hand_l').distanceTo(y('hand_r'))).toBeLessThan(0.35)
    boots.forEach((b, i) => expect(y(['foot_l', 'foot_r'][i]).distanceTo(b)).toBeLessThan(0.03))
  })
  it('goes behind the pictures that are there, and nothing of those is changed', async () => {
    const { baked, vat, had, bowman } = soldier(el)
    const shot = (await takeShot(baked, bowman()))!
    expect(shot.span).toEqual({ start: had, frames: PICTURES, loop: false })
    const { image } = vat.uVatPos.value
    expect(image.height).toBe(had + PICTURES)
    expect(image.data.slice(0, 1024 * had * 4).every((v: number) => v === 7)).toBe(true)
    expect(baked.grips.length).toBe((had + PICTURES) * 48)
    expect(baked.grips[had * 48 - 1]).toBe(3)
    // (the corner on the head is where the head is)
    const head = THREE.DataUtils.fromHalfFloat(image.data[(had + 8) * 1024 * 4 + 1])
    expect(head).toBeGreaterThan(1.3)
    expect(head).toBeLessThan(1.9)
    expect(shot.hands.every(Number.isFinite)).toBe(true)
  })
})

/** Hands as an archer has them, without a body: bow ahead on the left, string hand by the cheek, shoulders between. */
function side(): Side {
  const hands = new Float32Array(PICTURES * HANDS)
  for (let i = 0; i < PICTURES; i++) hands.set([0, 1.4, 0.7, 0, 1.35, 0.7 - 0.15 - (i > 5 && i < 10 ? 0.45 : 0), 0, 1.4, 0, 1, 0, 0], i * HANDS)
  return { el: 'fire', baked: { spans: { punch: { start: 0, frames: 4, loop: false } } } as unknown as Baked, shot: { span: { start: 9, frames: PICTURES, loop: false }, hands } }
}
function trench() {
  const cuts = plan(match().ground.field)
  const calls: { clip: string; start: number; x: number; z: number }[] = []
  const sides = [side(), side()] as const
  const crowd = { log: true, add(_e: string, x: number, _y: number, z: number, _yaw: number, _s: number, clip: string) {
    if (this.log) calls.push({ clip, start: sides[0].baked.spans.punch.start, x, z })
    return true
  } }
  const t = new Trench(cuts, 5, crowd as unknown as Crowd)
  return { t, cuts, calls, sides, crowd }
}
const floor = () => BOARD

describe('what is drawn', () => {
  it('gives everybody a bow and a quiver, and the crowd its own blow back', () => {
    const { t, calls, sides } = trench()
    t.draw(0.1, null, floor, false)
    expect(calls).toHaveLength(0)
    t.arm(sides)
    for (let i = 0; i < 80; i++) t.draw(0.05, null, floor, false)
    expect(t.drawn).toBe(t.posts.length)
    expect(t.gear.count(BOW)).toBe(t.posts.length)
    expect(t.gear.count(QUIVER)).toBe(t.posts.length)
    expect(t.gear.count(ARROW)).toBeGreaterThan(5)
    expect(calls.every((c) => c.start === 0 || c.start === 9)).toBe(true)
    expect(sides[0].baked.spans.punch.start).toBe(0)
    for (let i = 0; i < t.gear.count(BOW); i++) {
      const m = t.gear.matrix(BOW, i)
      expect(m.determinant()).toBeCloseTo(1, 4)
      expect(m.elements[5]).toBeGreaterThan(0.8)
    }
    t.dispose()
  })
  it('has nobody shoot when all is over or motion is reduced', () => {
    const { t, sides } = trench()
    t.arm(sides)
    for (let i = 0; i < 80; i++) t.draw(0.05, null, floor, true)
    expect(t.gear.count(BOW)).toBe(t.posts.length)
    expect(t.gear.count(ARROW)).toBe(0)
  })
  it('makes room for the hero instead of standing in them', () => {
    const { t, calls, sides } = trench()
    t.arm(sides)
    const p = t.posts.find((q) => q.side === 'defender')!
    for (let i = 0; i < 60; i++) {
      calls.length = 0
      t.draw(1 / 60, { x: p.x + 0.05 * p.ux, z: p.z + 0.05 * p.uz, yaw: 0, up: true }, floor, false)
    }
    const { x, z } = calls[t.posts.indexOf(p)]
    expect(Math.hypot(x - p.x, z - p.z)).toBeGreaterThan(0.9)
    expect(nearest(x, z, trench().cuts)).toBeLessThan(0.9)
  })
  it('lets the enemy fall to a blow that meets them, and nobody else', () => {
    const { t, calls, sides } = trench()
    t.arm(sides)
    const p = t.posts.find((q) => q.side === 'defender')!
    const own = t.posts.find((q) => q.side === 'attacker')!
    expect(t.struck(p.x, p.z - 1.2, Math.PI, 1.5, 0.5)).toBe(0)
    expect(t.struck(own.x, own.z - 1.2, 0, 1.5, 0.5)).toBe(0)
    const n = t.struck(p.x, p.z - 1.2, 0, 1.5, 0.5)
    expect(n).toBeGreaterThan(0)
    t.draw(0.05, null, floor, false)
    expect(calls.filter((c) => c.clip === 'death')).toHaveLength(n)
    for (let s = 0; s < FALL.gone + 0.1; s += 0.05) t.draw(0.05, null, floor, false)
    expect(t.drawn).toBe(t.posts.length - n)
  })
  it('leaves next to nothing behind in a frame', () => {
    setFlagsFromString('--expose-gc')
    const gc = runInNewContext('gc')
    const { t, sides, crowd } = trench()
    crowd.log = false
    t.arm(sides)
    const hero = { x: t.posts[0].x, z: t.posts[0].z, yaw: 0, up: true }
    const run = (n: number) => { for (let i = 0; i < n; i++) t.draw(1 / 60, hero, floor, false) }
    run(1500)
    let least = Infinity
    for (let i = 0; i < 4; i++) {
      gc()
      const from = process.memoryUsage().heapUsed
      run(300)
      const bytes = (process.memoryUsage().heapUsed - from) / 300
      if (bytes >= 0) least = Math.min(least, bytes)
    }
    console.info('Trench archers', least.toFixed(0), 'bytes per tick')
    expect(least).toBeLessThan(2000)
  })
})

it('gives the trenches their own soil and boards back', () => {
  const root = new THREE.Group()
  const mesh = (name: string) => {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial(), 1)
    m.name = name
    root.add(m)
    return m
  }
  const [heaps, wood] = [mesh('Spoil heaps'), mesh('Boards and posts')]
  const { geometry, material } = heaps
  vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture())
  const undo = dress(new THREE.Scene(), root)
  expect(heaps.geometry).not.toBe(geometry)
  expect((wood.material as THREE.MeshLambertMaterial).color.r).not.toBe(1)
  undo()
  expect([heaps.geometry, heaps.material]).toEqual([geometry, material])
  expect((wood.material as THREE.MeshLambertMaterial).color.r).toBe(1)
  // (no more corners than a phone can take some five hundred times)
  expect(clod().getAttribute('position').count / 3).toBeLessThan(200)
})

it('keeps the dolls where there is no soldier, and puts everything back at the end', async () => {
  vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture())
  const were = [Stage3.prototype.ready, Stage3.prototype.blow, SiegeWorld.prototype.update, SiegeWorld.prototype.dispose]
  cleanup.push(trenches.mount!({ mode: 'siege' } as FeatureContext) as () => void)
  const inner = SiegeWorld.prototype.dispose
  const on = man()
  const m = match()
  followersOf(m)
  const scene = new THREE.Scene()
  const root = new THREE.Group()
  root.name = 'siege-bf-trench-lines'
  const dolls = ['Trench archers', 'Distant archers'].map((n) => Object.assign(new THREE.Object3D(), { name: n }))
  root.add(...dolls)
  scene.add(root)
  const asked: ((ok: boolean) => void)[] = []
  const crowd = { prepare: () => new Promise<boolean>((r) => void asked.push(r)) }
  const stage = { match: m, world: { ready: Promise.resolve() }, cut: null, h: { scene, crowd, heightAt: () => 0, reduceMotion: () => false } }
  await Stage3.prototype.ready.call(stage as unknown as Stage3)
  expect(scene.getObjectByName('siege-trench-gear')).toBeDefined()
  expect(dolls.map((d) => d.visible)).toEqual([false, false])
  asked.forEach((answer) => answer(false))
  await vi.waitFor(() => expect(dolls.map((d) => d.visible)).toEqual([true, true]))
  expect(on.trench(m)!.armed).toBe(false)
  on.undo()
  expect(scene.getObjectByName('siege-trench-gear')).toBeUndefined()
  expect(SiegeWorld.prototype.dispose).toBe(inner)
  cleanup.pop()!()
  expect([Stage3.prototype.ready, Stage3.prototype.blow, SiegeWorld.prototype.update, SiegeWorld.prototype.dispose]).toEqual(were)
  expect(plugin.id).toBe('siege-trench-archers')
})
