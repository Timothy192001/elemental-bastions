import * as THREE from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { BaseWalker, noInput } from '../src/bases/walker/index.ts'
import inertia from '../src/features/astra-loco-inertia/register.ts'
import flight from '../src/features/astra-ref-sprinter-airborne/register.ts'
import stride from '../src/features/astra-sprint-biomechanics/register.ts'
import plugin from '../src/features/astra-wave5-base-walk-foot-lock/register.ts'
import polish from '../src/features/hero-locomotion-polish/register.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import { MotionBody } from '../src/game/motion-body.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import { makeMoveState, stepMove } from '../src/game/move.ts'
import * as settings from '../src/game/settings.ts'

const lib = fighter('fire')
const undo: (() => void)[] = []
const initial = MotionDrive.prototype.update
const write = MotionBody.prototype.write
afterEach(() => {
  while (undo.length) undo.pop()!()
  vi.restoreAllMocks()
  expect(MotionDrive.prototype.update).toBe(initial)
  expect(MotionBody.prototype.write).toBe(write)
})

// Use the actual registry order, including its initial mode announcement.
function player(home: boolean, solo = false) {
  const hero = new TestHero(lib, home)
  const scene = new THREE.Scene()
  if (home) hero.holder.name = 'base-hero-flame'
  scene.add(hero.holder)
  const ctx = {
    mode: home ? 'city' : 'duel', scene, phase: 'play', element: 'fire',
    camera: new THREE.PerspectiveCamera(), player: () => home ? null : hero.holder.position,
  } as unknown as FeatureContext
  const layers = solo ? [plugin] : [inertia, flight, stride, plugin, polish]
  let leaveMode: (() => void) | undefined
  for (const layer of layers) {
    const off = layer.mount!(ctx)
    if (layer === plugin && off) leaveMode = off
    else if (off) undo.push(off)
  }
  for (const layer of layers) layer.onModeChange?.(ctx, ctx.mode)
  // Unwind in hook installation order. The drive joins at mode entry.
  if (leaveMode) undo.push(leaveMode)
  return hero
}

function frame(hero: TestHero, dt: number) {
  hero.holder.updateMatrixWorld(true)
  hero.drive.follow(hero.holder.matrixWorld.elements, dt)
  hero.drive.update(dt, hero.state)
  hero.holder.updateMatrixWorld(true)
}

it.each([30, 60])('holds both balls through the mid-step release at %i Hz', hz => {
  const h = player(true)
  const walker = new BaseWalker({ colliders: [], points: [], onInteract() {} })
  const input = { ...noInput(), moveY: 1 }
  const graph = h.drive.body.graph as typeof h.drive.body.graph & { phase: number }
  const dt = 1 / hz
  const held = [new THREE.Vector3(), new THREE.Vector3()]
  const samples = [0, 0]
  let drift = 0, distance = 0, cycles = 0, last = -1
  let highHeel = 0, highToe = 0
  for (let i = 0; i < 6 * hz; i++) {
    walker.update(dt, input)
    walker.locomotion(h.state)
    h.holder.position.z = walker.state.z
    frame(h, dt)
    if (i < 2 * hz) continue
    if (last >= 0) cycles += (graph.phase - last + 1) % 1
    last = graph.phase
    for (let side = 0; side < 2; side++) {
      const u = (graph.phase + 0.5 * side) % 1
      const suffix = side ? '_r' : '_l'
      const ball = h.at('ball' + suffix)
      const heel = h.at('foot' + suffix)
      if (u < 0.08) highToe = Math.max(highToe, ball.y)
      if (u > 0.4 && u < 0.56) highHeel = Math.max(highHeel, heel.y)
      if (u < 0.12 || u > 0.5) {
        held[side].y = 0
        continue
      }
      // Do not use the graph's held flag to exclude the slip itself.
      if (held[side].y) {
        const dx = held[side].x - ball.x, dz = held[side].z - ball.z
        drift += Math.sqrt(dx * dx + dz * dz)
        distance += h.state.speed * dt
        samples[side]++
      }
      held[side].copy(ball)
    }
  }
  expect(Math.min(...samples)).toBeGreaterThan(hz)
  expect(drift / distance).toBeLessThan(0.001)
  expect(h.state.speed).toBeCloseTo(1.6, 4)
  expect(h.state.speed * (4 - dt) / cycles).toBeCloseTo(1.493, 2)
  expect(highToe).toBeGreaterThan(0.075)
  expect(highHeel).toBeGreaterThan(0.15)
})

it.each([[30, 0], [60, 0], [60, 6], [60, 13], [60, 20]])('absorbs a sprint stop at %i Hz, offset %i', (hz, offset) => {
  const h = player(false)
  const dt = 1 / hz
  const mv = makeMoveState()
  const intent = { wantX: 0, wantZ: 8.58, faceX: 0, faceZ: 1, jump: false, dodge: false }
  const held = [new THREE.Vector3(), new THREE.Vector3()]
  let samples = 0
  for (let i = -3 * hz - offset; i < hz; i++) {
    if (i === 0) intent.wantZ = 0
    stepMove(mv, intent, dt)
    h.holder.position.z += mv.vz * dt
    h.state.speed = mv.vz
    h.drive.wish(0, i < 0 ? 1 : 0, i < 0)
    frame(h, dt)
    const t = (i + 1) * dt
    if (t >= 0.03 && t <= 0.085) {
      const left = h.at('ball_l'), right = h.at('ball_r')
      if (t < 0.03 + dt) {
        held[0].copy(left)
        held[1].copy(right)
      } else {
        // The supporting boot stays put while the other swings through.
        expect(Math.min(Math.abs(left.z - held[0].z), Math.abs(right.z - held[1].z))).toBeLessThan(0.001)
      }
    }
    if (t < 0.25 || t > 0.42) continue
    const hip = h.at('pelvis')
    const neck = h.at('neck_01').sub(hip)
    const lean = Math.atan2(neck.z, neck.y) * 180 / Math.PI
    expect(lean).toBeGreaterThan(4)
    expect(lean).toBeLessThan(16)
    expect(hip.y).toBeGreaterThan(0.75)
    expect(hip.y).toBeLessThan(0.86)
    const left = h.at('foot_l').z - hip.z, right = h.at('foot_r').z - hip.z
    expect(Math.max(left, right)).toBeGreaterThan(0.24)
    expect(Math.min(left, right)).toBeLessThan(-0.29)
    expect(h.at('hand_l').x - h.at('hand_r').x).toBeGreaterThan(0.62)
    for (let side = 0; side < 2; side++) {
      const ball = h.at(side ? 'ball_r' : 'ball_l')
      if (samples) expect(ball.distanceTo(held[side])).toBeLessThan(0.001)
      else held[side].copy(ball)
    }
    samples++
  }
  expect(samples).toBeGreaterThan(3)
  expect(h.drive.body.graph.state).toBe('idle')
})

it('leaves the walk on the walls and deliberate sprint inputs alone', () => {
  const hero = player(true, true)
  const control = new TestHero(lib, true)
  const wall = new THREE.Group()
  wall.name = 'defend'
  hero.holder.parent!.add(wall)
  for (let i = 0; i < 300; i++) {
    const sprint = i >= 150
    wall.visible = !sprint
    for (const h of [hero, control]) {
      h.drive.wish(0, 1, sprint)
      h.frame(sprint ? 1 : 1.6 / 3.9, 0, sprint)
    }
    if (i % 10 === 0) {
      for (const side of ['l', 'r']) {
        const joint = 'ball_' + side
        expect(hero.at(joint).distanceTo(control.at(joint))).toBeLessThan(0.00001)
      }
    }
  }
})

it.each([false, true])('preserves Match starts and turns with reduced motion %s', reduced => {
  const saved = settings.getSettings()
  vi.spyOn(settings, 'getSettings').mockReturnValue({ ...saved, reduceMotion: reduced })
  const hero = player(false, true)
  const control = new TestHero(lib, false)
  const mv = makeMoveState()
  const intent = { wantX: 0, wantZ: 8.58, faceX: 0, faceZ: 1, jump: false, dodge: false }
  let stopped = false
  for (let i = 0; i < 260; i++) {
    const turn = i >= 90
    const run = i < 200
    intent.wantX = turn && run ? 8.58 : 0
    intent.wantZ = turn ? 0 : 8.58
    stepMove(mv, intent, 1 / 60)
    for (const h of [hero, control]) {
      h.holder.position.x += mv.vx / 60
      h.holder.position.z += mv.vz / 60
      h.holder.rotation.y = turn ? Math.PI / 2 : 0
      h.state.speed = Math.sqrt(mv.vx * mv.vx + mv.vz * mv.vz)
      h.drive.wish(intent.wantX / 8.58, intent.wantZ / 8.58, run)
      frame(h, 1 / 60)
    }
    if (!run && hero.drive.body.graph.state === 'stop') stopped = true
    if (run || reduced) {
      expect(hero.at('foot_l').distanceTo(control.at('foot_l'))).toBeLessThan(0.00001)
      expect(hero.at('neck_01').distanceTo(control.at('neck_01'))).toBeLessThan(0.00001)
    }
  }
  expect(stopped).toBe(true)
})
