// What stands in the land between the city's outer wall and the mountains on the horizon, as plain numbers. No Three, no
// page. Metres, in the city's own coordinates; angles are the game's: 0 looks along +z (out of the War Gate), a quarter
// turn along +x, a half turn is behind the Citadel.
import { FACTION_IDS, makeRng, type FactionId } from '../../bases/core/index.ts'

export type Detail = 'low' | 'medium' | 'high'

/** The middle of all that is laid out here, and the outer city wall nothing may come near (`open-starter-courtyard`). */
export const SITE = { z: 14, wall: { x: 92, back: -83, front: 111 }, clear: 10, far: 420 } as const

export interface Look {
  /** the shape of its towers */
  tower: 'spire' | 'crystal' | 'square' | 'eaves'
  stone: number
  /** bands, parapets, the arches' rings */
  band: number
  roof: number
  /** what runs in the aqueduct's channel, and how much it shines by itself, 0..1 */
  channel: number
  channelGlow: number
  window: number
  cloth: number
  sign: number
  /** clouds at the best quality, how high they may lie, how thick, radians a second */
  clouds: { count: number; low: readonly [number, number]; thick: readonly [number, number]; drift: number }
  /** multiplies the sky's own cloud colour */
  stain: readonly [number, number, number]
  /** the haze over the land: how high it reaches, how thick at the ground */
  haze: { high: number; thick: number }
}

export const LOOKS: Readonly<Record<FactionId, Look>> = {
  flame: {
    tower: 'spire', stone: 0x6b5150, band: 0x3a2c30, roof: 0x7a2424, channel: 0xff6a1c, channelGlow: 1, window: 0xffa04a, cloth: 0xc4262a, sign: 0xffb060,
    clouds: { count: 11, low: [38, 105], thick: [0.6, 0.85], drift: 0.0021 }, stain: [0.72, 0.6, 0.6], haze: { high: 62, thick: 0.46 },
  },
  tide: {
    tower: 'crystal', stone: 0xb4c8d4, band: 0x6f8ea4, roof: 0x3f74a4, channel: 0x9fe4ff, channelGlow: 0.25, window: 0xffdfa8, cloth: 0x1d78c4, sign: 0xe6f6ff,
    clouds: { count: 14, low: [30, 100], thick: [0.6, 0.9], drift: 0.0026 }, stain: [1, 1, 1], haze: { high: 54, thick: 0.44 },
  },
  stone: {
    tower: 'square', stone: 0xa3835f, band: 0x6c5742, roof: 0x4f6b45, channel: 0x86b9b0, channelGlow: 0, window: 0xffc070, cloth: 0x3d9a34, sign: 0xf0e2b0,
    clouds: { count: 10, low: [42, 115], thick: [0.55, 0.8], drift: 0.0016 }, stain: [1, 0.92, 0.82], haze: { high: 50, thick: 0.42 },
  },
  gale: {
    tower: 'eaves', stone: 0xc6bfae, band: 0x7d8a8c, roof: 0x2f6d78, channel: 0xc4ecf2, channelGlow: 0.1, window: 0xffd9a0, cloth: 0x2a9c98, sign: 0xf6fbfb,
    clouds: { count: 16, low: [28, 110], thick: [0.75, 1], drift: 0.0046 }, stain: [1.04, 1.03, 1], haze: { high: 58, thick: 0.4 },
  },
}

export interface Tower {
  x: number
  z: number
  /** half its width at the foot, and its height to the eaves */
  r: number
  h: number
  roll: number
}

/** A straight run of arches between two towers, `h` the height of its channel. */
export interface Aqueduct { x0: number; z0: number; x1: number; z1: number; h: number; spans: number }
/** A low wall that ties a far citadel's towers together. */
export interface Curtain { x0: number; z0: number; x1: number; z1: number; h: number }

export interface Banner {
  /** the middle of its fixed edge, and which way it looks (`drape`) or streams (`pennant`) */
  x: number
  y: number
  z: number
  yaw: number
  kind: 'drape' | 'pennant'
  wide: number
  long: number
  phase: number
}

export interface Cloud { angle: number; out: number; low: number; half: number; high: number; thick: number; drift: number; phase: number }

export interface Plan { towers: Tower[]; aqueducts: Aqueduct[]; curtains: Curtain[]; banners: Banner[] }

/** Metres from the middle of one pier to the next, about. */
const SPAN = 17

/** [angle, metres out] of both ends, and how high the water runs. The first crosses behind the Citadel, the last runs
 *  away toward the mountains. */
const RUNS: readonly { from: readonly [number, number]; to: readonly [number, number]; h: number }[] = [
  { from: [2.28, 212], to: [3.78, 186], h: 39 },
  { from: [4.72, 176], to: [5.72, 236], h: 41 },
  { from: [0.62, 238], to: [1.62, 178], h: 40 },
  { from: [4.02, 176], to: [4.34, 396], h: 38 },
]
/** Citadels of their own, far out. */
const CITADELS: readonly { angle: number; out: number; towers: number }[] = [
  { angle: 0.22, out: 318, towers: 4 }, { angle: 1.98, out: 300, towers: 5 }, { angle: 3.62, out: 344, towers: 5 }, { angle: 5.12, out: 330, towers: 4 },
]
/** Watchtowers by themselves. */
const LONE: readonly (readonly [number, number])[] = [[0.36, 196], [1.86, 188], [2.62, 286], [3.98, 262], [4.5, 236], [6.02, 214]]

const mix = (a: number, b: number, k: number): number => a + (b - a) * k

/** Whether a spot stands clear of the city by `SITE.clear` and more. */
export function outside(x: number, z: number, more = 0): boolean {
  const { wall, clear } = SITE
  const by = clear + more
  return Math.abs(x) > wall.x + by || z < wall.back - by || z > wall.front + by
}

/** The same land for a faction every time. Two of the four have it the other way round. */
export function planHorizon(faction: FactionId, detail: Detail): Plan {
  const own = FACTION_IDS.indexOf(faction)
  const rnd = makeRng(6211 + own * 397)
  const side = own % 2 ? -1 : 1
  const at = (angle: number, out: number): { x: number; z: number } => ({ x: Math.sin(angle) * out * side, z: SITE.z + Math.cos(angle) * out })
  const plan: Plan = { towers: [], aqueducts: [], curtains: [], banners: [] }
  const { towers, aqueducts, curtains, banners } = plan
  const raise = (p: { x: number; z: number }, r: number, h: number, flags: boolean): void => {
    const t = { ...p, r, h, roll: rnd() }
    towers.push(t)
    if (!flags) return
    // it looks toward the city
    const yaw = Math.atan2(-p.x, SITE.z - p.z)
    const phase = rnd() * 6.28
    banners.push({ x: p.x + Math.sin(yaw) * (r + 1), y: h * 0.86, z: p.z + Math.cos(yaw) * (r + 1), yaw, kind: 'drape', wide: r * 1.15, long: h * 0.42, phase })
    banners.push({ ...p, y: roofTop(faction, t) + mast(r) - 0.8, yaw: 0.9 + rnd() * 0.3, kind: 'pennant', wide: r * 0.5, long: r * 1.7, phase })
  }

  // (their numbers are drawn whether or not they are shown, so a phone sees the same land with less in it)
  for (const { from, to, h } of RUNS) {
    const a = at(from[0] + (rnd() - 0.5) * 0.08, from[1])
    const b = at(to[0] + (rnd() - 0.5) * 0.08, to[1])
    const spans = Math.round(Math.sqrt((b.x - a.x) ** 2 + (b.z - a.z) ** 2) / SPAN)
    const high = h + (rnd() - 0.5) * 5
    aqueducts.push({ x0: a.x, z0: a.z, x1: b.x, z1: b.z, h: high, spans })
    raise(a, 6.8, high + 15, true)
    raise(b, 6.8, high + 11, true)
    // a gatehouse of the water over one of the piers
    const k = Math.round(spans * 0.55) / spans
    raise({ x: mix(a.x, b.x, k), z: mix(a.z, b.z, k) }, 5, high + 6, false)
  }
  for (const c of CITADELS) {
    const ring: Tower[] = []
    for (let i = 0; i < c.towers; i++) {
      const u = i / (c.towers - 1) - 0.5
      const tall = 1 - Math.abs(u) * 0.75
      const first = towers.length
      raise(at(c.angle + u * 0.27, c.out + (rnd() - 0.5) * 26), 7 + tall * 4, 38 + tall * 46 + rnd() * 10, Math.abs(u) < 0.2)
      ring.push(towers[first])
    }
    ring.slice(1).forEach((t, i) => curtains.push({ x0: ring[i].x, z0: ring[i].z, x1: t.x, z1: t.z, h: 30 + rnd() * 9 }))
  }
  LONE.forEach(([angle, out], i) => {
    const h = 42 + rnd() * 18
    const p = at(angle, out)
    if (detail !== 'low' || i % 2) raise(p, 6.5, h, i % 2 === 1)
  })
  return plan
}

/** How high a tower's roof ends. The builder keeps to it, for a mast stands there. */
export function roofTop(faction: FactionId, t: Pick<Tower, 'r' | 'h'>): number {
  const k = { spire: 2.7, crystal: 2.9, square: 1.5, eaves: 2.35 }[LOOKS[faction].tower]
  return t.h + t.r * k
}
export const mast = (r: number): number => r * 0.95

/** Clouds in the land's own air: some before the far towers, some behind them. */
export function layClouds(faction: FactionId, detail: Detail): Cloud[] {
  const { count, low, thick, drift } = LOOKS[faction].clouds
  const rnd = makeRng(9011 + FACTION_IDS.indexOf(faction) * 131)
  const all = Array.from({ length: count }, (_, i): Cloud => ({
    angle: ((i + rnd() * 0.8) / count) * Math.PI * 2,
    // far ones first: each is painted over the one before
    out: mix(SITE.far, 165, (i + rnd()) / count),
    low: mix(low[0], low[1], rnd() ** 1.4),
    half: 0.17 + rnd() * 0.2, high: 24 + rnd() * 30,
    thick: mix(thick[0], thick[1], rnd()),
    drift: drift * (0.6 + rnd() * 0.8), phase: rnd(),
  }))
  // (their places round the sky must not follow the order they are painted in)
  const angles = all.map((c) => c.angle)
  all.forEach((c, i) => { c.angle = angles[(i * 7) % count] })
  return detail === 'low' ? all.filter((_, i) => i % 2 === 0) : all
}
