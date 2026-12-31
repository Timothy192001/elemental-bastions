import { readFileSync } from 'node:fs'
import type { Group, SkinnedMesh } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { keepParts, markParts } from '../src/game/body-parts.ts'
import { makeCaptainState } from '../src/game/captain.ts'
import { sculptHero } from '../src/game/hero-face.ts'
import { dodgeDuration, isDodging, makeMoveState, MOVE, stepMove } from '../src/game/move.ts'
import realism from '../src/features/astra-face-realism/register.ts'
import tracking from '../src/features/combat-eye-tracking/register.ts'
import response from '../src/features/combat-gaze-response/register.ts'
import sidestep from '../src/features/combat-sidestep-gaze/register.ts'
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import type { FeatureContext } from '../src/features/types.ts'

const ctx = { phase: 'play', mode: 'duel', paused: false }
const original = FaceClock.prototype.step
const cleanup: (() => void)[] = []
let root: Group, face: HeroFace

beforeEach(async () => {
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
  const raw = readFileSync('public/models/forge/fighters/fire.glb')
  root = (await new GLTFLoader().parseAsync(Uint8Array.from(raw).buffer, '')).scene
  sculptHero(root)
  keepParts(root, markParts(['Skin', 'Eyes', 'Brows', 'Lashes'].map(n => root.getObjectByName(n) as SkinnedMesh)))
  ctx.paused = false
  for (const p of [realism, tracking, response, sidestep]) {
    cleanup.push(p.mount!(ctx as FeatureContext) as () => void)
  }
  face = HeroFace.find(root, 26)!
})

afterEach(() => {
  face?.dispose()
  for (const off of cleanup.splice(0).reverse()) off()
  vi.unstubAllGlobals()
  expect(FaceClock.prototype.step).toBe(original)
})

function evade(hz: number, held: boolean) {
  const s = Object.assign(makeCaptainState(), { foeDist: 2, lookYaw: 0.45 })
  const mv = makeMoveState()
  const dt = 1 / hz
  for (let i = 0; i < hz / 4; i++) face.update(dt, s)
  const tick = (first = false) => {
    stepMove(mv, { faceX: 0, faceZ: 1, wantX: 1, wantZ: 0, jump: false, dodge: first, dodgeHeld: held }, dt)
    s.dodging = isDodging(mv)
    s.dodgeAir = mv.dodgeAir
    s.dodgeRoll = mv.dodgeRoll
    s.dodgeRolled = mv.dodgeRolled
    s.dodgeDur = dodgeDuration(mv)
    s.grounded = mv.grounded
    face.update(dt, s)
    return face.clock.weights.yaw
  }
  return { s, tick }
}

it.each([24, 30, 60, 120])('keeps contact through a tap and follows a crossing opponent at %i Hz', hz => {
  const { s, tick } = evade(hz, false)
  const before = face.clock.weights.yaw
  expect(before).toBeGreaterThan(0.13)
  expect(Math.abs(tick(true) - before)).toBeLessThan(0.01)
  expect(s.dodging).toBe(true)
  expect(s.dodgeDur).toBe(MOVE.stepTime)
  s.lookYaw = -0.45
  for (let i = 0; i < hz / 20; i++) tick()
  expect(face.clock.weights.yaw).toBeLessThan(-0.1)
  for (let i = 0; i < hz && s.dodging; i++) expect(tick()).toBeLessThan(-0.1)
  expect(s.dodging).toBe(false)
})

it('drops tracking on the exact frame a held step turns into a roll', () => {
  const { s, tick } = evade(60, true)
  tick(true)
  for (let i = 0; i < 12 && !s.dodgeRoll; i++) {
    expect(face.clock.weights.yaw).toBeGreaterThan(0.13)
    tick()
  }
  expect(s.dodgeRolled).toBe(true)
  expect(Math.abs(face.clock.weights.yaw)).toBeLessThan(0.03)
})

it('uses the current head pose without changing the input, a blink or hit-stop', () => {
  const { s, tick } = evade(60, false)
  tick(true)
  const held = { ...face.clock.weights }
  const head = root.getObjectByName('Armature')!
  head.rotation.y = s.lookYaw
  Object.freeze(s)
  expect(face.clock.step(0, s)).toEqual(held)
  face.clock['nextBlink'] = 0
  for (let i = 0; i < 5; i++) face.update(1 / 60, s)
  expect(face.clock.weights.lid).toBe(1)
  expect(Math.abs(face.clock.weights.yaw)).toBeLessThan(0.03)
  expect(head.rotation.y).toBe(s.lookYaw)
})

it('leaves air dodges, target loss, pauses and damage to the normal face clock', () => {
  const { s, tick } = evade(60, false)
  tick(true)
  for (const patch of [{ dodgeAir: true }, { grounded: false }, { foeDist: Infinity }, { flying: 'glide' }]) {
    const input = { ...s, ...patch }
    expect(Math.abs(face.clock.step(1 / 60, input).yaw)).toBeLessThan(0.03)
    for (let i = 0; i < 6; i++) face.update(1 / 60, s)
    expect(face.clock.weights.yaw).toBeGreaterThan(0.13)
  }
  ctx.paused = true
  expect(Math.abs(face.clock.step(1 / 60, s).yaw)).toBeLessThan(0.03)
  ctx.paused = false
  s.hits++
  face.update(1 / 60, s)
  expect(face.clock.mood).toBe('flinch')
  expect(Math.abs(face.clock.weights.yaw)).toBeLessThan(0.03)
})
