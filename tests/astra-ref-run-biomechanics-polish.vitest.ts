import * as THREE from 'three'
import { expect, it, vi } from 'vitest'
import { refineSprint } from '../src/features/astra-ref-run-biomechanics-polish/sprint.ts'
import { flight } from '../src/features/astra-ref-sprinter-airborne/flight.ts'
import { runningStride } from '../src/features/astra-sprint-biomechanics/stride.ts'
import { footPath } from '../src/game/motion-legs.ts'
import type { MotionInput } from '../src/game/motion-types.ts'
import run from '../src/features/astra-ref-run-biomechanics-polish/register.ts'
import airborne from '../src/features/astra-ref-sprinter-airborne/register.ts'
import stride from '../src/features/astra-sprint-biomechanics/register.ts'
import polish from '../src/features/hero-locomotion-polish/register.ts'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import type { FeatureContext } from '../src/features/types.ts'
import type { FullGraph } from '../src/game/motion-graph.ts'
import * as settings from '../src/game/settings.ts'

const lib = fighter('fire')
const deg = 180 / Math.PI

function sample(home: boolean, speed: number, hz: number, enabled: boolean, player = true) {
  const h = new TestHero(lib, home)
  const { drive, state, holder } = h
  const scene = new THREE.Scene()
  if (home) holder.name = 'base-hero-test'
  scene.add(holder)
  const ctx = {
    mode: home ? 'city' : 'duel', scene, player: () => player && !home ? holder.position : null,
  } as unknown as FeatureContext
  const graph = drive.body.graph as FullGraph & { phase: number; duty: number }
  const layers = enabled ? [run, airborne, stride, polish] : [airborne, stride, polish]
  const off = layers.map(f => f.mount!(ctx))
  const span = (name: string) => h.at(name + '_l').sub(h.at(name + '_r'))
  const frames = []
  try {
    state.speed = speed
    for (let i = 0; i < 4 * hz; i++) {
      holder.position.z += speed / hz
      holder.updateMatrixWorld(true)
      drive.follow(holder.matrixWorld.elements, 1 / hz)
      if (!home) drive.wish(0, 1, speed > 5)
      drive.update(1 / hz, state)
      holder.updateMatrixWorld(true)
      if (i < 2 * hz) continue
      const hip = h.at('pelvis')
      const hips = span('thigh')
      const shoulders = span('upperarm')
      const sides = (['l', 'r'] as const).map((s, side) => {
        const toe = h.at('ball_' + s)
        const foot = toe.clone().sub(h.at('foot_' + s))
        const hand = h.at('hand_' + s)
        const elbow = h.at('lowerarm_' + s)
        const upper = elbow.clone().sub(h.at('upperarm_' + s))
        return {
          toe, pitch: deg * Math.atan2(-foot.y, foot.z), held: graph.legs.stands(side as 0 | 1),
          wrist: hand.z - hip.z, flex: deg * upper.angleTo(hand.sub(elbow)),
        }
      })
      frames.push({
        phase: graph.phase, duty: graph.duty, y: hip.y, sides, knee: span('calf').z,
        roll: deg * Math.atan2(hips.y, hips.x), yaw: deg * Math.atan2(hips.z, hips.x),
        shoulders: deg * Math.atan2(shoulders.z, shoulders.x),
      })
    }
  } finally {
    for (const undo of off.reverse()) undo?.()
  }
  return frames
}

it.each([[true, 5.148, 60], [false, 8.58, 30], [false, 5.148, 60]] as const)(
  'keeps the stride clock and loaded feet at %s, %s m/s, %s Hz', (home, speed, hz) => {
    const old = sample(home, speed, hz, false)
    const now = sample(home, speed, hz, true)
    let push = 0, strike = 0, support = 0, flight = 0, slip = 0, contacts = 0
    let rotation = 0, list = 0
    for (const [i, frame] of now.entries()) {
      const prev = old[i]
      expect(frame.phase).toBe(prev.phase)
      const step = frame.phase % 0.5
      if (Math.abs(step - frame.duty * 0.55) < 0.025) {
        support++
        expect(frame.y).toBeLessThan(prev.y - 0.007)
        list = Math.max(list, Math.abs(frame.roll - prev.roll))
      }
      if (Math.abs(step - (frame.duty + 0.5) / 2) < 0.035) {
        flight++
        expect(frame.y).toBeGreaterThan(prev.y)
        expect(frame.shoulders * frame.yaw).toBeLessThan(0)
        expect(frame.knee * (frame.sides[0].wrist - frame.sides[1].wrist)).toBeLessThan(0)
        rotation = Math.max(rotation, Math.abs(frame.shoulders - frame.yaw) - Math.abs(prev.shoulders - prev.yaw))
      }
      for (let j = 0; j < 2; j++) {
        const side = frame.sides[j]
        const prior = now[i - 1]?.sides[j]
        expect(side.flex).toBeGreaterThan(75)
        expect(side.flex).toBeLessThan(105)
        expect(side.held).toBe(prev.sides[j].held)
        if (side.held) {
          expect(side.toe.distanceTo(prev.sides[j].toe)).toBeLessThan(0.002)
          push = Math.max(push, side.pitch - prev.sides[j].pitch)
          if (prior?.held) {
            const dx = side.toe.x - prior.toe.x, dz = side.toe.z - prior.toe.z
            slip += Math.sqrt(dx * dx + dz * dz)
            contacts++
          }
        } else if ((frame.phase + 0.5 * j) % 1 > 0.9) {
          strike = Math.max(strike, prev.sides[j].pitch - side.pitch)
        }
      }
    }
    expect(contacts).toBeGreaterThan(8)
    expect(slip * hz / (contacts * speed)).toBeLessThan(0.01)
    expect(Math.min(flight, support)).toBeGreaterThan(3)
    expect(push).toBeGreaterThan(5)
    expect(strike).toBeGreaterThan(8)
    expect(rotation).toBeGreaterThan(2)
    expect(list).toBeGreaterThan(2)
    const heights = now.map(f => f.y)
    const low = now[heights.indexOf(Math.min(...heights))]
    const high = now[heights.indexOf(Math.max(...heights))]
    expect(Math.abs(low.phase % 0.5 - low.duty / 2)).toBeLessThan(0.05)
    expect(high.sides.some(s => s.held)).toBe(false)
    for (let j = 0; j < 2; j++) {
      const wrist = now.map(f => f.sides[j].wrist)
      expect(Math.min(...wrist)).toBeLessThan(-0.19)
      expect(Math.max(...wrist)).toBeGreaterThan(0.55)
    }
  },
)

it('leaves Base walking, jogging and other fighters unchanged', () => {
  for (const v of [1.4, 1.6, 3.9]) expect(sample(true, v, 30, true)).toEqual(sample(true, v, 30, false))
  expect(sample(false, 8.58, 30, true, false)).toEqual(sample(false, 8.58, 30, false, false))
})

it('honours reduced motion and keeps the same contact timing on Low', () => {
  const prefs = settings.getSettings()
  const read = vi.spyOn(settings, 'getSettings')
  try {
    const old = sample(true, 5.148, 30, false)
    read.mockReturnValue({ ...prefs, reduceMotion: true })
    expect(sample(true, 5.148, 30, true)).toEqual(old)
    read.mockReturnValue({ ...prefs, reduceMotion: false, quality: 'low' })
    const low = sample(true, 5.148, 30, true)
    expect(low.map(f => f.phase)).toEqual(old.map(f => f.phase))
    expect(low.some((f, i) => f.y < old[i].y - 0.01)).toBe(true)
  } finally {
    read.mockRestore()
  }
})

it.each([true, false])('keeps graph and sprint layers below 6000 bytes per tick (Base %s)', home => {
  const h = new TestHero(lib, home)
  const { drive, state } = h
  const { body, place } = drive
  const { graph } = body
  const dt = 1 / 60
  state.speed = place.vz = home ? 5.148 : 8.58
  place.wishZ = 1
  place.sprint = true
  for (let i = 0; i < 120; i++) {
    place.z += place.vz * dt
    drive.update(dt, state)
  }
  // Capture the graph's actual inputs once. Keep Three.js and test
  // instrumentation out of the graph allocation measurement.
  const update = body.update
  let input!: MotionInput
  body.update = (_dt, next) => { input = next }
  drive.update(dt, state)
  body.update = update
  const path = footPath(graph.shown.clip!.clip, body.rest, true)
  function tick(count: number) {
    for (let i = 0; i < count; i++) {
      place.z += place.vz * dt
      graph.update(dt, input, place)
      runningStride(body, input, path)
      flight(body, 1, false)
      refineSprint(body, 1, false)
    }
  }
  tick(12000)
  const bytes = Array.from({ length: 11 }, () => {
    const heap = process.memoryUsage().heapUsed
    tick(240)
    return (process.memoryUsage().heapUsed - heap) / 240
  }).sort((a, b) => a - b)[5]
  expect(bytes).toBeGreaterThanOrEqual(0)
  expect(bytes).toBeLessThan(6000)
}, 60000)
