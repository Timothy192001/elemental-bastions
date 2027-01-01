import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { LENGTH, LINKS, Sash } from '../src/features/astra-ref-ribbon-speed/physics.ts'
import { TestHero, fighter } from '../src/features/hero-locomotion-polish/testing.ts'
import { COLS, ROWS } from '../src/features/hero-waist-sash/rules.ts'
import { Tails } from '../src/features/hero-waist-sash/tails.ts'
import plugin from '../src/features/sash-weight/register.ts'
import { Rope } from '../src/features/sash-weight/rope.ts'
import { settles } from '../src/features/sash-weight/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'

const DEG = 180 / Math.PI
const TIP = LINKS * 3
let off: (() => void) | void
const mount = () => { off = plugin.mount!({} as FeatureContext) }
afterEach(() => { off?.(); off = undefined })

/** degrees the tip hangs below level */
const below = (p: Float64Array) => Math.atan2(p[1] - p[TIP + 1], Math.hypot(p[TIP] - p[0], p[TIP + 2] - p[2])) * DEG
/** a sash pulled along z at `v` m/s for `seconds` */
function pulled(v: number, hz = 60, seconds = 3) {
  const s = new Sash()
  for (let i = 0; i <= seconds * hz; i++) {
    Object.assign(s.anchor, { x: 0, y: 1, z: (v * i) / hz })
    s.step(1 / hz, 0, v)
  }
  return s
}

describe('the weight', () => {
  it('trails low on a sidestep and streams at a sprint, where it stood out level before', () => {
    const before = below(pulled(4).points)
    mount()
    expect(before).toBeLessThan(35)
    expect(below(pulled(0).points)).toBeGreaterThan(80)
    expect(below(pulled(1.6).points)).toBeGreaterThan(65)
    expect(below(pulled(4).points)).toBeGreaterThan(before + 8)
    const sprint = below(pulled(8).points)
    expect(sprint).toBeGreaterThan(12)
    expect(sprint).toBeLessThan(32)
  })

  it('settles where weight and air are even, at any frame rate', () => {
    mount()
    for (const v of [1.6, 3, 5, 8]) for (const hz of [20, 30, 60, 120]) expect(Math.abs(below(pulled(v, hz).points) - settles(v) * DEG), `${v} m/s at ${hz} Hz`).toBeLessThan(8)
  })

  it('swings on past the hip when they stop, and comes to rest', () => {
    mount()
    const s = pulled(8)
    let ahead = -9
    for (let i = 0; i < 480; i++) {
      s.step(1 / 60, 0, 0)
      ahead = Math.max(ahead, s.points[TIP + 2] - s.points[2])
    }
    expect(ahead).toBeGreaterThan(0.15)
    expect(ahead).toBeLessThan(0.65)
    expect(below(s.points)).toBeGreaterThan(80)
  })

  it('flies up as they fall', () => {
    mount()
    const s = pulled(3), before = below(s.points)
    for (let i = 1; i <= 40; i++) {
      s.anchor.z += 3 / 60
      s.anchor.y = 1 - 0.5 * 9.81 * (i / 60) ** 2
      s.step(1 / 60, 0, 3)
    }
    expect(below(s.points)).toBeLessThan(before - 25)
  })

  it('keeps every link as long as it was cut, through jolts, places far away and frames of no length', () => {
    mount()
    const s = new Sash()
    let x = 0, z = 0
    for (let i = 0; i < 600; i++) {
      x += Math.sin(i * 1.7) * 0.4
      z += i % 97 === 0 ? 40 : i % 31 === 0 ? 1.2 : Math.cos(i * 0.9) * 0.2
      Object.assign(s.anchor, { x, y: 1 + Math.sin(i) * 0.3, z })
      s.step(i % 13 === 0 ? 0 : i % 7 === 0 ? 0.1 : 1 / 60, 0, 0)
      const p = s.points
      for (let k = 3; k <= TIP; k += 3) expect(Math.abs(Math.hypot(p[k] - p[k - 3], p[k + 1] - p[k - 2], p[k + 2] - p[k - 1]) - LENGTH)).toBeLessThan(1e-9)
    }
  })
})

const names = ['pelvis', 'spine_01', 'Head', 'thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r']
const lib = fighter('water')
/** The cloth on the real skeleton at its real pace; `ahead` is the stick. */
function worn(ahead: number, sprint: boolean, each: (t: Tails, h: TestHero, i: number) => void) {
  const h = new TestHero(lib, false), chain = new Sash(), tails = new Tails()
  for (let i = 0; i < 150; i++) {
    h.frame(i < 30 ? 0 : ahead, 0, sprint, 1 / 60)
    names.forEach((n, k) => h.at(n).toArray(tails.joints, k * 3))
    Object.assign(chain.anchor, { x: tails.joints[0], y: tails.joints[1], z: tails.joints[2] })
    chain.step(1 / 60, h.drive.place.vx, h.drive.place.vz)
    tails.step(1 / 60, { points: chain.points, link: LENGTH })
    if (i > 20) each(tails, h, i)
  }
}
const corner = (t: Tails, r: number, c: number) => new THREE.Vector3().fromArray(t.position, (r * COLS + c) * 3)

describe('on the body', () => {
  /** A body that glides backwards on straight legs, its sash blown forward along the left thigh: how deep the long tail's
   *  edges are in the leg, m on the average, and whether it is all there. */
  const backing = () => {
    const J = [0, 1, 0, 0, 1.15, 0, 0, 1.65, 0, 0.1, 0.95, 0, 0.1, 0.5, 0.03, 0.1, 0.09, 0, -0.1, 0.95, 0, -0.1, 0.5, 0.03, -0.1, 0.09, 0]
    const chain = new Sash(), tails = new Tails(), near = new THREE.Vector3()
    let deep = 0, n = 0
    for (let i = 0; i < 180; i++) {
      const z = (-3 * i) / 60
      for (let k = 0; k < J.length; k++) tails.joints[k] = J[k] + (k % 3 === 2 ? z : 0)
      Object.assign(chain.anchor, { x: 0.13, y: 1.065, z: z - 0.14 })
      chain.step(1 / 60, 0, -3)
      tails.step(1 / 60, { points: chain.points, link: LENGTH })
      expect(tails.position.every(Number.isFinite) && tails.normal.every(Number.isFinite)).toBe(true)
      if (i < 120) continue
      const leg = new THREE.Line3(new THREE.Vector3(0.1, 0.95, z), new THREE.Vector3(0.1, 0.5, z + 0.03))
      for (let r = 5; r < ROWS; r++) for (const c of [0, COLS - 1]) {
        const p = corner(tails, r, c)
        leg.closestPointToPoint(p, true, near)
        deep += Math.max(0, 0.11 - p.distanceTo(near))
        n++
      }
    }
    return deep / n
  }

  it('lies flat on a leg it is blown against, instead of standing on edge in it', () => {
    const shape = Tails.prototype as unknown as { cloth: unknown }
    const edge = shape.cloth
    mount()
    const now = backing()
    const flat = shape.cloth
    shape.cloth = edge // (the same weight, without this)
    const without = backing()
    shape.cloth = flat
    console.log(`edges in the leg: ${(without * 1000).toFixed(1)} mm on the average, now ${(now * 1000).toFixed(1)}`)
    expect(without).toBeGreaterThan(0.003)
    expect(now).toBeLessThan(without * 0.6)
  })

  it('stays whole, out of the legs and off the floor, standing, walking and at a sprint', () => {
    mount()
    const leg = new THREE.Line3(), near = new THREE.Vector3(), last = new THREE.Vector3()
    let inside = 0, all = 0, low = Infinity, jolt = 0
    for (const [ahead, sprint] of [[0, false], [0.41, false], [1, true]] as const) worn(ahead, sprint, (t, h, i) => {
      expect(t.position.every(Number.isFinite) && t.normal.every(Number.isFinite)).toBe(true)
      for (const s of ['_l', '_r']) for (const [from, to, r] of [['thigh', 'calf', 0.075], ['calf', 'foot', 0.05]] as const) {
        leg.set(h.at(from + s), h.at(to + s))
        for (let row = 1; row < ROWS; row++) {
          const p = corner(t, row, (COLS - 1) / 2)
          low = Math.min(low, p.y)
          leg.closestPointToPoint(p, true, near)
          all++
          if (p.distanceTo(near) < r) inside++
        }
      }
      const tip = corner(t, ROWS - 1, (COLS - 1) / 2).sub(h.at('pelvis'))
      if (i > 21) jolt = Math.max(jolt, tip.distanceTo(last))
      last.copy(tip)
    })
    expect(inside / all).toBeLessThan(0.005)
    expect(low).toBeGreaterThan(0)
    expect(jolt).toBeLessThan(0.2)
  })
})

it('gives back what it wrapped', () => {
  const shape = Tails.prototype as unknown as Record<string, unknown>, chain = Sash.prototype as unknown as Record<string, unknown>
  const was = [chain.step, chain.reset, shape.step, shape.reset, shape.cloth]
  mount()
  expect([chain.step, chain.reset, shape.step, shape.reset, shape.cloth].some((f, i) => f === was[i])).toBe(false)
  off!()
  off = undefined
  expect([chain.step, chain.reset, shape.step, shape.reset, shape.cloth]).toEqual(was)
})

it('leaves next to nothing behind in a frame', () => {
  setFlagsFromString('--expose-gc')
  const gc = runInNewContext('gc') as () => void
  const rope = new Rope(LINKS + 1, LENGTH), out = new Float64Array((LINKS + 1) * 3)
  let z = 0
  const run = (n: number) => { for (let i = 0; i < n; i++) rope.step(1 / 60, 0, 1, (z += 0.09), out) }
  run(12000)
  let best = Infinity
  // (from a swept heap, and so few ticks that it is not swept again in between: that hid 600 bytes a tick once)
  for (let k = 0; k < 8; k++) {
    gc()
    const from = process.memoryUsage().heapUsed
    run(1000)
    const left = (process.memoryUsage().heapUsed - from) / 1000
    if (left >= 0) best = Math.min(best, left)
  }
  console.log(`sash weight: ${best.toFixed(0)} bytes a tick`)
  expect(best).toBeLessThan(200)
})
