// Fire effect rules (MASTER_PLAN 6.1). Pure: no DOM, no three.js, no randomness (callers pass
// their own random numbers in). fire-visuals.ts draws what these numbers describe; game.ts decides
// when. Tuning lives in FIRE.
//
// The look: layered flame (a white-yellow core, an orange body, dark-red tips that break into grey
// smoke), embers that fall and drift, sparks that bounce, a real flickering light, scorch marks
// that fade after 8 s, and the grass catching small flames for a moment.

export type FireTier = 'low' | 'medium' | 'high'

/** What the blade does on each cut of the Fire combo. */
export type BladeFx = 'embers' | 'sparks' | 'tip' | 'ring'

export const FIRE = {
  // Combo cut by cut (COMBOS.fire): 1 diagonal = ember trail, 2 reverse = sparks off the edge,
  // 3 thrust = the tip glows orange, 4 spin = a ring of flame at waist height.
  blade: ['embers', 'sparks', 'tip', 'ring'] as readonly BladeFx[],
  // Blade effects show from this long before the cut connects until this long after.
  bladeLead: 0.08,
  bladeTail: 0.16,
  // Ember trail: embers dropped per metre the blade tip travels.
  embersPerMetre: 9,
  // Sparks thrown off the edge when cut 2 connects, and along the edge while it moves (per metre).
  edgeSparks: 14,
  sparksPerMetre: 4,
  // Tip glow (cut 3): how bright the blade gets (emissive) at the peak.
  tipGlow: 2.4,
  // Flame ring (combo finisher): from `r0` to `r1` metres in `time` s at waist height (`y`).
  spinRing: { r0: 0.5, r1: 3.6, time: 0.42, y: 0.95, height: 0.7 },
  // Ring of flame bend (back + Strike): rolls out along the ground to the move's area.
  groundRing: { r0: 0.6, time: 0.55, y: 0.15, height: 1.1 },
  // Flames per metre of ring edge each time the ring is drawn (every `ringStep` s).
  ringDensity: 3,
  ringStep: 1 / 30,
  // share of that count spawned per draw (flames live ~0.4 s, so about 12 draws overlap)
  ringShare: 0.25,
  // Fireball in flight: smoke puffs and embers per second; heat shimmer behind it.
  trail: { smoke: 26, embers: 22, flames: 40 },
  // Impact: embers, sparks and smoke in the burst, per metre of blast radius (at least 1 m).
  burst: { embers: 26, sparks: 18, smoke: 10, flames: 22 },
  // Meteor shockwave: embers thrown out along the ground, and how long the crater glows.
  meteor: { embers: 60, craterGlow: 3.5 },
  // Scorch marks: full for `full` s, gone at `life` s (MASTER_PLAN: fade after 8 s). Duel modes stretch both by
  // construct-look.ts lingerK('scorch') (gone at 52 s); the pool was 28 and one Fire Wheel laid 19, so marks at full
  // strength were overwritten: 96 now (tiers 48 / 72 / 96 through decals.ts).
  scorch: { full: 5, life: 8, max: 96 },
  // The crater glow's pool (Meteor, and in duel modes every burn scar's embers): 24, a tier's share used.
  glowMax: 24,
  // Grass catches: small flames on the scorched grass for this long, this many per square metre. At most `most`
  // patches burn at once (the oldest goes out first; a held Flamethrower adds 5-6 a second).
  grassBurn: { time: 1.6, perSqM: 0.9, max: 14, most: 24 },
  // Duel modes: a burn scar of `minR` m or more keeps smouldering (construct-look.ts remainsLife('smoulder') s):
  // a FEW slow wisps of thin smoke and now and then an ember. `scars` smoulder at once per tier (the oldest stops);
  // one wisp every `every` s while young, thinning to none; at most `wisps` live wisps of this kind at once, and
  // none while the shared smoke bus is busier than `busy` (its cap of 260 is never raised: a busy moment drops
  // the wisps first). Embers: one every `ember` s per scar for the first `emberFor` s.
  smoulder: {
    minR: 0.9,
    scars: { low: 3, medium: 6, high: 6 } as Record<FireTier, number>,
    every: 1.4,
    wisps: 18,
    life: 3.2,
    size: [14, 22] as const,
    busy: 200,
    ember: 2.5,
    emberFor: 12,
  },
  // A real light: brightness and reach (m) of a flash; how fast it flickers.
  // `rise` s to come up (a light never pops on), `fall` s for a carried light to go out once let go.
  light: { flash: 26, reach: 9, shot: 9, shotReach: 6, flashTime: 0.35, flicker: 0.28, rise: 0.05, fall: 0.18 },
  // Hit reaction: armour glows hot for `time` s and the target flinches back from the heat.
  heat: { time: 0.7, glow: 1.6, flinch: 1.6 },
  // A burning fighter gives off a flame lick and a smoke wisp this often (per second).
  burning: { flames: 10, smoke: 5 },
  // Particle budget per effect (MASTER_PLAN: at most 400 live per element effect), and how much of
  // each burst each quality tier draws.
  maxPerEffect: 400,
  tierShare: { low: 0.5, medium: 1, high: 1.25 } as Record<FireTier, number>,
  // Point lights in the pool per tier (0 = no fire lights on Low).
  // Look plan Step 62: at most 4 on Medium and 8 on High (every light costs every lit pixel, so fewer: 3 / 6);
  // Low has none and lays a short glow on the ground under a flash instead (`lowGlow`).
  lights: { low: 0, medium: 3, high: 6 } as Record<FireTier, number>,
  lightCap: { low: 0, medium: 4, high: 8 } as Record<FireTier, number>,
  lowGlow: { size: 3.2, time: 0.55, near: 3 },
  // Heat shimmer sources (fireballs, flame rings, craters) the post pass can take at once.
  heatSlots: 3,
  // fire particles further than this from the camera are not made (marks still are)
  far: 60,
} as const

/** The effect for a combo cut (index into COMBOS.fire). */
export function bladeFx(step: number): BladeFx | null {
  return FIRE.blade[step] ?? null
}

/** Is the blade effect showing, `t` s into a cut that connects at `hitAt`? */
export function bladeShowing(t: number, hitAt: number): boolean {
  return t >= hitAt - FIRE.bladeLead && t <= hitAt + FIRE.bladeTail
}

/** How strongly the tip glows (0..1), `t` s into the thrust: up to the hit, then fading. */
export function tipGlow(t: number, hitAt: number): number {
  const a = hitAt - FIRE.bladeLead * 2
  if (t <= a) return 0
  if (t <= hitAt) return (t - a) / (hitAt - a)
  return Math.max(0, 1 - (t - hitAt) / FIRE.bladeTail)
}

/** How many of a burst to draw on this tier, never past the per-effect budget. */
export function share(n: number, tier: FireTier): number {
  return Math.min(FIRE.maxPerEffect, Math.round(n * FIRE.tierShare[tier]))
}

/** How many to spawn this frame for something made at `rate` per second (carry keeps the rest). */
export function perFrame(rate: number, dt: number, carry: number): { n: number; carry: number } {
  const want = carry + rate * Math.max(0, dt)
  const n = Math.floor(want)
  return { n, carry: want - n }
}

/** Radius of an expanding flame ring `t` s in: fast out, easing at the end. */
export function ringRadius(t: number, r0: number, r1: number, time: number): number {
  const u = Math.min(1, Math.max(0, t / time))
  return r0 + (r1 - r0) * (1 - (1 - u) * (1 - u))
}

/** Flame height on the ring (0..1): rises fast, burns, then dies down as the ring finishes. */
export function ringFlame(t: number, time: number): number {
  const u = t / time
  if (u <= 0) return 0
  if (u < 0.15) return u / 0.15
  if (u < 1) return 1
  return Math.max(0, 1 - (u - 1) / 0.6)
}

/** Flames to put on a ring this draw: its edge length times the density, on this tier. */
export function ringCount(radius: number, tier: FireTier): number {
  return Math.max(6, share(2 * Math.PI * radius * FIRE.ringDensity, tier))
}

/** How dark a scorch mark is (0..1) at this age: full, then fading to nothing at FIRE.scorch.life. */
export function scorchAlpha(age: number): number {
  const { full, life } = FIRE.scorch
  if (age < 0 || age >= life) return 0
  if (age <= full) return 1
  const u = (age - full) / (life - full)
  return 1 - u * u * (3 - 2 * u)
}

/** A scorch mark's darkness with its life stretched `k` times (duel modes: construct-look.ts lingerK('scorch')). */
export function scorchAlphaK(age: number, k: number): number {
  return scorchAlpha(k > 0 ? age / k : age)
}

/**
 * How strongly a smouldering scar gives off wisps (0..1) `age` s into its `life` s: steady for the first third,
 * then thinning to nothing (it never stops at once).
 */
export function smoulderLevel(age: number, life: number): number {
  if (!(life > 0) || age < 0 || age >= life) return 0
  const u = age / life
  return u < 1 / 3 ? 1 : 1 - (u - 1 / 3) / (2 / 3)
}

/** May one more smoulder wisp go out now? `own` wisps of this kind live, `bus` particles live on the smoke bus. */
export function wispRoom(own: number, bus: number): boolean {
  return own < FIRE.smoulder.wisps && bus < FIRE.smoulder.busy
}

/** How brightly a crater glows (0..1): hot at once, cooling over `time` s. */
export function craterGlow(age: number, time: number): number {
  if (age < 0 || age >= time) return 0
  const u = age / time
  return (1 - u) * (1 - u)
}

// Flame colours over a flame's life: white-yellow core, orange body, dark-red tips, then grey smoke.
const RAMP: readonly [number, number, number, number][] = [
  [0, 1.0, 0.95, 0.75],
  [0.18, 1.0, 0.78, 0.32],
  [0.45, 1.0, 0.42, 0.08],
  [0.72, 0.6, 0.12, 0.03],
  [1, 0.24, 0.22, 0.21],
]

/** Flame colour (linear r, g, b, 0..1) at `u` of its life (0 = just lit, 1 = turned to smoke). */
export function flameColor(u: number, out: [number, number, number] = [0, 0, 0]): [number, number, number] {
  const k = Math.min(1, Math.max(0, u))
  for (let i = 1; i < RAMP.length; i++) {
    const b = RAMP[i]
    if (k <= b[0]) {
      const a = RAMP[i - 1]
      const w = (k - a[0]) / (b[0] - a[0])
      out[0] = a[1] + (b[1] - a[1]) * w
      out[1] = a[2] + (b[2] - a[2]) * w
      out[2] = a[3] + (b[3] - a[3]) * w
      return out
    }
  }
  const last = RAMP[RAMP.length - 1]
  out[0] = last[1]
  out[1] = last[2]
  out[2] = last[3]
  return out
}

/** Light flicker (multiplier around 1) at time `t` for a light with its own `seed`. */
export function flicker(t: number, seed: number): number {
  const a = Math.sin(t * 23.0 + seed * 7.1)
  const b = Math.sin(t * 37.3 + seed * 3.3)
  const c = Math.sin(t * 9.7 + seed * 11.9)
  return 1 + FIRE.light.flicker * (0.5 * a + 0.3 * b + 0.2 * c)
}

/** A flash of light `t` s after it starts (0..1): instant, then a quick fall. */
export function flashLevel(t: number, time: number = FIRE.light.flashTime): number {
  if (t < 0 || t >= time) return 0
  const u = t / time
  // Step 62: a quick rise, never a pop
  return Math.min(1, t / FIRE.light.rise + 0.02) * (1 - u) * (1 - u)
}

/** A carried light (a fireball): rises over `rise` s from `t` (its age), fades over `fall` s once `held` runs out
 *  (`held` counts down from 0.1 s after the last frame it was carried). */
export function carryLevel(t: number, held: number): number {
  const up = Math.min(1, Math.max(0, t) / FIRE.light.rise)
  const down = held >= 0 ? 1 : Math.max(0, 1 + held / FIRE.light.fall)
  return up * down
}

/** How hot a fire-hit target's armour glows (0..1), `t` s after the hit. */
export function heatGlow(t: number): number {
  const time = FIRE.heat.time
  if (t < 0 || t >= time) return 0
  const u = t / time
  // a fast rise in the first 8% then a slow cool
  return u < 0.08 ? u / 0.08 : Math.pow(1 - (u - 0.08) / 0.92, 1.6)
}

/** How many flames grass catches inside a scorch of radius `r` (only on grass). */
export function grassFlames(r: number, onGrass: boolean, tier: FireTier): number {
  if (!onGrass || tier === 'low') return 0
  return Math.min(FIRE.grassBurn.max, Math.round(Math.PI * r * r * FIRE.grassBurn.perSqM))
}

/** A point on a disc of radius `r` from two random numbers 0..1 (even spread). */
export function discPoint(r: number, u: number, v: number): [number, number] {
  const d = r * Math.sqrt(u)
  const a = v * Math.PI * 2
  return [Math.cos(a) * d, Math.sin(a) * d]
}
