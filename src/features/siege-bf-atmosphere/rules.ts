// Pure rules of the battlefield atmosphere: where the fires, smoke, haze, dust, ash and birds of an attack on a base are,
// how many of each a quality tier draws, and when a far impact lands. No Three.js and no DOM, so the vitest can read every
// number. World metres as in src/bases/integration/stage3/ground.ts: the base's middle at 0, the attackers come from -z.
import { makeRng, type FactionId } from '../../bases/core/index.ts'

export type Tier = 'low' | 'medium' | 'high'

/** What each card is; the shader (shaders.ts) has the same numbers. */
export const KIND = {
  smoke: 0,
  fire: 1,
  ember: 2,
  haze: 3,
  dust: 4,
  ash: 5,
  bird: 6,
  kick: 7,
  flash: 8,
  burst: 9,
} as const
export const KINDS = 10

/** One card of the static set: it moves by itself in the shader, from the clock alone. */
export interface Card {
  kind: number
  x: number
  y: number
  z: number
  /** 0-1, also its rank when a tier draws only some of a kind */
  seed: number
  size: number
  life: number
  phase: number
  b0: number
  b1: number
  b2: number
  b3: number
}

export interface Spot {
  x: number
  z: number
}

/** The siege as these rules see it. */
export interface Plot {
  seed: number
  /** the wall's face, and the camp's front and back */
  faceZ: number
  campMinZ: number
  campMaxZ: number
  /** the field's sides */
  minX: number
  maxX: number
  /** buildings inside the walls that burn (world metres) */
  burning: readonly Spot[]
  /** where the files trade blows (siege-bf-crowd-soldiers' fight posts, or the roads' fronts) */
  fronts: readonly Spot[]
  ground(x: number, z: number): number
}

export const ATMOS = {
  /** Fires beyond the hills: so many columns, so far out from the middle of the field, so high. */
  horizon: { columns: 9, puffs: 15, near: 235, far: 410, height: [95, 150], size: [15, 22], life: [28, 40] },
  /** Buildings of the base on fire: columns that stand over the walls. */
  base: { columns: 3, puffs: 18, embers: 14, height: [55, 78], size: [4.6, 6.2], life: [18, 24] },
  /** Wrecks and brush burning off the field's flanks. */
  flank: { columns: 4, puffs: 11, embers: 8, out: [14, 36], height: [30, 46], size: [3, 4.2], life: [13, 17] },
  /** Dust over the files that trade blows. */
  dust: { most: 54, every: 3, size: [2.4, 4], rise: [2.2, 4.2], life: [7, 11], strength: 0.2 },
  ash: { count: 150, box: [34, 13, 34] as const },
  birds: { flocks: 2, each: 9, radius: [28, 44], height: [26, 38], speed: [8, 10.5] },
  /** Low banks of haze between the field and the base, behind it, and off the flanks. */
  haze: { far: 0.42, wall: 0.16, flank: 0.3, back: 0.32 },
  wind: { x: 0.9, z: 0.35 },
  /** Dust kicked up by marching and fighting soldiers, per second, and how near the eye. */
  kick: { rate: { low: 7, medium: 16, high: 26 } as Readonly<Record<Tier, number>>, near: 55, pace: 1.1, life: [2.4, 3.4], size: [0.9, 1.45], ring: 168 },
  /** Far impacts: one in this many seconds on average. Each lets go `parts` cards. */
  impacts: { every: { low: 14, medium: 7, high: 5 } as Readonly<Record<Tier, number>>, parts: 12, live: 5 },
  /** With Reduce motion: the clock this much slower, impacts this much rarer, and no flashes. */
  calm: { clock: 0.45, rarer: 2.5 },
} as const

/** The share of each kind a tier draws (cards whose seed is under it); `out` is written, nothing is made. */
export function keepFor(tier: Tier, calm: boolean, inside: boolean, out: Float32Array): Float32Array {
  const lo = tier === 'low', hi = tier === 'high'
  out[KIND.smoke] = lo ? 0.55 : hi ? 1 : 0.85
  out[KIND.fire] = 1
  out[KIND.ember] = lo ? 0.35 : hi ? 1 : 0.75
  out[KIND.haze] = 1
  // (inside the walls the files of the field are out of sight)
  out[KIND.dust] = inside ? 0 : lo ? 0.45 : hi ? 1 : 0.8
  out[KIND.ash] = lo ? 0 : hi ? 1 : 0.62
  out[KIND.bird] = lo ? 0.5 : 1
  out[KIND.kick] = 1
  out[KIND.flash] = calm ? 0 : 1
  out[KIND.burst] = lo ? 0.6 : 1
  if (calm) {
    out[KIND.smoke] *= 0.8
    out[KIND.ember] *= 0.4
    out[KIND.dust] *= 0.6
    out[KIND.ash] *= 0.4
    out[KIND.bird] *= 0.5
  }
  return out
}

/** Soldiers' dust let go a second. */
export function kickRate(tier: Tier, calm: boolean): number {
  return ATMOS.kick.rate[tier] * (calm ? 0.5 : 1)
}

/** The dust of a faction's field (display colours 0-1): sandy, a little of the land's own. */
export const DUST: Readonly<Record<FactionId, readonly [number, number, number]>> = {
  stone: [0.6, 0.55, 0.43],
  tide: [0.58, 0.56, 0.48],
  flame: [0.64, 0.52, 0.4],
  gale: [0.66, 0.62, 0.5],
}

const span = (r: () => number, v: readonly number[]): number => v[0] + (v[1] - v[0]) * r()

/** Is this place where the fight is (the field between the camp and the wall, and the base)? */
export function inFight(p: Plot, x: number, z: number, margin = 0): boolean {
  const field = x > p.minX - margin && x < p.maxX + margin && z > p.campMinZ - margin && z < p.faceZ + margin
  const base = x > -42 - margin && x < 42 + margin && z >= p.faceZ - margin && z < 46 + margin
  return field || base
}

function card(kind: number, x: number, y: number, z: number, seed: number, size: number, life: number, phase: number, b0 = 0, b1 = 0, b2 = 0, b3 = 0): Card {
  return { kind, x, y, z, seed, size, life, phase, b0, b1, b2, b3 }
}

/** A column of smoke over a fire: `puffs` cards, evenly through its loop; the fire's glow and its embers under it. */
function column(out: Card[], r: () => number, x: number, y: number, z: number, n: number, embers: number, height: number, size: number, life: number, dark: number, glow: number, glowWide: number): void {
  const off = r()
  for (let i = 0; i < n; i++) out.push(card(KIND.smoke, x, y, z, r(), size * (0.85 + 0.3 * r()), life * (0.9 + 0.2 * r()), (off + i / n) % 1, height, 0.75 + 0.5 * r(), dark, 0.62 + 0.25 * r()))
  out.push(card(KIND.fire, x, y, z, r() * 0.999, size, 1, r(), glow, glowWide, size * 1.5, 0))
  for (let i = 0; i < embers; i++) out.push(card(KIND.ember, x, y, z, r(), 0.5 + 0.45 * r(), 2.6 + 2.2 * r(), r(), size * 0.8, height * 0.28, 0, 0.9))
}

/** Every card of the static set, far ones first as seen from the camp toward the base. */
export function plan(p: Plot): Card[] {
  const r = makeRng((p.seed ^ 0x5bfa7c) >>> 0)
  const out: Card[] = []
  const midZ = (p.faceZ + p.campMaxZ) / 2
  const A = ATMOS

  // fires beyond the hills, mostly ahead (round the base) and to the sides, two behind the camp
  const H = A.horizon
  for (let i = 0; i < H.columns; i++) {
    const behind = i >= H.columns - 2
    const turn = behind ? Math.PI + (i === H.columns - 1 ? 0.45 : -0.6) + (r() - 0.5) * 0.3 : -1.95 + (3.9 * i) / (H.columns - 3) + (r() - 0.5) * 0.28
    const d = span(r, [H.near, H.far])
    const x = Math.sin(turn) * d, z = midZ + Math.cos(turn) * d
    const y = Math.min(p.ground(x, z), 14) - 6
    column(out, r, x, y, z, H.puffs, 0, span(r, H.height), span(r, H.size), span(r, H.life), 0.22 + 0.1 * r(), 1.1, 2.6 + 1.6 * r())
  }

  // the base's buildings
  const B = A.base
  for (let i = 0; i < Math.min(B.columns, p.burning.length); i++) {
    const s = p.burning[i]
    column(out, r, s.x, p.ground(s.x, s.z), s.z, B.puffs, B.embers, span(r, B.height), span(r, B.size), span(r, B.life), 0.13, 1.4, 1.5)
  }

  // wrecks off the flanks
  const F = A.flank
  for (let i = 0; i < F.columns; i++) {
    const side = i % 2 ? 1 : -1
    const x = side > 0 ? p.maxX + span(r, F.out) : p.minX - span(r, F.out)
    const z = p.campMaxZ + (p.faceZ - p.campMaxZ) * (0.18 + 0.64 * ((i >> 1) + r() * 0.6) / Math.max(1, (F.columns >> 1) - 0.4))
    column(out, r, x, p.ground(x, z), z, F.puffs, F.embers, span(r, F.height), span(r, F.size), span(r, F.life), 0.17, 1.2, 1.4)
  }

  // haze: behind the base (two banks), a thin one before the wall, off each flank and behind the camp
  const z0 = p.faceZ
  const banks: readonly (readonly [number, number, number, number, number])[] = [
    // x, z, width, height, density
    [0, z0 + 175, 330, 46, A.haze.back],
    [0, z0 + 118, 270, 34, A.haze.far],
    [0, z0 + 64, 200, 20, A.haze.far * 0.75],
    [0, z0 - 5, 150, 9, A.haze.wall],
    [p.minX - 52, midZ, 190, 24, A.haze.flank],
    [p.maxX + 52, midZ, 190, 24, A.haze.flank],
    [0, p.campMinZ - 70, 300, 30, A.haze.back],
  ]
  for (const b of banks) out.push(card(KIND.haze, b[0], p.ground(b[0], b[1]) - 1.5, b[1], r(), b[2], 1, r(), b[3], b[4], 0, 0))

  // dust over the fighting files
  const D = A.dust
  let n = 0
  for (let i = 0; i < p.fronts.length && n < D.most; i += D.every) {
    const f = p.fronts[i]
    const x = f.x + (r() - 0.5) * 1.6, z = f.z + (r() - 0.5) * 1.6
    out.push(card(KIND.dust, x, p.ground(x, z), z, r(), span(r, D.size), span(r, D.life), r(), span(r, D.rise), 0.6 + 0.6 * r(), 0, D.strength * (0.75 + 0.5 * r())))
    n++
  }

  // birds circling high over the field, away from the wall's shots
  const W = A.birds
  for (let k = 0; k < W.flocks; k++) {
    const cx = (k ? 1 : -1) * (22 + 18 * r()), cz = midZ + (r() - 0.5) * 30
    const radius = span(r, W.radius), height = span(r, W.height), speed = span(r, W.speed) * (k ? -1 : 1), at = r()
    for (let i = 0; i < W.each; i++) out.push(card(KIND.bird, cx, p.ground(cx, cz) + height, cz, r(), 0.95 + 0.25 * r(), speed, at + (r() - 0.5) * 0.05, radius + (r() - 0.5) * 7, (r() - 0.5) * 5, (r() - 0.5) * 3, r()))
  }

  // far first, from where the attack is seen most: behind the camp's front, toward the base
  const ex = 0, ez = p.campMaxZ - 10
  const far = (c: Card) => (c.x - ex) * (c.x - ex) + (c.z - ez) * (c.z - ez)
  out.sort((a, b) => far(b) - far(a))

  // ash about the eye, last: it is always nearest
  const box = A.ash.box
  for (let i = 0; i < A.ash.count; i++) out.push(card(KIND.ash, 0, 0, 0, r(), 0.05 + 0.06 * r(), 0, r(), r() * box[0], r() * box[1], r() * box[2], r()))
  return out
}

/**
 * Far impacts: a stray shot or a falling stone well off the fight, every few seconds, seeded. `step` says how many land
 * in this tick and writes each one's x, z and size into `out` (3 numbers each, at most `ATMOS.impacts.live`).
 */
export class Barrage {
  private readonly r: () => number
  private wait: number
  constructor(seed: number) {
    this.r = makeRng((seed ^ 0x2c1b3d) >>> 0)
    this.wait = 2.5 + 3 * this.r()
  }

  step(dt: number, tier: Tier, calm: boolean, p: Plot, out: Float32Array): number {
    this.wait -= dt
    let n = 0
    while (this.wait <= 0 && n < ATMOS.impacts.live) {
      const mean = ATMOS.impacts.every[tier] * (calm ? ATMOS.calm.rarer : 1)
      this.wait += mean * (0.45 + 1.1 * this.r())
      this.place(p, out, n * 3)
      n++
    }
    return n
  }

  /** Off the flanks, or well behind the base: never where the player fights. */
  private place(p: Plot, out: Float32Array, at: number): void {
    const r = this.r
    let x = 0, z = 0
    for (let k = 0; k < 8; k++) {
      if (r() < 0.62) {
        const side = r() < 0.5 ? -1 : 1
        x = side > 0 ? p.maxX + 30 + 85 * r() : p.minX - 30 - 85 * r()
        z = p.campMinZ - 10 + (p.faceZ + 70 - p.campMinZ) * r()
      } else {
        x = (r() - 0.5) * 300
        z = p.faceZ + 125 + 110 * r()
      }
      if (!inFight(p, x, z, 24)) break
    }
    out[at] = x
    out[at + 1] = z
    out[at + 2] = 0.9 + 0.7 * r()
  }
}
