import { afterEach, describe, expect, it } from 'vitest'
import { REACTION } from '../src/combat/hit-reactions/config.ts'
import { rollAt } from '../src/combat/hit-reactions/machine.ts'
import { fighter, TestHero } from '../src/features/hero-locomotion-polish/testing.ts'
import plugin from '../src/features/knocked-flat/register.ts'
import { DOWN, downAt, KNOCK, Knockdown } from '../src/features/knocked-flat/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'
import type { FullLibrary } from '../src/game/motion-library.ts'

const BODIES = ['fire', 'water', 'earth', 'air'] as const
const PARTS = ['pelvis', 'spine_02', 'spine_03', 'Head', 'calf_l', 'calf_r', 'foot_l', 'foot_r', 'ball_l', 'ball_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r'] as const
type Part = (typeof PARTS)[number]
const libs = new Map<string, FullLibrary>()
const lib = (name: string): FullLibrary => libs.get(name) ?? libs.set(name, fighter(name)).get(name)!
let off: (() => void) | null = null
const put = (): void => { off = plugin.mount!({} as FeatureContext) as () => void }
afterEach(() => {
  off?.()
  off = null
})

/** What the game and its hit reactions tell the body `t` seconds after it was floored (negative: before, or up again). */
function tell(h: TestHero, t: number, kip: boolean): void {
  const { state } = h
  const down = t >= 0 && t < DOWN
  const roll = down && !kip && t >= REACTION.rise.from
  state.downT = down && !roll ? t : -1
  state.bend = roll ? { clip: REACTION.roll.clip, t: rollAt(t), serial: -1, lift: 0 } : null
  state.stunned = down
  const f = plugin.of(h.drive.body)
  if (f) f.kip = kip
}

interface Frame { t: number; at: Record<Part, { x: number; y: number; z: number }> }
/** One knockdown, from the blow to well after it. */
function fall(name: string, on: boolean, kip = false, hz = 60, seconds = 2.2): Frame[] {
  if (on) put()
  const h = new TestHero(lib(name), false)
  for (let i = 0; i < 30; i++) h.frame(0)
  const out: Frame[] = []
  for (let i = 0; i <= seconds * hz; i++) {
    const t = i / hz
    tell(h, t, kip)
    h.frame(0, 0, false, 1 / hz)
    out.push({ t, at: Object.fromEntries(PARTS.map((p) => [p, h.at(p, true)])) as unknown as Frame['at'] })
  }
  off?.()
  off = null
  return out
}
const between = (f: Frame[], a: number, b: number): Frame[] => f.filter((x) => x.t >= a - 1e-6 && x.t <= b + 1e-6)
/** the furthest a joint gets from where it was at the first of these frames */
const strays = (f: Frame[], p: Part): number => Math.max(...f.map((x) => Math.hypot(x.at[p].x - f[0].at[p].x, x.at[p].y - f[0].at[p].y, x.at[p].z - f[0].at[p].z)))

describe('the clock', () => {
  it('is read back from the back-roll hit-reactions shows instead of the knockdown', () => {
    for (let t = REACTION.rise.from; t < DOWN; t += 0.01) {
      expect(downAt(-1, { clip: REACTION.roll.clip, t: rollAt(t), serial: -3 })).toBeCloseTo(t, 5)
    }
    expect(downAt(0.3, null)).toBe(0.3)
    expect(downAt(-1, null)).toBe(-1)
    // a fighter's own move is no knockdown
    expect(downAt(-1, { clip: 'fire.jab.l', t: 0.5, serial: 4 })).toBe(-1)
  })
  const run = (k: Knockdown, from: number, to: number, o: { alive?: boolean; kip?: boolean; busy?: boolean } = {}): void => {
    for (let t = from; t < to; t += 0.01) k.step(0.01, o.alive ?? true, t, o.kip ?? false, o.busy ?? false)
  }
  it('shows all of the move and lets go once the fighter is up, faster when they are busy', () => {
    for (const [busy, seconds] of [[false, KNOCK.out], [true, KNOCK.gone]] as const) {
      const k = new Knockdown()
      run(k, 0, DOWN)
      expect(k.weight).toBe(1)
      expect(k.t).toBeGreaterThan(DOWN - 0.02)
      let n = 0
      while (k.on) { k.step(0.01, true, -1, false, busy); n++ }
      expect(Math.abs(n * 0.01 - seconds)).toBeLessThan(0.025)
    }
  })
  it('leaves the ground to a kip-up', () => {
    const k = new Knockdown()
    run(k, 0, KNOCK.kip - 0.01, { kip: true })
    expect(k.weight).toBe(1)
    run(k, KNOCK.kip, 0.85, { kip: true })
    expect(k.on).toBe(false)
  })
  it('keeps one down who is floored again, and one who dies there', () => {
    const k = new Knockdown()
    run(k, 0, 0.7)
    k.step(0.01, true, 0, false, false)
    expect(k.fresh && k.t < KNOCK.lie - 0.05).toBe(false)
    expect(k.t).toBeGreaterThanOrEqual(KNOCK.lie - 0.01)
    run(k, 0.01, 0.4)
    expect(k.t).toBeCloseTo(KNOCK.lie, 1)
    for (let i = 0; i < 300; i++) k.step(0.01, false, -1, false, false)
    expect(k.weight).toBe(1)
    expect(k.t).toBeLessThanOrEqual(KNOCK.up)
    k.clear()
    expect(k.on).toBe(false)
  })
  it('begins again for one who is floored on the way up', () => {
    const k = new Knockdown()
    run(k, 0, 1.2)
    k.fresh = false
    k.step(0.01, true, 0, false, false)
    expect(k.fresh).toBe(true)
    expect(k.t).toBe(0)
  })
})

describe.each(BODIES)('%s', (name) => {
  const now = fall(name, true)
  const was = fall(name, false)

  it('lies flat on their back', () => {
    const lying = between(now, 0.5, 0.68)
    const high = (f: Frame[], p: Part): number => Math.max(...f.map((x) => x.at[p].y))
    for (const p of ['pelvis', 'spine_02', 'spine_03', 'Head'] as const) expect(high(lying, p), p).toBeLessThan(0.21)
    for (const p of ['foot_l', 'foot_r'] as const) expect(high(between(now, 0.63, 0.68), p), p).toBeLessThan(0.2)
    // before, both boots hung in the air
    expect(high(between(was, 0.5, 0.68), 'foot_l')).toBeGreaterThan(0.6)
  })
  it('stays out of the ground', () => {
    for (const f of now) for (const p of PARTS) expect(f.at[p].y, `${p} at ${f.t.toFixed(2)} s`).toBeGreaterThan(p.startsWith('ball') ? -0.01 : 0.02)
  })
  it('gets up over a hand and a boot that stay where they are', () => {
    expect(strays(between(now, 0.85, 1.08), 'hand_r')).toBeLessThan(0.02)
    expect(strays(between(now, 0.72, 1.45), 'foot_l')).toBeLessThan(0.02)
    expect(strays(between(now, 1.31, 1.45), 'foot_r')).toBeLessThan(0.02)
  })
  it('has the head on top all the way up, and not the boots', () => {
    const up = between(now, 0.85, DOWN)
    for (const f of up) {
      expect(f.at.Head.y, `${f.t.toFixed(2)} s`).toBeGreaterThan(f.at.pelvis.y + 0.2)
      expect(Math.max(f.at.foot_l.y, f.at.foot_r.y), `${f.t.toFixed(2)} s`).toBeLessThan(0.3)
    }
    expect(Math.min(...between(was, 0.8, DOWN).map((f) => f.at.Head.y - f.at.pelvis.y))).toBeLessThan(0)
  })
  it('flows, into the fall and out of it, at 30, 60 and 120 frames a second', () => {
    for (const hz of [30, 60, 120]) {
      const f = hz === 60 ? now : fall(name, true, false, hz)
      for (let i = 1; i < f.length; i++) for (const p of PARTS) {
        const [a, b] = [f[i - 1].at[p], f[i].at[p]]
        const speed = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * hz
        expect(speed, `${p} at ${f[i].t.toFixed(2)} s, ${hz} Hz: metres a second`).toBeLessThan(11)
      }
    }
  })
  it('stands afterwards as ever', () => {
    const [a, b] = [now.at(-1)!, was.at(-1)!]
    for (const p of PARTS) expect(Math.hypot(a.at[p].x - b.at[p].x, a.at[p].y - b.at[p].y, a.at[p].z - b.at[p].z), p).toBeLessThan(1e-3)
  })
  it('still kips up, from the ground', () => {
    const kip = fall(name, true, true)
    const old = fall(name, false, true)
    expect(Math.max(...between(kip, 0.5, 0.6).map((f) => f.at.spine_03.y))).toBeLessThan(0.21)
    const [a, b] = [between(kip, 0.8, 2.2), between(old, 0.8, 2.2)]
    a.forEach((f, i) => { for (const p of PARTS) expect(Math.hypot(f.at[p].x - b[i].at[p].x, f.at[p].y - b[i].at[p].y, f.at[p].z - b[i].at[p].z), `${p} at ${f.t.toFixed(2)} s`).toBeLessThan(1e-3) })
  })
})

it('leaves every other body alone: standing, walking, jogging and sprinting are the same to the last bone', () => {
  const run = (on: boolean): number[] => {
    if (on) put()
    const h = new TestHero(lib('fire'), false)
    const out: number[] = []
    for (const [ahead, sprint] of [[0, false], [0.4, false], [1, false], [1, true]] as const) for (let i = 0; i < 60; i++) {
      h.frame(ahead, 0, sprint)
      if (i % 10 === 0) out.push(...h.turns())
    }
    off?.()
    off = null
    return out
  }
  expect(run(true)).toEqual(run(false))
})

it('keeps a fighter who does nothing but fall and get up under 6,000 bytes a tick', () => {
  const gc = (globalThis as { gc?: () => void }).gc
  const bytes = (on: boolean): number => {
    if (on) put()
    const h = new TestHero(lib('fire'), false)
    let i = 0
    const tick = (): void => {
      tell(h, (i++ % 120) / 60, false)
      h.drive.update(1 / 60, h.state)
    }
    h.frame(0)
    for (let n = 0; n < 6000; n++) tick()
    const got: number[] = []
    for (let k = 0; k < 40 && got.length < 15; k++) {
      gc?.()
      const from = process.memoryUsage().heapUsed
      for (let n = 0; n < 120; n++) tick()
      const used = process.memoryUsage().heapUsed - from
      if (used > 0) got.push(used / 120)
    }
    off?.()
    off = null
    return got.sort((a, b) => a - b)[got.length >> 1]
  }
  const [without, by] = [bytes(false), bytes(true)]
  console.log(`knocked-flat: ${by.toFixed(0)} bytes a tick, ${without.toFixed(0)} without it`)
  expect(by).toBeLessThan(6000)
}, 60_000)
