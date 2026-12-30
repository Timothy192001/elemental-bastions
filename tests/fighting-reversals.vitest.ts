// A change of direction at a fighting pace is a planted cut: measured on the exported fighters' skeletons and clips, with the
// plugin on and off. Speeds as the game has them (it brakes at 43 m/s2 and picks up at 32).
import { expect, it } from 'vitest'
import type { FeatureContext } from '../src/features/types.ts'
import footwork from '../src/features/duel-sidestep-footwork/register.ts'
import plugin from '../src/features/fighting-reversals/register.ts'
import { REVERSE, brakes, running, turned } from '../src/features/fighting-reversals/rules.ts'
import type { Stride } from '../src/features/fighting-reversals/stride.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import { MotionBody } from '../src/game/motion-body.ts'
import { Legs } from '../src/game/motion-legs.ts'
import type { MotionInput } from '../src/game/motion-types.ts'

const BODIES = ['fire', 'water', 'earth', 'air'] as const
type Body = (typeof BODIES)[number]
const PACE = { fire: 5.3, water: 5.2, earth: 4.6, air: 6 }
const libs = new Map(BODIES.map((b) => [b, fighter(b)]))
const WAYS = { left: [1, 0], right: [-1, 0], in: [0, 1], out: [0, -1], leftIn: [0.707, 0.707], rightOut: [-0.707, -0.707] } as const
type Way = keyof typeof WAYS
const ctx = {} as FeatureContext
const put = (on: boolean): (() => void) => {
  const offs = [footwork, ...(on ? [plugin] : [])].map((p) => p.mount!(ctx) as () => void)
  return () => offs.reverse().forEach((off) => off())
}

interface Step { vx: number; vz: number; wish: readonly number[]; h: TestHero; i: number }
/** A body moved as the game moves it: `way(i)` is where the stick points at tick `i`. */
function play(body: Body, ticks: number, way: (i: number) => readonly number[], see: (s: Step) => void, { hz = 60, slow = 1, state = (_i: number): object => ({}) } = {}): void {
  const h = new TestHero(libs.get(body)!, false)
  h.drive.element = body
  const dt = 1 / hz
  let vx = 0
  let vz = 0
  for (let i = 0; i < ticks; i++) {
    const wish = way(i)
    const dx = wish[0] * PACE[body] * slow - vx
    const dz = wish[1] * PACE[body] * slow - vz
    const d = Math.hypot(dx, dz)
    const m = Math.min(1, ((vx * wish[0] + vz * wish[1] < 0 || !(wish[0] || wish[1]) ? 43 : 32) * dt) / (d || 1))
    vx += dx * m
    vz += dz * m
    h.holder.position.x += vx * dt
    h.holder.position.z += vz * dt
    Object.assign(h.state, { speed: Math.hypot(vx, vz) }, state(i))
    h.drive.wish(wish[0], wish[1])
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, dt)
    h.drive.update(dt, h.state)
    h.holder.updateMatrixWorld(true)
    see({ vx, vz, wish, h, i })
  }
}

const LEADS = [0, 4, 8, 12, 16, 20, 24, 28]
/** Out of `from` into `to`, from eight places of the stride: the sharpest jump of a boot between ticks (worst), how far the
 *  boot that slides least goes over the ground in the 0.37 s of the turn, and the longest a boot stands (means). */
function reverse(body: Body, from: Way, to: Way, on: boolean, hz = 60): { jolt: number; slid: number; stood: number } {
  const off = put(on)
  const k = 60 / hz
  const o = { jolt: 0, slid: 0, stood: 0 }
  try {
    for (const lead of LEADS) {
      const at = Math.round((54 + lead) / k)
      let a: number[] = []
      let b: number[] = []
      let was: number[] = []
      const still = [0, 0]
      let best = 0
      play(body, at + Math.round(30 / k), (i) => WAYS[i < at ? from : to], ({ h, i }) => {
        const own = [...h.at('ball_l', true).toArray(), ...h.at('ball_r', true).toArray()]
        const now = [h.at('ball_l'), h.at('ball_r')].flatMap((v) => [v.x, v.z])
        if (i >= at) for (const s of [0, 3]) o.jolt = Math.max(o.jolt, Math.hypot(...[0, 1, 2].map((n) => own[s + n] - 2 * a[s + n] + b[s + n])))
        if (i >= at && i < at + 22 / k) {
          const go = [0, 2].map((s) => Math.hypot(now[s] - was[s], now[s + 1] - was[s + 1]))
          o.slid += Math.min(...go) / LEADS.length
          go.forEach((g, n) => { still[n] = g < 0.012 * k ? still[n] + k : 0; best = Math.max(best, still[n]) })
        }
        b = a
        a = own
        was = now
      }, { hz })
      o.stood += best / LEADS.length
    }
  } finally {
    off()
  }
  return o
}

// (first of all: once every body and pace has been through here, the same tick makes more, with the plugin or without)
it("adds next to nothing to a tick's garbage", () => {
  const h = new TestHero(libs.get('fire')!, false)
  h.drive.element = 'fire'
  let n = 0
  let vx = 0
  // (from side to side without end, a turn every 0.7 s)
  const tick = (): void => {
    const to = n++ % 84 < 42 ? 1 : -1
    const by = (vx * to < 0 ? 43 : 32) / 60
    vx = to > 0 ? Math.min(5.3, vx + by) : Math.max(-5.3, vx - by)
    h.holder.position.x += vx / 60
    h.state.speed = Math.abs(vx)
    h.drive.wish(to, 0)
    h.holder.updateMatrixWorld(true)
    h.drive.follow(h.holder.matrixWorld.elements, 1 / 60)
    h.drive.update(1 / 60, h.state)
  }
  const median = (): number => {
    const got: number[] = []
    for (let k = 0; got.length < 15 && k < 60; k++) {
      const from = process.memoryUsage().heapUsed
      for (let i = 0; i < 168; i++) tick()
      const bytes = process.memoryUsage().heapUsed - from
      if (bytes > 0) got.push(bytes / 168)
    }
    expect(got).toHaveLength(15)
    return got.sort((a, b) => a - b)[7]
  }
  for (let i = 0; i < 15_000; i++) tick()
  const was = median()
  const off = put(true)
  for (let i = 0; i < 15_000; i++) tick()
  const now = median()
  off()
  console.log(`from side to side: ${was.toFixed(0)} bytes a tick without, ${now.toFixed(0)} with`)
  expect(now).toBeLessThan(6000)
  expect(now - was).toBeLessThan(500)
}, 60_000)

it('is a feature, and reads what is there', () => {
  expect(plugin.id).toBe('fighting-reversals')
  const h = new TestHero(libs.get('fire')!, false)
  const g = h.drive.body.graph as unknown as Stride
  for (const k of ['phase', 'spin', 'behind', 'duty'] as const) expect(typeof g[k], k).toBe('number')
  for (const k of ['sx', 'sz', 'tx', 'tz', 'hip'] as const) expect(typeof g[k].x, k).toBe('number')
  expect(typeof g.moving).toBe('boolean')
  expect(g.w).toHaveLength(g.gaits.length)
  for (const k of ['weigh', 'change'] as const) expect(typeof g[k], k).toBe('function')
  expect(typeof (Legs.prototype as unknown as { hold: unknown }).hold).toBe('function')
})

it('knows a reversal', () => {
  const i = (vx: number, vz: number, wishX: number, wishZ: number): MotionInput => ({ vx, vz, wishX, wishZ } as MotionInput)
  expect(brakes(i(5, 0, -1, 0))).toBe(true)
  expect(brakes(i(5, 0, 1, 0))).toBe(false)
  expect(brakes(i(5, 0, 0, 1))).toBe(false) // a quarter turn is the library's
  expect(brakes(i(5, 0, 0, 0))).toBe(false) // a stop too
  expect(brakes(i(1, 0, -1, 0))).toBe(false)
  expect(turned(i(-0.4, 0, -1, 0), 2, 0)).toBe(true)
  expect(turned(i(0.4, 0, -1, 0), 2, 0)).toBe(false)
  expect(turned(i(0, 0, -1, 0), 2, 0)).toBe(false)
  expect(['loco', 'guard:loco', 'pivot', 'move:x', 'idle', 'air'].filter(running)).toEqual(['loco', 'guard:loco'])
})

for (const body of BODIES) {
  it(`${body}: from side to side, one boot is planted and nothing jumps`, () => {
    for (const [from, to] of [['left', 'right'], ['right', 'left']] as const) {
      const was = reverse(body, from, to, false)
      const now = reverse(body, from, to, true)
      const said = `${from} to ${to}: ${JSON.stringify({ was, now })}`
      expect(now.jolt, said).toBeLessThan(0.27)
      expect(now.jolt, said).toBeLessThan(was.jolt * 0.95)
      expect(now.slid, said).toBeLessThan(was.slid * 0.6)
      expect(now.stood, said).toBeGreaterThan(9)
      expect(now.stood, said).toBeGreaterThan(was.stood * 1.4)
    }
  })
  it(`${body}: in and out, and slantwise`, () => {
    for (const [from, to] of [['in', 'out'], ['out', 'in'], ['leftIn', 'rightOut'], ['rightOut', 'leftIn']] as const) {
      const was = reverse(body, from, to, false)
      const now = reverse(body, from, to, true)
      const said = `${from} to ${to}: ${JSON.stringify({ was, now })}`
      expect(now.jolt, said).toBeLessThan(0.3)
      expect(now.slid, said).toBeLessThan(was.slid * 1.1)
      expect(now.slid, said).toBeLessThan(was.slid * (from === 'out' ? 0.65 : 0.7))
      expect(now.stood, said).toBeGreaterThan(10)
    }
  })
  it(`${body}: the hips sink over the boot that pushes off, smoothly, and come up again`, () => {
    const hips = (on: boolean, from: Way, to: Way): number[] => {
      const off = put(on)
      const out: number[] = []
      try {
        play(body, 130, (i) => WAYS[i < 60 ? from : to], ({ h }) => out.push(h.at('pelvis').y))
      } finally {
        off()
      }
      return out
    }
    for (const [from, to] of [['out', 'in'], ['in', 'out'], ['left', 'right']] as const) {
      const was = hips(false, from, to)
      const now = hips(true, from, to)
      const down = now.map((y, i) => was[i] - y)
      const step = (y: number[]): number => Math.max(...y.slice(60, 95).map((v, i) => Math.abs(v - y[59 + i])))
      expect(Math.max(...down.slice(60, 85)), `${from} to ${to}`).toBeGreaterThan(0.04)
      expect(Math.max(...down), `${from} to ${to}`).toBeLessThan(0.16)
      expect(step(now), `${from} to ${to}: was ${step(was)}`).toBeLessThan(0.035)
      // (the stride's clock is not where it was, so the bob of a run is all that may be left)
      expect(Math.abs(down.slice(-30).reduce((a, b) => a + b, 0) / 30)).toBeLessThan(0.012)
    }
  })
}

it('holds at 30 frames a second', () => {
  const was = reverse('fire', 'right', 'left', false, 30)
  const now = reverse('fire', 'right', 'left', true, 30)
  expect(now.slid, JSON.stringify({ was, now })).toBeLessThan(was.slid * 0.75)
})

/** Every bone, every tick. */
function film(on: boolean, ticks: number, way: (i: number) => readonly number[], more = {}): number[][] {
  const off = put(on)
  const out: number[][] = []
  try {
    play('fire', ticks, way, ({ h }) => out.push([...h.turns(), h.at('pelvis').y]), more)
  } finally {
    off()
  }
  return out
}

it('leaves every other step as it was, to the last bone', () => {
  const none = [0, 0]
  const ways: [string, (i: number) => readonly number[], object?][] = [
    ['ahead', () => WAYS.in], ['back', () => WAYS.out], ['sideways', () => WAYS.left],
    ['a walk', () => WAYS.in, { slow: 0.3 }],
    ['start and stop', (i) => (i > 20 && i < 70 ? WAYS.right : none)],
    ['a quarter turn', (i) => (i < 60 ? WAYS.in : WAYS.left)],
    ['the hero of the Base', (i) => (i < 60 ? WAYS.in : WAYS.out), { state: () => ({ calm: true }) }],
  ]
  for (const [name, way, more] of ways) expect(film(true, 110, way, more), name).toEqual(film(false, 110, way, more))
})

it('gives way to a jump, a blow taken and a change of mind', () => {
  const worst = (on: boolean, back: number, state: (i: number) => object): number => {
    let most = 0
    let a: number[] = []
    let b: number[] = []
    const off = put(on)
    try {
      play('fire', 110, (i) => WAYS[i < 60 || i > back ? 'left' : 'right'], ({ h, i }) => {
        const own = [...h.at('ball_l', true).toArray(), ...h.at('ball_r', true).toArray()]
        if (i > 60) for (const s of [0, 3]) most = Math.max(most, Math.hypot(...[0, 1, 2].map((n) => own[s + n] - 2 * a[s + n] + b[s + n])))
        b = a
        a = own
      }, { state })
    } finally {
      off()
    }
    return most
  }
  for (const [name, back, state] of [
    ['jump', 999, (i: number) => ({ grounded: i < 64 || i > 95, vy: i < 64 || i > 95 ? 0 : 5 - (i - 64) / 3.2, height: i < 64 || i > 95 ? 0 : ((i - 64) / 60) * (5 - (i - 64) / 6.4), jumped: i === 64 })],
    ['staggered', 999, (i: number) => ({ staggered: i > 64 && i < 85 })],
    ['back again at once', 63, () => ({})],
    ['back again soon', 70, () => ({})],
  ] as const) {
    const was = worst(false, back, state)
    const now = worst(true, back, state)
    console.log(`${name}: ${(was * 100).toFixed(0)} cm, now ${(now * 100).toFixed(0)}`)
    expect(now, `${name}: was ${was}`).toBeLessThan(Math.max(0.27, was * 1.05))
  }
})

it('is taken away again', () => {
  const { update } = MotionBody.prototype
  const { hold } = Legs.prototype as unknown as { hold: unknown }
  const { update: step } = Legs.prototype
  put(true)()
  expect(Legs.prototype.update).toBe(step)
  expect(MotionBody.prototype.update).toBe(update)
  expect((Legs.prototype as unknown as { hold: unknown }).hold).toBe(hold)
  expect(REVERSE.from).toBeGreaterThan(1.6) // the walk of the Base
})
