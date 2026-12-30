// A fighter driven back by a blow steps: measured on the exported fighters' skeletons and clips, with the plugin on and off. The
// shove is the game's: `knock` m/s, dying away at 3.2 a second.
import { expect, it } from 'vitest'
import type { FeatureContext } from '../src/features/types.ts'
import plugin from '../src/features/driven-back/register.ts'
import { DRIVEN, landing, lifted, over, stepHeight, stepTime } from '../src/features/driven-back/rules.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import { CaptainAnimator } from '../src/game/captain.ts'
import { MotionDrive } from '../src/game/motion-drive.ts'
import type { FullGraph } from '../src/game/motion-graph.ts'
import { Legs } from '../src/game/motion-legs.ts'

const BODIES = ['fire', 'water', 'earth', 'air'] as const
type Body = (typeof BODIES)[number]
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))
const put = (on: boolean): (() => void) => (on ? (plugin.mount!({} as FeatureContext) as () => void) : () => {})
const WAYS = { front: [0, -1], back: [0, 1], left: [-1, 0], right: [1, 0] } as const
type Side = keyof typeof WAYS

interface Options { hz?: number; slope?: number; side?: Side; guard?: boolean; hit?: boolean; strong?: boolean; run?: number; stagger?: boolean; again?: number; state?: (t: number) => object }
interface Driven { path: number; slid: number; sink: number; low: number; jolt: number; most: number; gone: number; end: number[]; turns: number[]; home: number }
/** One blow of `knock`, after a second on their feet. `run`: m/s they go on at besides; `again`: a second blow, so much later (s). */
function blow(body: Body, knock: number, on: boolean, { hz = 60, slope = 0, side = 'front', guard = false, hit = true, strong = false, run = 0, stagger = false, again = 0, state }: Options = {}): Driven {
  const off = put(on)
  try {
    const lib = libs.get(body)!
    const h = new TestHero(lib, false)
    h.drive.element = body
    const ground = (_x: number, z: number): number => z * slope
    Object.assign(h.state, { groundAt: ground, foeDist: 2, blocking: guard, hitSide: side, hitWeight: 0.7, staggerLen: 0.5 })
    const dt = 1 / hz
    const o: Driven = { path: 0, slid: 0, sink: 0, low: 9, jolt: 0, most: 0, gone: 0, end: [], turns: [], home: 0 }
    let last = [h.at('ball_l'), h.at('ball_r')]
    let hips = [0, 0]
    let v = 0
    let hurt = 0
    const low = [true, true]
    for (let i = -hz; i < 2.4 * hz; i++) {
      const t = i * dt
      if (i === 0 || (again && i === Math.round(again * hz))) {
        v = knock
        // (as the game tells a body: a light blow only as hurt, a strong one is counted too)
        if (guard) h.state.guardHits++
        else if (strong) h.state.hits++
        hurt = guard || !hit ? 0 : 0.04
        if (stagger) h.state.staggers++
      }
      const p = h.holder.position
      p.x += WAYS[side][0] * v * dt
      p.z += (WAYS[side][1] * v + run) * dt
      p.y = ground(0, p.z)
      o.path += v * dt
      v *= Math.exp(-DRIVEN.drag * dt)
      Object.assign(h.state, { speed: run, hurt: hurt > 0 }, state?.(t))
      hurt -= dt
      // (as in a duel, nobody says where they want to go)
      if (run) h.drive.wish(0, 1)
      h.holder.updateMatrixWorld(true)
      h.drive.follow(h.holder.matrixWorld.elements, dt)
      h.drive.update(dt, h.state)
      h.holder.updateMatrixWorld(true)
      const now = [h.at('ball_l'), h.at('ball_r')]
      const y = h.at('pelvis').y - p.y
      if (i >= 0) {
        for (const k of [0, 1]) {
          const b = now[k]
          const up = b.y - ground(b.x, b.z) - lib.rest.ball
          const go = Math.hypot(b.x - last[k].x, b.z - last[k].z)
          // (on the floor at both ends of the frame: one that has just come down was carried there)
          if (up < 0.025 && low[k] && go * hz > 1) o.slid += go
          low[k] = up < 0.025
          o.gone = Math.max(o.gone, go)
          o.most = Math.max(o.most, up)
          o.sink = Math.max(o.sink, -up)
        }
        o.low = Math.min(o.low, y)
        if (i > 1) o.jolt = Math.max(o.jolt, Math.abs(y - 2 * hips[0] + hips[1]))
        o.turns.push(...h.turns())
      }
      hips = [y, hips[0]]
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
  expect(plugin.id).toBe('driven-back')
})

// (first of all: once every body and pace has been through here, the same tick makes more, with the plugin or without)
it("adds next to nothing to a tick's garbage", () => {
  const h = new TestHero(libs.get('fire')!, false)
  h.drive.element = 'fire'
  h.state.foeDist = 2
  let n = 0
  let v = 0
  const tick = (): void => {
    // (to and fro, a blow every 0.8 s)
    h.state.hurt = n % 48 < 3
    if (n++ % 48 === 0) {
      v = n % 96 < 48 ? -8 : 8
      h.state.hits++
      h.state.hitSide = v < 0 ? 'front' : 'back'
      h.state.hitWeight = 0.7
    }
    h.holder.position.z += v / 60
    v *= 0.948
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
    h.drive.update(1 / 60, h.state)
  }
  const median = (): number => {
    const got: number[] = []
    for (let k = 0; got.length < 15 && k < 60; k++) {
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 192; i++) tick()
      const bytes = process.memoryUsage().heapUsed - from
      if (bytes > 0) got.push(bytes / 192)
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
  console.log(`a blow every 0.8 s: ${was.toFixed(0)} bytes a tick without, ${now.toFixed(0)} with`)
  expect(now).toBeLessThan(6000)
  expect(now - was).toBeLessThan(400)
}, 60_000)

for (const body of BODIES)
  it(`${body}: a blow is stepped back from, from every side and at every frame rate`, () => {
    for (const hz of [30, 60, 120]) {
      let [was, now] = [0, 0]
      for (const side of ['front', 'back', 'left', 'right'] as const)
        for (const knock of [5, 8, 13]) {
          const at = `${body}, ${knock} m/s, from the ${side}, ${hz} Hz`
          const a = blow(body, knock, false, { hz, side })
          const b = blow(body, knock, true, { hz, side })
          was += a.slid
          now += b.slid
          expect(b.slid, `${at}: metres slid`).toBeLessThan(Math.max(0.35, a.slid * 0.3))
          expect(b.sink, `${at}: into the floor`).toBeLessThan(Math.max(0.008, a.sink + 0.004))
          expect(b.low, `${at}: how low the hips go`).toBeGreaterThan(a.low - 0.07)
          expect(b.jolt * hz * hz, `${at}: a jolt of the hips (m/s2)`).toBeLessThan(Math.max(90, a.jolt * hz * hz * 1.6))
          expect(b.most, `${at}: how high a boot goes`).toBeLessThan(0.24)
          expect(apart(a.end, b.end), `${at}: where they stand afterwards`).toBeLessThan(0.13)
        }
      console.log(`${body} at ${hz} Hz: twelve blows, ${was.toFixed(1)} m slid before, ${now.toFixed(2)} m now`)
      expect(now, `${body} at ${hz} Hz`).toBeLessThan(was * 0.12)
    }
  }, 60_000)

it('under a strong blow, a shove, on a raised guard, on a slope, and under one blow after another', () => {
  for (const [what, more] of Object.entries({ strong: { strong: true }, shove: { hit: false }, guard: { guard: true }, up: { slope: 0.15 }, down: { slope: -0.15 }, twice: { again: 0.2 } } as Record<string, Options>))
    for (const body of BODIES) {
      const a = blow(body, 9, false, more)
      const b = blow(body, 9, true, more)
      expect(b.turns.every(Number.isFinite)).toBe(true)
      expect(b.slid, `${body}, ${what}: metres slid`).toBeLessThan(a.slid * 0.25)
      expect(b.sink, `${body}, ${what}: into the ground`).toBeLessThan(Math.max(0.012, a.sink + 0.006))
    }
}, 60_000)

it('gives way at once to a jump, a dodge, a blow of their own and a fall', () => {
  const at = 0.15
  for (const [what, now] of Object.entries({
    jump: { grounded: false, vy: 5 }, dodge: { dodging: true }, blow: { comboStep: 0, comboDur: 0.5 }, down: { downT: 0.01 }, dead: { alive: false },
  }))
    for (const body of ['fire', 'earth'] as const) {
      const b = blow(body, 9, true, { state: (t) => (t >= at ? { ...now, ...(what === 'blow' ? { comboT: t - at } : {}) } : {}) })
      expect(b.turns.every(Number.isFinite), `${body}: ${what}`).toBe(true)
      expect(b.gone, `${body}: ${what}: a boot's longest way in a frame`).toBeLessThan(0.75)
    }
}, 60_000)

it('leaves a stand, a light tap, a gust, a run, a blow on the run and the leap back of a stagger exactly as they were', () => {
  for (const [what, [knock, more]] of Object.entries({
    'a stand': [0, { hit: false }],
    'a light tap': [1, {}],
    'a gust': [1.4, { hit: false }],
    'a sprint': [0, { hit: false, run: 9.74 }],
    'a blow at a jog': [2, { run: 5 }],
    'a stagger that throws them over': [9, { stagger: true }],
  } as Record<string, [number, Options]>))
    for (const body of ['fire', 'earth'] as const) expect(apart(blow(body, knock, true, more).turns, blow(body, knock, false, more).turns), `${body}: ${what}`).toBe(0)
}, 60_000)

it('steps quicker and higher the faster they go, and lands where they will be', () => {
  expect(stepTime(0)).toBe(DRIVEN.time[0])
  expect(stepTime(9)).toBeCloseTo(DRIVEN.time[1])
  expect(stepHeight(2)).toBeGreaterThan(stepHeight(1))
  expect(stepHeight(99)).toBe(DRIVEN.high[2])
  expect([over(0), over(1), lifted(0), lifted(0.5), lifted(1)]).toEqual([0, 1, 0, 1, 0])
  expect(landing(0, 0.2, 0.9)).toBe(0)
  expect(landing(2, 0, 0.9)).toBeCloseTo((2 * DRIVEN.stand) / 2)
  expect(landing(30, 0, 0.9)).toBeCloseTo(DRIVEN.ahead * 0.9)
})

it('reads things that are private to the legs: they are still there', () => {
  const h = new TestHero(libs.get('fire')!, false)
  h.frame(0)
  const graph = h.drive.body.graph as unknown as Record<string, any>
  expect([typeof graph.act.on, typeof graph.actKind]).toEqual(['boolean', 'string'])
  const legs = (h.drive.body.graph as FullGraph).legs as unknown as Record<string, any>
  for (const k of ['update', 'hold', 'aim', 'slope']) expect(typeof legs[k], k).toBe('function')
  expect([legs.hold.length, legs.aim.length, legs.slope.length]).toEqual([8, 6, 4])
  for (const k of ['px', 'pz']) expect(typeof legs[k], k).toBe('number')
  expect(typeof legs.fresh).toBe('boolean')
  expect(typeof legs.rest.leg).toBe('number')
  for (const f of legs.feet) {
    for (const k of ['held', 'late']) expect(typeof f[k], k).toBe('boolean')
    for (const k of ['p', 'x', 'z', 'yaw', 'gx', 'gz', 'hurry']) expect(typeof f[k], k).toBe('number')
    for (const k of ['oy', 'hang']) expect(typeof f[k].x, k).toBe('number')
  }
})

it('puts back what it wrapped', () => {
  const all = () => { const l = Legs.prototype as any; const d = MotionDrive.prototype; return [l.update, l.hold, l.aim, d.update, d.reset, CaptainAnimator.prototype.groundBoots] }
  const was = all()
  const off = put(true)
  expect(all().map((f, i) => f === was[i])).toEqual(Array(6).fill(false))
  off()
  expect(all().map((f, i) => f === was[i])).toEqual(Array(6).fill(true))
})
