import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { Ribbon } from '../src/features/astra-ref-ribbon-speed/effects.ts'
import { LENGTH, Sash as Chain } from '../src/features/astra-ref-ribbon-speed/physics.ts'
import strip from '../src/features/astra-ref-ribbon-speed/register.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import { sashPicture, pattern, LONG, WIDE } from '../src/features/hero-waist-sash/picture.ts'
import plugin from '../src/features/hero-waist-sash/register.ts'
import { COLS, ROWS, SASH, TAILS } from '../src/features/hero-waist-sash/rules.ts'
import { CORNERS, Tails } from '../src/features/hero-waist-sash/tails.ts'
import type { FeatureContext } from '../src/features/types.ts'

const names = ['pelvis', 'spine_01', 'Head', 'thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r']
const lib = fighter('fire')

/** The real skeleton on the real stride, with the strip's own chain at its hip. */
function walkWith(each: (tails: Tails, h: TestHero, i: number) => void, hz: number, seconds: number, ahead: number, sprint: boolean) {
  const h = new TestHero(lib, false), chain = new Chain(), tails = new Tails()
  for (let i = 0; i < seconds * hz; i++) {
    h.frame(i / hz < 0.8 ? 0 : ahead, 0, sprint, 1 / hz)
    names.forEach((n, k) => h.at(n).toArray(tails.joints, k * 3))
    chain.anchor.x = tails.joints[0]
    chain.anchor.y = tails.joints[1]
    chain.anchor.z = tails.joints[2]
    chain.step(1 / hz, h.drive.place.vx, h.drive.place.vz)
    tails.step(1 / hz, { points: chain.points, link: LENGTH })
    each(tails, h, i)
  }
}
/** A corner of a tail. */
const corner = (t: Tails, tail: number, r: number, c = (COLS - 1) / 2, of = t.position) => new THREE.Vector3().fromArray(of, (tail * ROWS * COLS + r * COLS + c) * 3)

describe('the cloth', () => {
  it.each([30, 60, 120])('hangs standing, streams at a sprint, never tears and jumps nowhere at %i Hz', (hz) => {
    let hang = 0, behind = 0, jolt = 0, long = 0
    const last = [new THREE.Vector3(), new THREE.Vector3()], pelvis = new THREE.Vector3()
    walkWith((t, h, i) => {
      expect(t.position.every(Number.isFinite) && t.normal.every(Number.isFinite)).toBe(true)
      const hips = h.at('pelvis')
      for (const s of [0, 1]) {
        let l = 0
        for (let r = 1; r < ROWS - 1; r++) l += corner(t, s, r).distanceTo(corner(t, s, r - 1))
        long = Math.max(long, l / TAILS[s].length)
        const tip = corner(t, s, ROWS - 1).sub(hips)
        // (against the body, frame by frame: a tip that is thrown about by a leg would show here)
        if (i / hz > 0.3) jolt = Math.max(jolt, tip.distanceTo(last[s]) * Math.min(1, hz / 60))
        last[s].copy(tip)
      }
      pelvis.copy(hips)
      const tip = corner(t, 0, ROWS - 1).sub(hips)
      if (i === Math.round(0.7 * hz)) hang = tip.y
      if (i === Math.round(2.6 * hz)) behind = tip.z
    }, hz, 2.7, 1, true)
    expect(hang).toBeLessThan(-0.5)
    expect(behind).toBeLessThan(-0.45)
    expect(long).toBeLessThan(1.08)
    expect(jolt).toBeLessThan(0.16)
  })

  it('stays out of the legs, off the floor and on the belt, standing, walking and at a run', () => {
    const a = new THREE.Vector3(), b = new THREE.Vector3(), near = new THREE.Vector3(), leg = new THREE.Line3()
    let inside = 0, all = 0, deepest = 0, low = Infinity, knot = 0
    for (const [ahead, sprint] of [[0, false], [0.41, false], [1, false], [1, true]] as const) walkWith((t, h, i) => {
      if (i < 20) return
      for (const s of ['_l', '_r']) for (const [from, to, r] of [['thigh', 'calf', 0.075], ['calf', 'foot', 0.05]] as const) {
        leg.set(h.at(from + s), h.at(to + s))
        for (const tail of [0, 1]) for (let row = 1; row < ROWS; row++) {
          leg.closestPointToPoint(a.copy(corner(t, tail, row)), true, near)
          all++
          const deep = r - a.distanceTo(near)
          if (deep > 0) inside++
          deepest = Math.max(deepest, deep)
        }
      }
      for (const tail of [0, 1]) for (let row = 0; row < ROWS; row++) low = Math.min(low, corner(t, tail, row).y)
      knot = Math.max(knot, Math.abs(corner(t, 0, 0).distanceTo(b.copy(h.at('pelvis'))) - Math.sqrt(SASH.left ** 2 + SASH.up ** 2 + SASH.back ** 2)))
    }, 60, 2.4, ahead, sprint)
    expect(inside / all).toBeLessThan(0.002)
    expect(deepest).toBeLessThan(0.04)
    expect(low).toBeGreaterThan(0)
    expect(knot).toBeLessThan(0.03)
  })

  it('faces the way its triangles are wound, or the sun would light it from behind', () => {
    let wrong = 0, count = 0
    walkWith((t, _h, i) => {
      if (i % 40) return
      const p = [0, 1, 2].map(() => new THREE.Vector3()), n = new THREE.Vector3()
      for (let k = 0; k < t.index.length; k += 3) {
        p.forEach((v, c) => v.fromArray(t.position, t.index[k + c] * 3))
        const face = p[1].sub(p[0]).cross(p[2].sub(p[0]))
        if (face.lengthSq() < 1e-14) continue
        count++
        if (face.dot(n.fromArray(t.normal, t.index[k] * 3)) <= 0) wrong++
      }
    }, 60, 2.4, 1, true)
    expect(count).toBeGreaterThan(2000)
    expect(wrong / count).toBeLessThan(0.01)
    expect(new Tails().position.length).toBe(CORNERS * 3)
  })
})

it('gives each element a picture of its own, with trim, stitches and a band', () => {
  const seen = (['fire', 'water', 'earth', 'air'] as const).map((el) => {
    const d = sashPicture(el)
    expect(d.length).toBe(WIDE * LONG * 4)
    let thread = 0
    for (let x = 0; x < 64; x++) for (let y = 0; y < 32; y++) if (pattern(el, x / 64, y / 32)) thread++
    expect(thread / 2048).toBeGreaterThan(0.2)
    expect(thread / 2048).toBeLessThan(0.7)
    return d.join()
  })
  expect(new Set(seen).size).toBe(4)
})

function stage(home: boolean) {
  const scene = new THREE.Scene(), h = new TestHero(lib, home), figure = new THREE.Group()
  if (home) {
    h.holder.name = 'base-hero-test'
    scene.add(h.holder)
  } else {
    figure.add(h.holder, Object.assign(new THREE.Group(), { name: 'ring' }))
    scene.add(figure)
  }
  const light = { marksU: { value: new THREE.Vector4(1, 0, 0, 0) }, rimU: { value: new THREE.Vector4() }, fadeU: { value: 0.5 }, groundU: { value: 0x123456 } }
  Object.assign(h.drive.body.root.userData, light)
  const field = home ? new THREE.Scene() : scene
  const camera = new THREE.PerspectiveCamera()
  const ctx = { mode: home ? 'city' : 'duel', phase: home ? 'menu' : 'play', camera, scene: field, player: () => figure.position } as unknown as FeatureContext
  const args = [null, scene, camera, null, null, null] as unknown as Parameters<THREE.Scene['onBeforeRender']>
  const frame = () => {
    ;(home ? h.holder : figure).position.z += 5.2 / 60
    scene.updateMatrixWorld(true)
    h.state.speed = 5.2
    h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
    h.drive.wish(0, 1, true)
    h.drive.update(1 / 60, h.state)
    scene.updateMatrixWorld(true)
    scene.onBeforeRender(...args)
    scene.onAfterRender(...args)
  }
  return { scene, field, ctx, frame, h, light }
}

it.each([true, false])('takes the place of the flat strip and gives it back (home %s)', (home) => {
  const { scene, field, ctx, frame, light } = stage(home)
  const step = Ribbon.prototype.step
  const offStrip = strip.mount!(ctx)
  const off = plugin.mount!(ctx)
  // Behind the loading screen already, so that its shader is made there.
  const cloth = field.getObjectByName('hero-waist-sash') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  const old = field.getObjectByName('sprint-sash')!
  expect(cloth.material.isMeshStandardMaterial && cloth.castShadow && cloth.receiveShadow).toBe(true)
  const key = cloth.material.customProgramCacheKey()
  expect(key).toMatch(/eb-marks.*eb-rim.*eb-arena/)
  for (let i = 0; i < 30; i++) frame()
  expect(scene.getObjectByName('hero-waist-sash')).toBe(cloth)
  expect(cloth.parent!.visible && cloth.visible && !old.visible).toBe(true)
  // The body's own marks and fade reach it, with the same shader.
  const sh = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '', fragmentShader: '' }
  cloth.material.onBeforeCompile(sh as never, null as never)
  expect(sh.uniforms.uMarks.value).toBe(light.marksU.value)
  expect(sh.uniforms.uCapFade.value).toBe(0.5)
  expect(cloth.material.customProgramCacheKey()).toBe(key)
  strip.onModeChange!(ctx, 'menu')
  expect(scene.getObjectByName('hero-waist-sash')).toBeUndefined()
  off?.()
  expect(old.visible).toBe(true)
  expect(cloth.parent).toBeNull()
  expect(Ribbon.prototype.step).toBe(step)
  offStrip?.()
})

it('makes next to no garbage', () => {
  const h = new TestHero(lib, false), chain = new Chain(), tails = new Tails()
  h.frame(1, 0, true)
  names.forEach((n, k) => h.at(n).toArray(tails.joints, k * 3))
  const link = { points: chain.points, link: LENGTH }
  chain.step(1 / 60, 0, 6)
  for (let i = 0; i < 3000; i++) tails.step(1 / 60, link)
  const used = () => process.memoryUsage().heapUsed
  const rows: number[] = []
  // (a stretch in which the collector ran shrank the heap: it says nothing)
  for (let k = 0; k < 40; k++) {
    const from = used()
    for (let i = 0; i < 200; i++) tails.step(1 / 60, link)
    const by = (used() - from) / 200
    if (by >= 0) rows.push(by)
  }
  rows.sort((a, b) => a - b)
  const bytes = rows[rows.length >> 1]
  console.log(`sash: ${bytes.toFixed(0)} bytes a tick`)
  expect(bytes).toBeLessThan(300)
})

it('uses only our own names', () => {
  for (const f of ['register', 'rules', 'tails', 'picture']) {
    expect(readFileSync(`src/features/hero-waist-sash/${f}.ts`, 'utf8')).not.toMatch(/avatar|\bbend(?:er|ers|ing|s)?\b/i)
  }
})
