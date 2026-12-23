// Water effect rules (MASTER_PLAN 6.2): the numbers and timing behind the Water combo's blade, the
// four water bends, wet ground, soaked and frosted fighters, and ice shards. Pure: no DOM, no
// three.js, no randomness (pass random numbers in). water-visuals.ts draws it; game.ts says when.
//
// Look: clear blue-green water with a bright edge where it faces away from you, white foam where it
// moves fastest, fine spray and mist, drops that fall and splash, ground that darkens where water
// lands (gone over 10 s), fighters that drip after a hit. Ice: see-through with white frost edges,
// shattering into shards that tumble and glint.

export type WaterTier = 'low' | 'medium' | 'high'

// What the blade does on each Water combo cut.
//   ribbon: cut 1, a thin ribbon of water follows the blade
//   curl:   cut 2, the backhand, the ribbon curls up and over as it falls behind
//   fling:  cut 3, the high crescent flings drops off the blade
//   wave:   cut 4, the low sweep sends a wave out along the ground
export type WaterBlade = 'ribbon' | 'curl' | 'fling' | 'wave'

export const WATER = {
  blade: ['ribbon', 'curl', 'fling', 'curl', 'wave'] as readonly WaterBlade[],
  // The blade effect shows from this long before a cut's hit to this long after (s).
  bladeLead: 0.12,
  bladeTail: 0.12,
  // The blade ribbon: how long each piece of it lasts, how many pieces are kept, how much of the
  // blade it covers (from the tip), how far the curl rises (m) and the spray it sheds per metre.
  ribbon: { life: 0.3, samples: 22, cover: 0.32, curl: 0.55, sprayPerMetre: 5 },
  // Cut 3: drops flung off the blade per metre the tip travels (at most 30 a frame).
  fling: { dropsPerMetre: 16 },
  // The finisher's low wave: an arc of 130 degrees in front, spreading from r0 to r1 in `time`,
  // `height` tall, laying wet ground every `wetStep` m it travels.
  sweep: { arc: (130 * Math.PI) / 180, r0: 0.8, r1: 5.5, time: 0.75, height: 0.75, wetStep: 1.1 },
  // Tidal wave (back bend): a whole ring, tallest in front of you, rolling out to the move's area.
  tidal: { r0: 1, time: 0.9, front: 1.6, back: 0.7, wetStep: 1.2 },
  // Water blast: water drawn up into the hands before the throw (drops, from this far away), and the
  // splash where it lands.
  blast: { gather: 18, gatherFrom: 2.6, splashSpray: 34, splashDrops: 30, splashMist: 10 },
  // Shots in flight, per second: spray and drops off a blast, mist and spray off the jet, frost off
  // the ice spear. The jet lays a wet streak every `jetWet` m.
  trail: { spray: 36, drops: 22, mist: 14, frost: 26, jetWet: 1.1 },
  // Ice spear: shards it breaks into, and how long they tumble.
  ice: { shards: 16, shardLife: 1.5, glint: 10 },
  // Wet ground: full for `full` s, gone at `life` s; at most `max` marks.
  wet: { full: 6, life: 10, max: 40 },
  // A soaked fighter: seconds wet, drips a second at the start, how much darker the cloth gets, how
  // much glossier, and the short slow any water hit gives (s).
  soak: { time: 5, drips: 7, darken: 0.32, gloss: 0.35, slow: 0.35 },
  // Frost on the armour after an ice hit: seconds, and how pale it glows.
  frost: { time: 2.6, glow: 0.55 },
  // Never more than this many particles from one effect (MASTER_PLAN budgets).
  maxPerEffect: 400,
  // Share of every particle count per quality tier (Low: half).
  tierShare: { low: 0.5, medium: 1, high: 1.25 } as Record<WaterTier, number>,
  // Ice shards drawn per tier (meshes, not points).
  shards: { low: 8, medium: 16, high: 24 } as Record<WaterTier, number>,
  // Particles further from the camera than this are not drawn.
  far: 60,
} as const

/** What the blade does on combo cut `step` (0..4). */
export function bladeFx(step: number): WaterBlade {
  return WATER.blade[Math.max(0, Math.min(WATER.blade.length - 1, step))]
}

/** Whether the blade effect shows `t` s into a cut that hits at `hitAt`. */
export function bladeShowing(t: number, hitAt: number): boolean {
  return t >= hitAt - WATER.bladeLead && t <= hitAt + WATER.bladeTail
}

/** How many of a burst to draw on this tier (at least 1 of a non-zero count, at most maxPerEffect). */
export function share(n: number, tier: WaterTier): number {
  if (n <= 0) return 0
  return Math.max(1, Math.min(WATER.maxPerEffect, Math.round(n * WATER.tierShare[tier])))
}

/** A ribbon piece's opacity at `age` s: full, then thinning out to nothing at `life`. */
export function ribbonAlpha(age: number, life: number = WATER.ribbon.life): number {
  if (age < 0 || age >= life) return 0
  const u = age / life
  return (1 - u) * (1 - u * 0.5)
}

/** Ribbon piece width as a share of the blade it covers: thins toward the tail. */
export function ribbonWidth(age: number, life: number = WATER.ribbon.life): number {
  if (age < 0 || age >= life) return 0
  return 1 - 0.65 * (age / life)
}

/**
 * The backhand ribbon's curl at `age`: how far it has risen (m) and how far its outer edge has folded
 * back toward the inner edge (0..1). The plain ribbon (`curl` false) does neither.
 */
export function ribbonCurl(age: number, curl: boolean, life: number = WATER.ribbon.life): { rise: number; fold: number } {
  if (!curl || age <= 0) return { rise: 0, fold: 0 }
  const u = Math.min(1, age / life)
  return { rise: WATER.ribbon.curl * u * u, fold: 0.55 * Math.sin(u * Math.PI * 0.5) }
}

/** A wave's radius at `t` s: fast out of the feet, slowing as it spreads (ease-out). */
export function waveRadius(t: number, r0: number, r1: number, time: number): number {
  const u = Math.max(0, Math.min(1, t / time))
  return r0 + (r1 - r0) * (1 - (1 - u) * (1 - u))
}

/** A wave's height share at `t` s: rises in the first fifth, holds, then collapses at the end. */
export function waveHeight(t: number, time: number): number {
  if (t < 0 || t >= time) return 0
  const u = t / time
  if (u < 0.2) return u / 0.2
  if (u < 0.7) return 1
  return 1 - (u - 0.7) / 0.3
}

/** How much the wave's crest has curled over (0 standing up .. 1 breaking), late in its run. */
export function waveCurl(t: number, time: number): number {
  const u = Math.max(0, Math.min(1, t / time))
  return u < 0.35 ? 0 : Math.min(1, (u - 0.35) / 0.5)
}

/** Smallest angle between two headings (radians, 0..pi). */
export function angleOff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2)
  if (d < 0) d += Math.PI * 2
  return d > Math.PI ? Math.PI * 2 - d : d
}

/** Whether a heading is inside an arc of `arc` radians centred on `facing`. */
export function inArc(heading: number, facing: number, arc: number): boolean {
  return angleOff(heading, facing) <= arc / 2
}

/**
 * Height share of the tidal wave at a heading: `front` in front of the caster, easing to `back`
 * behind (as shares of the front height, so the front is 1).
 */
export function tidalHeight(heading: number, facing: number): number {
  const u = angleOff(heading, facing) / Math.PI
  const s = (1 + Math.cos(u * Math.PI)) / 2
  const back = WATER.tidal.back / WATER.tidal.front
  return back + (1 - back) * s
}

/** Taper toward the ends of an open arc (the sweep wave): 1 in the middle, 0 at the tips. */
export function arcTaper(off: number, arc: number): number {
  const u = Math.min(1, Math.abs(off) / (arc / 2))
  return u < 0.7 ? 1 : Math.max(0, 1 - (u - 0.7) / 0.3)
}

/**
 * Water colour at a point moving at `speed` m/s: clear blue-green when slow, white foam when fast.
 * `out` gets [r, g, b] 0..1. Returns the foam share.
 */
export function waterColor(speed: number, out: [number, number, number]): number {
  const foam = Math.max(0, Math.min(1, (speed - 4) / 8))
  const r = 0.18 + (0.94 - 0.18) * foam
  const g = 0.62 + (0.98 - 0.62) * foam
  const b = 0.7 + (1 - 0.7) * foam
  out[0] = r
  out[1] = g
  out[2] = b
  return foam
}

/** Wet ground's darkness at `age` s: full until `full`, then fading to nothing at `life`. */
export function wetAlpha(age: number): number {
  const { full, life } = WATER.wet
  if (age < 0 || age >= life) return 0
  if (age <= full) return 1
  const u = (age - full) / (life - full)
  return 1 - u * u * (3 - 2 * u)
}

/** How soaked a fighter is with `left` s of soaking to go (1 just hit, 0 dry). */
export function soakLevel(left: number): number {
  if (left <= 0) return 0
  const u = Math.min(1, left / WATER.soak.time)
  return Math.sqrt(u)
}

/** Drips a second from a fighter this soaked: many at first, a few as they dry. */
export function dripRate(soak: number): number {
  return soak <= 0 ? 0 : WATER.soak.drips * soak * soak
}

/** Frost glow with `left` s of frost to go: full, then melting away in the last 40%. */
export function frostLevel(left: number): number {
  if (left <= 0) return 0
  const u = Math.min(1, left / WATER.frost.time)
  return u > 0.4 ? 1 : u / 0.4
}

/** Points to lay wet marks along a path of `length` m, one every `step` m (at least one). */
export function marksAlong(length: number, step: number): number {
  if (length <= 0) return 0
  return Math.max(1, Math.floor(length / step))
}

/** Where a gathering drop starts: on a ring `from` m out round the hands, low (ground) or high (air). */
export function gatherStart(i: number, n: number, from: number, jitter: number): { dx: number; dz: number; up: number } {
  const a = (i / Math.max(1, n)) * Math.PI * 2 + jitter * 0.6
  const d = from * (0.7 + 0.3 * jitter)
  return { dx: Math.cos(a) * d, dz: Math.sin(a) * d, up: i % 3 === 0 ? 0.8 + jitter : -1.2 }
}

/** An ice shard's size at `t` s: full, then shrinking away over the last third of its life. */
export function shardScale(t: number, life: number = WATER.ice.shardLife): number {
  if (t < 0 || t >= life) return 0
  const u = t / life
  return u < 0.66 ? 1 : 1 - (u - 0.66) / 0.34
}
