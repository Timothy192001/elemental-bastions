// How each creature moves. Pure: everything but the doves is a function of its plan and the time, so two cities with
// one seed are alike and a dropped frame changes nothing. Forward is +z; yaw is the game's, `atan2(x, z)`.
import { clamp, makeRng, type Rng } from '../../core/index.ts'
import type { CityHabitat, Ground, Spot3, WaterRun } from './habitat.ts'
import { DOVE, EMBER, FISH, KITE, PETAL, SWIFT } from './species.ts'

/** Where a creature is and what its body does. The four `anim` numbers mean different things per creature (materials.ts). */
export interface Pose {
  x: number
  y: number
  z: number
  /** Turned in the order yaw, pitch (+ is nose down), roll (+ lifts the +x side). */
  yaw: number
  pitch: number
  roll: number
  scale: number
  anim: [number, number, number, number]
}

export const makePose = (): Pose => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1, anim: [0, 0, 0, 0] })

const TAU = Math.PI * 2
const { sin, cos, abs, floor, hypot, atan2, sqrt, min, max } = Math
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k
const between = (r: Rng, range: readonly [number, number] | readonly number[]): number => lerp(range[0], range[1], r())
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
/** The nth number of a creature's own endless list, 0..1. */
export function hash(seed: number, n: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(n + 1, 0xc2b2ae35)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 13), 0x297a2d39)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
const seedOf = (r: Rng): number => floor(r() * 2 ** 31)

/** Points a flier along its path at `t` and banks it into the turn. */
function steer(out: Pose, at: (t: number) => readonly [number, number, number], t: number, mostBank: number): void {
  const h = 0.12
  const a = at(t - h)
  const b = at(t)
  const c = at(t + h)
  const vx = (c[0] - a[0]) / (2 * h)
  const vy = (c[1] - a[1]) / (2 * h)
  const vz = (c[2] - a[2]) / (2 * h)
  const ax = (c[0] - 2 * b[0] + a[0]) / (h * h)
  const az = (c[2] - 2 * b[2] + a[2]) / (h * h)
  const v = max(0.01, hypot(vx, vz))
  ;[out.x, out.y, out.z] = b
  out.yaw = atan2(vx, vz)
  out.pitch = -atan2(vy, v)
  // The push toward +x of its own frame; a turn that way drops that wing.
  const side = (ax * vz - az * vx) / v
  out.roll = clamp(-atan2(side, 9.8), -mostBank, mostBank)
}

// ---- kites: wide circles on rising air, a few slow beats now and then

export interface KitePlan { cx: number; cz: number; y: number; r: number; w: number; phase: number; size: number; seed: number }

export function planKites(rng: Rng, n: number, home: CityHabitat): KitePlan[] {
  // Two or three share a column of air.
  const columns = Array.from({ length: Math.ceil(n / 3) }, () => {
    const a = rng() * TAU
    const d = sqrt(rng()) * home.radius * 0.6
    return { x: sin(a) * d, z: cos(a) * d, dir: rng() < 0.5 ? -1 : 1 }
  })
  return Array.from({ length: n }, (_, i) => {
    const c = columns[i % columns.length]
    const r = between(rng, KITE.radius)
    return { cx: c.x, cz: c.z, y: between(rng, KITE.height), r, w: (c.dir * between(rng, KITE.speed)) / r, phase: rng() * TAU, size: 0.88 + rng() * 0.28, seed: seedOf(rng) }
  })
}

export function poseKite(p: KitePlan, t: number, out: Pose): void {
  const at = (s: number): [number, number, number] => {
    const a = p.phase + p.w * s
    const r = p.r * (1 + 0.16 * sin(s * 0.11 + p.phase * 3))
    return [
      p.cx + 5 * sin(s * 0.031 + p.phase) + sin(a) * r,
      p.y + 2.6 * sin(s * 0.083 + p.phase * 2) + 0.5 * sin(s * 0.47 + p.phase),
      p.cz + 5 * sin(s * 0.027 + p.phase * 1.7) + cos(a) * r,
    ]
  }
  steer(out, at, t, 0.62)
  const every = 11 + hash(p.seed, 0) * 9
  const into = (t + p.phase * 7) % every
  const beat = smooth(0, 0.5, into) * (1 - smooth(2.1, 2.9, into))
  const s = into * TAU * 1.9
  const quiver = 0.025 * sin(t * 2.3 + p.phase * 5)
  // Held a little above level, the tips bent up by the air they carry.
  out.anim[0] = 0.13 + quiver + beat * 0.5 * sin(s)
  out.anim[1] = 0.1 - quiver + beat * 0.42 * sin(s - 1.0)
  out.anim[2] = 0
  out.anim[3] = 0.25 + 0.2 * sin(t * 0.31 + p.phase)
  out.scale = p.size
}

// ---- swifts: parties racing round the roofs, beating fast and then gliding

export interface SwiftPlan { cx: number; cz: number; y: number; ra: number; rb: number; w: number; phase: number; lag: number; ox: number; oy: number; size: number; seed: number }

export function planSwifts(rng: Rng, n: number, home: CityHabitat): SwiftPlan[] {
  const out: SwiftPlan[] = []
  while (out.length < n) {
    const ra = home.radius * (0.3 + rng() * 0.3)
    const rb = home.radius * (0.25 + rng() * 0.25)
    const lead = {
      cx: (rng() - 0.5) * home.radius * 0.7, cz: (rng() - 0.5) * home.radius * 0.7, y: between(rng, SWIFT.height),
      ra, rb, w: ((rng() < 0.5 ? -1 : 1) * SWIFT.speed) / ((ra + rb) / 2), phase: rng() * TAU,
    }
    for (let k = 0; k < SWIFT.party && out.length < n; k++)
      out.push({ ...lead, lag: k * 0.17 + rng() * 0.08, ox: (rng() - 0.5) * 3, oy: (rng() - 0.5) * 1.6, size: 0.9 + rng() * 0.2, seed: seedOf(rng) })
  }
  return out
}

export function poseSwift(p: SwiftPlan, t: number, out: Pose): void {
  const at = (s0: number): [number, number, number] => {
    const s = s0 - p.lag
    const a = p.phase + p.w * s
    const r = 1 + 0.22 * sin(a * 2 + p.phase)
    return [
      p.cx + sin(a) * (p.ra * r + p.ox),
      p.y + 2.2 * sin(a * 1.5 + p.phase) + p.oy + 0.35 * sin(s * 1.9 + p.ox * 4),
      p.cz + cos(a) * (p.rb * r + p.ox),
    ]
  }
  steer(out, at, t, 1.05)
  const into = (t + hash(p.seed, 0) * 9) % (1.7 + hash(p.seed, 1))
  const beat = 1 - smooth(0.8, 0.95, into) * (1 - smooth(1.55, 1.7, into))
  const s = t * TAU * 7.5 + p.ox * 9
  out.anim[0] = 0.04 + beat * 0.62 * sin(s)
  out.anim[1] = -0.08 + beat * 0.3 * sin(s - 0.9)
  out.anim[2] = 0
  out.anim[3] = 0.1
  out.scale = p.size
}

// ---- petals: carried by the wind through a box that goes along with whoever looks

export interface PetalPlan { x: number; y: number; z: number; fall: number; sway: number; phase: number; spin: number; size: number }

export function planPetals(rng: Rng, n: number): PetalPlan[] {
  return Array.from({ length: n }, () => ({
    x: rng() * PETAL.box, y: rng() * PETAL.top, z: rng() * PETAL.box,
    fall: PETAL.fall * (0.7 + rng() * 0.6), sway: 0.25 + rng() * 0.45, phase: rng() * TAU, spin: 0.7 + rng() * 1.5, size: 0.75 + rng() * 0.55,
  }))
}

const wrap = (v: number, middle: number, box: number): number => {
  const d = (v - middle + box / 2) % box
  return middle - box / 2 + (d < 0 ? d + box : d)
}

export function posePetal(p: PetalPlan, t: number, focus: { x: number; z: number }, wind: { x: number; z: number }, ground: Ground, out: Pose): void {
  const gust = t + 0.9 * sin(t * 0.37 + p.phase * 0.2)
  const s = t * p.spin + p.phase
  out.x = wrap(p.x + wind.x * gust + p.sway * sin(s * 1.3), focus.x, PETAL.box)
  out.z = wrap(p.z + wind.z * gust + p.sway * cos(s * 1.1), focus.z, PETAL.box)
  const down = p.y - t * p.fall
  const h = ((down % PETAL.top) + PETAL.top) % PETAL.top
  out.y = ground.heightAt(out.x, out.z) + 0.02 + h + 0.12 * sin(s * 2.1) * min(1, h)
  // It rocks on the air rather than spinning like a coin.
  out.yaw = s * 0.7
  out.pitch = 0.75 * sin(s * 1.7)
  out.roll = 0.9 * sin(s * 1.25 + 1)
  // Grown in at the top and gone at the ground and at the box's edges, so none is seen to jump.
  const edge = PETAL.box / 2 - max(abs(out.x - focus.x), abs(out.z - focus.z))
  out.scale = p.size * smooth(0, 0.35, h) * smooth(0, 0.8, PETAL.top - h) * smooth(0, 2, edge)
  out.anim[0] = out.anim[1] = out.anim[2] = out.anim[3] = 0
}

// ---- moths: never quite reaching the lamp

export interface MothPlan { lamp: Spot3; r: number; w: number; phase: number; size: number; seed: number }

export function planMoths(rng: Rng, n: number, home: CityHabitat): MothPlan[] {
  return Array.from({ length: n }, (_, i) => ({
    lamp: home.lamps[i % home.lamps.length], r: 0.35 + rng() * 0.75, w: (rng() < 0.5 ? -1 : 1) * (1.2 + rng() * 1.3),
    phase: rng() * TAU, size: 0.8 + rng() * 0.45, seed: seedOf(rng),
  }))
}

export function poseMoth(p: MothPlan, t: number, ground: Ground, out: Pose): void {
  const at = (s: number): [number, number, number] => {
    const a = p.phase + p.w * s + 0.8 * sin(s * 0.9 + p.phase * 2)
    const r = p.r * (1 + 0.38 * sin(s * 1.7 + p.phase * 3) + 0.14 * sin(s * 4.3 + p.phase))
    return [
      p.lamp.x + sin(a) * r + 0.06 * sin(s * 7.1 + p.phase),
      p.lamp.y + 0.1 + 0.42 * sin(s * 1.13 + p.phase * 5) + 0.09 * sin(s * 5.9 + p.phase),
      p.lamp.z + cos(a) * r + 0.06 * sin(s * 6.3 + p.phase * 4),
    ]
  }
  steer(out, at, t, 0.5)
  out.y = max(out.y, ground.heightAt(out.x, out.z) + 0.25)
  out.pitch = clamp(out.pitch * 0.4, -0.5, 0.5) - 0.35
  const s = t * TAU * (8 + hash(p.seed, 1) * 2.5) + p.phase
  out.anim[0] = 0.28 + 0.95 * sin(s)
  out.anim[1] = 0.2 + 0.8 * sin(s - 0.45)
  // Breathing like a coal.
  out.anim[2] = 0.72 + 0.28 * sin(t * 1.6 + p.phase * 3)
  out.anim[3] = 0
  out.scale = p.size
}

// ---- embers

export interface EmberPlan { lamp: Spot3; life: number; phase: number; seed: number; size: number }

export function planEmbers(rng: Rng, n: number, home: CityHabitat): EmberPlan[] {
  return Array.from({ length: n }, (_, i) => ({
    lamp: home.lamps[i % home.lamps.length], life: between(rng, EMBER.life), phase: rng() * 10, seed: seedOf(rng), size: 0.022 + rng() * 0.024,
  }))
}

/** `anim[0]` is how bright. */
export function poseEmber(p: EmberPlan, t: number, wind: { x: number; z: number }, out: Pose): void {
  const s = (t + p.phase) / p.life
  const n = floor(s)
  const age = (s - n) * p.life
  const a = hash(p.seed, n * 2) * TAU
  const d = 0.05 + hash(p.seed, n * 2 + 1) * 0.2
  const swirl = 0.13 * age
  out.x = p.lamp.x + sin(a) * d + wind.x * 0.1 * age * age + swirl * sin(age * 3.1 + a)
  out.y = p.lamp.y + 0.05 + EMBER.rise * age * (1 + 0.3 * hash(p.seed, n))
  out.z = p.lamp.z + cos(a) * d + wind.z * 0.1 * age * age + swirl * cos(age * 2.7 + a)
  out.yaw = out.pitch = out.roll = 0
  const k = age / p.life
  out.anim[0] = smooth(0, 0.08, k) * (1 - smooth(0.45, 1, k)) * (0.75 + 0.25 * sin(t * 17 + p.phase * 9))
  out.anim[1] = p.phase
  out.anim[2] = out.anim[3] = 0
  out.scale = p.size * (1 - 0.5 * k)
}

// ---- wisps: slow, low, over water where there is any

export interface WispPlan { x: number; z: number; y: number; reach: number; phase: number; w: number; size: number }

export function planWisps(rng: Rng, n: number, home: CityHabitat): WispPlan[] {
  return Array.from({ length: n }, (_, i) => {
    const run = home.water.length && i % 3 !== 2 ? home.water[i % home.water.length] : null
    const spot = home.flowers[floor(rng() * home.flowers.length)]
    return {
      x: run ? lerp(run.rect.minX, run.rect.maxX, rng()) : spot.x,
      z: run ? lerp(run.rect.minZ, run.rect.maxZ, rng()) : spot.z,
      y: 0.9 + rng() * 1.3, reach: 1 + rng() * 1.8, phase: rng() * TAU, w: 0.16 + rng() * 0.16, size: 0.6 + rng() * 0.5,
    }
  })
}

/** `anim[0]` brightness, `[1]` its own number, `[2]` how much it trails. */
export function poseWisp(p: WispPlan, t: number, ground: Ground, out: Pose): void {
  const s = t * p.w
  out.x = p.x + p.reach * (sin(s + p.phase) + 0.35 * sin(s * 2.7 + p.phase * 2))
  out.z = p.z + p.reach * (cos(s * 0.83 + p.phase * 1.3) + 0.35 * cos(s * 2.3 + p.phase))
  out.y = ground.heightAt(out.x, out.z) + p.y + 0.22 * sin(t * 0.7 + p.phase * 3)
  out.yaw = out.pitch = out.roll = 0
  out.anim[0] = 0.55 + 0.3 * sin(t * 0.5 + p.phase * 5) + 0.1 * sin(t * 1.9 + p.phase)
  out.anim[1] = p.phase
  out.anim[2] = 1
  out.anim[3] = 0
  out.scale = p.size
}

// ---- fish: a leap, then a swim under the surface to the next one

export interface FishPlan { run: WaterRun; period: number; phase: number; size: number; seed: number }
interface Leap { ax: number; az: number; dx: number; dz: number; len: number; up: number; time: number }

export function planFish(rng: Rng, n: number, home: CityHabitat): FishPlan[] {
  if (!home.water.length) return []
  // Longer water, more fish.
  const span = home.water.map((w) => (w.rect.maxX - w.rect.minX) * (w.rect.maxZ - w.rect.minZ))
  const all = span.reduce((a, b) => a + b, 0)
  return Array.from({ length: n }, (_, i) => {
    let at = ((i + rng()) / n) * all
    let k = 0
    while (k < span.length - 1 && at > span[k]) at -= span[k++]
    return { run: home.water[k], period: between(rng, FISH.period), phase: rng() * 40, size: 0.78 + rng() * 0.45, seed: seedOf(rng) }
  })
}

function leapOf(p: FishPlan, n: number): Leap {
  const { minX, maxX, minZ, maxZ } = p.run.rect
  const pad = min(0.45, (min(maxX - minX, maxZ - minZ) / 2) * 0.6)
  const wx = maxX - minX - pad * 2
  const wz = maxZ - minZ - pad * 2
  const r = (k: number): number => hash(p.seed, n * 6 + k)
  const h = lerp(FISH.leap[0], FISH.leap[1], r(0))
  const up = sqrt(2 * FISH.g * h)
  const time = (2 * up) / FISH.g
  // Along the water, a little across it.
  const long = wx > wz
  const turn = (r(1) - 0.5) * 0.5
  const way = r(2) < 0.5 ? -1 : 1
  const want = 0.6 + r(3) * 0.8
  const across = clamp(sin(turn) * want, -(long ? wz : wx), long ? wz : wx)
  const along = way * min(cos(turn) * want, long ? wx : wz)
  const dx = long ? along : across
  const dz = long ? across : along
  const len = max(0.001, hypot(dx, dz))
  // Taking off where the landing is still in the water.
  const ax = minX + pad + max(0, -dx) + (wx - abs(dx)) * r(4)
  const az = minZ + pad + max(0, -dz) + (wz - abs(dz)) * r(5)
  return { ax, az, dx: dx / len, dz: dz / len, len, up, time }
}

export interface FishNow { leap: Leap; last: Leap; /** seconds since this leap began, and since the last one landed */ up: number; down: number; n: number }

export function fishNow(p: FishPlan, t: number): FishNow {
  const s = t + p.phase
  const n = floor(s / p.period)
  const leap = leapOf(p, n)
  const up = s - n * p.period
  if (up >= leap.time) return { leap, last: leap, up, down: up - leap.time, n }
  const last = leapOf(p, n - 1)
  return { leap, last, up, down: up + p.period - last.time, n }
}

/** `anim`: the tail's phase, how wide it swings, the body's bend; nothing in the fourth. */
export function poseFish(p: FishPlan, t: number, out: Pose): void {
  const now = fishNow(p, t)
  const { leap } = now
  const level = p.run.level
  const { depth, g } = FISH
  out.scale = p.size
  if (now.up < leap.time) {
    const s = now.up
    const vy = leap.up - g * s
    const v = leap.len / leap.time
    out.x = leap.ax + leap.dx * v * s
    out.z = leap.az + leap.dz * v * s
    out.y = level + leap.up * s - (g / 2) * s * s
    out.yaw = atan2(leap.dx, leap.dz)
    out.pitch = -atan2(vy, max(v, 1.6))
    out.roll = 0.55 * sin((s / leap.time) * Math.PI) * (hash(p.seed, now.n + 99) < 0.5 ? -1 : 1)
    out.anim[0] = t * 26
    out.anim[1] = 1.25
    out.anim[2] = 0.5 * sin((s / leap.time) * Math.PI * 2)
    out.anim[3] = 0
    return
  }
  // Swims on from where it went in, comes round, and lines up for the next.
  const next = leapOf(p, now.n + 1)
  const swim = p.period - leap.time
  const k = clamp(now.down / swim, 0, 1)
  const bx = leap.ax + leap.dx * leap.len
  const bz = leap.az + leap.dz * leap.len
  const { minX, maxX, minZ, maxZ } = p.run.rect
  const m = 2.2
  const path = (u: number): [number, number] => {
    const u2 = u * u
    const u3 = u2 * u
    const h0 = 2 * u3 - 3 * u2 + 1
    const h1 = u3 - 2 * u2 + u
    const h2 = -2 * u3 + 3 * u2
    const h3 = u3 - u2
    return [
      clamp(h0 * bx + h1 * leap.dx * m + h2 * next.ax + h3 * next.dx * m, minX + 0.15, maxX - 0.15),
      clamp(h0 * bz + h1 * leap.dz * m + h2 * next.az + h3 * next.dz * m, minZ + 0.15, maxZ - 0.15),
    ]
  }
  const a = path(max(0, k - 0.004))
  const b = path(min(1, k + 0.004))
  ;[out.x, out.z] = path(k)
  // Down quickly, and up again at a run.
  const dive = smooth(0, 0.35, now.down) * (1 - smooth(swim - 0.35, swim, now.down))
  out.y = level - depth * dive
  const dx = b[0] - a[0]
  const dz = b[1] - a[1]
  out.yaw = hypot(dx, dz) > 1e-6 ? atan2(dx, dz) : atan2(leap.dx, leap.dz)
  out.pitch = 0.9 * (1 - smooth(0, 0.4, now.down)) - 0.9 * smooth(swim - 0.4, swim, now.down)
  out.roll = 0
  out.anim[0] = t * 9
  out.anim[1] = 0.6
  out.anim[2] = out.anim[3] = 0
}

/** A ring on the water: `which` 0 where it left, 1 where it fell. `anim[0]` its age, 0..1; `[1]` how strong. */
export function poseRing(p: FishPlan, t: number, which: 0 | 1, out: Pose): void {
  const now = fishNow(p, t)
  const l = which ? now.last : now.leap
  const age = which ? now.down : now.up
  const { rect, level } = p.run
  out.x = l.ax + (which ? l.dx * l.len : 0)
  out.z = l.az + (which ? l.dz * l.len : 0)
  out.y = level + 0.015 + which * 0.004
  out.yaw = out.pitch = out.roll = 0
  const k = age / FISH.ring
  // Never past the bank.
  const room = min(out.x - rect.minX, rect.maxX - out.x, out.z - rect.minZ, rect.maxZ - out.z)
  out.scale = k >= 0 && k < 1 ? min((which ? 0.85 : 0.6) * p.size ** 0.5, room) : 0
  out.anim[0] = clamp(k, 0, 1)
  out.anim[1] = which ? 1 : 0.7
  out.anim[2] = out.anim[3] = 0
}

/** One drop thrown up as it leaves or falls back in. */
export function poseDrop(p: FishPlan, t: number, i: number, out: Pose): void {
  const now = fishNow(p, t)
  const landed = i % 3 !== 0
  const l = landed ? now.last : now.leap
  const age = landed ? now.down : now.up
  const r = (k: number): number => hash(p.seed + i * 131, now.n * 4 + k)
  const a = r(0) * TAU
  const up = 1.2 + r(1) * 1.5
  const out2 = 0.2 + r(2) * 0.5
  const y = up * age - (FISH.g / 2) * age * age
  out.x = l.ax + (landed ? l.dx * l.len : 0) + (sin(a) * out2 + l.dx * 0.35) * age
  out.z = l.az + (landed ? l.dz * l.len : 0) + (cos(a) * out2 + l.dz * 0.35) * age
  out.y = p.run.level + y
  out.yaw = a
  out.pitch = -atan2(up - FISH.g * age, out2)
  out.roll = 0
  const { rect } = p.run
  const inside = out.x > rect.minX && out.x < rect.maxX && out.z > rect.minZ && out.z < rect.maxZ
  out.scale = age >= 0 && y >= 0 && inside ? 0.008 + r(3) * 0.011 : 0
  out.anim[0] = out.anim[1] = out.anim[2] = out.anim[3] = 0
}

// ---- butterflies: from flower to flower, and a rest on each

export interface ButterflyPlan { stops: Spot3[]; leg: number; phase: number; size: number; seed: number }

export function planButterflies(rng: Rng, n: number, home: CityHabitat): ButterflyPlan[] {
  return Array.from({ length: n }, (_, i) => {
    const first = home.flowers[i % home.flowers.length]
    // Its own few flowers, the nearest ones: it does not cross the city for the next.
    const near = [...home.flowers].sort((a, b) => hypot(a.x - first.x, a.z - first.z) - hypot(b.x - first.x, b.z - first.z)).slice(0, 4)
    const stops = near.map((s) => {
      const a = rng() * TAU
      const d = rng() * 0.22
      return { x: s.x + sin(a) * d, y: s.y, z: s.z + cos(a) * d }
    })
    return { stops, leg: 7 + rng() * 5, phase: rng() * 60, size: 0.8 + rng() * 0.45, seed: seedOf(rng) }
  })
}

export function poseButterfly(p: ButterflyPlan, t: number, ground: Ground, out: Pose): void {
  const s = (t + p.phase) / p.leg
  const n = floor(s)
  const stop = (k: number): Spot3 => p.stops[(floor(hash(p.seed, 0) * 8) + ((k % p.stops.length) + p.stops.length)) % p.stops.length]
  const a = stop(n)
  const b = stop(n + 1)
  const rest = 0.24 + 0.2 * hash(p.seed, n + 7)
  const k = s - n
  if (k < rest) {
    const slow = t * (0.9 + 0.5 * hash(p.seed, 3)) + p.phase
    out.x = a.x
    out.y = a.y + 0.012
    out.z = a.z
    out.yaw = hash(p.seed, n + 31) * TAU
    out.pitch = out.roll = 0
    // Opening and closing its wings in the sun.
    out.anim[0] = 0.95 + 0.42 * sin(slow * 1.8)
    out.anim[1] = 0.92 + 0.4 * sin(slow * 1.8 - 0.3)
    out.anim[2] = out.anim[3] = 0
    out.scale = p.size
    return
  }
  const at = (tt: number): [number, number, number] => {
    const u = clamp(((tt + p.phase) / p.leg - n - rest) / (1 - rest), 0, 1)
    const e = u * u * (3 - 2 * u)
    const loose = sin(u * Math.PI)
    const far = hypot(b.x - a.x, b.z - a.z)
    const w = tt * 1.0 + p.phase
    return [
      lerp(a.x, b.x, e) + loose * (0.75 * sin(w * 1.9) + 0.22 * sin(w * 5.3)),
      lerp(a.y, b.y, e) + 0.012 + loose * (0.7 + min(1.1, far * 0.09) + 0.24 * sin(w * 2.7) + 0.12 * sin(w * 7.7)),
      lerp(a.z, b.z, e) + loose * (0.75 * cos(w * 1.6) + 0.22 * cos(w * 4.7)),
    ]
  }
  steer(out, at, t, 0.6)
  out.y = max(out.y, ground.heightAt(out.x, out.z) + 0.012)
  out.pitch = clamp(out.pitch * 0.35, -0.5, 0.4) - 0.2
  const beat = t * TAU * (6.2 + 1.6 * hash(p.seed, 1)) + p.phase
  out.anim[0] = 0.4 + 0.98 * sin(beat)
  out.anim[1] = 0.34 + 0.84 * sin(beat - 0.5)
  out.anim[2] = out.anim[3] = 0
  out.scale = p.size
}

// ---- doves: they peck, hop, and go up when someone walks at them

type DoveDoing = 'stand' | 'peck' | 'hop' | 'fly'

export interface Dove {
  x: number
  z: number
  yaw: number
  size: number
  doing: DoveDoing
  t: number
  for: number
  fromX: number
  fromZ: number
  toX: number
  toZ: number
  turn: number
  /** The way round a flight swings, metres to the side. */
  swing: number
  rise: number
  court: number
}

/** The flock keeps its own count: unlike the rest, it answers to the player. */
export class DoveFlock {
  readonly birds: Dove[]
  private readonly rng: Rng
  private readonly home: CityHabitat
  private readonly ground: Ground

  constructor(seed: number, n: number, home: CityHabitat, ground: Ground) {
    this.rng = makeRng(seed)
    this.home = home
    this.ground = ground
    this.birds = Array.from({ length: n }, (_, i) => {
      const court = i % home.courts.length
      const at = this.spot(court, null)
      return {
        x: at.x, z: at.z, yaw: this.rng() * TAU, size: 0.92 + this.rng() * 0.18, doing: 'stand' as DoveDoing, t: 0, for: this.rng() * 2,
        fromX: at.x, fromZ: at.z, toX: at.x, toZ: at.z, turn: 0, swing: 0, rise: 0, court,
      }
    })
  }

  private spot(court: number, away: { x: number; z: number } | null): { x: number; z: number } {
    const c = this.home.courts[court]
    let best = { x: c.x, z: c.z }
    let score = -Infinity
    for (let i = 0; i < 14; i++) {
      const a = this.rng() * TAU
      const d = sqrt(this.rng()) * c.radius
      const x = c.x + sin(a) * d
      const z = c.z + cos(a) * d
      const room = min(0.6, ...(this.birds ?? []).map((b) => hypot(b.toX - x, b.toZ - z)))
      const s = (this.ground.blocked(x, z) ? -1000 : 0) + room * 5 + (away ? min(DOVE.away, hypot(x - away.x, z - away.z)) : 0)
      if (s > score) {
        score = s
        best = { x, z }
      }
    }
    return best
  }

  /** Up they go, away from (x, z). */
  private flush(b: Dove, x: number, z: number): void {
    // Another court if there is one far enough off, else the far side of this one.
    const far = this.home.courts.map((c, i) => ({ i, d: hypot(c.x - x, c.z - z) })).filter((c) => c.d > DOVE.away)
    if (far.length) b.court = far[floor(this.rng() * far.length)].i
    const to = this.spot(b.court, { x, z })
    this.take(b, 'fly')
    b.toX = to.x
    b.toZ = to.z
    const d = hypot(to.x - b.x, to.z - b.z)
    b.for = max(1.5, d / DOVE.speed + 0.9)
    b.swing = (this.rng() - 0.5) * min(6, 2 + d * 0.3)
    b.rise = 1.8 + min(3.5, d * 0.16) + this.rng()
  }

  private take(b: Dove, doing: DoveDoing): void {
    b.doing = doing
    b.t = 0
    b.fromX = b.toX = b.x
    b.fromZ = b.toZ = b.z
    b.turn = 0
  }

  startle(x: number, z: number, reach: number): void {
    for (const b of this.birds) if (b.doing !== 'fly' && hypot(b.x - x, b.z - z) < reach) this.flush(b, x, z)
  }

  update(dt: number, focus: { x: number; z: number } | null): void {
    if (focus) this.startle(focus.x, focus.z, DOVE.scare)
    for (const b of this.birds) {
      b.t += dt
      if (b.doing === 'fly') {
        const at = this.flightAt(b, min(b.for, b.t))
        const was = this.flightAt(b, max(0, min(b.for, b.t) - 0.05))
        if (hypot(at.x - was.x, at.z - was.z) > 1e-4) b.yaw = atan2(at.x - was.x, at.z - was.z)
        b.x = at.x
        b.z = at.z
      } else if (b.doing === 'hop') {
        const k = clamp(b.t / b.for, 0, 1)
        b.x = lerp(b.fromX, b.toX, k)
        b.z = lerp(b.fromZ, b.toZ, k)
      } else if (b.turn) b.yaw += b.turn * dt
      if (b.t >= b.for) this.next(b)
    }
  }

  private next(b: Dove): void {
    const r = this.rng()
    const hopped = b.doing === 'hop'
    this.take(b, r < 0.42 ? 'peck' : r < (hopped ? 0.84 : 0.72) ? 'hop' : 'stand')
    if (b.doing === 'peck') b.for = 0.5 * (1 + floor(this.rng() * 4))
    else if (b.doing === 'stand') {
      b.for = 0.5 + this.rng() * 1.8
      if (this.rng() < 0.5) b.turn = (this.rng() - 0.5) * 2.4
    } else {
      b.for = DOVE.hop
      const c = this.home.courts[b.court]
      // Back toward the court when it has strayed.
      if (hypot(b.x - c.x, b.z - c.z) > c.radius) b.yaw = atan2(c.x - b.x, c.z - b.z)
      else b.yaw += (this.rng() - 0.5) * 0.9
      const x = b.x + sin(b.yaw) * 0.13
      const z = b.z + cos(b.yaw) * 0.13
      if (this.ground.blocked(x, z)) b.yaw += 1.4
      else {
        b.toX = x
        b.toZ = z
      }
    }
  }

  private flightAt(b: Dove, t: number): { x: number; z: number; h: number } {
    const k = t / b.for
    const e = k * k * (3 - 2 * k)
    const dx = b.toX - b.fromX
    const dz = b.toZ - b.fromZ
    const d = max(0.001, hypot(dx, dz))
    const side = sin(k * Math.PI) * b.swing
    // Steep off the ground, a long way down.
    const h = b.rise * sin(Math.PI * k ** 0.62)
    return { x: b.fromX + dx * e + (dz / d) * side, z: b.fromZ + dz * e - (dx / d) * side, h: max(0, h) }
  }

  /** How far off the ground one is. */
  lift(b: Dove): number {
    if (b.doing === 'fly') return this.flightAt(b, min(b.t, b.for)).h
    return b.doing === 'hop' ? 0.045 * sin(clamp(b.t / b.for, 0, 1) * Math.PI) : 0
  }

  /** `anim`: shoulder, wrist, folded 0..1, head dropped 0..1 (or, in flight, the tail spread). */
  pose(b: Dove, out: Pose): void {
    out.x = b.x
    out.z = b.z
    out.y = this.ground.heightAt(b.x, b.z) + this.lift(b)
    out.yaw = b.yaw
    out.roll = 0
    out.scale = b.size
    if (b.doing === 'fly') {
      const left = b.for - b.t
      const s = b.t * TAU * 8.5
      const flare = 1 - smooth(0.1, 0.7, left)
      out.anim[0] = 0.18 + 0.95 * sin(s)
      out.anim[1] = 0.05 + 0.5 * sin(s - 0.9)
      out.anim[2] = max(1 - smooth(0, 0.12, b.t), 1 - smooth(0.02, 0.2, left))
      out.anim[3] = 0
      out.pitch = -0.45 * (1 - smooth(0.2, 0.8, b.t)) - 0.55 * flare * smooth(0, 0.15, left)
      return
    }
    out.anim[0] = out.anim[1] = 0
    out.anim[2] = 1
    const dip = b.doing === 'peck' ? sin(((b.t % 0.5) / 0.5) * Math.PI) ** 2 : 0
    out.anim[3] = dip
    out.pitch = dip * 0.42
  }
}
