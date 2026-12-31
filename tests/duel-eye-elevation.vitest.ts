import { readFileSync } from 'node:fs'
import { Matrix4, Object3D, type SkinnedMesh } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { keepParts, markParts } from '../src/game/body-parts.ts'
import { makeCaptainState } from '../src/game/captain.ts'
import { COMBOS } from '../src/game/combo.ts'
import { sculptHero } from '../src/game/hero-face.ts'
import { setConstructLook } from '../src/game/construct-look.ts'
import { KIT, jabRadius, wallAhead, wallDeep, wallHalf } from '../src/game/kit.ts'
import { KitRunner, type KitUnit } from '../src/game/kit-run.ts'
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
  setConstructLook(false)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  expect(HeroFace.find).toBe(find)
  expect(FaceClock.prototype.step).toBe(step)
  expect(KitRunner.prototype.clear).toBe(clear)
})

async function wear(name: KitUnit['faction']) {
  const raw = readFileSync('public/models/forge/fighters/' + name + '.glb')
  const { scene: root } = await new GLTFLoader().parseAsync(Uint8Array.from(raw).buffer, '')
  sculptHero(root)
  keepParts(root, markParts(['Skin', 'Eyes', 'Brows', 'Lashes'].map(n => root.getObjectByName(n) as SkinnedMesh)))
  const face = HeroFace.find(root, 26)!
  faces.push(face)
  return {
    id: faces.length, hp: 100, maxHp: 100, face, alive: true, x: 0, z: 0, mv: { y: 0, vx: 0, vz: 0 }, figure: { anim: { root } },
    yaw: 0, radius: 0.4, reach: 2.35, role: 'bot', faction: name, swing: -1, swingStep: 0, stunT: 0,
    combo: { step: -1, t: 0 },
  }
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
  const motion = a.mv
  const jabs: ReturnType<typeof shoot>[] = []
  const hit = vi.fn()
  const kit: KitRunner = Object.assign(Object.create(KitRunner.prototype), {
    host: { units: () => pair, foe: (x: string, y: string) => x !== y, hit, far: () => true, shake() {} },
    jabs, walls: [], made: {}, f: { audio: { elementCues() {} } },
  })
  kit.clear()
  function launch(seconds: number, side = 0) {
    b.x = side
    b.z = wallAhead() + wallDeep() + a.radius + seconds * KIT.launch.speed
    kit['walls'].push({
      c: b, el: 'water', obj: new Object3D(), fx: 0, fz: -1, touched: new Map(),
      t: KIT.launch.after, life: KIT.wall.life.water,
    })
    expect(kit.launchWall(b, Math.PI)).toBe(true)
    return kit['walls'][0]
  }
  function shoot(el: keyof typeof KIT.jab, power: number, seconds: number) {
    const distance = seconds * KIT.jab[el].speed * (1 - power * 0.25) + a.radius + jabRadius(el, power)
    const shot = { el, c: b, power, x: 0, z: distance, dx: 0, dz: -1, went: 2, lift: 1.3 }
    jabs.push(shot)
    return shot
  }
  expect(reset).toHaveBeenCalledOnce()
  const s = Object.assign(makeCaptainState(), { foeDist: 3, lookYaw: 0.4 })
  function tick(who: typeof a, seconds = dt) {
    s.baseY = heightAt(who.x, who.z)
    s.height = who.mv.y
    who.face.update(seconds, s)
    return who.face.clock.weights
  }
  return { a, b, pair, s, tick, shoot, jabs, motion, launch, kit, hit }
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
  const { a, b, s, tick, shoot, launch } = await duel()
  launch(0.08)
  a.face.clock['nextBlink'] = 0
  shoot('fire', 0, 0.03)
  s.foeDist = b.z = 1.7
  b.yaw = Math.PI
  b.mv.y = 0.4
  b.swing = 0.15
  for (let i = 0; i < 20; i++) {
    expect(tick(a).pitch).toBe(0)
    expect(a.face.clock.weights.press).toBeLessThanOrEqual(0.61)
  }
  expect(a.face.clock.blinks).toBe(1)
})

it('keeps motion, skeleton and the layered gaze clock under 6,000 bytes per tick', async () => {
  const { a, b, s, tick, shoot, launch } = await duel()
  launch(0.06)
  shoot('fire', 0, 0.07)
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

it.each([24, 60, 120])('braces the receiver for a charged shot at %i Hz and releases on a miss', async hz => {
  const { a, b, s, tick, shoot, jabs } = await duel()
  s.foeDist = b.z = 6
  b.mv.y = 0
  s.lookYaw = 0
  for (let i = 0; i < 30; i++) { tick(a); tick(b) }
  const rest = a.face.info.weights
  const shot = shoot('water', 1, 0.16)
  const speed = KIT.jab.water.speed * 0.75
  for (let i = 1; i <= Math.floor(hz * 0.15); i++) {
    shot.z -= speed / hz
    tick(b, 1 / hz)
    tick(a, 1 / hz)
  }
  expect(b.face.info.weights.press).toBeCloseTo(rest.press, 1)
  const tense = a.face.info.weights
  expect(tense.lid).toBeGreaterThan(rest.lid + 0.12)
  expect(tense.inner).toBeLessThan(rest.inner - 0.12)
  expect(tense.press).toBeGreaterThan(rest.press + 0.2)
  jabs.length = 0
  expect(tick(a, 0)).toEqual(tense)
  expect(tick(a).press).toBeGreaterThan(rest.press + 0.1)
  for (let i = 0; i < 24; i++) tick(a)
  expect(a.face.info.weights.press).toBeCloseTo(rest.press, 1)
})

it('uses the moving target, remaining range and sight line of each shot', async () => {
  const { a, b, s, tick, shoot, motion } = await duel()
  s.foeDist = b.z = 7
  b.mv.y = 0
  const relaxed = () => expect(tick(a, 1 / 24).press).toBeLessThanOrEqual(0.61)
  for (let i = 0; i < 24; i++) relaxed()
  const shot = shoot('air', 0, 0.21)
  relaxed()
  shot.z = 3
  shot.dz = 1
  relaxed()
  shot.z = -3
  relaxed()
  shot.dz = -1
  shot.z = 3
  shot.lift = 4.2
  relaxed()
  shot.lift = 1.3
  shot.went = KIT.jab.air.range - 1
  relaxed()
  shot.went = 2
  shot.x = 1.15
  relaxed()
  motion.vx = -8
  relaxed()
  motion.vx = 8
  shoot('fire', 0, 0.4)
  expect(tick(a, 1 / 24).press).toBeGreaterThan(0.74)
})

it('reacts to the shot after the caster leaves close range and yields to hit reactions', async () => {
  const { a, b, s, tick, shoot } = await duel()
  s.foeDist = b.z = 14
  const shot = shoot('earth', 0.7, 0.035)
  shot.went = 11
  for (let i = 0; i < 4; i++) tick(a)
  expect(a.face.clock.mood).toBe('calm')
  expect(a.face.clock.weights.press).toBeGreaterThan(0.6)
  expect(Math.abs(a.face.clock.weights.pitch)).toBeLessThan(0.04)
  s.hits++
  tick(a)
  expect(a.face.clock.mood).toBe('flinch')
  expect(a.face.clock.weights.inner).toBeGreaterThan(0)
})

it.each([24, 30, 60, 120])('keeps a due blink clear of a visible shot at %i Hz', async hz => {
  const { a, b, s, tick, shoot, jabs } = await duel()
  const frame = 1 / hz
  const clock = a.face.clock
  s.foeDist = b.z = 7
  b.mv.y = 0
  // Bring both seeded clocks to the same frame. Only the receiver waits.
  for (let i = 0; i < hz * 6 && clock['nextBlink'] > frame; i++) {
    tick(a, frame)
    tick(b, frame)
  }
  const shot = shoot('water', 1, 0.15)
  for (let i = 0; i < Math.floor(0.15 * hz); i++) {
    tick(b, frame)
    expect(tick(a, frame).lid).toBeLessThan(0.5)
    expect(clock.blinks).toBe(0)
    shot.z -= KIT.jab.water.speed * 0.75 * frame
  }
  expect(b.face.clock.blinks).toBe(1)
  expect(clock.weights.press).toBeGreaterThan(0.75)
  jabs.length = 0
  tick(a, 0)
  expect(clock.blinks).toBe(0)
  tick(a, frame / 4)
  expect(clock.blinks).toBe(1)
  let peak = 0
  for (let i = 0; i < hz / 2; i++) peak = Math.max(peak, tick(a, frame).lid)
  expect(peak).toBe(1)
  expect(clock.weights.lid).toBeLessThan(0.3)
  expect(clock.blinks).toBe(1)
})

it('blinks as soon as a sidestep clears the trajectory, even with the caster far away', async () => {
  const { a, b, s, shoot, tick, motion } = await duel()
  s.foeDist = b.z = 14
  const shot = shoot('earth', 0, 0.14)
  shot.went = 10
  a.face.clock['nextBlink'] = 0
  tick(a)
  expect(a.face.clock.blinks).toBe(0)
  motion.vx = 9
  tick(a)
  expect(a.face.clock.blinks).toBe(1)
})

it('lets a hit startle through the delay without an extra blink', async () => {
  const { a, s, tick, shoot, jabs } = await duel()
  tick(a)
  a.face.clock['nextBlink'] = 0
  shoot('fire', 0, 0.045)
  tick(a)
  expect(a.face.clock.blinks).toBe(0)
  s.hits++
  tick(a)
  expect(a.face.clock.mood).toBe('flinch')
  expect(a.face.clock.blinks).toBe(1)
  jabs.length = 0
  for (let i = 0; i < 40; i++) tick(a)
  expect(a.face.clock.blinks).toBe(1)
})

it('leaves a blink in progress intact when a shot comes into view', async () => {
  const { a, tick, shoot } = await duel()
  a.face.clock['nextBlink'] = 0
  const shot = shoot('fire', 0, 0.1)
  shot.z *= -1
  tick(a)
  expect(a.face.clock.blinks).toBe(1)
  shot.z *= -1
  for (let i = 0; i < 3; i++) tick(a)
  expect(a.face.clock.weights).toMatchObject({ lid: 1, lower: 0 })
})

it.each(['city', 'airborne', 'guard', 'crowd', 'miss'])('keeps the original blink timing for %s', async reason => {
  const { a, b, s, tick, shoot, pair } = await duel()
  const shot = shoot('air', 0, 0.08)
  if (reason === 'city') ctx.mode = 'city'
  if (reason === 'airborne') s.grounded = false
  if (reason === 'guard') s.blocking = true
  if (reason === 'crowd') pair.push(b)
  if (reason === 'miss') shot.x = 3
  a.face.clock['nextBlink'] = dt / 2
  tick(a)
  expect(a.face.clock.blinks).toBe(1)
})

it.each([24, 60, 120])('braces until a wide wall actually hits at %i Hz', async hz => {
  setConstructLook(true)
  const { a, b, s, tick, launch, kit, hit } = await duel()
  const wall = launch(0.15, wallHalf() + a.radius - 0.05)
  a.face.clock['nextBlink'] = b.face.clock['nextBlink'] = 0
  for (let i = 0; i < hz && !hit.mock.calls.length; i++) {
    tick(b, 1 / hz)
    expect(tick(a, 1 / hz).lid).toBeLessThan(0.5)
    expect(a.face.clock.blinks).toBe(0)
    kit['stepLaunched'](wall, 1 / hz)
  }
  expect(hit).toHaveBeenCalledOnce()
  expect(hit.mock.calls[0][0]).toBe(a)
  expect(b.face.clock.blinks).toBe(1)
  expect(a.face.clock.weights.press).toBeGreaterThan(0.7)
  s.hits++
  tick(a)
  expect(a.face.clock.mood).toBe('flinch')
  expect(a.face.clock.blinks).toBe(1)
})

it('resumes a due blink once a sidestep will clear the edge, even at long range', async () => {
  const { a, b, s, tick, launch, motion } = await duel()
  launch(0.12, wallHalf() + a.radius - 0.2)
  s.foeDist = b.z = 14
  a.face.clock['nextBlink'] = 0
  tick(a)
  expect(a.face.clock.blinks).toBe(0)
  motion.vx = -5
  tick(a)
  expect(a.face.clock.blinks).toBe(1)
})

it.each(['standing', 'behind', 'spent', 'past', 'hidden', 'touched', 'retreating'])('ignores a wall when %s', async reason => {
  const { a, tick, launch, motion } = await duel()
  const wall = launch(0.12)
  if (reason === 'standing') wall.go = undefined
  if (reason === 'behind') a.yaw = Math.PI
  if (reason === 'spent') wall.go!.went = KIT.launch.range - 1
  if (reason === 'past') wall.go!.z = -1
  if (reason === 'hidden') wall.obj = null
  if (reason === 'touched') wall.touched.set(a.id, 0)
  if (reason === 'retreating') motion.vz = -6
  a.face.clock['nextBlink'] = 0
  tick(a)
  expect(a.face.clock.blinks).toBe(1)
})

it('anticipates entry through the end of a wall crossing from the right', async () => {
  const { a, tick, launch, motion } = await duel()
  const wall = launch(0.03)
  a.yaw = Math.PI / 2
  const go = wall.go!
  Object.assign(go, { x: go.z, z: wallHalf() + a.radius + 0.4, dx: -1, dz: 0 })
  motion.vz = 5 // enters at 80 ms, while the wall is still passing
  a.face.clock['nextBlink'] = 0
  tick(a)
  expect(a.face.clock.blinks).toBe(0)
  motion.vz = 1 // would enter after the trailing edge has gone
  tick(a)
  expect(a.face.clock.blinks).toBe(1)
})
