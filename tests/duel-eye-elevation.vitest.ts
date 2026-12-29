import { readFileSync } from 'node:fs'
import { Matrix4, type SkinnedMesh } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { keepParts, markParts } from '../src/game/body-parts.ts'
import { makeCaptainState } from '../src/game/captain.ts'
import { sculptHero } from '../src/game/hero-face.ts'
import { KitRunner } from '../src/game/kit-run.ts'
import { MotionBody } from '../src/game/motion-body.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import { heightAt } from '../src/game/terrain.ts'
import * as settings from '../src/game/settings.ts'
import expression from '../src/features/astra-dynamic-facial-expressions/register.ts'
import realism from '../src/features/astra-face-realism/register.ts'
import horizontal from '../src/features/combat-eye-tracking/register.ts'
import elevation from '../src/features/duel-eye-elevation/register.ts'
import blink from '../src/features/eye-blink-frame-coverage/register.ts'
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import { fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'

const dt = 1 / 60
const ctx = { phase: 'play', mode: 'trial2' }
const faces: HeroFace[] = []
const cleanup: (() => void)[] = []
const { find } = HeroFace, { step } = FaceClock.prototype, { clear } = KitRunner.prototype

beforeEach(() => {
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
  ctx.mode = 'trial2'
})

afterEach(() => {
  for (const f of faces.splice(0)) f.dispose()
  for (const off of cleanup.splice(0).reverse()) off()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  expect(HeroFace.find).toBe(find)
  expect(FaceClock.prototype.step).toBe(step)
  expect(KitRunner.prototype.clear).toBe(clear)
})

async function wear(name: string) {
  const raw = readFileSync('public/models/forge/fighters/' + name + '.glb')
  const { scene: root } = await new GLTFLoader().parseAsync(Uint8Array.from(raw).buffer, '')
  sculptHero(root)
  keepParts(root, markParts(['Skin', 'Eyes', 'Brows', 'Lashes'].map(n => root.getObjectByName(n) as SkinnedMesh)))
  const face = HeroFace.find(root, 26)!
  faces.push(face)
  return { face, alive: true, x: 0, z: 0, mv: { y: 0 }, figure: { anim: { root } } }
}

async function duel() {
  // Exercise the actual wrapper order without constructing the effects pool.
  const reset = vi.spyOn(KitRunner.prototype, 'clear').mockImplementation(() => {})
  for (const p of [expression, realism, horizontal, elevation, blink]) {
    cleanup.push(p.mount!(ctx as FeatureContext) as () => void)
  }
  const a = await wear('fire'), b = await wear('water')
  b.z = 3
  b.mv.y = 1.2
  const pair = [a, b]
  KitRunner.prototype.clear.call({ host: { units: () => pair } } as unknown as KitRunner)
  expect(reset).toHaveBeenCalledOnce()
  const s = Object.assign(makeCaptainState(), { foeDist: 3, lookYaw: 0.4 })
  function tick(who: typeof a, seconds = dt) {
    s.baseY = heightAt(who.x, who.z)
    s.height = who.mv.y
    who.face.update(seconds, s)
    return who.face.clock.weights
  }
  return { a, b, pair, s, tick }
}

it('moves both irises in opposite directions on shared input and preserves full blinks', async () => {
  const { a, b, tick, s } = await duel()
  const eyes = a.face.root.getObjectByName('Eyes') as SkinnedMesh
  const p = eyes.geometry.attributes.position
  let tip = 0
  for (let i = 1; i < p.count; i++) if (p.getZ(i) > p.getZ(tip)) tip = i
  const y = p.getY(tip)
  for (let i = 0; i < 18; i++) {
    tick(a)
    tick(b)
  }
  expect(eyes.geometry.attributes.position.getY(tip) - y).toBeGreaterThan(0.0006)
  expect(a.face.clock.weights.yaw).toBeGreaterThan(0.12)
  expect(a.face.clock.weights.pitch).toBeGreaterThan(0.075)
  expect(b.face.clock.weights.pitch).toBeLessThan(-0.095)
  const held = { ...a.face.clock.weights }
  b.mv.y = -1
  expect(tick(a, 0)).toEqual(held)
  b.mv.y = 1.2
  for (let i = 0; i < 150 && !a.face.clock.blinks; i++) tick(a, 1 / 24)
  expect(a.face.clock.blinks).toBe(1)
  tick(a, 1 / 24)
  expect(tick(a, 1 / 24)).toMatchObject({ lid: 1, lower: 0 })
  s.hits++
  expect(Math.abs(tick(a).pitch)).toBeLessThan(0.025)
})

it('releases on target loss, behind the shoulder and in groups, and skips Base', async () => {
  const { a, b, pair, tick, s } = await duel()
  const settle = () => {
    for (let i = 0; i < 24; i++) tick(a)
    return a.face.clock.weights.pitch
  }
  expect(settle()).toBeGreaterThan(0.07)
  s.lookYaw = Math.PI
  expect(Math.abs(settle())).toBeLessThan(0.025)
  s.lookYaw = 0
  expect(settle()).toBeGreaterThan(0.07)
  b.alive = false
  expect(Math.abs(settle())).toBeLessThan(0.025)
  b.alive = true
  pair.push(b)
  expect(Math.abs(settle())).toBeLessThan(0.025)
  pair.pop()
  ctx.mode = 'city'
  expect(Math.abs(settle())).toBeLessThan(0.025)
})

it('respects reduced motion', async () => {
  vi.spyOn(settings, 'getSettings').mockReturnValue({ ...settings.getSettings(), reduceMotion: true })
  const { a, tick } = await duel()
  for (let i = 0; i < 20; i++) expect(tick(a).pitch).toBe(0)
})

it('keeps motion, skeleton and the layered gaze clock under 6,000 bytes per tick', async () => {
  const { a, b, s, tick } = await duel()
  const lib = fighter('fire')
  const drive = new MotionDrive(new MotionBody(a.face.root, lib.rest, lib))
  const matrix = new Matrix4().elements
  s.speed = 5
  s.baseY = heightAt(0, 0)
  // Measure the full motion drive and the face clock it feeds. The
  // separate vertex writer is exercised by the geometry test above.
  // A short batch still spans a full rise and fall but is less likely
  // to straddle garbage collection in the parallel test run.
  const ticks = 120
  const run = () => {
    for (let i = 0; i < ticks; i++) {
      b.mv.y = 0.8 * Math.sin(i * Math.PI / 60)
      matrix[14] += dt * s.speed
      drive.follow(matrix, dt)
      drive.update(dt, s)
      a.face.clock.step(dt, s)
    }
  }
  tick(a)
  for (let i = 0; i < 100; i++) run()
  expect(a.face.clock.weights.pitch).toBeLessThan(-0.03)
  const samples: number[] = []
  for (let i = 0; i < 33 && samples.length < 11; i++) {
    const before = process.memoryUsage().heapUsed
    run()
    const bytes = process.memoryUsage().heapUsed - before
    if (bytes > 0) samples.push(bytes / ticks)
  }
  expect(samples).toHaveLength(11)
  const median = samples.sort((x, y) => x - y)[5]
  console.info('Motion, skeleton and layered gaze clock', Math.round(median), 'bytes/tick')
  expect(median).toBeLessThan(6000)
}, 60_000)
