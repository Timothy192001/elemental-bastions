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
import { heightAt } from '../src/game/terrain.ts'
import expression from '../src/features/astra-dynamic-facial-expressions/register.ts'
import realism from '../src/features/astra-face-realism/register.ts'
import tracking from '../src/features/combat-eye-tracking/register.ts'
import { HeroFace } from '../src/features/hero-facial-expressions/hero-face.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import { fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import reflex from '../src/features/wind-blade-reflex/register.ts'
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
  if (!root) vi.spyOn(HeroFace, 'find').mockImplementation(root => ({ root, clock: new FaceClock(26) }) as HeroFace)
  for (const p of root ? [expression, realism, tracking, reflex] : [reflex]) {
    cleanup.push(p.mount!(ctx as FeatureContext) as () => void)
  }
  const face = HeroFace.find(root ?? new Group(), 26)!
  if (root) cleanup.push(() => face.dispose())
  const me = { id: 1, x: 0, z: 0, alive: true, yaw: 0, drawYaw: 0, hipYaw: 0, radius: 0.4,
    faction: 'fire' as const, mv: { y: 0, vx: 0, vz: 0 }, figure: { anim: { root: face.root } } }
  const caster = { ...me, id: 2, faction: 'air' as const, z: 9, yaw: Math.PI, figure: { anim: { root: new Group() } } }
  const roster = [me, caster]
  const hit = vi.fn()
  const host = { units: () => roster, foe: (a: string, b: string) => a !== b, hit,
    hitStructures: () => false, far: () => true, shake() {} }
  const runner = Object.assign(Object.create(TechniqueRunner.prototype), {
    host, hits: 0, after: { clear() {} }, vis: { clear() {}, take: () => null, give() {} },
    f: { audio: { elementCues() {} }, air: { ripple() {}, burst() {} } },
  }) as TechniqueRunner
  runner.clear()
  runner['launchBlade'](caster, caster.yaw)
  const blade = runner['blades'][0]
  const state = Object.assign(makeCaptainState(), { foeDist: 5, baseY: heightAt(0, 0) })
  Object.assign(blade, { x: 0, y: state.baseY + 1.2, z: 2, dx: 0, dz: -1 })
  const tick = (dt = 1 / 60) => face.clock.step(dt, state)
  return { face, me, roster, state, blade, runner, hit, tick, ctx }
}

it.each([24, 30, 60, 120])('narrows both lids before actual contact and releases a due blink at %i Hz', hz => {
  const { face, runner, blade, tick, hit } = field()
  const dt = 1 / hz
  blade.z = 8
  let peak = 0
  for (let i = 0; i < hz / 2; i++) {
    runner['stepBlades'](dt)
    if (blade.hit.has(1)) break
    if (blade.z < 5) face.clock['nextBlink'] = 0
    const w = tick(dt)
    expect(face.clock.blinks).toBe(0)
    expect(w.lower).toBeLessThanOrEqual(1 - w.lid)
    peak = Math.max(peak, w.lid)
  }
  expect(hit).toHaveBeenCalledOnce()
  expect(peak).toBeGreaterThan(0.28)
  tick(dt)
  expect(face.clock.blinks).toBe(1)
  for (let i = 0; i < hz / 2; i++) tick(dt)
  expect(face.clock.weights.lid).toBeLessThan(0.16)
})

it('predicts a sidestep through the tip, including late entry, and a sidestep clear', () => {
  const { me, blade, tick } = field()
  const edge = TECH.blade.width + me.radius
  me.x = edge + 0.3
  me.mv.vx = -5
  // Enters at 60 ms, after the front (47 ms) and before the back (71 ms).
  for (let i = 0; i < 8; i++) tick()
  expect(tick().lid).toBeGreaterThan(0.3)
  me.x = edge - 0.1
  me.mv.vx = 5
  for (let i = 0; i < 24; i++) tick()
  expect(tick().lid).toBeLessThan(0.16)
  blade.z = 0.6
  me.x = edge + 0.3
  me.mv.vx = -5
  expect(tick().lid).toBeLessThan(0.16)
})

it('uses the facing of the head and handles overlapping blades without stacking the squint', () => {
  const { blade, runner, state, me, tick } = field()
  Object.assign(blade, { x: 1, z: 1.7, dx: -1, dz: 0 })
  me.drawYaw = Math.PI / 2
  me.hipYaw = 0.6
  state.twist = -0.6
  for (let i = 0; i < 12; i++) tick()
  const single = tick().lid
  expect(single).toBeGreaterThan(0.32)
  runner['blades'].push({ ...blade })
  expect(tick().lid).toBeCloseTo(single, 2)
  me.drawYaw = -Math.PI / 2
  for (let i = 0; i < 28; i++) tick()
  expect(tick().lid).toBeLessThan(0.16)
})

it('keeps independent faces and lets a second target see the same cut', () => {
  const { me, face, runner, roster, state, blade, tick } = field()
  const other = HeroFace.find(new Group())!
  roster.push({ ...me, id: 3, z: -1, figure: { anim: { root: other.root } } })
  blade.hit.add(me.id)
  for (let i = 0; i < 10; i++) {
    tick()
    other.clock.step(1 / 60, state)
  }
  expect(face.clock.weights.lid).toBeLessThan(0.16)
  expect(other.clock.weights.lid).toBeGreaterThan(0.27)
  runner.clear()
  roster[2] = { ...roster[2], id: 4 }
  expect(other.clock.step(1 / 60, state).lid).toBeLessThan(0.16)
})

it('holds through hit-stop, respects closed eyes and yields to a new blow', () => {
  const { face, tick, state } = field()
  const held = { ...tick() }
  expect(tick(0)).toEqual(held)
  face.clock['blinkT'] = 0.075
  expect(tick()).toMatchObject({ lid: 1, lower: 0 })
  face.clock['blinkT'] = -1
  state.hits++
  tick()
  expect(face.clock.mood).toBe('flinch')
  expect(face.clock.blinks).toBe(1)
})

it.each(['friendly', 'behind', 'departing', 'expired', 'high', 'low', 'paused', 'quiet', 'dodge', 'guard', 'miss'])(
  'leaves the blink alone when %s', reason => {
    const { face, state, tick, blade, me, ctx } = field(undefined, reason === 'quiet')
    if (reason === 'friendly') blade.c = me
    if (reason === 'behind') me.drawYaw = Math.PI
    if (reason === 'departing') blade.dz = 1
    if (reason === 'expired') blade.went = TECH.blade.range - 1
    if (reason === 'high') blade.y = state.baseY + 2.5
    if (reason === 'low') state.baseY += 2
    if (reason === 'paused') ctx.paused = true
    if (reason === 'dodge') state.dodging = true
    if (reason === 'guard') state.blocking = true
    if (reason === 'miss') blade.x = TECH.blade.width + me.radius + 0.01
    face.clock['nextBlink'] = 0
    expect(tick().lid).toBeLessThan(0.16)
    expect(face.clock.blinks).toBe(1)
  },
)

async function model(name: string) {
  vi.stubGlobal('self', globalThis)
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }))
  const raw = readFileSync('public/models/forge/fighters/' + name + '.glb')
  const { scene: root } = await new GLTFLoader().parseAsync(Uint8Array.from(raw).buffer, '')
  sculptHero(root)
  keepParts(root, markParts(['Skin', 'Eyes', 'Brows', 'Lashes'].map(n => root.getObjectByName(n) as SkinnedMesh)))
  return root
}

it.each(['air', 'earth', 'fire', 'stone', 'water'])('moves both %s upper lids and releases after a miss', async name => {
  const root = await model(name)
  const { face, state, blade } = field(root)
  const skin = root.getObjectByName('Skin') as SkinnedMesh
  const lid = face['worn'].find(x => x.mesh === skin)!.morphs.lid!
  const advance = (frames: number) => {
    for (let i = 0; i < frames; i++) face.update(1 / 60, state)
    return skin.geometry.attributes.position
  }
  blade.z = 10
  const before = advance(40).clone()
  blade.z = 1
  const during = advance(6).clone()
  blade.x = 5
  const after = advance(26)
  for (const side of [-1, 1]) {
    let drop = 0
    for (const i of lid.verts) {
      if (before.getX(i) * side > 0) drop = Math.max(drop, Math.min(before.getY(i), after.getY(i)) - during.getY(i))
    }
    expect(drop).toBeGreaterThan(0.001)
  }
})

it('keeps running motion and the reacting face clock under 6,000 bytes per tick', async () => {
  const root = await model('fire')
  const { state, blade, tick } = field(root)
  const lib = fighter('fire')
  const drive = new MotionDrive(new MotionBody(root, lib.rest, lib))
  const matrix = new Matrix4().elements
  state.speed = 5
  const run = () => {
    for (let i = 0; i < 120; i++) {
      blade.z = 7 - (i % 15) * TECH.blade.speed / 60
      blade.x = state.speed * (i % 15) / 60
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
  console.info('Motion and Wind Blade reflex', Math.round(median), 'bytes/tick')
  expect(median).toBeLessThan(6000)
}, 60_000)
