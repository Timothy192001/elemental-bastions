import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { makeCaptainState } from '../src/game/captain.ts'
import { GRAPH } from '../src/game/motion-graph.ts'
import { Performance } from '../src/features/astra-dynamic-facial-expressions/performance.ts'
import { MoveRunner } from '../src/features/charged-techniques/seam.ts'
import plugin from '../src/features/combat-stamina-expression/register.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import type { FeatureContext } from '../src/features/types.ts'

const step = Performance.prototype.step
const drive = MoveRunner.prototype.drive
let stop: () => void
beforeEach(() => {
  vi.spyOn(MoveRunner.prototype, 'drive').mockImplementation(() => ({} as ReturnType<typeof drive>))
  stop = plugin.mount!({ phase: 'play' } as FeatureContext) as () => void
})
afterEach(() => {
  stop()
  vi.restoreAllMocks()
  expect(Performance.prototype.step).toBe(step)
  expect(MoveRunner.prototype.drive).toBe(drive)
})

function fighter(stamina: number) {
  const graph = { breathT: 0.81 * GRAPH.breath.time }
  const body = { graph }
  const actor = { figure: { anim: { animator: { motion: { body } } } } }
  const state = { stamina, id: null as string | null, guard: -1, frozen: 0, open: 0 }
  return { graph, body, state, side: { actor, f: { state } } }
}

function match() {
  const a = fighter(5), b = fighter(100)
  const runner = Object.assign(Object.create(MoveRunner.prototype), { sides: [a.side, b.side] })
  const s = Object.assign(makeCaptainState(), { foeDist: 3, grounded: true })
  const w = Object.freeze({ ...new FaceClock(33).step(1, s), yaw: 0.1, pitch: -0.06, lid: 1, lower: 0 })
  const face = new Performance()
  const tick = (dt = 1 / 60, graph = a.graph) => face.step(dt, s, 'focus', w, false, graph, false, true)
  runner.drive(a.side.actor, null, true, 1 / 60)
  return { a, b, runner, s, w, face, tick }
}

it.each([24, 30, 60, 120])('follows the chest and recovers without drift at %i Hz', hz => {
  const { a, face, w, tick } = match()
  a.graph.breathT = 0.19 * GRAPH.breath.time
  for (let i = 0; i < hz; i++) tick(1 / hz)
  expect(face.open).toBeCloseTo(0.12, 2)
  a.graph.breathT = 0.81 * GRAPH.breath.time
  for (let i = 0; i < hz; i++) tick(1 / hz)
  expect(face.open).toBeCloseTo(0.37, 2)
  expect(face.weights.press).toBeLessThan(0.09)
  expect(face.weights.jaw).toBeLessThan(0.32)
  expect(face.weights).toMatchObject({ yaw: w.yaw, pitch: w.pitch, lid: 1, lower: 0 })
  const held = face.open
  a.state.stamina = 40
  tick(0)
  expect(face.open).toBe(held)
  for (let i = 0; i < hz; i++) tick(1 / hz)
  expect(face.open).toBeLessThan(0.001)
  expect(face.weights).toEqual(w)
})

it('reads the current wearer even when two fighters share the pose input', () => {
  const { a, b, runner, face, tick } = match()
  tick(0.1, b.graph)
  expect(face.open).toBe(0)
  const replacement = { breathT: a.graph.breathT }
  a.body.graph = replacement
  tick()
  expect(face.open).toBe(0)
  tick(0.1, replacement)
  expect(face.open).toBeGreaterThan(0.2)
  runner.drive(a.side.actor, null, false, 0.1)
  tick(0.1, replacement)
  expect(face.open).toBeLessThan(0.06)
})

it('eases out as stamina or speed rises', () => {
  const sample = (points: number, speed: number) => {
    const { a, s, face, tick } = match()
    a.state.stamina = points
    s.speed = speed
    tick(0.1)
    return face.open
  }
  const full = sample(0, 0)
  expect(sample(24, 0)).toBeCloseTo(full / 2)
  expect(sample(0, 2.5)).toBeCloseTo(full / 2)
  expect(sample(0, 7.21)).toBe(0)
})

it('preserves the ordinary expression for attacks, guard, hit reactions and reduced motion', () => {
  for (const mode of ['move', 'guard', 'hurt', 'cast', 'quiet', 'combo', 'charge', 'air', 'calm']) {
    const { a, s, w, face } = match()
    if (mode === 'guard') a.state.guard = 0
    if (mode === 'move') a.state.id = 'dodge'
    if (mode === 'combo') s.comboStep = 0
    s.charging = mode === 'charge'
    s.grounded = mode !== 'air'
    const args: Parameters<Performance['step']> = [
      0.08, s, mode === 'hurt' ? 'flinch' : mode === 'calm' ? 'calm' : 'focus',
      w, mode === 'cast', a.graph, mode === 'quiet', true,
    ]
    const control = new Performance()
    step.call(control, ...args)
    face.step(...args)
    expect(face).toEqual(control)
  }
})
