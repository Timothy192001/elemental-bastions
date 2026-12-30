import { afterEach, describe, expect, it } from 'vitest'
import { BODY, ClothChainBuilder, ROBE_LINKS, type ClothSpringChains } from '../src/bases/city-expansion/robe-secondary-physics/index.ts'
import plugin from '../src/features/coat-falls-back/register.ts'
import { LEAST, holdBack, type Links } from '../src/features/coat-falls-back/rules.ts'
import type { FeatureContext } from '../src/features/types.ts'

const undo: (() => void)[] = []
const mount = (): void => { const off = plugin.mount!({} as FeatureContext); if (off) undo.push(off) }
afterEach(() => { while (undo.length) undo.pop()!() })

/** A back panel of the coat on one leg: `at` puts the body there, its thigh and knee turned (radians). */
function panel(): { s: ClothSpringChains; at(z: number, hip?: number, knee?: number, y?: number): void } {
  const b = new ClothChainBuilder()
  const { first } = b.chain({ links: [ROBE_LINKS.skirt, ROBE_LINKS.hem] })
  const legs = [b.capsule(BODY.thigh), b.capsule(BODY.calf)]
  for (const leg of legs) {
    b.avoid(first + 1, leg, 0.114)
    b.avoid(first + 2, leg, 0.12)
  }
  const s = b.build()
  const turn = (y: number, z: number, a: number): [number, number] => [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)]
  return {
    s,
    at(z, hip = 0, knee = 0, y = 0) {
      const thigh = (v: number, w: number): number[] => { const [a, b] = turn(v, w, -hip); return [a + 0.97 + y, b + z] }
      const calf = (v: number, w: number): number[] => { const [a, b] = turn(v + 0.43, w, knee); return thigh(a - 0.43, b) }
      s.target.set([0, ...thigh(0, 0), 0.02, ...thigh(-0.32, -0.12), 0.02, ...calf(-0.55, -0.16)])
      s.capsule.set([0, ...thigh(0, 0), 0, ...thigh(-0.43, 0), 0, ...thigh(-0.43, 0), 0, ...calf(-0.88, -0.05)])
      s.out.set([0, ...turn(0, -1, -hip)])
      s.down.set([0, ...turn(-1, 0, -hip)])
      s.side.set([1, 0, 0])
    },
  }
}
/** How far the hem stands from where the pose has it (degrees). */
function off(s: ClothSpringChains): number {
  const link = (a: Float64Array): number[] => [a[6] - a[3], a[7] - a[4], a[8] - a[5]]
  const [a, b] = [link(s.target), link(s.position)]
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  return (Math.acos(Math.min(1, dot / Math.hypot(...a) / Math.hypot(...b))) * 180) / Math.PI
}
/** The hem thrown up by so many degrees, and where it is `seconds` of running later. */
function thrown(degrees: number, seconds: number): number {
  const { s, at } = panel()
  for (let i = 0; i < 30; i++) { at(0); s.step(1 / 60) }
  const { r } = s as unknown as Links
  const t = s.target
  const long = Math.hypot(t[7] - t[4], t[8] - t[5])
  const a = (degrees * Math.PI) / 180
  r[7] = t[4] - Math.cos(a) * long - t[7]
  r[8] = t[5] - Math.sin(a) * long - t[8]
  for (let i = 1; i <= seconds * 60; i++) { at(i * 0.05); s.step(1 / 60) }
  return off(s)
}
/** Wild legs, stops and jumps: the furthest the hem stood off, and the share of ticks past the limit. */
function wild(fps: number, seconds: number): { most: number; past: number; last: number[] } {
  let seed = 3
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647
  let [most, past, ticks] = [0, 0, 0]
  let last: number[] = []
  for (let n = 0; n < seconds / 6; n++) {
    const { s, at } = panel()
    let [z, v, hip, knee, toHip, toKnee, toV, y, vy, next] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    for (let i = 0; i < fps * 6; i++) {
      if (i / fps >= next) {
        next = i / fps + 0.08 + rnd() * 0.3
        toHip = rnd() * 2.2 - 0.7
        toKnee = rnd() * 2.4
        if (rnd() < 0.3) toV = rnd() * 18 - 9
        if (rnd() < 0.2) vy = 5
      }
      const e = 1 - Math.exp(-22 / fps)
      hip += (toHip - hip) * e
      knee += (toKnee - knee) * e
      v += (toV - v) * (1 - Math.exp(-12 / fps))
      z += v / fps
      vy -= 14 / fps
      y = Math.max(0, y + vy / fps)
      if (y === 0) vy = Math.max(0, vy)
      at(z, hip, knee, y)
      s.step(1 / fps)
      const o = off(s)
      most = Math.max(most, o)
      if (o > 95) past++
      ticks++
    }
    last = [...s.position]
  }
  return { most, past: past / ticks, last }
}

describe('coat-falls-back', () => {
  it('without it a hem once thrown up stays up while the leg is still (what it is for)', () => {
    expect(thrown(90, 2)).toBeLessThan(25)
    expect(thrown(120, 10)).toBeGreaterThan(100)
    expect(wild(60, 600).past).toBeGreaterThan(0)
  })

  it('a hem thrown up hangs down again within half a second', () => {
    mount()
    for (const degrees of [60, 90, 120, 150, 179]) expect(thrown(degrees, 0.5), `${degrees} degrees`).toBeLessThan(25)
  })

  it('whatever the legs do, at any frame rate, it never gets there', () => {
    mount()
    for (const fps of [60, 30, 20, 15]) {
      const w = wild(fps, 600)
      expect(w.past, `${fps} a second`).toBe(0)
      expect(w.last.every(Number.isFinite)).toBe(true)
    }
  })

  it('cloth that swings as it was tuned is not touched, to the last bit', () => {
    const run = (): number[] => {
      const { s, at } = panel()
      const seen: number[] = []
      let z = 0
      for (let i = 0; i < 600; i++) {
        // a sprint, with a stop in every third second
        const t = i / 60
        const go = t % 3 < 2 ? 1 : 0
        z += go * 0.14
        at(z, go * Math.sin(t * 17) * 0.9, go * (0.9 + 0.8 * Math.cos(t * 17)))
        s.step(1 / 60)
        seen.push(...s.position)
      }
      return seen
    }
    const before = run()
    mount()
    expect(run()).toEqual(before)
  })

  it('nothing tuned to go that far, and a pose that is a single point is left alone', () => {
    for (const [name, p] of Object.entries(ROBE_LINKS)) {
      const most = 2 * Math.asin(Math.min(1, Math.hypot(p.out, p.side) / 2))
      expect(Math.cos(most), name).toBeGreaterThan(LEAST)
    }
    const dot: Links = { nodeCount: 2, above: Int32Array.of(-1, 0), now: new Float64Array(6), r: new Float64Array(6) }
    expect(holdBack(dot)).toBe(0)
    expect([...dot.r].every((v) => v === 0)).toBe(true)
  })

  it('makes no garbage', () => {
    const above = Int32Array.of(-1, 0, 1)
    const now = Float64Array.of(0, 1, 0, 0, 0.7, 0, 0, 0.4, 0)
    const r = new Float64Array(9)
    const links: Links = { nodeCount: 3, above, now, r }
    let held = 0
    const go = (n: number): void => { for (let i = 0; i < n; i++) { r[7] = i % 2 ? 0.6 : 0; held += holdBack(links) } }
    go(20000)
    const each: number[] = []
    for (let k = 0; k < 40; k++) {
      const heap = process.memoryUsage().heapUsed
      go(4000)
      const more = (process.memoryUsage().heapUsed - heap) / 4000
      if (more >= 0) each.push(more)
    }
    each.sort((a, b) => a - b)
    expect(held).toBeGreaterThan(0)
    expect(each[each.length >> 1]).toBeLessThan(64)
  })

  it('gives the solver back when it goes', () => {
    const { s } = panel()
    const proto = Object.getPrototypeOf(s) as { limit: unknown }
    const own = proto.limit
    mount()
    expect(proto.limit).not.toBe(own)
    undo.pop()!()
    expect(proto.limit).toBe(own)
  })
})
