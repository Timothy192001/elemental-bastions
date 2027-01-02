import { createRequire } from 'node:module'
import * as THREE from 'three'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import plugin from '../src/features/astra-ref-combat-dodge-blend/register.ts'
import stride from '../src/features/astra-sprint-biomechanics/register.ts'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { MotionBody } from '../src/game/motion-body.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import * as settings from '../src/game/settings.ts'

const { gauge, JOINTS } = createRequire(import.meta.url)('../tools/shots/loco-stride.cjs')
const dt = 1 / 60
let lib: ReturnType<typeof fighter>
beforeAll(() => { lib = fighter('fire') }, 30000)

const cleanup: (() => void)[] = []
afterEach(() => {
  while (cleanup.length) cleanup.pop()!()
  vi.restoreAllMocks()
})

function setup(home = false) {
  const hero = new TestHero(lib, home)
  hero.drive.element = 'fire'
  const scene = new THREE.Scene()
  scene.add(hero.holder)
  const ctx = {
    mode: home ? 'city' : 'duel', phase: 'play', scene, paused: false,
    player: () => hero.holder.position,
  } as unknown as FeatureContext
  return { hero, ctx }
}

function mount(ctx: FeatureContext) {
  cleanup.push(plugin.mount!(ctx) as () => void)
}

function tick(h: TestHero, speed: number, direction = 0, step = dt) {
  const { drive, holder, state } = h
  const x = Math.sin(direction), z = Math.cos(direction)
  holder.position.x += x * speed * step
  holder.position.z += z * speed * step
  holder.rotation.y = direction
  holder.updateMatrixWorld(true)
  drive.follow(holder.matrixWorld.elements, step)
  state.speed = speed
  drive.wish(x, z, speed > 5)
  drive.update(step, state)
  holder.updateMatrixWorld(true)
}

function measure(h: TestHero, v: number, cast = false, step = dt) {
  const frames = []
  for (let i = 0; i < 5 / step; i++) {
    const t = i * step
    h.state.charging = cast && t >= 2.2 && t < 3.1
    h.state.cast = cast && i === Math.round(3.1 / step) ? 'Kata_Cannon' : ''
    h.state.castLead = .26
    tick(h, v, 0, step)
    if (t >= 2) frames.push(Object.fromEntries(JOINTS.map((n: string) => [n, h.at(n).toArray()])))
  }
  return gauge(frames, v, lib.rest.ball, step)
}

it.each([true, false])('keeps the steady walk, jog and sprint unchanged (home %s)', home => {
  cleanup.push(stride.mount!({} as FeatureContext) as () => void)
  for (const speed of [1.4, 3.9, 5.148]) {
    const { hero, ctx } = setup(home)
    const before = measure(setup(home).hero, speed)
    mount(ctx)
    const after = measure(hero, speed)
    expect(after).toEqual(before)
    if (speed > 2) expect(after.slip).toBeLessThan(.05)
    cleanup.pop()!()
  }
})

it.each([30, 60])('keeps the sprint through gather, throw and recovery at %i Hz', hz => {
  const { hero, ctx } = setup()
  cleanup.push(stride.mount!(ctx) as () => void)
  mount(ctx)
  const running = measure(setup().hero, 5.148, false, 1 / hz)
  const casting = measure(hero, 5.148, true, 1 / hz)
  for (const key of ['ground', 'cadence', 'reach', 'lift', 'slip']) expect(casting[key]).toBe(running[key])
  expect(casting.slip).toBeLessThan(.05)
  expect(casting.lift).toBeGreaterThan(.3)
})

it('smooths the arm transition and keeps the cast clock and planted feet intact', () => {
  const { hero, ctx } = setup()
  const other = setup().hero
  const running = setup().hero
  mount(ctx)
  let arm = 0
  let maxStep = 0
  let last = hero.at('hand_r', true)
  for (let i = 0; i < 290; i++) {
    for (const h of [hero, other]) {
      h.state.cast = i === 80 ? 'Kata_Cannon' : ''
      h.state.castLead = .3
      tick(h, 6)
    }
    tick(running, 6)
    const a = hero.drive, b = other.drive
    if (a.casting) {
      expect(a.shown.clip).toBe(b.shown.clip)
      expect(a.shown.t).toBe(b.shown.t)
    }
    const hand = hero.at('hand_r', true)
    if (i >= 80 && i < 85) maxStep = Math.max(maxStep, hand.distanceTo(last))
    last = hand
    for (const n of ['pelvis', 'ball_l', 'ball_r']) expect(hero.at(n)).toEqual(running.at(n))
    if (a.casting) arm = Math.max(arm, hero.at('hand_r').distanceTo(other.at('hand_r')))
  }
  expect(maxStep).toBeLessThan(.3)
  expect(arm).toBeGreaterThan(.015)
  expect(hero.drive.casting).toBe(false)
  expect(hero.at('hand_r')).toEqual(running.at('hand_r'))
})

it('banks with travel, leans into a dodge and settles after contact', () => {
  const { hero, ctx } = setup()
  const other = setup().hero
  mount(ctx)
  function frame(direction: number, dodge: boolean, airborne = false) {
    for (const h of [hero, other]) {
      const s = h.state
      s.dodged = !s.dodging && dodge
      s.dodging = dodge
      s.dodgeAir = airborne
      s.dodgeRoll = false
      s.dodgeDur = .22
      s.dodgeX = -1
      s.dodgeZ = 0
      s.landed = !s.grounded && !airborne
      s.grounded = !airborne
      tick(h, 6, direction)
    }
    expect(hero.at('ball_l')).toEqual(other.at('ball_l'))
    return hero.at('neck_01', true).sub(other.at('neck_01', true))
  }
  for (let i = 0; i < 100; i++) frame(0, false)
  for (let i = 1; i <= 6; i++) frame(i * .1, false)
  expect(frame(.7, false).x).toBeGreaterThan(.01)
  for (let i = 0; i < 12; i++) frame(0, true, true)
  expect(frame(0, true, true).x).toBeLessThan(-.025)
  for (let i = 0; i < 24; i++) frame(0, false, true)
  expect(frame(0, false, true).length()).toBeLessThan(.001)
  for (let i = 0; i < 5; i++) frame(0, false)
  expect(frame(0, false).z).toBeGreaterThan(.01)
  for (let i = 0; i < 30; i++) frame(0, false)
  expect(frame(0, false).length()).toBeLessThan(.001)
})

it('respects reduced motion and removes its hooks', () => {
  const { hero, ctx } = setup()
  const other = setup().hero
  const before = [MotionDrive.prototype.update, MotionDrive.prototype.reset, MotionBody.prototype.update, MotionBody.prototype.write]
  vi.spyOn(settings, 'getSettings').mockReturnValue({ ...settings.getSettings(), reduceMotion: true })
  mount(ctx)
  for (let i = 0; i < 18; i++) {
    hero.state.dashT = other.state.dashT = i * dt
    tick(hero, 9)
    tick(other, 9)
    expect(hero.turns()).toEqual(other.turns())
  }
  cleanup.pop()!()
  expect([MotionDrive.prototype.update, MotionDrive.prototype.reset, MotionBody.prototype.update, MotionBody.prototype.write]).toEqual(before)
})

it('leaves kicks on their full-body clip and forgets a dash at reset', () => {
  const { hero, ctx } = setup()
  const other = setup().hero
  mount(ctx)
  for (let i = 0; i < 120; i++) {
    hero.state.cast = other.state.cast = i === 65 ? 'Kata_FrontKick' : ''
    hero.state.castLead = other.state.castLead = .3
    tick(hero, 6)
    tick(other, 6)
    expect(hero.turns()).toEqual(other.turns())
  }
  for (let i = 0; i < 5; i++) {
    hero.state.dashT = other.state.dashT = dt * i
    tick(hero, 8)
    tick(other, 8)
  }
  expect(hero.at('neck_01').distanceTo(other.at('neck_01'))).toBeGreaterThan(.02)
  for (const h of [hero, other]) {
    h.drive.reset()
    h.state.dashT = -1
    tick(h, 0)
  }
  expect(hero.turns()).toEqual(other.turns())
})

it('measures charging and holding with and without the plugin', () => {
  const { hero, ctx } = setup()
  cleanup.push(stride.mount!(ctx) as () => void)
  const { drive, state } = hero
  state.charging = true
  const run = (n: number, moving: boolean) => {
    for (let i = 0; i < n; i++) {
      drive.place.vz = state.speed = moving ? 5.148 : 0
      drive.place.z += state.speed * dt
      drive.update(dt, state)
    }
  }
  function bytes(moving: boolean) {
    run(12000, moving)
    return Array.from({ length: 11 }, () => {
      const start = process.memoryUsage().heapUsed
      run(400, moving)
      return (process.memoryUsage().heapUsed - start) / 400
    }).sort((a, b) => a - b)[5]
  }
  // Account for the full drive and Three writes, then isolate the
  // graph and plugin using the same input and the same stride hook.
  const charging = bytes(true)
  const holding = bytes(false)
  mount(ctx)
  const active = bytes(true)
  const held = bytes(false)
  console.log('Node', process.version, 'bytes/tick before and after', { charging, active, holding, held })
  expect(active - charging).toBeLessThan(600)
  expect(held - holding).toBeLessThan(600)
  cleanup.pop()!()
  const write = MotionBody.prototype.write
  try {
    MotionBody.prototype.write = () => {}
    mount(ctx)
    const graph = bytes(true)
    // Isolate the plugin and drive from the existing solver and bone writes.
    const update = drive.body.graph.update
    try {
      drive.body.graph.update = () => {}
      const moving = bytes(true)
      const still = bytes(false)
      console.log('Charging with graph, isolated charging and isolated holding', graph, moving, still)
      expect(graph).toBeGreaterThan(0)
      expect(graph).toBeLessThan(6000)
      expect(moving).toBeLessThan(6000)
      expect(still).toBeLessThan(3000)
    } finally {
      drive.body.graph.update = update
    }
  } finally {
    cleanup.pop()!()
    MotionBody.prototype.write = write
  }
}, 60000)
