import { expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { BaseWalker, noInput } from '../src/bases/walker/index.ts'
import inertia from '../src/features/astra-loco-inertia/register.ts'
import plugin from '../src/features/astra-ref-run-start-turn-brake/register.ts'
import { Effort } from '../src/features/astra-ref-run-start-turn-brake/effort.ts'
import airborne from '../src/features/astra-ref-sprinter-airborne/register.ts'
import stride from '../src/features/astra-sprint-biomechanics/register.ts'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import responsive from '../src/features/ref-sprint-responsiveness/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import type { FullGraph } from '../src/game/motion-graph.ts'
import { makeMoveState, stepMove } from '../src/game/move.ts'
import * as settings from '../src/game/settings.ts'

const lib = fighter('fire')

it('banks into travel across the yaw seam, ignoring camera turns and straight reversals', () => {
  const effort = new Effort()
  const p = new TestHero(lib, false).drive.place
  for (const sign of [1, -1]) {
    effort.reset()
    for (let i = 0; i < 60; i++) {
      p.yaw = (i - 30) * sign * 0.05 + Math.PI
      p.vx = 6 * Math.sin(p.yaw)
      p.vz = 6 * Math.cos(p.yaw)
      effort.step(1 / 60, p, true, true, false)
    }
    expect(sign * effort.bank).toBeGreaterThan(0.95)
    p.yaw += 0.25
    for (let i = 0; i < 60; i++) effort.step(1 / 60, p, true, true, false)
    expect(effort.bank).toBe(0)
    p.vx *= -1
    p.vz *= -1
    p.yaw += Math.PI
    effort.step(1 / 60, p, true, true, false)
    expect(effort.bank).toBe(0)
    expect(effort.brake).toBe(0)
  }
})

it('requires a full sprint, cancels on new input and forgets the run on reset', () => {
  const effort = new Effort()
  const p = new TestHero(lib, true).drive.place
  for (const speed of [1.6, 3.9, 5.15]) {
    effort.reset()
    p.vz = 1
    effort.step(0.05, p, true, speed > 4, true)
    p.vz = speed
    effort.step(0.05, p, true, speed > 4, true)
    expect(effort.launch > 0).toBe(speed > 4)
    p.vz = 0
    effort.step(0.05, p, false, false, true)
    expect(effort.brake > 0).toBe(speed > 4)
    effort.step(0.05, p, true, false, true)
    expect(effort.brake).toBe(0)
    expect(effort.dust).toBe(false)
  }
  p.vz = 6
  effort.reset()
  effort.step(0.05, p, true, true, false)
  expect(effort.launch).toBe(0)
  effort.reset()
  effort.step(0.05, p, false, false, false)
  expect(effort.brake).toBe(0)
})

function run(home: boolean, hz: number, enabled: boolean, sprint = true, player = true) {
  const dt = 1 / hz
  const hero = new TestHero(lib, home)
  const { drive, holder, state } = hero
  const graph = drive.body.graph as FullGraph
  const scene = new THREE.Scene()
  scene.add(holder)
  if (home) {
    holder.name = 'base-hero-flame'
    scene.add(Object.assign(new THREE.Group(), { name: 'city' }))
  }
  const ctx = {
    mode: home ? 'city' : 'duel', phase: 'play', scene, hook: () => [],
    player: () => !home && player ? holder.position : null,
  } as unknown as FeatureContext
  const walker = new BaseWalker({ colliders: [], points: [], onInteract() {} })
  const input = noInput()
  const mv = makeMoveState()
  const intent = { wantX: 0, wantZ: 0, jump: false, dodge: false, faceX: 0, faceZ: 1 }
  const off = [inertia, ...(enabled ? [plugin] : []), airborne, stride, responsive].map(f => f.mount!(ctx))
  const frames = []
  let dust = 0, error = 0, held = 0, ahead = 0
  try {
    for (let i = -hz; i < 3 * hz; i++) {
      const time = i * dt
      const go = time >= 0 && time < 2
      const yaw = Math.max(0, Math.min(1.25, (time - 1) * 4))
      if (home) {
        input.sprint = sprint && go
        input.moveY = go ? 1 : 0
        walker.orbit.yaw = yaw
        walker.update(dt, input)
        holder.position.set(walker.state.x, 0, walker.state.z)
        holder.rotation.y = walker.state.yaw
        walker.locomotion(state)
      } else {
        intent.wantZ = go ? (sprint ? 7.2 : 3.9) : 0
        stepMove(mv, intent, dt)
        holder.position.x += mv.vz * dt * Math.sin(yaw)
        holder.position.z += mv.vz * dt * Math.cos(yaw)
        holder.rotation.y = yaw
        state.speed = mv.vz
        drive.wish(go ? Math.sin(yaw) : 0, go ? Math.cos(yaw) : 0, sprint && go)
      }
      holder.updateMatrixWorld(true)
      drive.follow(holder.matrixWorld.elements, dt)
      drive.update(dt, state)
      holder.updateMatrixWorld(true)
      const hip = hero.at('pelvis', true)
      const neck = hero.at('neck_01', true).sub(hip)
      const puff = scene.getObjectByName('brake-dust') as THREE.InstancedMesh | undefined
      if (puff?.visible && puff.count) {
        expect(time).toBeGreaterThan(2)
        dust = Math.max(dust, puff.count)
      }
      if (time >= 0) frames.push([state.speed, hip.y, hip.z, neck.z, neck.x, ...graph.pose.rot])
      for (const side of [0, 1] as const) {
        if (!graph.legs.stands(side)) continue
        const toe = hero.at(side ? 'ball_r' : 'ball_l', true)
        if (time > 2.08 && time < 2.4) ahead = Math.max(ahead, toe.z - hip.z)
        if (time < 1 || time > 1.45) continue
        const balls = graph.legs.balls
        error = Math.max(error, Math.abs(toe.z - balls[3 * side + 2]), Math.abs(toe.x - balls[3 * side]))
        held++
      }
    }
  } finally {
    for (const undo of off.reverse()) undo?.()
  }
  expect(scene.getObjectByName('brake-dust')).toBeUndefined()
  return { frames, error, held, dust, ahead }
}

for (const home of [true, false]) for (const hz of [30, 60]) {
  it(`drives, banks over locked toes and catches a stop in ${home ? 'Base' : 'Duel'} at ${hz} Hz`, () => {
    const before = run(home, hz, false)
    const after = run(home, hz, true)
    const at = Math.round(0.08 * hz)
    expect(after.frames[at][1]).toBeLessThan(before.frames[at][1] - 0.02)
    expect(after.frames[at][3]).toBeGreaterThan(before.frames[at][3] + 0.02)
    expect(after.frames.map(f => f[0])).toEqual(before.frames.map(f => f[0]))
    expect(after.frames.slice(hz / 2, hz)).toEqual(before.frames.slice(hz / 2, hz))
    const turn = Math.round(1.2 * hz)
    expect(after.frames[turn][4]).toBeGreaterThan(before.frames[turn][4] + 0.02)
    expect(after.held).toBeGreaterThan(2)
    expect(after.error).toBeLessThan(0.003)
    const stop = Math.round(2.2 * hz)
    expect(after.frames[stop][2]).toBeLessThan(before.frames[stop][2] - 0.04)
    expect(after.ahead).toBeGreaterThan(0.22)
    expect(after.dust).toBe(3)
    expect(after.frames.at(-1)![1]).toBeCloseTo(before.frames.at(-1)![1], 2)
  })
}

it('leaves a Base walk and other fighters alone', () => {
  expect(run(true, 30, true, false)).toEqual(run(true, 30, false, false))
  expect(run(false, 30, true, true, false)).toEqual(run(false, 30, false, true, false))
})

it('respects reduced motion and omits dust on low quality', () => {
  const saved = settings.getSettings()
  const get = vi.spyOn(settings, 'getSettings')
  try {
    get.mockReturnValue({ ...saved, reduceMotion: true })
    expect(run(true, 30, true)).toEqual(run(true, 30, false))
    get.mockReturnValue({ ...saved, reduceMotion: false, quality: 'low' })
    expect(run(false, 30, true).dust).toBe(0)
  } finally { get.mockRestore() }
})
