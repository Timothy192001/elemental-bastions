import { expect, it, vi } from 'vitest'
import { Group, PerspectiveCamera, Scene } from 'three'
import { BaseWalker, noInput } from '../src/bases/walker/index.ts'
import posture from '../src/features/astra-hero-motion-v7/register.ts'
import inertia from '../src/features/astra-loco-inertia/register.ts'
import refine from '../src/features/astra-ref-run-biomechanics-polish/register.ts'
import start from '../src/features/astra-ref-run-start-turn-brake/register.ts'
import flight from '../src/features/astra-ref-sprinter-airborne/register.ts'
import stride from '../src/features/astra-sprint-biomechanics/register.ts'
import { Launch } from '../src/features/astra-sprint-start-launch/launch.ts'
import launch from '../src/features/astra-sprint-start-launch/register.ts'
import wave from '../src/features/astra-wave5-sprint-ref-strip-verify/register.ts'
import polish from '../src/features/hero-locomotion-polish/register.ts'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import responsive from '../src/features/ref-sprint-responsiveness/register.ts'
import type { FeatureContext } from '../src/features/types.ts'
import type { FullGraph } from '../src/game/motion-graph.ts'
import type { MotionInput } from '../src/game/motion-types.ts'
import { makeMoveState, stepMove } from '../src/game/move.ts'
import * as settings from '../src/game/settings.ts'

const lib = fighter('fire')
const layers = [posture, inertia, refine, start, flight, stride, launch, wave, polish, responsive]

function setup(home: boolean) {
  const hero = new TestHero(lib, home)
  const { holder } = hero
  const scene = new Scene()
  scene.add(holder)
  if (home) {
    holder.name = 'base-hero-flame'
    scene.add(Object.assign(new Group(), { name: 'city' }))
  }
  const ctx = {
    scene, mode: home ? 'city' : 'duel', phase: 'play', camera: new PerspectiveCamera(),
    element: 'fire', hook: () => [], player: () => home ? null : holder.position,
  } as unknown as FeatureContext
  return { hero, ctx }
}

// Sample the final bones, including the layers which write after launch.
function run(home: boolean, hz: number, enabled: boolean, action: 'start' | 'walk' | 'stop' | 'cast' = 'start') {
  const { hero, ctx } = setup(home)
  const { drive, holder, state } = hero
  const graph = drive.body.graph as FullGraph & { phase: number }
  const walker = new BaseWalker({ colliders: [], points: [], onInteract() {} })
  const input = noInput()
  const mv = makeMoveState()
  const intent = { wantX: 0, wantZ: 0, jump: false, dodge: false, faceX: 0, faceZ: 1 }
  const dt = 1 / hz
  const frames = []
  const off = layers.filter(f => enabled || f !== launch).map(f => f.mount!(ctx))
  try {
    for (let i = -90; i <= hz; i++) {
      const go = (i > 0 || action === 'walk') && !(action === 'stop' && i > 6)
      const sprint = go && i > 0
      if (home) {
        input.sprint = sprint
        input.moveY = go ? 1 : 0
        walker.update(dt, input)
        walker.locomotion(state)
        holder.position.set(walker.state.x, 0, walker.state.z)
        holder.rotation.y = walker.state.yaw
      } else {
        intent.wantZ = sprint ? 8.58 : go ? 1.6 : 0
        stepMove(mv, intent, dt)
        state.speed = mv.vz
        holder.position.z += dt * mv.vz
        drive.wish(0, go ? 1 : 0, sprint)
      }
      state.cast = action === 'cast' && i === 7 ? 'Kata_Punch' : ''
      holder.updateMatrixWorld(true)
      drive.follow(holder.matrixWorld.elements, dt)
      drive.update(dt, state)
      holder.updateMatrixWorld(true)
      if (i < 0 && (action !== 'walk' || i < -hz)) continue
      const hip = hero.at('pelvis')
      const trunk = hero.at('neck_01').sub(hip)
      const sides = ['l', 'r'].map(side => {
        const thigh = hero.at('calf_' + side).sub(hero.at('thigh_' + side))
        return {
          toe: hero.at('ball_' + side),
          knee: Math.atan2(thigh.z, -thigh.y) * 180 / Math.PI,
          wrist: hero.at('hand_' + side).z - hip.z,
        }
      })
      frames.push({
        i, sides, lean: Math.atan2(trunk.z, trunk.y) * 180 / Math.PI,
        travel: [state.speed, holder.position.z, graph.phase, graph.legs.stands(0), graph.legs.stands(1)],
        casting: drive.casting, turns: hero.turns(),
      })
    }
  } finally {
    for (const undo of off.reverse()) undo?.()
  }
  return frames
}

function checkHandoff(after: ReturnType<typeof run>, before: ReturnType<typeof run>, from: number) {
  let peak = 0
  for (let i = from; i < after.length; i++) {
    const a = after[i], b = before[i]
    for (let j = 0; j < a.turns.length; j++) peak = Math.max(peak, Math.abs(a.turns[j] - b.turns[j]))
  }
  expect(peak).toBeLessThan(0.001)
}

function bytesPerTick(home: boolean, enabled: boolean, motionOnly: boolean) {
  const { hero, ctx } = setup(home)
  const { drive, state, holder } = hero
  const { body, place } = drive
  const dt = 1 / 60
  // Capture the input as in Trial 2. Profile the graph, stride, real
  // skeleton write and launch, then compare the whole drive on and off.
  const overlay = new Launch()
  let input!: MotionInput
  if (motionOnly) {
    const update = body.update
    body.update = (_dt, next) => { input = next }
    drive.update(dt, state)
    body.update = update
    overlay.bind(drive)
    input.wishZ = place.wishZ = 1
  }
  const features = motionOnly ? [stride] : enabled ? [stride, launch, wave] : [stride, wave]
  const off = features.map(f => f.mount!(ctx))
  const e = holder.matrixWorld.elements
  function cycle() {
    for (let i = 0; i < 40; i++) {
      state.speed = i < 8 ? 1.6 : Math.min(home ? 5.148 : 8.58, 1.6 + (i - 7) * (home ? 0.15 : 0.7))
      if (motionOnly) {
        input.sprint = place.sprint = i >= 8
        input.vz = place.vz = state.speed
        place.z += dt * state.speed
        body.update(dt, input, place)
        overlay.step(drive, state, dt, input.sprint, home)
      } else {
        holder.position.z = e[14] += dt * state.speed
        drive.wish(0, 1, i >= 8)
        drive.follow(e, dt)
        drive.update(dt, state)
      }
    }
  }
  try {
    for (let i = 0; i < 350; i++) cycle()
    const samples = []
    for (let i = 0; i < 21; i++) {
      const used = process.memoryUsage().heapUsed
      cycle()
      const delta = process.memoryUsage().heapUsed - used
      if (delta > 0) samples.push(delta / 40)
    }
    expect(samples.length).toBeGreaterThan(10)
    return samples.sort((a, b) => a - b)[samples.length >> 1]
  } finally {
    for (const undo of off.reverse()) undo?.()
  }
}

for (const home of [true, false]) {
  const mode = home ? 'Base' : 'Match'
  for (const hz of [30, 60]) for (const action of ['start', 'walk'] as const) {
    it(`${mode} at ${hz} Hz launches from ${action === 'walk' ? 'a relaxed walk' : 'rest'} and settles`, () => {
      const before = run(home, hz, false, action)
      const after = run(home, hz, true, action)
      expect(after.map(f => f.travel)).toEqual(before.map(f => f.travel))
      expect(after.filter(f => f.i <= 0)).toEqual(before.filter(f => f.i <= 0))
      const frames = after.slice(-hz - 1)
      const old = before.slice(-hz - 1)
      const drive = frames[hz / 10]
      expect(drive.lean).toBeGreaterThan(27)
      expect(drive.lean).toBeGreaterThan(old[hz / 10].lean + 1)
      const first = frames.slice(1, Math.ceil(hz * 0.31) + 1)
      expect(first.some(f => f.sides.some((leg, j) => {
        const other = f.sides[1 - j]
        return leg.knee > 70 && other.knee < 5 && leg.wrist < -0.04 && other.wrist > 0.45
      }))).toBe(true)
      expect(frames.slice(1, hz / 2).some(f => f.sides.some(leg => leg.knee < -27))).toBe(true)
      if (action === 'start') expect(drive.sides[0].knee).toBeGreaterThan(old[hz / 10].sides[0].knee + 12)

      // Test the loaded toe even when the graph briefly reports neither held.
      const side = action === 'walk' ? (frames[0].travel[3] ? 0 : 1) : home ? 1 : 0
      const anchor = frames[0].sides[side].toe
      const stance = home && action === 'start' ? 0.18 : 0.067
      for (const f of frames.slice(1, Math.floor(hz * stance) + 1)) {
        const toe = f.sides[side].toe
        const dx = toe.x - anchor.x, dz = toe.z - anchor.z
        expect(Math.sqrt(dx * dx + dz * dz)).toBeLessThan(0.005)
      }
      for (let i = Math.ceil(hz * 0.35); i <= hz; i++) {
        expect(Math.abs(frames[i].lean - frames[i - 1].lean)).toBeLessThan(240 / hz)
      }
      checkHandoff(frames, old, Math.ceil(0.85 * hz))
    })
  }

  for (const action of ['stop', 'cast'] as const) {
    it(`${mode} releases the launch on ${action}`, () => {
      const before = run(home, 60, false, action)
      const after = run(home, 60, true, action)
      expect(after[7].casting).toBe(action === 'cast')
      const offset = (i: number) => after[i].lean - before[i].lean
      expect(offset(6)).toBeGreaterThan(1)
      expect(offset(7)).toBeGreaterThan(offset(6) * 0.7)
      expect(Math.abs(offset(11))).toBeLessThan(offset(6) * 0.25)
      // Match sleeve clearance retains a decaying arm offset after a stop.
      expect(Math.abs(offset(13))).toBeLessThan(0.01)
      checkHandoff(after, before, 48)
    })
  }

  it(`${mode} keeps repeated launches including the motion graph under 6000 bytes per tick`, () => {
    const motion = bytesPerTick(home, true, true)
    const before = bytesPerTick(home, false, false)
    const after = bytesPerTick(home, true, false)
    console.info(process.version, mode, 'B/tick, graph and launch', Math.round(motion),
      'whole drive before', Math.round(before), 'after', Math.round(after))
    expect(motion).toBeLessThan(6000)
    expect(after - before).toBeLessThan(600)
  }, 60000)
}

it('leaves reduced motion alone', () => {
  const prefs = settings.getSettings()
  const get = vi.spyOn(settings, 'getSettings').mockReturnValue({ ...prefs, reduceMotion: true })
  try {
    expect(run(true, 30, true)).toEqual(run(true, 30, false))
  } finally { get.mockRestore() }
})
