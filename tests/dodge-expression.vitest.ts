import { afterEach, beforeEach, expect, it } from 'vitest'
import { makeCaptainState } from '../src/game/captain.ts'
import { Performance } from '../src/features/astra-dynamic-facial-expressions/performance.ts'
import plugin from '../src/features/dodge-expression/register.ts'
import { FaceClock } from '../src/features/hero-facial-expressions/mood.ts'
import type { FeatureContext } from '../src/features/types.ts'

const original = Performance.prototype.step
let stop: () => void
beforeEach(() => { stop = plugin.mount!({ phase: 'play' } as FeatureContext) as () => void })
afterEach(() => {
  stop()
  expect(Performance.prototype.step).toBe(original)
})

function fighter() {
  const s = Object.assign(makeCaptainState(), { foeDist: 2 })
  const w = Object.freeze({ ...new FaceClock(13).step(1, s), yaw: 0.12, pitch: -0.08 })
  const clip = { role: 'dodge.spin', clip: { name: 'Dodge_Torso_Spin', duration: 1 }, go: [0.1, 2 / 3] }
  const graph = { breathT: 0, shown: { clip, t: 0.23 } }
  return { s, w, graph, face: new Performance() }
}

it.each([24, 30, 60, 120])('sets the lips, exhales once and returns to guard at %i Hz', hz => {
  const { s, w, graph, face } = fighter()
  let press = 0, peak = 0, releases = 0
  for (let i = 0; i <= Math.ceil(0.61 * hz); i++) {
    const t = graph.shown.t = Math.min(1, i * 1.6 / hz)
    const wasOpen = face.open > 0.15
    face.step(1 / hz, s, 'focus', w, true, graph, false, true)
    if (t < 0.3) press = Math.max(press, face.weights.press)
    if (!wasOpen && face.open > 0.15) releases++
    peak = Math.max(peak, face.open)
    expect(face.weights.yaw).toBe(w.yaw)
    expect(face.weights.pitch).toBe(w.pitch)
  }
  expect(press).toBeGreaterThan(0.98)
  expect(releases).toBe(1)
  expect(peak).toBeGreaterThan(0.27)
  expect(peak).toBeLessThanOrEqual(0.31)
  expect(face.open).toBeLessThan(0.05)
  expect(face.weights.jaw).toBeCloseTo(w.jaw)
  expect(face.weights.press).toBeCloseTo(w.press)
})

it('preserves a full blink and holds the mirrored pose through hit-stop', () => {
  const { s, w, graph, face } = fighter()
  graph.shown.clip.role = ''
  graph.shown.clip.clip.name += '~mirror'
  face.step(0.05, s, 'focus', { ...w, lid: 1, lower: 0 }, true, graph, false, true)
  expect(face.weights).toMatchObject({ lid: 1, lower: 0, press: 1 })
  const held = { ...face.weights }
  graph.shown.t = 0.5
  face.step(0, s, 'focus', w, true, graph, false, true)
  expect(face.weights).toEqual(held)
  expect(face.open).toBe(0)
})

it('leaves spells, reduced motion, interruptions and inactive clips to the original clock', () => {
  for (const mode of ['spell', 'quiet', 'hit', 'inactive']) {
    const { s, w, graph, face } = fighter()
    const control = new Performance()
    if (mode === 'spell') {
      graph.shown.clip.role = 'attack'
      graph.shown.clip.clip.name = 'Strike'
    }
    const args: Parameters<Performance['step']> = [
      0.06, s, mode === 'hit' ? 'flinch' : 'focus', w, mode !== 'inactive', graph, mode === 'quiet', true,
    ]
    original.call(control, ...args)
    face.step(...args)
    expect(face).toEqual(control)
  }
})

it('uses the full spin when the live clip has no timing marks', () => {
  const { s, w, graph, face } = fighter()
  const spin = { breathT: 0, shown: { clip: { ...graph.shown.clip, go: null }, t: 0.3 } }
  face.step(0.05, s, 'focus', w, true, spin, false, true)
  expect(face.weights.press).toBe(1)
  spin.shown.t = 0.71
  face.step(0.05, s, 'focus', w, true, spin, false, true)
  expect(face.open).toBeCloseTo(0.31)
  expect(face.weights.jaw).toBeCloseTo(0.45)
  spin.shown.t = 1
  face.step(0.05, s, 'focus', w, true, spin, false, true)
  expect(face.weights.press).toBeCloseTo(w.press)
  expect(face.weights.jaw).toBeCloseTo(w.jaw)
  expect(face.open).toBeLessThan(0.15)
})
