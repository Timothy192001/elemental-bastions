// What the Seismic Slam does on the field (its numbers: seismic-slam-move.ts): both fists land and everyone round them
// is thrown back, then a fissure (one `BendThing` of kind 'fissure') tears open and runs at the foe. Its (x, z) is the
// running front, `len` how far that has come; behind it the ground stays open for a while. It breaks cover, goes on
// weaker behind what it broke, and a jump clears it. `fissureShards` / `fissureLine` lay out the broken ground, the same
// for everyone who draws it. Pure: no DOM, no three.js.

import type { BendMark, BendMoveId } from './bending-moves.ts'
import {
  ahead, canHit, coverBetween, endThing, foeOf, forward, fx, hurtCover, make, mulberry, outside, ring, strike,
  type BendBody, type BendThing, type BendWorld,
} from './bending-world.ts'
import { SLAM, SLAM_ID } from './seismic-slam-move.ts'

/** A marked frame of the slam. False: it is another move, or the mark means what it means for everybody. */
export function castSeismicSlam(w: BendWorld, b: BendBody, id: BendMoveId, mark: BendMark, yaw: number, bodies: readonly BendBody[]): boolean {
  if (id !== SLAM_ID || mark !== 'hammer') return false
  const H = SLAM.hit
  const V = SLAM.wave
  const p = ahead(b, yaw, H.ahead)
  // the shock: a crater, the ground heaving out in a ring, and the whole field shaking
  fx(w, 'slam', id, 'earth', b.id, p.x, p.z, 0, yaw, 1.5, SLAM.shake, 'fissure')
  fx(w, 'stomp', id, 'earth', b.id, p.x, p.z, 0, yaw, 1.9, 0)
  const near = coverBetween(w, b.x, b.z, ahead(b, yaw, V.off).x, ahead(b, yaw, V.off).z, 0.6, 0.1, -1, b.id)
  if (near) hurtCover(w, near.thing, H.breaks, 0.5)
  const got = ring(w, b, id, 'fissure', 'earth', bodies, p.x, p.z, H.r, H.high, { damage: H.damage, knock: H.knock, launch: H.launch, heavy: true, under: true }, 0.5)
  // a wall that held swallows the rest of it
  if (near && near.thing.phase !== 'end') return true
  const q = ahead(b, yaw, V.off)
  // the fissure runs at the foe from where the fists are, not from where the body stands
  const foe = foeOf(b, bodies, w)
  let a = yaw
  if (foe && Math.hypot(foe.x - q.x, foe.z - q.z) > 1) {
    const to = Math.atan2(foe.x - q.x, foe.z - q.z)
    const off = Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw))
    if (Math.abs(off) < 0.35) a = yaw + off
  }
  const f = forward(a)
  // (whoever the fists caught has had their share)
  make(w, 'fissure', SLAM_ID, 'earth', b, a, { x: q.x, z: q.z, half: V.half, deep: 0.5, high: V.high, phase: 'live', vx: f.x * V.speed, vz: f.z * V.speed, hit: got })
  return true
}

/** One tick of a running or standing fissure. */
export function stepFissure(w: BendWorld, t: BendThing, dt: number, bodies: readonly BendBody[]): void {
  const V = SLAM.wave
  if (!t.vx && !t.vz) {
    if (t.pt >= V.live) endThing(t)
    return
  }
  const run = Math.min(V.speed * dt, V.range - t.len)
  const f = forward(t.yaw)
  const ax = t.x
  const az = t.z
  let bx = ax + f.x * run
  let bz = az + f.z * run
  let stop = false
  const c = coverBetween(w, ax, az, bx, bz, 0.4, 0.2, t.id, t.by)
  if (c) {
    if (hurtCover(w, c.thing, V.breaks * t.power, 0.45)) t.power *= V.through
    else {
      stop = true
      bx = ax + (bx - ax) * c.u
      bz = az + (bz - az) * c.u
    }
  }
  const went = Math.hypot(bx - ax, bz - az)
  for (const b of bodies) {
    if (!canHit(t, b) || t.hit.includes(b.id) || b.y > t.high) continue
    const dx = b.x - ax
    const dz = b.z - az
    const along = dx * f.x + dz * f.z
    if (along < -b.r || along > went + b.r + 0.25 || Math.abs(dx * f.z - dz * f.x) > t.half + b.r * 0.6) continue
    t.hit.push(b.id)
    strike(w, t, b, { damage: V.damage * t.power, knock: V.knock, launch: V.launch, heavy: true, under: true }, f.x, f.z, b.x, 0.7, b.z, ax - f.x, az - f.z, 0.5)
  }
  const was = Math.floor(t.len / SLAM.rumble.every)
  t.x = bx
  t.z = bz
  t.len += went
  if (Math.floor(t.len / SLAM.rumble.every) > was) {
    const u = t.len / V.range
    fx(w, 'stomp', SLAM_ID, 'earth', t.by, bx, bz, 0, t.yaw, 0.62 + 0.2 * u, SLAM.rumble.shake + (SLAM.rumble.last - SLAM.rumble.shake) * u, 'fissure', was + 1)
  }
  if (stop || t.len >= V.range - 1e-6 || outside(w, t)) {
    // it comes up for good where it ends: one last upheaval
    fx(w, 'stomp', SLAM_ID, 'earth', t.by, bx, bz, 0, t.yaw, 1.1, 0.35, 'fissure', 99)
    t.vx = t.vz = 0
    t.pt = 0
  }
}

// ---- the broken ground ------------------------------------------------------------------------------------------

export interface Shard {
  /** 0 = a slab of the ground broken loose and tilted, 1 = a spike of rock driven up out of it */
  kind: 0 | 1
  /** metres to the left of the line, and along it from where it began */
  across: number
  along: number
  high: number
  wide: number
  deep: number
  /** leaning, radians: forward, and to its left */
  leanF: number
  leanL: number
  turn: number
  /** seconds after the front is over it that it breaks out */
  wait: number
}

const LINE_STEP = 0.42
/** How far the crack strays to its left (m) `along` metres from its start: straight runs with sharp turns, never a wave. */
export function fissureLine(seed: number): (along: number) => number {
  const rnd = mulberry(seed ^ 0x51a3)
  const n = Math.ceil((SLAM.wave.range + 2) / LINE_STEP) + 2
  const k: number[] = [0]
  let side = rnd() < 0.5 ? 1 : -1
  for (let i = 1; i < n; i++) {
    k.push(side * (0.1 + rnd() * 0.24) * Math.min(1, i / 3))
    if (rnd() < 0.8) side = -side
  }
  return (along) => {
    const x = Math.max(0, Math.min(n - 1.001, along / LINE_STEP))
    const i = Math.floor(x)
    return k[i] + (k[i + 1] - k[i]) * (x - i)
  }
}

/** The slabs and spikes along a fissure, nearest first. They grow toward its end, where a crown of spikes closes it. */
export function fissureShards(seed: number): Shard[] {
  const rnd = mulberry(seed)
  const line = fissureLine(seed)
  const range = SLAM.wave.range
  const out: Shard[] = []
  let n = 0
  for (let d = 0.25; d < range - 0.4; d += 0.62 + rnd() * 0.16, n++) {
    const big = 0.62 + 0.5 * (d / range)
    for (const s of [1, -1] as const) {
      // the two lips of the crack, pushed up and thrown open
      const tall = (0.5 + rnd() * 0.55) * big
      out.push({
        kind: 0, across: line(d) + s * (0.34 + rnd() * 0.16 + big * 0.12), along: d + (rnd() - 0.5) * 0.3, high: tall * 1.5, wide: (0.6 + rnd() * 0.42) * big, deep: (0.24 + rnd() * 0.14) * big,
        leanF: 0.16 + rnd() * 0.36, leanL: s * (0.5 + rnd() * 0.42), turn: Math.PI / 2 + (rnd() - 0.5) * 0.9, wait: rnd() * 0.04,
      })
    }
    // out of the middle of it, every other step, a spike
    if (n % 2 === 1) {
      const s = n % 4 === 1 ? 1 : -1
      const h = (0.85 + rnd() * 0.45) * (0.7 + 0.75 * (d / range))
      out.push({ kind: 1, across: line(d) + s * rnd() * 0.16, along: d, high: h, wide: 0.42 + h * 0.2, deep: 0.42 + h * 0.2, leanF: 0.34 + rnd() * 0.26, leanL: s * rnd() * 0.3, turn: rnd() * Math.PI * 2, wait: 0.02 + rnd() * 0.03 })
    }
  }
  return out
}
/** The crown of spikes where a fissure ended (`along` from the end). */
export function fissureCrown(seed: number): Shard[] {
  const rnd = mulberry(seed ^ 0x77)
  return [0, 1, -1, 0.55, -0.55].map((u, i) => {
    const h = i === 0 ? 2.3 : 1.7 - Math.abs(u) * 0.55 + rnd() * 0.3
    return { kind: 1 as const, across: u * 0.95, along: i === 0 ? -0.1 : -0.3 - rnd() * 0.3, high: h, wide: 0.6 + h * 0.16, deep: 0.6 + h * 0.16, leanF: 0.18 + rnd() * 0.18, leanL: u * 0.45, turn: rnd() * Math.PI * 2, wait: i * 0.02 }
  })
}
