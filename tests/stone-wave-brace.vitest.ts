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
import brace from '../src/features/stone-wave-brace/register.ts'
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
  for (const p of root ? [expression, realism, tracking, brace] : [brace]) {
    cleanup.push(p.mount!(ctx as FeatureContext) as () => void)
  }
  const face = HeroFace.find(root ?? new Group(), 26)!
  if (root) cleanup.push(() => face.dispose())
  const me = {
    id: 1, x: 0, z: 0, alive: true, drawYaw: 0, hipYaw: 0, radius: 0.4, faction: 'fire',
    mv: { y: 0, vx: 0, vz: 0 }, figure: { anim: { root: face.root } },
  }
  const caster = { ...me, id: 2, faction: 'earth', z: 5, figure: { anim: { root: new Group() } } }
  const roster = [me, caster]
  const host = { units: () => roster, foe: (a: string, b: string) => a !== b }
  const wave = { c: caster, x: 0, z: 3.9, dx: 0, dz: -1, went: 2.9, hit: new Set<number>() }
  const quakes = [wave]
  TechniqueRunner.prototype.clear.call({ host, quakes } as unknown as TechniqueRunner)
  const state = Object.assign(makeCaptainState(), { foeDist: 5 })
  const tick = (dt = 1 / 60) => face.clock.step(dt, state)
  return { face, me, roster, state, wave, quakes, tick, ctx }
}

it.each([24, 30, 60, 120])('braces before contact and releases a due blink at %i Hz', hz => {
  const { face, wave, tick, me, quakes } = field()
  const dt = 1 / hz
  const gap = wave.z - me.radius
  for (let i = 0; i * dt * TECH.quake.speed < gap; i++) {
    wave.went = i * dt * TECH.quake.speed
    if (i === Math.ceil(0.1 * hz)) face.clock['nextBlink'] = 0
    const w = tick(dt)
    if (!i) expect(w.pitch).toBeGreaterThan(-0.04)
    expect(face.clock.blinks).toBe(0)
  }
  const held = { ...face.clock.weights }
  expect(held.pitch).toBeLessThan(-0.1)
  expect(held.press).toBeGreaterThan(0.8)
  expect(held.inner).toBeLessThan(-0.15)
  expect(held.lid).toBeGreaterThan(0.29)
  quakes.length = 0
  expect(tick(dt).pitch).toBeLessThan(-0.04)
  expect(face.clock.blinks).toBe(1)
  for (let i = 0; i < hz / 2; i++) tick(dt)
  expect(face.clock.weights.pitch).toBeGreaterThan(-0.04)
})

it.each([
  [2.6, 5, false], // clears the edge before the front arrives
  [2.9, -5, true], // enters ahead of the front
  [3.1, -5, true], // enters while the front overlaps the fighter
  [3.4, -5, false], // too late
])('projects a sidestep from x=%s at %s m/s', (x, vx, reacts) => {
  const { me, tick } = field()
  me.x = x
  me.mv.vx = vx
  for (let i = 0; i < 8; i++) tick()
  expect(tick().pitch < -0.08).toBe(reacts)
})

it('reads closing speed along a rotated wave and respects its remaining range', () => {
  const { me, tick, wave } = field()
  me.drawYaw = Math.PI / 2
  Object.assign(wave, { dx: -1, dz: 0, x: TECH.quake.range + 1, z: 0, went: TECH.quake.range - 1 })
  expect(tick().pitch).toBeGreaterThan(-0.04)
  me.mv.vx = -7
  expect(tick().pitch).toBeGreaterThan(-0.04)
  me.mv.vx = 8
  for (let i = 0; i < 8; i++) tick()
  expect(tick().pitch).toBeLessThan(-0.1)
})

it('reacts once to overlapping waves and drops the reaction on a change of wearer', () => {
  const { me, roster, tick, wave, quakes } = field()
  quakes.push({ ...wave })
  for (let i = 0; i < 12; i++) tick()
  expect(tick().pitch).toBeCloseTo(-0.12, 3)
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

it.each(['friendly', 'behind', 'paused', 'quiet', 'city', 'dodge', 'airborne', 'spent', 'past', 'high'])('ignores a wave when %s', reason => {
  const { face, state, tick, wave, me, ctx } = field(undefined, reason === 'quiet')
  if (reason === 'friendly') wave.c = me
  if (reason === 'behind') me.drawYaw = Math.PI
  if (reason === 'paused') ctx.paused = true
  if (reason === 'city') ctx.mode = 'city'
  if (reason === 'dodge') state.dodging = true
  if (reason === 'airborne') state.grounded = false
  if (reason === 'spent') wave.hit.add(me.id)
  if (reason === 'past') wave.went = 5
  if (reason === 'high') me.mv.y = TECH.quake.clearMax + 1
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
  const { face, state, wave, ctx } = field(root)
  ctx.mode = 'trial'
  const eyes = root.getObjectByName('Eyes') as SkinnedMesh
  const p = eyes.geometry.attributes.position
  let tip = 0
  for (let i = 1; i < p.count; i++) if (p.getZ(i) > p.getZ(tip)) tip = i
  const rest = p.getY(tip)
  for (let i = 0; i < 12; i++) face.update(1 / 60, state)
  const down = eyes.geometry.attributes.position.getY(tip)
  expect(rest - down).toBeGreaterThan(0.0006)
  wave.hit.add(1)
  for (let i = 0; i < 24; i++) face.update(1 / 60, state)
  expect(eyes.geometry.attributes.position.getY(tip) - down).toBeGreaterThan(0.0006)
})

it('keeps running motion and the reacting face clock under 6,000 bytes per tick', async () => {
  const root = await model('fire')
  const { state, wave, tick, me } = field(root)
  const lib = fighter('fire')
  const drive = new MotionDrive(new MotionBody(root, lib.rest, lib))
  const matrix = new Matrix4().elements
  me.mv.vz = state.speed = 5
  const run = () => {
    for (let i = 0; i < 120; i++) {
      wave.went = (i % 24) * TECH.quake.speed / 60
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
  console.info('Motion and Earth Wave brace', Math.round(median), 'bytes/tick')
  expect(median).toBeLessThan(6000)
}, 60_000)
