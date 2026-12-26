// The far towers, arches and banners as triangles: plain arrays, built once while a city is built.
import type { FactionId } from '../../bases/core/index.ts'
import { LOOKS, SITE, mast, planHorizon, roofTop, type Aqueduct, type Banner, type Curtain, type Detail, type Look, type Plan, type Tower } from './rules.ts'

type P = readonly [number, number, number]

export interface Works {
  position: Float32Array
  normal: Float32Array
  /** red, green, blue as they are lit; what shines by itself: 0 nothing, `WINDOW` a window at night, over
   *  `GLOW` always, 255 the most */
  tone: Uint8Array
}

/** A window's mark in `tone`'s fourth number. */
export const WINDOW = 64
export const GLOW = 128
/** Everything goes this far under the ground: the hills hide where it stands. */
const FOOT = -3

class Builder {
  readonly position: number[] = []
  readonly normal: number[] = []
  readonly tone: number[] = []
  private rgb: readonly number[] = [255, 255, 255]
  private own = 0

  paint(hex: number, k = 1, own = 0): this {
    this.rgb = [hex >> 16, hex >> 8, hex].map((v) => Math.min(255, Math.round((v & 255) * k)))
    this.own = own
    return this
  }

  tri(a: P, b: P, c: P): void {
    const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
    const l = Math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2)
    if (l < 1e-6) return
    for (const p of [a, b, c]) {
      this.position.push(p[0], p[1], p[2])
      this.normal.push(n[0] / l, n[1] / l, n[2] / l)
      this.tone.push(...this.rgb, this.own)
    }
  }

  quad(a: P, b: P, c: P, d: P): void {
    this.tri(a, b, c)
    this.tri(a, c, d)
  }

  /** A shaft of `n` sides from `r0` wide at y0 to `r1` at y1; closed on top when it does not end in a point. */
  drum(x: number, z: number, y0: number, r0: number, y1: number, r1: number, n: number, turn = 0): void {
    const at = (i: number, r: number, y: number): P => {
      const a = turn + (i / n) * Math.PI * 2
      return [x + Math.sin(a) * r, y, z + Math.cos(a) * r]
    }
    for (let i = 0; i < n; i++) {
      this.quad(at(i, r0, y0), at(i + 1, r0, y0), at(i + 1, r1, y1), at(i, r1, y1))
      if (r1 > 0) this.tri(at(i, r1, y1), at(i + 1, r1, y1), [x, y1, z])
    }
  }

  /** A block along a line: `u` metres from its middle, `half` its length, `wide` across. */
  bar(f: Frame, u0: number, u1: number, y0: number, y1: number, half: number): void {
    const p = (u: number, y: number, s: number): P => f(u, y, s * half)
    this.quad(p(u0, y0, 1), p(u1, y0, 1), p(u1, y1, 1), p(u0, y1, 1))
    this.quad(p(u1, y0, -1), p(u0, y0, -1), p(u0, y1, -1), p(u1, y1, -1))
    this.quad(p(u0, y1, 1), p(u1, y1, 1), p(u1, y1, -1), p(u0, y1, -1))
    this.quad(p(u0, y0, -1), p(u0, y0, 1), p(u0, y1, 1), p(u0, y1, -1))
    this.quad(p(u1, y0, 1), p(u1, y0, -1), p(u1, y1, -1), p(u1, y1, 1))
  }
}

/** Metres along a line, up, and across it. */
type Frame = (u: number, y: number, s: number) => P

function frame(x0: number, z0: number, x1: number, z1: number): { f: Frame; long: number } {
  const long = Math.sqrt((x1 - x0) ** 2 + (z1 - z0) ** 2)
  const [dx, dz] = [(x1 - x0) / long, (z1 - z0) / long]
  return { long, f: (u, y, s) => [x0 + dx * u - dz * s, y, z0 + dz * u + dx * s] }
}

/** Two storeys of round arches with a channel on top. */
function aqueduct(b: Builder, a: Aqueduct, look: Look, fine: boolean): void {
  const { f, long } = frame(a.x0, a.z0, a.x1, a.z1)
  const step = long / a.spans
  const arc = fine ? 8 : 5
  const storeys = [
    { from: FOOT, to: a.h * 0.6, pier: 2.3, half: 3 },
    { from: a.h * 0.6, to: a.h - 1.6, pier: 1.6, half: 2.3 },
  ]
  for (const { from, to, pier, half } of storeys) {
    b.paint(look.stone)
    for (let i = 0; i <= a.spans; i++) b.bar(f, i * step - pier, i * step + pier, from, to, half)
    const r = step / 2 - pier
    const spring = to - r - 1.5
    for (let i = 0; i < a.spans; i++) {
      const mid = (i + 0.5) * step
      for (let k = 0; k < arc; k++) {
        const [p, q] = [k, k + 1].map((j) => {
          const t = Math.PI * (1 - j / arc)
          return [mid + Math.cos(t) * r, spring + Math.sin(t) * r] as const
        })
        b.paint(look.stone)
        for (const s of [half, -half]) b.quad(f(p[0], p[1], s), f(q[0], q[1], s), f(q[0], to, s), f(p[0], to, s))
        // the arch from below lies in its own shade
        b.paint(look.band)
        b.quad(f(p[0], p[1], half), f(p[0], p[1], -half), f(q[0], q[1], -half), f(q[0], q[1], half))
      }
    }
    b.paint(look.band)
    b.bar(f, 0, long, to - 0.2, to + 1, half + 0.7)
  }
  // the channel, open to the sky, and a line of what runs in it over the parapet's edge
  b.paint(look.stone, 1.08)
  b.bar(f, 0, long, a.h - 0.6, a.h + 1.8, 2.5)
  b.paint(look.channel, 1, look.channelGlow ? GLOW + Math.round(look.channelGlow * (255 - GLOW)) : 0)
  b.bar(f, 0, long, a.h + 1.8, a.h + 2.4, 1.9)
}

function curtain(b: Builder, c: Curtain, look: Look): void {
  const { f, long } = frame(c.x0, c.z0, c.x1, c.z1)
  b.paint(look.stone, 0.94)
  b.bar(f, 0, long, FOOT, c.h, 2.5)
  b.paint(look.band)
  b.bar(f, 0, long, c.h - 2.4, c.h - 1, 3)
  b.paint(look.stone)
  const teeth = Math.floor(long / 7)
  for (let i = 0; i < teeth; i++) b.bar(f, ((i + 0.25) / teeth) * long, ((i + 0.75) / teeth) * long, c.h, c.h + 2.6, 2.2)
}

function tower(b: Builder, t: Tower, faction: FactionId, look: Look, fine: boolean): void {
  const { x, z, r, h, roll } = t
  const square = look.tower === 'square' || look.tower === 'spire'
  const n = square ? 4 : fine ? 12 : 8
  // (a square one is measured across its sides, and looks at the city with one of them)
  const wide = square ? Math.SQRT2 : 1
  const turn = Math.atan2(-x, SITE.z - z) + Math.PI / n
  const drum = (y0: number, r0: number, y1: number, r1: number): void => b.drum(x, z, y0, r0 * wide, y1, r1 * wide, n, turn)
  const top = roofTop(faction, t)
  b.paint(look.stone, 0.95 + roll * 0.1)
  drum(FOOT, r * 1.25, h * 0.3, r)
  drum(h * 0.3, r * 0.96, h * 0.88, r * 0.86)
  drum(h * 0.88, r * 1.12, h, r * 1.12)
  b.paint(look.band)
  drum(h * 0.3 - 0.6, r * 1.06, h * 0.3 + 1, r * 1.06)
  drum(h * 0.62, r * 0.98, h * 0.62 + 1.2, r * 0.98)
  drum(h * 0.84, r * 0.88, h * 0.88, r * 1.14)
  switch (look.tower) {
    case 'spire':
      drum(h, r * 1.2, h + 1, r * 1.2)
      b.paint(look.roof)
      drum(h + 1, r * 1.3, h + r * 0.7, r * 0.82)
      drum(h + r * 0.7, r * 0.82, top, 0)
      b.paint(look.band)
      for (let i = 0; i < 4; i++) {
        const a = turn + (i * Math.PI) / 2
        b.drum(x + Math.sin(a) * r * 1.6, z + Math.cos(a) * r * 1.6, h, r * 0.16, h + r * 1.1, 0, 4)
      }
      break
    case 'crystal':
      b.paint(look.roof)
      drum(h, r * 1.32, h + r * 1.9, r * 0.3)
      b.paint(0xe2f4ff)
      b.drum(x, z, h + r * 1.7, r * 0.12, h + r * 2.1, r * 0.4, 6)
      b.drum(x, z, h + r * 2.1, r * 0.4, top, 0, 6)
      break
    case 'square':
      // teeth, and a smaller storey with a low roof
      b.paint(look.stone)
      for (let i = 0; i < 4; i++) {
        const a = turn + (i * Math.PI) / 2
        b.drum(x + Math.sin(a) * r * 1.38, z + Math.cos(a) * r * 1.38, h, r * 0.3, h + r * 0.42, r * 0.3, 4, turn)
      }
      drum(h, r * 0.66, h + r * 0.95, r * 0.66)
      b.paint(look.roof)
      drum(h + r * 0.95, r * 0.86, top, r * 0.12)
      break
    default:
      // two roofs whose eaves reach far out
      b.paint(look.roof)
      drum(h - 0.4, r * 1.7, h + r * 0.55, r * 0.8)
      b.paint(look.stone)
      drum(h + r * 0.5, r * 0.74, h + r * 1.15, r * 0.74)
      b.paint(look.roof)
      drum(h + r * 1.1, r * 1.3, top, 0)
  }
  b.paint(look.band)
  b.drum(x, z, top - r * 0.3, 0.42, top + mast(r), 0.22, 4)
  // windows on the side toward the city; some rooms are dark
  const yaw = Math.atan2(-x, SITE.z - z)
  const [fx, fz] = [Math.sin(yaw), Math.cos(yaw)]
  let k = roll
  for (const [share, out] of [[0.94, 1.15], [0.76, 1], [0.5, 1.04], [0.4, 1.04]] as const) for (const u of [-0.62, 0, 0.62]) {
    k = (k * 7.13 + 0.37) % 1
    if (k < 0.3) continue
    // (a round wall falls back to the sides)
    const d = r * out * (square ? 1 : Math.sqrt(1 - (u * 0.8) ** 2)) + 0.25
    const [cx, cz] = [x + fx * d + fz * u * r * 0.8, z + fz * d - fx * u * r * 0.8]
    const [w, y0, y1] = [r * 0.09, h * share - r * 0.24, h * share + r * 0.24]
    b.paint(look.window, 1, WINDOW)
    b.quad([cx - fz * w, y0, cz + fx * w], [cx + fz * w, y0, cz - fx * w], [cx + fz * w, y1, cz - fx * w], [cx - fz * w, y1, cz + fx * w])
  }
}

export function buildWorks(faction: FactionId, detail: Detail, plan: Plan = planHorizon(faction, detail)): Works {
  const b = new Builder()
  const look = LOOKS[faction]
  const fine = detail !== 'low'
  for (const a of plan.aqueducts) aqueduct(b, a, look, fine)
  for (const c of plan.curtains) curtain(b, c, look)
  for (const t of plan.towers) tower(b, t, faction, look, fine)
  return { position: Float32Array.from(b.position), normal: Float32Array.from(b.normal), tone: Uint8Array.from(b.tone) }
}

export interface Cloths {
  position: Float32Array
  /** which way the cloth can give */
  normal: Float32Array
  /** across -1..1, down its length 0..1, its own beat, 1 for a pennant */
  weave: Float32Array
  index: Uint16Array
}

const ACROSS = 4
const DOWN = 8

export function buildBanners(banners: readonly Banner[]): Cloths {
  const position: number[] = []
  const normal: number[] = []
  const weave: number[] = []
  const index: number[] = []
  for (const { x, y, z, yaw, kind, wide, long, phase } of banners) {
    const first = position.length / 3
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)]
    const flag = kind === 'pennant'
    for (let j = 0; j <= DOWN; j++) for (let i = 0; i <= ACROSS; i++) {
      const u = (i / ACROSS) * 2 - 1
      const v = j / DOWN
      // a drape ends in two tails, a pennant runs to a point
      const run = (flag ? v : v * (0.84 + 0.16 * Math.abs(u))) * long
      const across = (u * wide * (flag ? 1 - v * 0.9 : 1)) / 2
      if (flag) position.push(x + s * run, y - across, z + c * run)
      else position.push(x + c * across, y - run, z - s * across)
      if (flag) normal.push(c, 0, -s)
      else normal.push(s, 0, c)
      weave.push(u, v, phase, flag ? 1 : 0)
      if (i < ACROSS && j < DOWN) {
        const p = first + j * (ACROSS + 1) + i
        index.push(p, p + ACROSS + 1, p + 1, p + 1, p + ACROSS + 1, p + ACROSS + 2)
      }
    }
  }
  return { position: Float32Array.from(position), normal: Float32Array.from(normal), weave: Float32Array.from(weave), index: Uint16Array.from(index) }
}
