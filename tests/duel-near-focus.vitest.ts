import { readFileSync } from 'node:fs'
import type { SkinnedMesh } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { keepParts, markParts } from '../src/game/body-parts.ts'
import { makeCaptainState } from '../src/game/captain.ts'
import { sculptHero } from '../src/game/hero-face.ts'
import * as settings from '../src/game/settings.ts'
import realism from '../src/features/astra-face-realism/register.ts'
import tracking from '../src/features/combat-eye-tracking/register.ts'
import plugin from '../src/features/duel-near-focus/register.ts'
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import type { FeatureContext } from '../src/features/types.ts'

const ctx = { mode: 'duel', phase: 'play' }
const dt = 1 / 60
const faces: HeroFace[] = []
const { update, dispose } = HeroFace.prototype
let undo: (() => void)[]
beforeEach(() => {
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
  ctx.mode = 'duel'
  undo = [realism, tracking, plugin].map(p => p.mount!(ctx as FeatureContext) as () => void)
})
afterEach(() => {
  for (const face of faces.splice(0)) face.dispose()
  for (const stop of undo.reverse()) stop()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  expect(HeroFace.prototype.update).toBe(update)
  expect(HeroFace.prototype.dispose).toBe(dispose)
})

async function rig(name: string) {
  const raw = readFileSync(new URL('../public/models/forge/fighters/' + name + '.glb', import.meta.url))
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(raw).buffer, '')
  sculptHero(scene)
  const meshes = ['Skin', 'Eyes', 'Brows', 'Lashes'].map(n => scene.getObjectByName(n) as SkinnedMesh)
  keepParts(scene, markParts(meshes))
  const face = HeroFace.find(scene, 26)!
  faces.push(face)
  const state = Object.assign(makeCaptainState(), { foeDist: 1.2 })
  const part = face['worn'].find(p => p.morphs.yaw)!
  const { verts, move } = part.morphs.yaw!
  // Measure the actual front of each eye. Pitch and lid motion do not move x.
  const eye = (sign: number) => {
    let front = -1
    for (let j = 0; j < verts.length; j++) {
      if (part.base[verts[j] * 3] * sign > 0 && (front < 0 || move[j * 3] > move[front * 3])) front = j
    }
    const i = verts[front]
    return () => (part.own.position.getX(i) - part.base[i * 3]) / move[front * 3]
  }
  const left = eye(1), right = eye(-1)
  const run = (n: number) => {
    for (let i = 0; i < n; i++) face.update(dt, state)
    return (right() - left()) / 2
  }
  return { face, state, run, left, right, part }
}

it.each(['fire', 'air', 'earth', 'stone', 'water'])('focuses the %s eyes at the opponent while preserving their midpoint', async name => {
  const { state, run, left, right, part } = await rig(name)
  state.lookYaw = 0.05
  const beginning = run(1)
  const near = run(36)
  expect(beginning).toBeGreaterThan(0)
  expect(beginning).toBeLessThan(near / 2)
  expect(near * state.foeDist).toBeGreaterThan(0.022)
  expect(near * state.foeDist).toBeLessThan(0.04)
  expect((left() + right()) / 2).toBeCloseTo(part.shown.yaw, 5)
  state.foeDist *= 2
  expect(run(40)).toBeCloseTo(near / 2, 4)
  state.lookYaw = 0.8
  run(12)
  expect(Math.max(Math.abs(left()), Math.abs(right()))).toBeLessThanOrEqual(0.17001)
  state.foeDist = 8
  expect(run(1)).toBeCloseTo(0, 5)
})

it('holds through hit-stop, leaves a full blink intact and restores the exact pose on teardown', async () => {
  const { face, state, run, part } = await rig('stone')
  run(30)
  const frozen = part.own.position.array.slice()
  for (let i = 0; i < 30; i++) face.update(0, state)
  expect(part.own.position.array).toEqual(frozen)
  face.clock['nextBlink'] = 0
  expect(run(5)).toBeGreaterThan(0.01)
  expect(part.shown.lid).toBe(1)
  undo.pop()!()
  expect(run(0)).toBeCloseTo(0, 5)
})

it('lets go on impact, behind the shoulder, in other modes and with reduced motion', async () => {
  const { run, state } = await rig('fire')
  expect(run(30)).toBeGreaterThan(0.01)
  state.hits++
  expect(run(1)).toBeCloseTo(0, 5)
  state.lookYaw = Math.PI
  expect(run(35)).toBeCloseTo(0, 5)
  state.lookYaw = 0
  ctx.mode = 'city'
  expect(run(10)).toBeCloseTo(0, 5)
  ctx.mode = 'trial2'
  expect(run(25)).toBeGreaterThan(0.01)
  undo.pop()!()
  vi.spyOn(settings, 'getSettings').mockReturnValue({ ...settings.getSettings(), reduceMotion: true })
  undo.push(plugin.mount!(ctx as FeatureContext) as () => void)
  expect(run(25)).toBeCloseTo(0, 5)
})

it('can change distance without accumulating offsets on a still face', async () => {
  const { face, state, run, part } = await rig('air')
  const near = run(40)
  vi.spyOn(face.clock, 'step').mockReturnValue(face.clock.weights)
  const version = part.own.normal.version
  for (let i = 0; i < 20; i++) {
    state.foeDist = 2.4
    expect(run(35)).toBeCloseTo(near / 2, 4)
    state.foeDist = 1.2
    expect(run(35)).toBeCloseTo(near, 4)
  }
  expect(part.own.normal.version).toBe(version)
  state.foeDist = Infinity
  expect(run(1)).toBeCloseTo(0, 5)
})
