// A blow that carries its fighter in is stepped: measured on the exported fighters' skeletons and clips, with the plugin on and
// off. The way in is the one a duel gives (metres a 60th of a second, from 2 m away, taken down in the built game).
import { expect, it } from 'vitest'
import type { FeatureContext } from '../src/features/types.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import plugin from '../src/features/strike-step-in/register.ts'
import { STEP_IN } from '../src/features/strike-step-in/step.ts'
import { COMBOS } from '../src/game/combo.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import type { FullGraph } from '../src/game/motion-graph.ts'
import { Legs } from '../src/game/motion-legs.ts'

const BODIES = ['fire', 'water', 'earth', 'air'] as const
type Body = (typeof BODIES)[number]
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))
const WAY_IN = [0, 28, 28, 28, 21, 14, 14, 14, 13, 3, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1].map((x) => x / 100)
const far = WAY_IN.map((_, i) => WAY_IN.slice(0, i + 1).reduce((a, b) => a + b))
/** how far in they are, `t` seconds after the press (m) */
const way = (t: number): number => {
  const x = t * 60
  if (x <= 0) return 0
  const i = Math.floor(x)
  return i + 1 >= far.length ? far[far.length - 1] : far[i] + (far[i + 1] - far[i]) * (x - i)
}
const put = (on: boolean): (() => void) => (on ? (plugin.mount!({} as FeatureContext) as () => void) : () => {})

interface Blow { slid: number; most: number; sink: number; low: number; hands: number[]; end: number[]; turns: number[]; jolt: number }
/** One blow, `step` of the chain, after a second on their feet. `run`: m/s they go on at besides. */
function strike(body: Body, step: number, on: boolean, { hz = 60, slope = 0, run = 0, dir = 1, calm = false, struck = true } = {}): Blow {
  const off = put(on)
  try {
    const lib = libs.get(body)!
    const h = new TestHero(lib, calm)
    h.drive.element = body
    h.state.foeDist = 2
    const ground = (_x: number, z: number): number => z * slope
    h.state.groundAt = ground
    const { dur } = COMBOS[body][step]
    const dt = 1 / hz
    const o: Blow = { slid: 0, most: 0, sink: 0, low: 9, hands: [], end: [], turns: [], jolt: 0 }
    let last = [h.at('ball_l'), h.at('ball_r')]
    let hips = [0, 0]
    for (let i = -hz; i < 1.4 * hz; i++) {
      const t = i * dt
      const p = h.holder.position
      p.z = (way(t) * dir + run * (t + 1)) * (struck || run ? 1 : dir)
      p.y = ground(0, p.z)
      Object.assign(h.state, { speed: run, comboStep: struck && i >= 0 && t < dur ? step : -1, comboT: Math.max(0, t), comboDur: dur })
      h.drive.wish(0, run ? 1 : 0)
      h.holder.updateMatrixWorld(true)
      h.drive.follow(h.holder.matrixWorld.elements, dt)
      h.drive.update(dt, h.state)
      h.holder.updateMatrixWorld(true)
      const now = [h.at('ball_l'), h.at('ball_r')]
      if (i >= 0) {
        for (const k of [0, 1]) {
          const b = now[k]
          const up = b.y - ground(b.x, b.z) - lib.rest.ball
          const go = Math.hypot(b.x - last[k].x, b.z - last[k].z)
          if (up < 0.025 && go * hz > 1) o.slid += go
          if (up < 0.025) o.most = Math.max(o.most, go * hz)
          o.sink = Math.max(o.sink, -up)
        }
        const y = h.at('pelvis').y - p.y
        o.low = Math.min(o.low, y)
        if (i > 1) o.jolt = Math.max(o.jolt, Math.abs(y - 2 * hips[0] + hips[1]))
        hips = [y, hips[0]]
        o.hands.push(...h.at('hand_l', true).toArray(), ...h.at('hand_r', true).toArray())
        o.turns.push(...h.turns())
      }
      last = now
    }
    o.end = [...h.at('ball_l', true).toArray(), ...h.at('ball_r', true).toArray()]
    return o
  } finally {
    off()
  }
}
const apart = (a: number[], b: number[]): number => a.reduce((most, x, i) => Math.max(most, Math.abs(x - b[i])), 0)

it('is one of the features', () => {
  expect(plugin.id).toBe('strike-step-in')
})

// (first of all: once every body and pace has been through here, the same tick makes 7 KB, with the plugin or without)
it('adds next to nothing to a tick\'s garbage', () => {
  const h = new TestHero(libs.get('fire')!, false)
  h.drive.element = 'fire'
  const { dur } = COMBOS.fire[0]
  let n = 0
  const tick = (): void => {
    const t = (n++ % 40) / 60
    h.holder.position.z += t > 0 && t < 0.15 ? 0.2 : 0
    h.state.comboStep = t < dur ? 0 : -1
    h.state.comboT = t
    h.state.comboDur = dur
    h.drive.wish(0, 0)
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
    h.drive.update(1 / 60, h.state)
  }
  const median = (): number => {
    const got: number[] = []
    for (let k = 0; got.length < 15 && k < 60; k++) {
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 200; i++) tick()
      const bytes = process.memoryUsage().heapUsed - from
      if (bytes > 0) got.push(bytes / 200)
    }
    expect(got).toHaveLength(15)
    return got.sort((a, b) => a - b)[7]
  }
  for (let i = 0; i < 20_000; i++) tick()
  const was = median()
  const off = put(true)
  for (let i = 0; i < 20_000; i++) tick()
  const now = median()
  off()
  console.log(`a chain of blows: ${was.toFixed(0)} bytes a tick without, ${now.toFixed(0)} with`)
  expect(now).toBeLessThan(6000)
  expect(now - was).toBeLessThan(200)
}, 60_000)

for (const body of BODIES)
  it(`${body}: every blow of the chain is stepped in to`, () => {
    for (const hz of [60, 30, 120]) {
      let [was, now] = [0, 0]
      for (let step = 0; step < COMBOS[body].length; step++) {
        const at = `${body}, blow ${step + 1}, ${hz} Hz`
        const a = strike(body, step, false, { hz })
        const b = strike(body, step, true, { hz })
        was += a.slid
        now += b.slid
        expect(b.slid, `${at}: metres slid along the floor`).toBeLessThan(a.slid * 0.7)
        expect(b.sink, `${at}: into the floor`).toBeLessThan(Math.max(0.006, a.sink + 0.003))
        // the body, and so the blow, is where it was; only the feet get there another way
        expect(Math.abs(b.low - a.low), `${at}: how low the hips go`).toBeLessThan(0.01)
        expect(b.jolt, `${at}: a jolt of the hips`).toBeLessThan(a.jolt + 0.008)
        const hit = Math.round(COMBOS[body][step].hitAt * hz) * 6
        expect(apart(a.hands.slice(hit, hit + 6), b.hands.slice(hit, hit + 6)), `${at}: the hands as the blow lands`).toBeLessThan(0.02)
        expect(apart(a.hands, b.hands), `${at}: the hands at any time`).toBeLessThan(0.065)
        expect(apart(a.end, b.end), `${at}: where they stand afterwards`).toBeLessThan(0.05)
      }
      console.log(`${body} at ${hz} Hz: five blows, ${was.toFixed(2)} m slid before, ${now.toFixed(2)} m now`)
      expect(now, `${body} at ${hz} Hz`).toBeLessThan(was * 0.35)
    }
  }, 60_000)

it('holds on a slope, up and down', () => {
  for (const slope of [0.15, -0.15])
    for (const body of BODIES) {
      const a = strike(body, 0, false, { slope })
      const b = strike(body, 0, true, { slope })
      expect(b.turns.every(Number.isFinite)).toBe(true)
      expect(b.slid, `${body} at ${slope}`).toBeLessThan(a.slid * 0.6)
      expect(b.sink, `${body} at ${slope}: into the ground`).toBeLessThan(Math.max(0.01, a.sink + 0.005))
    }
}, 60_000)

it('leaves a blow on the run, a shove without a blow, a stand, a run and the hero at home exactly as they were', () => {
  for (const [what, more] of Object.entries({
    'a blow at a jog': { run: 4 },
    'a blow at a sprint': { run: 9.74 },
    'a shove': { struck: false, dir: -1 },
    'a sprint': { struck: false, run: 9.74 },
    'at home': { struck: false, run: 1.6, calm: true },
  }))
    for (const body of ['fire', 'earth'] as const) expect(apart(strike(body, 0, true, more).turns, strike(body, 0, false, more).turns), `${body}: ${what}`).toBe(0)
}, 60_000)

it('reads things that are private to the legs: they are still there', () => {
  const h = new TestHero(libs.get('fire')!, false)
  h.frame(0)
  const legs = (h.drive.body.graph as FullGraph).legs as unknown as Record<string, any>
  for (const k of ['hold', 'aim']) expect(typeof legs[k], k).toBe('function')
  expect(legs.hold.length).toBe(8)
  expect(legs.aim.length).toBe(6)
  expect(legs.j.pos).toBeInstanceOf(Float32Array)
  for (const k of ['px', 'pz']) expect(typeof legs[k], k).toBe('number')
  for (const k of ['dt', 'cs', 'sn', 'vx', 'vz', 'carried']) expect(typeof legs.now[k], k).toBe('number')
  for (const f of legs.feet) {
    expect(typeof f.held).toBe('boolean')
    for (const k of ['p', 'x', 'z']) expect(typeof f[k], k).toBe('number')
    for (const k of ['ox', 'oz', 'oy', 'hang']) expect(typeof f[k].x, k).toBe('number')
  }
  expect(STEP_IN.high).toBeGreaterThan(0.025)
})

it('puts back what it wrapped', () => {
  const legs = Legs.prototype as unknown as { hold: unknown; aim: unknown }
  const { hold, aim } = legs
  const { update } = MotionDrive.prototype
  const off = put(true)
  expect([legs.hold === hold, legs.aim === aim, MotionDrive.prototype.update === update]).toEqual([false, false, false])
  off()
  expect([legs.hold === hold, legs.aim === aim, MotionDrive.prototype.update === update]).toEqual([true, true, true])
})
