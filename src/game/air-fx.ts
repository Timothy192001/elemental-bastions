// Air effect rules (MASTER_PLAN 6.4): the numbers and timing behind the Air combo's blade, the four air
// bends, the air ripples (screen distortion), grass flattened in moving waves, leaves and dust swept
// along, and the light, lifting hit reaction. Pure: no DOM, no three.js, no randomness. air-visuals.ts
// draws it; game.ts says when.
//
// Look: air is mostly invisible. It shows through what it moves: ripples in the picture, dust and leaves
// swept along, grass flattened in a wave, cloth and hair blown, and faint white streaks on the fastest
// moves only (the thrust, the rising cut and the wind blade).

export type AirTier = 'low' | 'medium' | 'high'

// What the blade does on each Air combo cut.
//   streak: cut 1, almost no wind-up, a faint wind streak along the blade
//   puff:   cut 2, an instant return with a puff of grass and dust
//   trail:  cut 3, a long dash forward leaving a wind trail
//   spiral: cut 4, the rising cut lifts you in a spiral of leaves
export type AirBlade = 'streak' | 'puff' | 'trail' | 'spiral'

export const AIR = {
  blade: ['streak', 'puff', 'trail', 'spiral'] as readonly AirBlade[],
  // White streaks: how long a streak lasts (s), how many points it keeps, how strong (opacity) on the
  // slow cut and on the fast ones. Only the fast moves are clearly visible.
  streak: { life: 0.22, samples: 14, faint: 0.16, fast: 0.42 },
  // Cut 2's puff: grass bits and dust kicked out in front.
  puff: { bits: 10, dust: 5, ahead: 1.3 },
  // Cut 4's spiral of leaves round the rising player: leaves, turns, radius (m), rise (m) and time (s).
  spiral: { leaves: 22, turns: 1.6, radius: 1.1, rise: 2.4, time: 0.8 },
  // Screen ripples (the post pass): at most `slots` at once; a ring grows from r0 to r1 m in `time` s.
  ripple: { slots: 4, blast: { r0: 0.4, r1: 2.6, time: 0.45 }, slam: { r0: 0.5, r1: 4.5, time: 0.55 }, gust: { r0: 0.4, r1: 3.2, time: 0.5 } },
  // Grass flattened in a ring that rolls outward (the slam, the escape gust, the blast's landing).
  wave: { slots: 2, speed: 9, band: 1.1, life: 1.2 },
  // Moving pressure along a path (the blast, the wind blade): a press every `step` m.
  path: { step: 1.6 },
  // Leaves and dust swept along by a shot, per metre flown (only near the ground: below `low` m).
  swept: { leavesPerMetre: 0.5, dustPerMetre: 0.6, bitsPerMetre: 1.4, low: 2.2 },
  // A hit: lifted a little off the ground on strong hits (knock at least `strong`), leaves and dust
  // thrown off, hair and cloth whipped by a gust (s).
  hit: { strong: 10, lift: 2.6, leaves: 5, dust: 4, gust: 0.6 },
  // Share of every particle count per quality tier (Low: half).
  tierShare: { low: 0.5, medium: 1, high: 1.25 } as Record<AirTier, number>,
  maxPerEffect: 300,
  far: 60,
  // Look plan Step 61, the Low tier (no screen ripple): air must still read on a phone. The streak is clearer
  // (at least `streakMin`, times `streakK`, capped at `streakMax`); dust and grass bits are not halved (leaves
  // still are); a ripple becomes a low ring of dust (`ring` puffs at `speed` m/s) and a stronger grass wave.
  low: {
    streakMin: 0.28,
    streakK: 1.5,
    streakMax: 0.6,
    share: { dust: 1, bits: 1, leaves: 0.5 },
    ring: { blast: 8, slam: 14, gust: 10 },
    speed: { blast: 5, slam: 8, gust: 6.5 },
    wave: 1.4,
    /** only for ripples this close to the ground (m) */
    near: 2.6,
  },
} as const

/** The streak strength actually drawn on `tier`: Low makes it clearer (it has no ripple to carry the move). */
export function streakOnTier(k: number, tier: AirTier): number {
  if (tier !== 'low' || k <= 0) return k
  const L = AIR.low
  return Math.min(L.streakMax, Math.max(L.streakMin, k * L.streakK))
}

/** How many of a burst of `what` to draw on `tier` (Low keeps the dust and grass, halves the leaves). */
export function shareOf(n: number, tier: AirTier, what: 'dust' | 'bits' | 'leaves'): number {
  if (n <= 0) return 0
  const k = tier === 'low' ? AIR.low.share[what] : AIR.tierShare[tier]
  return Math.max(1, Math.min(AIR.maxPerEffect, Math.round(n * k)))
}

/** On Low, what a ripple of `kind` becomes on the ground (`height` m above it): a dust ring and a grass wave,
 *  or nothing when it is high in the air or on another tier. */
export function lowRipple(kind: 'blast' | 'slam' | 'gust', tier: AirTier, height: number): { dust: number; speed: number; wave: number } | null {
  if (tier !== 'low' || height > AIR.low.near) return null
  return { dust: AIR.low.ring[kind], speed: AIR.low.speed[kind], wave: AIR.low.wave }
}

/** What the blade does on combo cut `step` (0..3). */
export function bladeFx(step: number): AirBlade {
  return AIR.blade[Math.max(0, Math.min(3, step))]
}

/** How many of a burst to draw on this tier (at least 1 of a non-zero count, at most maxPerEffect). */
export function share(n: number, tier: AirTier): number {
  if (n <= 0) return 0
  return Math.max(1, Math.min(AIR.maxPerEffect, Math.round(n * AIR.tierShare[tier])))
}

/** How strong the white streak is for this cut: faint on the quick cuts, clearer on the fast ones. */
export function streakStrength(blade: AirBlade): number {
  return blade === 'trail' || blade === 'spiral' ? AIR.streak.fast : AIR.streak.faint
}

/** A streak point's opacity at `age` s (fades out fast, thinning toward the tail). */
export function streakAlpha(age: number, life: number = AIR.streak.life): number {
  if (age < 0 || age >= life) return 0
  const u = age / life
  return (1 - u) * (1 - u)
}

/** A ripple's radius (m) and strength (0..1) at `t` s: fast out, fading as it spreads. */
export function rippleAt(t: number, r0: number, r1: number, time: number): { r: number; k: number } {
  if (t < 0 || t >= time) return { r: r0, k: 0 }
  const u = t / time
  return { r: r0 + (r1 - r0) * (1 - (1 - u) * (1 - u)), k: (1 - u) * Math.min(1, u * 8) }
}

/**
 * How far grass at `dist` m from a rolling ring's middle leans away from it, `age` s after it started:
 * the ring's front runs out at `speed`; grass just inside it is flattened, then springs back up.
 */
export function waveLean(dist: number, age: number): number {
  const { speed, band, life } = AIR.wave
  if (age < 0 || age >= life) return 0
  const front = speed * age
  const behind = front - dist
  if (behind < -band * 0.35 || behind > band * 2.5) return 0
  const rise = Math.min(1, (behind + band * 0.35) / (band * 0.5))
  const back = Math.exp(-Math.max(0, behind) / band)
  return rise * back * (1 - age / life)
}

/** A leaf's place on the rising spiral at `t` s: angle (radians), radius (m) and height (m). `i` of `n`. */
export function spiralPoint(t: number, i: number, n: number): { angle: number; r: number; y: number } {
  const { turns, radius, rise, time } = AIR.spiral
  const u = Math.max(0, Math.min(1, t / time))
  const start = (i / Math.max(1, n)) * Math.PI * 2
  return { angle: start + u * turns * Math.PI * 2, r: radius * (0.6 + 0.4 * u), y: rise * u * (0.4 + 0.6 * ((i * 7) % n) / n) }
}

/** Presses to lay over `metres` flown, one every `step` m, with the carried part. */
export function pressesAlong(metres: number, carry: number, step: number = AIR.path.step): { n: number; carry: number } {
  const want = metres / step + carry
  const n = Math.floor(want)
  return { n, carry: want - n }
}

/** The upward kick (m/s) an air hit gives: none on a light hit, `AIR.hit.lift` on a strong one. */
export function hitLift(knock: number): number {
  return knock >= AIR.hit.strong ? AIR.hit.lift : 0
}

// ---------------- what air leaves on the field (duel modes, construct-look.ts) ----------------
// Air had no mark of any kind. In a one-on-one a whirl or blast leaves a scoured ring of pale, dry, flattened
// ground the size of its TRUE hit area (the shield's 2.4 m, the Air Cannon's 4.6 m, the pound's reach), drawn
// with the earth marks' pale dust-skirt cell (no new decal pool, no new shader), and a few small clods blown
// out to its downwind rim that stay as rubble (remains.ts). Passing wind (the Wind Blade, the Gale, the
// Tornado's path) leaves streaks of the same pale ground along its way.
export const AIR_MARKS = {
  /** the dust-skirt cell's ring sits at this share of the decal's half-size (its texture: 22..56 of 64 px) */
  ringAt: 0.62,
  /** a scoured ring's decal never larger than this (m; bigger rings shrink on rough ground anyway) */
  most: 11,
  /** clods blown out per ring (before the earth tier share), and their size */
  clods: { least: 3, most: 6, size: 0.34 },
  /** the Wind Blade: one streak every `every` m of its path, `len` m long, `wide` m across */
  streak: { every: 5, len: 4.5, wide: 1.3 },
  /** the Tornado's track: one mark every `every` m of its path */
  track: { every: 2.2, size: 2.8 },
} as const

/** The pale ring decal's size (m across) for a hit ring of radius `r` m: its ring lands on that radius. */
export function scourSize(r: number): number {
  if (!(r > 0)) return 0
  return Math.min(AIR_MARKS.most, (2 * r) / AIR_MARKS.ringAt)
}

/**
 * The pale marks for a scoured ring of radius `r` m: one ring decal when it fits under `AIR_MARKS.most`, else
 * (a big ring would not lie flat on rough ground, decals.ts fitDecal) patches round the circle, each `size` m
 * across, middles on the ring. Offsets from the ring's middle; `turn` (radians) turns the patches.
 */
export function scourParts(r: number, turn = 0): { x: number; z: number; size: number }[] {
  if (!(r > 0)) return []
  const whole = (2 * r) / AIR_MARKS.ringAt
  if (whole <= AIR_MARKS.most) return [{ x: 0, z: 0, size: whole }]
  const size = 3.4
  const n = Math.min(12, Math.ceil((2 * Math.PI * r) / (size * 0.9)))
  return Array.from({ length: n }, (_, i) => {
    const a = turn + (i / n) * Math.PI * 2
    return { x: Math.sin(a) * r, z: Math.cos(a) * r, size }
  })
}

/** How many clods a ring of radius `r` m blows out (bigger rings more), within AIR_MARKS.clods. */
export function clodCount(r: number): number {
  const c = AIR_MARKS.clods
  return Math.max(c.least, Math.min(c.most, Math.round(1.5 + r)))
}

/**
 * Where clod `i` of `n` lands: on the ring's rim, bunched on the downwind side (dx, dz: the way the wind went; 0, 0
 * = all round). `roll` 0..1 spreads it. Returns the spot's offset from the ring's middle.
 */
export function clodSpot(i: number, n: number, r: number, dx: number, dz: number, roll: number): { x: number; z: number } {
  const L = Math.hypot(dx, dz)
  const base = L > 0 ? Math.atan2(dx, dz) : 0
  // downwind: within +-60 degrees of the wind's way; all round: spread evenly
  const spread = L > 0 ? (Math.PI * 2) / 3 : Math.PI * 2
  const a = base + ((i + 0.5) / Math.max(1, n) - 0.5) * spread + (roll - 0.5) * 0.3
  const d = r * (0.9 + 0.25 * roll)
  return { x: Math.sin(a) * d, z: Math.cos(a) * d }
}
