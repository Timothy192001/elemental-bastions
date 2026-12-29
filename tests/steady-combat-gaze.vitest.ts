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
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import plugin from '../src/features/steady-combat-gaze/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const dt = 1 / 60
const ctx = { phase: 'play', mode: 'duel' } as FeatureContext
const faces: HeroFace[] = []
const cleanup: (() => void)[] = []
const find = HeroFace.find, step = FaceClock.prototype.step

beforeEach(() => {
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
})

afterEach(() => {
  for (const face of faces.splice(0)) face.dispose()
  for (const off of cleanup.splice(0).reverse()) off()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  expect(FaceClock.prototype.step).toBe(step)
  expect(HeroFace.find).toBe(find)
})

async function fighter(name: string, dip: number) {
  const raw = readFileSync('public/models/forge/fighters/' + name + '.glb')
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(raw).buffer, '')
  sculptHero(scene)
  const parts = ['Skin', 'Eyes', 'Brows', 'Lashes'].map(n => scene.getObjectByName(n) as SkinnedMesh)
  keepParts(scene, markParts(parts))
  const pivot = scene.getObjectByName('Armature')!
  pivot.rotation.x = dip
  const face = HeroFace.find(scene, 26)!
  faces.push(face)
  return { face, pivot, eyes: parts[1] }
}

function mount() {
  for (const p of [realism, tracking, plugin]) cleanup.push(p.mount!(ctx) as () => void)
}

it.each(['fire', 'water', 'air', 'earth', 'stone'])('steadies the %s iris on a moving head without changing the pose', async name => {
  mount()
  const { face, pivot, eyes } = await fighter(name, 0.08)
  const s = Object.assign(makeCaptainState(), { foeDist: 3, lookYaw: 0.4 })
  for (let i = 0; i < 12; i++) face.update(dt, s)
  const p = eyes.geometry.attributes.position
  let front = 0
  for (let i = 1; i < p.count; i++) if (p.getZ(i) > p.getZ(front)) front = i
  const y = p.getY(front)
  expect(face.clock.weights.pitch).toBeGreaterThan(0.06)
  expect(face.clock.weights.yaw).toBeGreaterThan(0.12)
  expect(pivot.rotation.x).toBe(0.08)
  pivot.rotation.x = -0.08
  face.update(0, s)
  expect(p.getY(front)).toBe(y)
  face.update(dt, s)
  expect(face.clock.weights.pitch).toBeLessThan(-0.06)
  expect(y - p.getY(front)).toBeGreaterThan(0.001)
  pivot.rotation.x = 0.45
  face.update(dt, s)
  expect(face.clock.weights.pitch).toBeCloseTo(0.11)
})

it('accounts for sideways travel on a tilted face and preserves a closed blink', async () => {
  mount()
  const a = await fighter('fire', 0), b = await fighter('water', 0)
  a.pivot.rotation.z = 0.35
  const s = Object.assign(makeCaptainState(), { foeDist: 3, lookYaw: 0.45 })
  for (let i = 0; i < 20; i++) {
    a.face.update(dt, s)
    b.face.update(dt, s)
  }
  const w = a.face.clock.weights
  const rise = w.yaw * Math.sin(0.35) + w.pitch * Math.cos(0.35)
  expect(rise).toBeCloseTo(b.face.clock.weights.pitch, 4)
  expect(w.pitch).toBeLessThan(-0.04)
  a.face.clock['nextBlink'] = 0
  for (let i = 0; i < 5; i++) a.face.update(dt, s)
  expect(w).toMatchObject({ lid: 1, lower: 0 })
})

it('lets go for a distant or rear target, a roll and a hit', async () => {
  mount()
  const { face } = await fighter('earth', 0.3)
  const s = Object.assign(makeCaptainState(), { foeDist: 3, blocking: true })
  const tick = () => face.clock.step(dt, s).pitch
  expect(tick()).toBeCloseTo(0.11)
  s.foeDist = 10
  expect(Math.abs(tick())).toBeLessThan(0.025)
  s.foeDist = 3
  s.lookYaw = Math.PI
  expect(Math.abs(tick())).toBeLessThan(0.025)
  s.lookYaw = 0
  s.dodging = true
  expect(Math.abs(tick())).toBeLessThan(0.025)
  s.dodging = false
  s.hits++
  expect(Math.abs(tick())).toBeLessThan(0.025)
  expect(face.clock.mood).toBe('flinch')
})

it('keeps reduced motion still', async () => {
  vi.spyOn(settings, 'getSettings').mockReturnValue({ ...settings.getSettings(), reduceMotion: true })
  mount()
  const { face } = await fighter('stone', 0.25)
  const s = Object.assign(makeCaptainState(), { foeDist: 3 })
  expect(face.clock.step(dt, s).pitch).toBe(0)
})
