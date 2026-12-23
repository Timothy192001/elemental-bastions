// The Drowned Field: Trial mode's arena (Tim 16 Dec: "take the new map design and make something really cool
// arena in the trial"). Pure layout, after Fogline's terrain pass: a misty mud field with flooded shell craters,
// wet hollows, withered grass, shattered trees, broken fences and ruined farmhouses (Fogline's fl_field.glb kit,
// CC0), turned into a samurai duelling ground: a sacred rope ring on posts round the fight, a torii at each end,
// nobori banners, braziers and stone lanterns. The fight itself is the Duel's (duel.ts): the soft ring of
// DUEL.ring m round the centre, the two starting either side of DUEL.start. Drawn by trial-visuals.ts; the craters
// and hollows are cut into the ground by terrain.ts (`trialGround`).
import type { GroundShape } from './fortress.ts'

export const TRIAL = {
  seed: 1604,
  /** the duelling ring: rope on posts just outside the Duel's soft ring (22 m) */
  rope: { r: 23.5, posts: 20, sag: 0.35, height: 1.15 },
  /** where the fighters start (duel.ts DUEL.start, either side by DUEL.apart / 2): no crater under them */
  marks: [
    { x: -4.5, z: 11 },
    { x: 4.5, z: 11 },
  ],
  markClear: 4.5,
  /** flooded shell craters: a few shallow ones inside the ring (wade through them), more outside */
  craters: {
    inner: 3,
    innerR: [2.2, 3.2] as const,
    innerDepth: 0.55,
    outer: 14,
    outerR: [3, 6.5] as const,
    outerDepth: 1.4,
    /** water stands this share of the way up from the floor */
    water: 0.45,
    gap: 2,
  },
  /** wet mud hollows (dark, glossy patches; a little dip) */
  hollows: { n: 18, r: [2.5, 6] as const, depth: 0.18 },
  /** how far out the field's dressing goes (the arena's ground; the rim rises past it) */
  out: 62,
  /** shattered trees, broken fence runs and ruined farmhouses (the kit's props), all outside the rope */
  snags: 26,
  fences: 14,
  ruins: [
    { x: -38, z: 26, yaw: 0.5, kind: 'ruin_a' },
    { x: 41, z: 19, yaw: -0.9, kind: 'ruin_b' },
    { x: -30, z: -36, yaw: 2.4, kind: 'ruin_b' },
    { x: 34, z: -31, yaw: -2.2, kind: 'ruin_a' },
    { x: 4, z: 48, yaw: 3.0, kind: 'ruin_a' },
  ] as const,
  /** samurai touches: a torii at each end of the ring's long axis, banners round the rope, braziers, lanterns */
  torii: [
    { x: 0, z: 30, yaw: 0 },
    { x: 0, z: -30, yaw: Math.PI },
  ],
  banners: 8,
  bannerR: 26,
  braziers: [
    { x: -6, z: 28 },
    { x: 6, z: 28 },
    { x: -6, z: -28 },
    { x: 6, z: -28 },
  ],
  lanterns: 6,
  lanternR: 29,
} as const

export type TrialProp = 'snag_a' | 'snag_b' | 'snag_c' | 'fence' | 'ruin_a' | 'ruin_b'

export interface Crater {
  x: number
  z: number
  r: number
  depth: number
  /** the water's height above the crater floor (m) */
  water: number
}

export interface TrialLayout {
  craters: Crater[]
  hollows: { x: number; z: number; r: number }[]
  props: { kind: TrialProp; x: number; z: number; yaw: number; s: number; tipX: number; tipZ: number }[]
}

export function mulberry(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const near = (list: { x: number; z: number; r: number }[], x: number, z: number, r: number, gap: number) =>
  list.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + gap)

/** Is (x, z) clear of the samurai touches (torii, braziers) and the ruined houses, with `pad` m to spare? */
export function nearTouches(x: number, z: number, pad: number): boolean {
  for (const t of TRIAL.torii) if (Math.hypot(t.x - x, t.z - z) < 4 + pad) return true
  for (const b of TRIAL.braziers) if (Math.hypot(b.x - x, b.z - z) < 1.5 + pad) return true
  for (const h of TRIAL.ruins) if (Math.hypot(h.x - x, h.z - z) < 7 + pad) return true
  return false
}

/** The field's layout, the same every time for the same seed. */
export function trialLayout(seed: number = TRIAL.seed): TrialLayout {
  const rnd = mulberry(seed)
  const c = TRIAL.craters
  const craters: Crater[] = []
  const range = (a: readonly [number, number]) => a[0] + rnd() * (a[1] - a[0])
  // inside the ring: shallow ones off the starting marks and off the middle line between them
  for (let i = 0; i < 400 && craters.length < c.inner; i++) {
    const r = range(c.innerR)
    const a = rnd() * Math.PI * 2
    const d = 7 + rnd() * (TRIAL.rope.r - 4 - r - 7)
    const x = Math.sin(a) * d
    const z = Math.cos(a) * d
    if (TRIAL.marks.some((m) => Math.hypot(m.x - x, m.z - z) < TRIAL.markClear + r)) continue
    if (Math.abs(z - 11) < r + 2 && Math.abs(x) < 8) continue
    if (near(craters, x, z, r, c.gap)) continue
    craters.push({ x, z, r, depth: c.innerDepth, water: c.innerDepth * c.water })
  }
  const inner = craters.length
  for (let i = 0; i < 2000 && craters.length < inner + c.outer; i++) {
    const r = range(c.outerR)
    const a = rnd() * Math.PI * 2
    const d = TRIAL.rope.r + 3 + r + rnd() * (TRIAL.out - TRIAL.rope.r - 3 - 2 * r)
    const x = Math.sin(a) * d
    const z = Math.cos(a) * d
    if (nearTouches(x, z, r + 1)) continue
    if (near(craters, x, z, r, c.gap)) continue
    const depth = c.outerDepth * (0.6 + 0.4 * (r / c.outerR[1]))
    craters.push({ x, z, r, depth, water: depth * c.water })
  }
  const hollows: { x: number; z: number; r: number }[] = []
  for (let i = 0; i < 1500 && hollows.length < TRIAL.hollows.n; i++) {
    const r = range(TRIAL.hollows.r)
    const a = rnd() * Math.PI * 2
    const d = rnd() * (TRIAL.out - r)
    const x = Math.sin(a) * d
    const z = Math.cos(a) * d
    if (TRIAL.marks.some((m) => Math.hypot(m.x - x, m.z - z) < TRIAL.markClear)) continue
    if (near(craters, x, z, r, 0.5) || near(hollows, x, z, r, 1)) continue
    hollows.push({ x, z, r })
  }
  const props: TrialLayout['props'] = []
  for (const h of TRIAL.ruins) props.push({ kind: h.kind, x: h.x, z: h.z, yaw: h.yaw, s: 1, tipX: 0, tipZ: 0 })
  const taken = [...craters.map((k) => ({ x: k.x, z: k.z, r: k.r }))]
  const place = (n: number, kinds: TrialProp[], minD: number, maxD: number, rr: number) => {
    for (let i = 0, k = 0; i < n * 60 && k < n; i++) {
      const a = rnd() * Math.PI * 2
      const d = minD + rnd() * (maxD - minD)
      const x = Math.sin(a) * d
      const z = Math.cos(a) * d
      if (nearTouches(x, z, rr) || near(taken, x, z, rr, 1)) continue
      const kind = kinds[k % kinds.length]
      const snag = kind.startsWith('snag')
      props.push({ kind, x, z, yaw: snag ? rnd() * Math.PI * 2 : a + Math.PI / 2 + (rnd() - 0.5) * 0.5, s: snag ? 0.8 + rnd() * 0.5 : 1, tipX: (rnd() - 0.5) * (snag ? 0.12 : 0.1), tipZ: (rnd() - 0.5) * (snag ? 0.12 : 0.1) })
      taken.push({ x, z, r: rr })
      k++
    }
  }
  // fences run round the field, broken, a few metres outside the banners; trees stand anywhere outside the rope
  place(TRIAL.fences, ['fence'], TRIAL.bannerR + 6, TRIAL.out - 4, 2.5)
  place(TRIAL.snags, ['snag_a', 'snag_b', 'snag_c'], TRIAL.rope.r + 4, TRIAL.out, 1.5)
  return { craters, hollows, props }
}

/** The craters and hollows as ground cuts (terrain.ts ground shapes): round, so each is a tiny segment. */
export function trialGround(l: TrialLayout): GroundShape[] {
  const out: GroundShape[] = []
  for (const k of l.craters) out.push({ t: 'cut', ax: k.x, az: k.z, bx: k.x + 0.01, bz: k.z, half: k.r, side: k.r * 0.75, depth: k.depth })
  for (const h of l.hollows) out.push({ t: 'cut', ax: h.x, az: h.z, bx: h.x + 0.01, bz: h.z, half: h.r, side: h.r * 0.9, depth: TRIAL.hollows.depth })
  return out
}

export interface MeadowRock { x: number; z: number; r: number; yaw: number; tip: number; tall: number }

/** Trial 2's meadow: an outcrop of three rocks where each ruined farmhouse stood (all well outside the fight). */
export function meadowRocks(seed: number = TRIAL.seed): MeadowRock[] {
  const rnd = mulberry(seed)
  const out: MeadowRock[] = []
  for (const site of TRIAL.ruins) {
    const big = 1.7 + rnd() * 1.2
    for (const share of [1, 0.58, 0.32]) {
      const yaw = site.yaw + rnd() * Math.PI * 2
      const off = share === 1 ? 0 : big * (1 + rnd() * 0.5)
      out.push({ x: site.x + Math.sin(yaw) * off, z: site.z + Math.cos(yaw) * off, r: big * share, yaw, tip: rnd() * 0.4 - 0.2, tall: 0.65 + rnd() * 0.45 })
    }
  }
  return out
}

/** Points round the rope ring: the posts, evenly spaced. */
export function ropePosts(): { x: number; z: number }[] {
  const n = TRIAL.rope.posts
  return Array.from({ length: n }, (_, i) => ({ x: Math.sin((i / n) * Math.PI * 2) * TRIAL.rope.r, z: Math.cos((i / n) * Math.PI * 2) * TRIAL.rope.r }))
}

/** The rope's height over the ground between two posts (`u` 0..1 along the span): it sags in the middle. */
export function ropeDrop(u: number): number {
  return TRIAL.rope.height - TRIAL.rope.sag * 4 * u * (1 - u)
}
