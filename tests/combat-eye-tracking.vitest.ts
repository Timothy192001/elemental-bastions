import { readFileSync } from 'node:fs'
import { Matrix4, Vector3, type SkinnedMesh } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { keepParts, markParts } from '../src/game/body-parts.ts'
import { makeCaptainState } from '../src/game/captain.ts'
import { sculptHero } from '../src/game/hero-face.ts'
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
const ctx = { phase: 'play', mode: 'duel' } as FeatureContext
const up = new Vector3(0, 1, 0)
const faces: HeroFace[] = []
const find = HeroFace.find, step = FaceClock.prototype.step
let stop: () => void, undo: () => void

beforeEach(() => {
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
  undo = realism.mount!(ctx) as () => void
  stop = tracking.mount!(ctx) as () => void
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
  undo = realism.mount!(ctx) as () => void
  stop = tracking.mount!(ctx) as () => void
  const b = (await fighter('stone')).face
  s.foeDist = 2
  for (let i = 0; i < 30; i++) b.update(dt, s)
  expect(b.clock.weights.yaw).toBe(0)
})

it('keeps the moving skeleton and live face together under 6,000 bytes per tick', async () => {
  const { face } = await fighter('fire')
  const lib = library('fire')
  const drive = new MotionDrive(new MotionBody(face.root, lib.rest, lib))
  const s = Object.assign(makeCaptainState(), { foeDist: 4, speed: 5 })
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
  console.info('Motion, skeleton and gaze', Math.round(median), 'bytes/tick')
  expect(median).toBeLessThan(6000)
}, 60_000)
