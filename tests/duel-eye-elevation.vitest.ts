import { readFileSync } from 'node:fs'
import { Matrix4, type SkinnedMesh } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { keepParts, markParts } from '../src/game/body-parts.ts'
import { makeCaptainState } from '../src/game/captain.ts'
import { COMBOS } from '../src/game/combo.ts'
import { sculptHero } from '../src/game/hero-face.ts'
import { KitRunner } from '../src/game/kit-run.ts'
import { MotionBody } from '../src/game/motion-body.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import { REACT } from '../src/game/react.ts'
import { heightAt } from '../src/game/terrain.ts'
import * as settings from '../src/game/settings.ts'
import refocus from '../src/features/astra-combat-refocus/register.ts'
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
  return {
    face, alive: true, x: 0, z: 0, mv: { y: 0 }, figure: { anim: { root } },
    yaw: 0, radius: 0.4, reach: 2.35, role: 'bot', faction: name, downT: -1, swing: -1, swingStep: 0, stunT: 0,
    combo: { step: -1, t: 0 },
  }
}

async function duel() {
  // Exercise the actual wrapper order without constructing the effects pool.
  const reset = vi.spyOn(KitRunner.prototype, 'clear').mockImplementation(() => {})
  for (const p of [refocus, expression, realism, horizontal, elevation, blink]) {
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
    s.downT = who.downT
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

it.each([24, 60, 120])('follows the fall and recovery without snapping at %i Hz', async hz => {
  const { a, b, s, tick } = await duel()
  const { fall, lie, rise } = REACT.down
  s.foeDist = b.z = 7
  b.mv.y = heightAt(a.x, a.z) - heightAt(b.x, b.z)
  s.lookYaw = 0
  for (let i = 0; i < hz / 4; i++) tick(a, 1 / hz)
  const level = a.face.clock.weights.pitch
  let halfway = 0, low = 0
  for (let i = 0; i <= Math.ceil((fall + lie + rise) * hz); i++) {
    b.downT = i / hz
    const pitch = tick(a, 1 / hz).pitch
    if (!i) expect(Math.abs(pitch - level)).toBeLessThan(0.01)
    if (i === Math.round(hz * fall / 2)) halfway = pitch
    if (i === Math.round(hz * (fall + lie / 2))) {
      low = pitch
      expect(tick(a, 0).pitch).toBe(low)
    }
    expect(pitch).toBeGreaterThanOrEqual(-0.13)
  }
  expect(halfway).toBeLessThan(level - 0.01)
  expect(low).toBeLessThan(halfway - 0.04)
  expect(low).toBeLessThan(-0.095)
  expect(Math.abs(a.face.clock.weights.pitch)).toBeLessThan(0.03)
})

it('tracks relative height through a knockdown without bracing for a cancelled swing', async () => {
  const { a, b, s, tick } = await duel()
  s.foeDist = b.z = 1.7
  b.mv.y = heightAt(a.x, a.z) - heightAt(b.x, b.z)
  b.yaw = Math.PI
  b.swing = 0.15
  b.downT = 0
  expect(tick(a, 1 / 24).press).toBeLessThan(0.61)
  b.downT = REACT.down.fall
  const settle = () => {
    for (let i = 0; i < 18; i++) tick(a)
    return a.face.clock.weights.pitch
  }
  expect(settle()).toBeLessThan(-0.095)
  s.lookYaw = Math.PI
  expect(Math.abs(settle())).toBeLessThan(0.025)
  s.lookYaw = 0
  b.mv.y += 1.8
  expect(settle()).toBeGreaterThan(0.07)
  b.mv.y -= 1.8
  // The recovering fighter's face can refocus before they stand.
  a.downT = b.downT = REACT.down.fall + REACT.down.lie
  s.stunned = true
  expect(Math.abs(settle())).toBeLessThan(0.025)
  b.downT = -1
  expect(settle()).toBeGreaterThan(0.07)
  expect(s.downT).toBe(a.downT)
  expect(s.stunned).toBe(true)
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

it('tightens only the watching face before contact and releases after a miss', async () => {
  const { a, b, s, tick } = await duel()
  s.foeDist = b.z = 1.7
  b.mv.y = 0
  b.yaw = Math.PI
  for (let i = 0; i < 42; i++) { tick(a); tick(b) }
  const rest = a.face.info.weights
  // The same state feeds both faces. Only the opponent sees a threat.
  for (let i = 0; i < 10; i++) {
    b.swing = i * dt
    tick(b)
    tick(a)
  }
  expect(b.face.info.weights.press).toBeCloseTo(rest.press, 1)
  const tense = a.face.info.weights
  expect(tense.lid).toBeGreaterThan(rest.lid + 0.12)
  expect(tense.inner).toBeLessThan(rest.inner - 0.12)
  expect(tense.press).toBeGreaterThan(rest.press + 0.2)
  expect(tick(a, 0).press).toBeCloseTo(tense.press)
  b.swing = 0.22
  expect(tick(a).press).toBeGreaterThan(rest.press + 0.1)
  for (let i = 0; i < 20; i++) tick(a)
  expect(a.face.info.weights.press).toBeCloseTo(rest.press, 1)

  // A player's later kick is still coming when a lone swing would be over.
  a.role = 'player'
  a.combo.step = 3
  a.combo.t = a.swing = COMBOS.fire[3].hitAt - 0.03
  expect(tick(b, 1 / 24).press).toBeGreaterThan(rest.press + 0.15)
  s.hits++
  tick(b)
  expect(b.face.clock.mood).toBe('flinch')
  expect(b.face.clock.weights.inner).toBeGreaterThan(0)
})

it('ignores swings outside the sight line, reach, active window or duel', async () => {
  const { a, b, pair, s, tick } = await duel()
  s.foeDist = b.z = 1.7
  b.mv.y = 0
  b.swing = 0.14
  const relaxed = () => expect(tick(a, 1 / 24).press).toBeLessThanOrEqual(0.61)
  for (let i = 0; i < 18; i++) relaxed() // facing away
  b.yaw = Math.PI
  s.foeDist = b.z = 5
  relaxed()
  s.foeDist = b.z = 1.7
  b.mv.y = 2
  relaxed()
  b.mv.y = 0
  s.lookYaw = Math.PI
  relaxed()
  s.lookYaw = 0
  b.stunT = 0.2
  relaxed()
  b.stunT = 0
  b.swing = 0.19
  relaxed()
  b.swing = 0.14
  pair.push(b)
  relaxed()
  pair.pop()
  s.blocking = true
  relaxed()
  s.blocking = false
  ctx.mode = 'city'
  relaxed()
  ctx.mode = 'duel'
  expect(tick(a, 1 / 24).press).toBeGreaterThan(0.75)
  for (let i = 0; i < 150 && !a.face.clock.blinks; i++) tick(a, 1 / 24)
  tick(a, 1 / 24)
  expect(tick(a, 1 / 24)).toMatchObject({ lid: 1, lower: 0 })
})

it('respects reduced motion', async () => {
  vi.spyOn(settings, 'getSettings').mockReturnValue({ ...settings.getSettings(), reduceMotion: true })
  const { a, b, s, tick } = await duel()
  s.foeDist = b.z = 1.7
  b.yaw = Math.PI
  b.mv.y = 0.4
  b.swing = 0.15
  for (let i = 0; i < 20; i++) {
    if (i === 10) b.downT = REACT.down.fall
    expect(tick(a).pitch).toBe(0)
    expect(a.face.clock.weights.press).toBeLessThanOrEqual(0.61)
  }
})

it('keeps motion, skeleton and the layered gaze clock under 6,000 bytes per tick', async () => {
  const { a, b, s, tick } = await duel()
  const lib = fighter('fire')
  const drive = new MotionDrive(new MotionBody(a.face.root, lib.rest, lib))
  const matrix = new Matrix4().elements
  s.speed = 5
  s.foeDist = b.z = 2
  b.yaw = Math.PI
  s.baseY = heightAt(0, 0)
  // Measure the full motion drive and the face clock it feeds. The
  // separate vertex writer is exercised by the geometry test above.
  // A short batch still spans a full rise and fall but is less likely
  // to straddle garbage collection in the parallel test run.
  const ticks = 120
  const run = () => {
    for (let i = 0; i < ticks; i++) {
      b.swing = (i % 24) * dt
      b.downT = i < 90 ? i * dt : -1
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
