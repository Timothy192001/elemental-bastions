import { readFileSync } from 'node:fs'
import { Matrix4, Vector3, type SkinnedMesh } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { WALKER, fillLocomotion, makeWalkerState, noInput, stepWalker } from '../src/bases/walker/walker.ts'
import { keepParts, markParts } from '../src/game/body-parts.ts'
import { makeCaptainState } from '../src/game/captain.ts'
import { sculptHero } from '../src/game/hero-face.ts'
import { headLead } from '../src/game/life-motion.ts'
import { MotionBody } from '../src/game/motion-body.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import { fighter as library } from '../src/features/hero-locomotion-polish/testing.ts'
import * as settings from '../src/game/settings.ts'
import realism from '../src/features/astra-face-realism/register.ts'
import tracking from '../src/features/combat-eye-tracking/register.ts'
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import type { FeatureContext } from '../src/features/types.ts'

const dt = 1 / 60
const ctx = { phase: 'play', mode: 'duel', paused: false }
const up = new Vector3(0, 1, 0)
const faces: HeroFace[] = []
const find = HeroFace.find, step = FaceClock.prototype.step
let stop: () => void, undo: () => void

beforeEach(() => {
  ctx.mode = 'duel'
  ctx.phase = 'play'
  ctx.paused = false
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
  undo = realism.mount!(ctx as FeatureContext) as () => void
  stop = tracking.mount!(ctx as FeatureContext) as () => void
})

afterEach(() => {
  for (const f of faces.splice(0)) f.dispose()
  stop()
  undo()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  expect(HeroFace.find).toBe(find)
  expect(FaceClock.prototype.step).toBe(step)
})

async function fighter(name: string, turn = 0) {
  const raw = readFileSync(new URL('../public/models/forge/fighters/' + name + '.glb', import.meta.url))
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(raw).buffer, '')
  sculptHero(scene)
  const meshes = ['Skin', 'Eyes', 'Brows', 'Lashes'].map(n => scene.getObjectByName(n) as SkinnedMesh)
  keepParts(scene, markParts(meshes))
  scene.rotation.y = 1.7
  const pivot = scene.getObjectByName('Armature')!
  pivot.quaternion.setFromAxisAngle(up, turn)
  const face = HeroFace.find(scene, 26)!
  faces.push(face)
  return { face, eyes: meshes[1], pivot }
}

it.each(['fire', 'air', 'earth', 'stone', 'water'])('leads, then settles on the posed %s head', async name => {
  const { face, eyes, pivot } = await fighter(name, 0.15)
  const s = Object.assign(makeCaptainState(), { foeDist: 4, lookYaw: 0.45 })
  const before = pivot.quaternion.clone()
  const tick = () => face.update(dt, s)
  for (let i = 0; i < 9; i++) tick()
  expect(face.clock.weights.yaw).toBeGreaterThan(0.13)
  expect(face.clock.weights.yaw).toBeLessThanOrEqual(0.17)
  expect(pivot.quaternion.equals(before)).toBe(true)
  const eye = eyes.geometry.getAttribute('position')
  let front = 0
  for (let i = 1; i < eye.count; i++) if (eye.getZ(i) > eye.getZ(front)) front = i
  const x = eye.getX(front)
  pivot.quaternion.setFromAxisAngle(up, s.lookYaw)
  for (let i = 0; i < 20; i++) tick()
  expect(Math.abs(face.clock.weights.yaw)).toBeLessThan(0.03)
  expect(x - eye.getX(front)).toBeGreaterThan(0.0007)
  s.lookYaw = -0.6
  for (let i = 0; i < 10; i++) tick()
  expect(face.clock.weights.yaw).toBeLessThan(-0.13)
  for (let i = 0; i < 20; i++) {
    s.lookYaw = i % 2 ? Math.PI : -Math.PI
    tick()
  }
  expect(Math.abs(face.clock.weights.yaw)).toBeLessThan(0.03)
})

it('keeps two faces independent on shared input and leaves blinks and reactions intact', async () => {
  const a = (await fighter('fire')).face, b = (await fighter('air')).face
  const s = Object.assign(makeCaptainState(), { foeDist: 4 })
  for (let i = 0; i < 15; i++) {
    s.lookYaw = 0.5
    a.update(dt, s)
    s.lookYaw = -0.5
    b.update(dt, s)
  }
  expect(a.clock.weights.yaw).toBeGreaterThan(0.13)
  expect(b.clock.weights.yaw).toBeLessThan(-0.13)
  const frozen = a.clock.weights.yaw
  a.update(0, s)
  expect(a.clock.weights.yaw).toBe(frozen)
  s.hits++
  for (let i = 0; i < 5; i++) a.update(dt, s)
  expect(a.clock.mood).toBe('flinch')
  expect(a.clock.weights.lid).toBe(1)
  expect(Math.abs(a.clock.weights.yaw)).toBeLessThan(0.03)
  s.alive = false
  for (let i = 0; i < 60; i++) a.update(dt, s)
  expect(a.clock.weights.yaw).toBe(0)
  expect(a.clock.weights.lid).toBeGreaterThan(0.99)
})

it('respects reduced motion and ignores a camera bearing without a nearby opponent', async () => {
  const a = (await fighter('water')).face
  const s = Object.assign(makeCaptainState(), { lookYaw: 0.8, blocking: true })
  for (let i = 0; i < 30; i++) a.update(dt, s)
  expect(Math.abs(a.clock.weights.yaw)).toBeLessThan(0.03)
  stop()
  undo()
  vi.spyOn(settings, 'getSettings').mockReturnValue({ ...settings.getSettings(), reduceMotion: true })
  undo = realism.mount!(ctx as FeatureContext) as () => void
  stop = tracking.mount!(ctx as FeatureContext) as () => void
  const b = (await fighter('stone')).face
  s.foeDist = 2
  for (let i = 0; i < 30; i++) b.update(dt, s)
  expect(b.clock.weights.yaw).toBe(0)
  ctx.mode = 'city'
  const sprint = Object.assign(makeCaptainState(), { calm: true, speed: 7, turnRate: -2 })
  for (let i = 0; i < 15; i++) b.update(dt, sprint)
  expect(b.clock.weights.yaw).toBe(0)
})

it.each([24, 60, 120])('looks into a Base sprint turn at %i Hz, giving the head its share', async hz => {
  ctx.mode = 'city'
  ctx.phase = 'menu'
  const { face, pivot, eyes } = await fighter('fire')
  const s = Object.assign(makeCaptainState(), { calm: true, speed: 7, turnRate: -1 })
  const run = () => {
    for (let i = 0; i < hz / 4; i++) face.update(1 / hz, s)
    return face.clock.weights.yaw
  }
  expect(run()).toBeGreaterThan(0.13)
  const eye = eyes.geometry.attributes.position
  let tip = 0
  for (let i = 1; i < eye.count; i++) if (eye.getZ(i) > eye.getZ(tip)) tip = i
  const x = eye.getX(tip)
  pivot.quaternion.setFromAxisAngle(up, headLead(1, s.speed))
  expect(Math.abs(run())).toBeLessThan(0.025)
  expect(x - eye.getX(tip)).toBeGreaterThan(0.0007)
  pivot.quaternion.identity()
  s.turnRate = 8
  const right = run()
  expect(right).toBeLessThan(-0.14)
  expect(right).toBeGreaterThanOrEqual(-0.17)
  s.turnRate = -8
  face.update(0, s)
  expect(face.clock.weights.yaw).toBe(right)
  s.turnRate = 0
  expect(Math.abs(run())).toBeLessThan(0.025)
})

it('leaves the walk, actions and blinks alone, and clears the lead on leaving Base', async () => {
  ctx.mode = 'city'
  const a = (await fighter('water')).face
  const b = (await fighter('water')).face
  const s = Object.assign(makeCaptainState(), { calm: true, speed: WALKER.speed, turnRate: 2 })
  const control = Object.assign(makeCaptainState(), { calm: true })
  for (let i = 0; i < 90; i++) {
    a.update(dt, s)
    b.update(dt, control)
    expect(a.clock.weights).toEqual(b.clock.weights)
  }
  s.speed = 7
  let shut = false
  for (let i = 0; i < 300; i++) {
    a.update(dt, s)
    b.update(dt, control)
    const { lid, lower } = a.clock.weights
    expect(lid).toBe(b.clock.weights.lid)
    expect(lower).toBe(b.clock.weights.lower)
    if (lid === 1) shut = true
  }
  expect(shut).toBe(true)
  expect(a.clock.weights.yaw).toBeLessThan(-0.14)
  ctx.mode = 'duel'
  a.update(dt, s)
  b.update(dt, control)
  expect(a.clock.weights.yaw).toBe(b.clock.weights.yaw)
  ctx.mode = 'city'
  ctx.paused = true
  a.update(dt, s)
  b.update(dt, control)
  expect(a.clock.weights.yaw).toBe(b.clock.weights.yaw)
  ctx.paused = false
  for (const state of [{ grounded: false }, { dodging: true }, { blocking: true }, { comboStep: 0 }]) {
    const both = { ...s, ...state }
    a.update(dt, both)
    b.update(dt, { ...both, speed: 0 })
    expect(a.clock.weights.yaw).toBe(b.clock.weights.yaw)
  }
})

it('follows the actual turn sign through both directions of a running curve', async () => {
  ctx.mode = 'city'
  const { face } = await fighter('air')
  const lib = library('air')
  const drive = new MotionDrive(new MotionBody(face.root, lib.rest, lib))
  const walk = makeWalkerState(0, 0)
  const input = Object.assign(noInput(), { moveY: 1, sprint: true })
  const s = Object.assign(makeCaptainState(), { calm: true })
  const matrix = new Matrix4()
  let camera = 0
  for (const turn of [0, 1, -1]) {
    let yaw = 0
    for (let i = 0; i < 90; i++) {
      camera += turn * dt
      stepWalker(walk, input, camera, [], dt)
      fillLocomotion(walk, camera, 0, s)
      matrix.makeRotationY(walk.yaw).setPosition(walk.x, 0, walk.z)
      drive.follow(matrix.elements, dt)
      drive.update(dt, s)
      face.update(dt, s)
      if (i >= 30) yaw += face.clock.weights.yaw / 60
    }
    expect(walk.speed).toBeGreaterThan(6.8)
    if (turn) expect(turn * yaw).toBeGreaterThan(0.04)
  }
})

it.each(['duel', 'city'])('keeps the moving skeleton and live face under 6,000 bytes per tick in %s', async mode => {
  ctx.mode = mode
  const { face } = await fighter('fire')
  const lib = library('fire')
  const drive = new MotionDrive(new MotionBody(face.root, lib.rest, lib))
  const s = Object.assign(makeCaptainState(), mode === 'city'
    ? { calm: true, speed: 7, turnRate: 1 }
    : { foeDist: 4, speed: 5 })
  const matrix = new Matrix4().elements
  const run = () => {
    for (let i = 0; i < 240; i++) {
      matrix[14] += dt * s.speed
      drive.follow(matrix, dt)
      s.lookYaw = 0.55 * Math.sin(i * Math.PI / 60)
      drive.update(dt, s)
      face.update(dt, s)
    }
  }
  for (let i = 0; i < 20; i++) run()
  const samples: number[] = []
  for (let i = 0; i < 33 && samples.length < 11; i++) {
    const before = process.memoryUsage().heapUsed
    run()
    const bytes = process.memoryUsage().heapUsed - before
    if (bytes > 0) samples.push(bytes / 240)
  }
  expect(samples).toHaveLength(11)
  const median = samples.sort((a, b) => a - b)[5]
  console.info('Motion, skeleton and gaze', mode, Math.round(median), 'bytes/tick')
  expect(median).toBeLessThan(6000)
}, 60_000)
