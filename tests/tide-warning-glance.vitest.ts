import { readFileSync } from 'node:fs'
import { Group, Matrix4, type SkinnedMesh } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, expect, it, vi } from 'vitest'
import { keepParts, markParts } from '../src/game/body-parts.ts'
import { makeCaptainState } from '../src/game/captain.ts'
import { sculptHero } from '../src/game/hero-face.ts'
import { MotionBody } from '../src/game/motion-body.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import * as settings from '../src/game/settings.ts'
import { TECH } from '../src/game/techniques.ts'
import { TechniqueRunner } from '../src/game/techniques-run.ts'
import expression from '../src/features/astra-dynamic-facial-expressions/register.ts'
import realism from '../src/features/astra-face-realism/register.ts'
import tracking from '../src/features/combat-eye-tracking/register.ts'
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import { fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import glance from '../src/features/tide-warning-glance/register.ts'
import type { FeatureContext } from '../src/features/types.ts'

const { find } = HeroFace, { step } = FaceClock.prototype, { clear } = TechniqueRunner.prototype
const cleanup: (() => void)[] = []
afterEach(() => {
  for (const off of cleanup.splice(0).reverse()) off()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  expect(HeroFace.find).toBe(find)
  expect(FaceClock.prototype.step).toBe(step)
  expect(TechniqueRunner.prototype.clear).toBe(clear)
})

function field(root?: HeroFace['root'], quiet = false) {
  const ctx = { mode: 'duel', phase: 'play', paused: false }
  vi.spyOn(settings, 'getSettings').mockReturnValue({ ...settings.getSettings(), reduceMotion: quiet })
  vi.spyOn(TechniqueRunner.prototype, 'clear').mockImplementation(() => {})
  if (!root) vi.spyOn(HeroFace, 'find').mockImplementation(root => ({ root, clock: new FaceClock(26) }) as HeroFace)
  for (const p of root ? [expression, realism, tracking, glance] : [glance]) {
    cleanup.push(p.mount!(ctx as FeatureContext) as () => void)
  }
  const face = HeroFace.find(root ?? new Group(), 26)!
  if (root) cleanup.push(() => face.dispose())
  const me = { x: 0, z: 0, alive: true, drawYaw: 0, hipYaw: 0, radius: 0.4, faction: 'fire', figure: { anim: { root: face.root } } }
  const caster = { ...me, faction: 'water', z: 5, figure: { anim: { root: new Group() } } }
  const roster = [me, caster]
  const host = { units: () => roster, foe: (a: string, b: string) => a !== b }
  const patch = { c: caster, x: 0, z: 0, t: 0.2, burst: false }
  const geysers = [patch]
  TechniqueRunner.prototype.clear.call({ host, geysers } as unknown as TechniqueRunner)
  const state = Object.assign(makeCaptainState(), { foeDist: 5 })
  const tick = (dt = 1 / 60) => face.clock.step(dt, state)
  return { face, me, roster, state, patch, geysers, tick, ctx }
}

it.each([24, 30, 60, 120])('notices the warning, looks up before eruption and releases a due blink at %i Hz', hz => {
  const { face, patch, tick } = field()
  const dt = 1 / hz
  let lowest = 0
  for (let i = 1; i < TECH.geyser.warn * hz; i++) {
    patch.t = i * dt
    if (i === Math.ceil(0.16 * hz)) face.clock['nextBlink'] = 0
    const w = tick(dt)
    if (patch.t < 0.07) expect(w.pitch).toBeGreaterThan(-0.04)
    lowest = Math.min(lowest, w.pitch)
    expect(face.clock.blinks).toBe(0)
  }
  expect(lowest).toBeLessThan(-0.115)
  expect(face.clock.weights.pitch).toBeGreaterThan(-0.065)
  patch.burst = true
  tick(dt)
  expect(face.clock.blinks).toBe(1)
})

it('follows the patch across the chest, then releases a fighter who runs clear', () => {
  const { me, state, tick, patch, face, geysers } = field()
  me.drawYaw = Math.PI / 2
  me.hipYaw = 0.5
  state.twist = -0.5
  patch.z = 1
  geysers.push({ ...patch, z: -1, t: 0.08 })
  for (let i = 0; i < 12; i++) tick()
  expect(tick().yaw).toBeCloseTo(-0.12, 3)
  me.z = 2
  expect(tick().yaw).toBeLessThan(0)
  for (let i = 0; i < 12; i++) tick()
  expect(tick().yaw).toBeCloseTo(0.12, 3)
  face.clock['nextBlink'] = 0
  me.z += TECH.geyser.radius + me.radius
  tick()
  expect(face.clock.blinks).toBe(1)
  for (let i = 0; i < 30; i++) tick()
  expect(face.clock.weights.pitch).toBeGreaterThan(-0.04)
})

it('uses the current wearer, even when the same pose is shared with a teammate', () => {
  const { me, roster, tick, state } = field()
  const ally = HeroFace.find(new Group())!
  roster.push({ ...me, x: 5, figure: { anim: { root: ally.root } } })
  for (let i = 0; i < 12; i++) {
    tick()
    expect(ally.clock.step(1 / 60, state).pitch).toBeGreaterThan(-0.04)
  }
  expect(tick().pitch).toBeLessThan(-0.11)
  roster[0] = { ...me, x: 4 }
  expect(tick().pitch).toBeGreaterThan(-0.04)
})

it('holds hit-stop, keeps closed lids shut and yields to a fresh blow', () => {
  const { face, state, tick } = field()
  face.clock['blinkT'] = 0.075
  const held = { ...tick() }
  expect(held).toMatchObject({ lid: 1, lower: 0 })
  expect(tick(0)).toEqual(held)
  face.clock['blinkT'] = -1
  state.hits++
  expect(tick().pitch).toBeGreaterThan(-0.04)
  expect(face.clock.mood).toBe('flinch')
  expect(face.clock.blinks).toBe(1)
})

it.each(['friendly', 'behind', 'paused', 'quiet', 'city', 'dodge', 'airborne', 'spent'])('ignores a warning when %s', reason => {
  const { face, state, tick, patch, me, ctx } = field(undefined, reason === 'quiet')
  if (reason === 'friendly') patch.c = me
  if (reason === 'behind') patch.z = -2.2
  if (reason === 'paused') ctx.paused = true
  if (reason === 'city') ctx.mode = 'city'
  if (reason === 'dodge') state.dodging = true
  if (reason === 'airborne') state.grounded = false
  if (reason === 'spent') patch.burst = true
  face.clock['nextBlink'] = 0
  for (let i = 0; i < 12; i++) expect(tick().pitch).toBeGreaterThan(-0.04)
  expect(face.clock.blinks).toBe(1)
})

async function model(name: string) {
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
  const raw = readFileSync('public/models/forge/fighters/' + name + '.glb')
  const { scene: root } = await new GLTFLoader().parseAsync(Uint8Array.from(raw).buffer, '')
  sculptHero(root)
  keepParts(root, markParts(['Skin', 'Eyes', 'Brows', 'Lashes'].map(n => root.getObjectByName(n) as SkinnedMesh)))
  return root
}

it.each(['air', 'earth', 'fire', 'stone', 'water'])('moves the actual %s eye mesh down and back', async name => {
  const root = await model(name)
  const { face, state, patch, ctx } = field(root)
  ctx.mode = 'trial'
  const eyes = root.getObjectByName('Eyes') as SkinnedMesh
  const p = eyes.geometry.attributes.position
  let tip = 0
  for (let i = 1; i < p.count; i++) if (p.getZ(i) > p.getZ(tip)) tip = i
  const rest = p.getY(tip)
  for (let i = 0; i < 12; i++) face.update(1 / 60, state)
  const down = eyes.geometry.attributes.position.getY(tip)
  expect(rest - down).toBeGreaterThan(0.0006)
  patch.burst = true
  for (let i = 0; i < 24; i++) face.update(1 / 60, state)
  expect(eyes.geometry.attributes.position.getY(tip) - down).toBeGreaterThan(0.0006)
})

it('keeps running motion and the reacting face clock under 6,000 bytes per tick', async () => {
  const root = await model('fire')
  const { state, patch, tick } = field(root)
  const lib = fighter('fire')
  const drive = new MotionDrive(new MotionBody(root, lib.rest, lib))
  const matrix = new Matrix4().elements
  state.speed = 5
  const run = () => {
    for (let i = 0; i < 120; i++) {
      patch.t = (i % 30) / 60
      patch.x = 1 - patch.t * state.speed
      matrix[14] += state.speed / 60
      drive.follow(matrix, 1 / 60)
      drive.update(1 / 60, state)
      tick()
    }
  }
  for (let i = 0; i < 100; i++) run()
  const samples: number[] = []
  for (let i = 0; i < 33 && samples.length < 11; i++) {
    const before = process.memoryUsage().heapUsed
    run()
    const bytes = process.memoryUsage().heapUsed - before
    if (bytes > 0) samples.push(bytes / 120)
  }
  expect(samples).toHaveLength(11)
  const median = samples.sort((a, b) => a - b)[5]
  console.info('Motion and Geyser glance', Math.round(median), 'bytes/tick')
  expect(median).toBeLessThan(6000)
}, 60_000)
