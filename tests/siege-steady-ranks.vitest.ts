// Soldiers inside the walls of a base siege (src/features/siege-steady-ranks): they walk instead of lurching with the rules'
// 16 ticks a second, their boots cover the ground they cover, and the siege itself never knows.
import { afterEach, describe, expect, it } from 'vitest'
import { SiegeMatch } from '../src/bases/integration/stage3/match.ts'
import { INNER } from '../src/bases/siege/inner/index.ts'
import { slotOf, slotSpot } from '../src/bases/siege/squads/index.ts'
import { gauge, type Gauge } from '../src/features/siege-steady-ranks/lab/measure.ts'
import { Ranks, type Inside, type Man } from '../src/features/siege-steady-ranks/ranks.ts'
import plugin from '../src/features/siege-steady-ranks/register.ts'
import { RANKS } from '../src/features/siege-steady-ranks/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'

const proto = SiegeMatch.prototype as unknown as Inside
const was = proto.place
let off: (() => void) | undefined
const on = (): void => void (off = plugin.mount!({} as FeatureContext) as () => void)
afterEach(() => {
  off?.()
  off = undefined
})

const jolts = (g: Gauge): number => g.jolts / g.moving
const missed = (g: Gauge): number => g.missed / g.walked
const slide = (g: Gauge, dt: number): number => g.slid / (g.blows * dt)

describe('whole sieges the computer plays', () => {
  it.each([
    ['flame', 'stone', 11, 800, 1 / 60],
    ['tide', 'gale', 24, 2000, 1 / 30],
  ] as const)('%s against %s: the same siege, but nobody lurches', { timeout: 60_000 }, (a, d, seed, trophies, dt) => {
    const before = gauge(a, d, seed, trophies, dt)
    on()
    const now = gauge(a, d, seed, trophies, dt)
    // who wins, when, who falls, every event told and every place the siege reckons with
    expect(now.books).toBe(before.books)
    expect(now.moving).toBeGreaterThan(5000)
    expect(jolts(before)).toBeGreaterThan(0.2)
    expect(jolts(now)).toBeLessThan(0.01)
    expect(missed(now)).toBeLessThan(missed(before) * 0.4)
    expect(slide(now, dt)).toBeLessThan(slide(before, dt) * 0.5)
    // still where a blow finds them, and no more in the houses than before
    now.off.sort((p, q) => p - q)
    expect(now.off[now.off.length >> 1]).toBeLessThan(0.35)
    expect(now.off[Math.floor(now.off.length * 0.95)]).toBeLessThan(1.5)
    expect(now.housed / now.off.length).toBeLessThan(before.housed / before.off.length + 0.01)
  })
})

/** One squad of six that walks along x, as `stepInner` moves it; `place` runs the men after it as match.ts does. */
function squad() {
  const men: Man[] = Array.from({ length: 6 }, (_, i) => ({
    x: 0, z: 0, yaw: 0, fig: { key: i + 1, side: 'attacker', squad: 'a', role: 'vanguard', tier: 1, x: 0, z: 0, lift: 0, yaw: 0, scale: 1, pace: 0, swing: -1, hitT: 9, alive: true, deadT: 0, soldier: null },
  }))
  const u = { id: 'a', x: 0, z: 0, vx: 0, vz: 0, yaw: Math.PI / 2, soldiers: 6, doing: 'march' as string }
  const m = { inner: { units: [u], carry: 0, result: null }, innerBodies: new Map([['a', { bodies: men }]]), buildings: [] } as unknown as Inside
  const ranks = new Ranks()
  const step = (dt: number, speed = 0): void => {
    const s = m.inner!
    ranks.before(m)
    for (s.carry += dt; s.carry >= INNER.tick; s.carry -= INNER.tick) {
      u.vx = speed
      u.x += speed * INNER.tick
    }
    men.forEach((b, i) => slotSpot(-u.x, -u.z, Math.sin(u.yaw + Math.PI), Math.cos(u.yaw + Math.PI), slotOf(i, u.doing === 'march' ? 0 : 1, 0), b))
    ranks.after(m, dt)
  }
  return { men, u, m, ranks, step }
}

describe('a squad by itself', () => {
  it.each([30, 60, 120])('marches at the squad\'s own pace at %i pictures a second', (hz) => {
    const { men, step } = squad()
    for (let i = 0; i < hz * 4; i++) step(1 / hz, 3.5)
    let last = men.map((b) => b.fig.x)
    for (let i = 0; i < hz; i++) {
      step(1 / hz, 3.5)
      men.forEach((b, k) => {
        // (the world is the siege's field turned about: x runs the other way)
        expect((last[k] - b.fig.x) * hz).toBeCloseTo(3.5, 1)
        expect(b.fig.pace).toBeCloseTo(3.5, 1)
        expect(Math.sin(b.fig.yaw)).toBeCloseTo(-1, 1)
      })
      last = men.map((b) => b.fig.x)
    }
  })

  it('comes to a stand and stays there', () => {
    const { men, step, u } = squad()
    for (let i = 0; i < 240; i++) step(1 / 60, 3.5)
    u.doing = 'hold'
    for (let i = 0; i < 180; i++) step(1 / 60, 0)
    const at = men.map((b) => [b.fig.x, b.fig.z])
    for (let i = 0; i < 120; i++) step(1 / 60, 0)
    men.forEach((b, k) => {
      expect(Math.hypot(b.fig.x - at[k][0], b.fig.z - at[k][1])).toBeLessThan(0.01)
      expect(b.fig.pace).toBeLessThan(0.02)
    })
  })

  it('a runner\'s blow for show is left out, one that met a hero is seen and turns them to the hero', () => {
    const { men, m, ranks, step } = squad()
    for (let i = 0; i < 240; i++) step(1 / 60, 3.5)
    const [a, b] = men
    // (the siege begins a blow for show while it places them, and one on a hero after that)
    ranks.before(m)
    a.fig.swing = 0
    ranks.after(m, 1 / 60)
    expect(a.fig.swing).toBe(-1)
    ranks.before(m)
    // its own clock is what the siege gets back
    expect(a.fig.swing).toBe(0)

    b.fig.swing = 0
    b.fig.yaw = 1
    step(1 / 60, 3.5)
    expect(b.fig.swing).toBe(0)
    expect(b.fig.yaw).toBe(1)
  })

  it('leaves next to nothing behind, eight squads at once', () => {
    const squads = Array.from({ length: 8 }, squad)
    const units = squads.map((q, i) => Object.assign(q.u, { id: `u${i}`, z: i * 8 + 0.5, x: 0.5, vz: 0.1 }))
    const m = { inner: { units, carry: 0.01, result: null }, innerBodies: new Map(squads.map((q, i) => [`u${i}`, { bodies: q.men }])), buildings: [] } as unknown as Inside
    const ranks = new Ranks()
    let n = 0
    const go = (ticks: number): void => {
      for (let i = 0; i < ticks; i++) {
        const v = n++ % 800 < 400 ? 3.5 : 0.001
        for (let q = 0; q < units.length; q++) {
          units[q].vx = v
          units[q].x += units[q].x > 200 ? -400 : v / 60
          for (let k = 0; k < 6; k++) {
            squads[q].men[k].x = squads[q].men[k].fig.x
            squads[q].men[k].z = squads[q].men[k].fig.z
          }
        }
        ranks.before(m)
        ranks.after(m, 1 / 60)
      }
    }
    go(8000)
    const heaps: number[] = []
    for (let k = 0; k < 60; k++) {
      const from = process.memoryUsage().heapUsed
      go(100)
      const grew = process.memoryUsage().heapUsed - from
      if (grew >= 0) heaps.push(grew / 100)
    }
    heaps.sort((p, q) => p - q)
    const mid = heaps[heaps.length >> 1]
    console.log(`siege-steady-ranks: ${mid.toFixed(0)} bytes a tick for 48 soldiers`)
    expect(mid).toBeLessThan(500)
  })
})

it('puts everything back, and says so if the siege changes', () => {
  expect(typeof was).toBe('function')
  on()
  expect(proto.place).not.toBe(was)
  off!()
  off = undefined
  expect(proto.place).toBe(was)
  expect(RANKS.fast).toBeGreaterThan(INNER.guard.speed)
})
