import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { zoneOf, type BaseLayout } from '../../bases/layout/index.ts'
import { pushOut, type Shape } from '../../bases/walker/index.ts'

export const styles = {
  flame: { cloth: 0xbb4127, roof: 0x532b32, wall: 0xb6724c, tiers: 4, pitch: 2.3, crown: 'lantern' },
  tide: { cloth: 0x318eaf, roof: 0x225379, wall: 0xb2ced3, tiers: 3, pitch: 3.2, crown: 'gable' },
  stone: { cloth: 0x557148, roof: 0x424a39, wall: 0xb4966b, tiers: 3, pitch: 0.8, crown: 'standard' },
  gale: { cloth: 0xe29838, roof: 0x467874, wall: 0xe3cfaa, tiers: 5, pitch: 1.7, crown: 'spire' },
} as const

export function skyline(faction: FactionId, seed: number) {
  const rng = makeRng(seed ^ 0x7352)
  const style = styles[faction]
  const towers = []
  // Beyond the outer wards, with an uninterrupted gap behind each gate.
  for (const sign of [-1, 1]) {
    for (const along of [-59, -26, 28, 65]) {
      const side = Math.abs(along) > 40
      const x = side ? sign * (102 + rng() * 8) : along + rng() * 5
      const z = side ? along + rng() * 7 : sign * (118 + rng() * 6)
      const width = (faction === 'stone' ? 13 : faction === 'gale' ? 7 : 10) + rng() * 2
      towers.push({ x, z, width, height: 20 + rng() * 13, style })
    }
  }
  return towers
}

export function corners(layout: BaseLayout) {
  const market = zoneOf(layout, 'marketplace').centre
  const training = zoneOf(layout, 'training-ground')
  const yard = training.centre
  const m = Math.sign(market.x), t = Math.sign(yard.x)
  const stalls = layout.solids.filter(s => s.id.startsWith('stall-')).map(s => ({
    x: (s.area[0].x + s.area[2].x) / 2, z: (s.area[0].z + s.area[2].z) / 2,
  }))
  return { m, t, stalls, marketZ: market.z, yardZ: yard.z, rackZ: training.bounds.maxZ - 1.1 }
}

export interface Spot { x: number; z: number }
/** The visitor's round: its middle, and how far it reaches either way. */
interface Loop extends Spot { rx: number; rz: number }
/** `loop` and `post`: where this yard has room for the visitor and the sentry (`settle`); else their usual places. */
export type Corners = ReturnType<typeof corners> & { loop?: Loop; post?: Spot }

/** (x from the middle line, z from the market's middle) */
const LOOP: Readonly<Loop> = { x: 22, z: 0, rx: 2.35, rz: 5 }
/** the avenue's edge: nobody of ours nearer the middle than this (m) */
const OPEN = 14
/** a body, what the visitor keeps from the ways others walk, and what two who stand leave between their middles (m) */
export const BODY = 0.36
const WAY = 1.15
const APART = 1.6
/** Where the sentry may stand: |x|, and z from the market's middle. The usual place first. */
const POSTS = [[26.3, 7], [23.6, 7.6], [23.4, 8.4], [23.2, -7.4], [22.6, -8.2], [18, 7.6]] as const

type Way = readonly [Spot, Spot]
const square = (a: Spot, b: Spot): number => (a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z)
/** From a place to a stretch of way, squared. */
function offWay(p: Spot, [a, b]: Way): number {
  const dx = b.x - a.x, dz = b.z - a.z
  const k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)))
  const x = a.x + dx * k - p.x, z = a.z + dz * k - p.z
  return x * x + z * z
}

/** The ways between linked places, and the places themselves: where the city's own people walk and stand. */
export function waysOf(folk: readonly (Spot & { id: string; links?: readonly string[] })[]): Way[] {
  const at = new Map(folk.map(w => [w.id, w]))
  return folk.flatMap(w => [[w, w] as const, ...(w.links ?? []).flatMap((l): Way[] => at.has(l) ? [[w, at.get(l)!]] : [])])
}

export function room(shapes: readonly Shape[], x: number, z: number, r: number): boolean {
  const at = pushOut(shapes, x, z, r)
  return at.free && Math.abs(at.x - x) + Math.abs(at.z - z) < 1e-3
}

/** The visitor's rounds to choose from, the one most like the usual first. */
function rounds(): Loop[] {
  const all: Loop[] = []
  for (const rz of [5, 4, 3.3, 2.7, 2.2]) for (const rx of [2.35, 2, 1.6]) for (let x = LOOP.x; x - rx > OPEN + 1; x -= 0.4) for (let z = -5; z <= 7; z += 0.5) all.push({ x, z, rx, rz })
  const off = (l: Loop): number => LOOP.x - l.x + Math.abs(l.z) + (LOOP.rz - l.rz) * 1.5 + (LOOP.rx - l.rx)
  return all.sort((a, b) => off(a) - off(b))
}

/** At home the cart of `base-courtyard-life` goes its round from here on towards the gate wall (z). */
export const CART_FROM = 14.8

/** The same corner with its visitor and sentry on open ground, out of the way of whoever else (`ways`) walks and stands
 *  there. `farthest`: how far towards the gate wall the visitor may go (z). */
export function settle(c: Corners, shapes: readonly Shape[], ways: readonly Way[] = [], farthest = Infinity): Corners {
  const near = shapes.filter(s => s.maxX * c.m > OPEN - 1 && s.minX * c.m > OPEN - 40 && s.minZ < c.marketZ + 16 && s.maxZ > c.marketZ - 16)
  const line = Array.from({ length: 48 }, () => pose())
  const clear = (p: Spot): boolean => ways.every(w => offWay(p, w) >= WAY * WAY) && room(near, p.x, p.z, BODY)
  const fits = (loop: Loop): boolean => {
    if (c.marketZ + loop.z + loop.rz > farthest) return false
    const at = { ...c, loop }
    return line.every((p, i) => {
      schedule(at, 0, (i * 20) / line.length, p)
      return clear(p)
    })
  }
  const loop = rounds().find(fits)
  if (!loop) line.forEach((p, i) => schedule(c, 0, (i * 20) / line.length, p))
  const post = POSTS.map(([x, z]) => ({ x: c.m * x, z: c.marketZ + z })).find(p =>
    room(near, p.x, p.z, BODY + 0.06) && ways.every(w => offWay(p, w) >= 1) && line.every(q => square(p, q) >= APART * APART))
  return { ...c, loop, post }
}

/** How many of the four are cast: the second recruit does the first one's drill over again, so a phone is spared the twin. */
export const castOf = (quality: 'low' | 'medium' | 'high'): number => (quality === 'low' ? 3 : 4)

/** The ground they need, for whoever looks for a free place. */
export function places(c: Corners, count: number): Spot[] {
  const out: Spot[] = []
  const p = pose()
  for (let i = 0; i < count; i++) for (let k = 0; k < (i ? 1 : 12); k++) {
    schedule(c, i, (k * 20) / 12, p)
    out.push({ x: p.x, z: p.z })
  }
  return out
}
export function pose() {
  return { x: 0, z: 0, yaw: 0, speed: 0, look: 0, step: -1, elapsed: 0 }
}

export const duration = 0.62
export const phase = (i: number) => i === 3 ? 1.13 : 0

/** One visitor walking the stall fronts, one sentry and two recruits at the outer targets. */
export function schedule(c: Corners, i: number, time: number, p: ReturnType<typeof pose>) {
  p.speed = p.elapsed = 0
  p.step = -1
  p.look = 0
  if (i === 0) {
    const a = time * Math.PI / 10, l = c.loop ?? LOOP
    p.x = c.m * (l.x + l.rx * Math.cos(a))
    p.z = c.marketZ + l.z + l.rz * Math.sin(a)
    const dx = -c.m * l.rx * Math.sin(a), dz = l.rz * Math.cos(a)
    p.yaw = Math.atan2(dx, dz)
    p.speed = Math.sqrt(dx * dx + dz * dz) * Math.PI / 10
  } else if (i === 1) {
    p.x = c.post ? c.post.x : c.m * 26.3
    p.z = c.post ? c.post.z : c.marketZ + 7
    p.yaw = -c.m * 1.95
    p.look = 0.48 * Math.sin(time * Math.PI / 4)
  } else {
    const beat = (time + phase(i)) % 3.6
    p.elapsed = beat % 0.9
    if (beat < 1.8 && p.elapsed < duration) p.step = Math.floor(beat / 0.9)
    p.x = c.t * 28.95
    p.z = c.yardZ + (i === 2 ? -5 : 5)
    p.yaw = c.t * Math.PI / 2
  }
}
