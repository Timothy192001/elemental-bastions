// Earth effect rules (MASTER_PLAN 6.3): the numbers and timing behind the Earth combo's blade, the four
// earth bends, rock chunks, ground cracks and craters, dust, camera shake and the heavy hit reaction.
// Pure: no DOM, no three.js, no randomness (pass random numbers in). earth-visuals.ts draws it; game.ts
// says when.
//
// Look: real rock (the scanned rock texture) torn out of the ground, leaving cracks and craters;
// brown-grey dust that rolls out low and settles; pebbles that bounce; heavy shake that fades with
// distance from the player.

export type EarthTier = 'low' | 'medium' | 'high'

// What the blade does on each Earth combo cut.
//   crack:   cut 1, the overhead chop cracks the ground where it lands
//   dust:    cut 2, the wide swing kicks dust up along its arc
//   pebbles: cut 3, the rising cut flicks pebbles into the air
//   spikes:  cut 4, the slam bursts a ring of rock spikes up round you
export type EarthBlade = 'crack' | 'dust' | 'pebbles' | 'spikes'

export const EARTH = {
  blade: ['crack', 'dust', 'pebbles', 'crack', 'spikes'] as readonly EarthBlade[],
  // The chop's crack: how far in front of you (m) and how big.
  crack: { ahead: 1.6, size: 2.4 },
  // The wide swing's dust along its arc: puffs, arc (radians) and radius.
  sweepDust: { puffs: 14, arc: (150 * Math.PI) / 180, radius: 1.6 },
  // The rising cut's pebbles.
  pebbles: { count: 12, ahead: 1.2 },
  // The slam's ring of spikes: how many, ring radius, height, base width; rise, hold and sink times (s).
  spikes: { count: 10, radius: 2.1, height: 1.35, width: 0.3, rise: 0.12, hold: 0.85, sink: 0.45, stagger: 0.025 },
  // Spike rings standing at once (the ground pound's two rings and the Fissure's side spikes need more than two).
  rings: 4,
  // A tall ring stands between a close camera and the fighter inside it: the spikes within `from` radians of the
  // line to a viewer nearer than `near` m keep only `low` of their height, back to full by `to` radians.
  open: { near: 10, from: 0.5, to: 1.0, low: 0.35 },
  // Rock chunks (meshes): how long one lasts, and how many on each tier at once.
  chunk: { life: 2.4, fade: 0.5, bounce: 0.32, friction: 0.6 },
  chunks: { low: 16, medium: 32, high: 48 } as Record<EarthTier, number>,
  // Cracks and craters on the ground: full for `full` s, gone at `life` s; at most `max` marks.
  mark: { full: 8, life: 14, max: 36 },
  // Dust per burst for each size of event.
  dust: { small: 6, medium: 12, big: 22 },
  // Wall rising in segments: how many, time each takes to rise, delay between them; crumble at the end.
  // (stagger was 0.06: the whole wall is now up in 0.38 s instead of 0.44 s)
  wall: { segments: 5, rise: 0.32, stagger: 0.03 },
  // The rolling boulder: dust and grass pressed per metre rolled; a bounce over bumps.
  boulder: { dustPerMetre: 2.2, chipsPerMetre: 1.2 },
  // Camera shake: full within `near` m of the player, nothing past `far`.
  shake: { near: 4, far: 28 },
  // A heavy earth hit: a short stagger (s) and a dust burst off the target. Not on a blocked hit.
  hit: { stagger: 0.22, dust: 8 },
  // Share of every particle count per quality tier (Low: half).
  tierShare: { low: 0.5, medium: 1, high: 1.25 } as Record<EarthTier, number>,
  // Never more than this many particles from one effect.
  maxPerEffect: 300,
  // Particles further from the camera than this are not made.
  far: 60,
  // Rock colours (multiplied over the scanned rock texture): fresh-broken inside, weathered outside.
  rockTint: [0x9a8a78, 0x8a7a68, 0x7c6e60] as readonly number[],
} as const

/** What the blade does on combo cut `step` (0..4). */
export function bladeFx(step: number): EarthBlade {
  return EARTH.blade[Math.max(0, Math.min(EARTH.blade.length - 1, step))]
}

/** How many of a burst to draw on this tier (at least 1 of a non-zero count, at most maxPerEffect). */
export function share(n: number, tier: EarthTier): number {
  if (n <= 0) return 0
  return Math.max(1, Math.min(EARTH.maxPerEffect, Math.round(n * EARTH.tierShare[tier])))
}

/** Where spike `i` of `n` stands round the caster: angle (radians) and distance (m). `jitter` 0..1. */
export function spikeSpot(i: number, n: number, radius: number, jitter: number, out = { angle: 0, dist: 0 }): { angle: number; dist: number } {
  const angle = (i / n) * Math.PI * 2 + (jitter - 0.5) * (Math.PI / n)
  out.angle = angle
  out.dist = radius * (0.85 + 0.3 * jitter)
  return out
}

/**
 * A spike's height share at `t` s after the slam (0 before it starts, bursting up, holding, sinking
 * back into the ground). Spike `i` starts `i * stagger` s late, so the ring bursts round in a wave.
 */
export function spikeHeight(t: number, i = 0): number {
  const { rise, hold, sink, stagger } = EARTH.spikes
  const u = t - i * stagger
  if (u <= 0) return 0
  if (u < rise) {
    // bursts up past full height, then settles back (overshoot)
    const k = u / rise
    return Math.min(1.08, k * (2 - k) * 1.08)
  }
  if (u < rise + hold) return 1
  const v = (u - rise - hold) / sink
  return v >= 1 ? 0 : 1 - v * v
}

/** How long the whole spike ring lasts. */
export function spikeLife(n: number = EARTH.spikes.count): number {
  const { rise, hold, sink, stagger } = EARTH.spikes
  return rise + hold + sink + (n - 1) * stagger
}

/**
 * The share of its height a ring spike keeps for a viewer: 1 everywhere, except toward a viewer close to the ring,
 * where the ring parts (low spikes) so it never hides the fighter inside it or stands in the lens. `spike` and
 * `view` are headings from the ring's middle (radians, atan2(x, z)); `dist` is the viewer's distance from it (m).
 */
export function spikeOpen(spike: number, view: number, dist: number): number {
  const o = EARTH.open
  if (dist >= o.near) return 1
  let d = Math.abs(spike - view) % (Math.PI * 2)
  if (d > Math.PI) d = Math.PI * 2 - d
  if (d >= o.to) return 1
  if (d <= o.from) return o.low
  const u = (d - o.from) / (o.to - o.from)
  return o.low + (1 - o.low) * u * u * (3 - 2 * u)
}

/** A rock chunk's size share at `t` s: full, then sinking away over the last `fade` s. */
export function chunkScale(t: number, life: number = EARTH.chunk.life): number {
  if (t < 0 || t >= life) return 0
  const f = EARTH.chunk.fade
  return t < life - f ? 1 : (life - t) / f
}

/** A bounce: the new upward speed and the kept share of sideways speed, or a rest when it is slow. */
export function bounce(vy: number, out = { vy: 0, keep: 0, rest: false }): { vy: number; keep: number; rest: boolean } {
  const up = Math.abs(vy) * EARTH.chunk.bounce
  out.vy = up < 0.6 ? 0 : up
  out.keep = EARTH.chunk.friction
  out.rest = up < 0.6
  return out
}

/** A crack's or crater's darkness at `age` s: full until `full`, then fading to nothing at `life`. */
export function markAlpha(age: number): number {
  const { full, life } = EARTH.mark
  if (age < 0 || age >= life) return 0
  if (age <= full) return 1
  const u = (age - full) / (life - full)
  return 1 - u * u * (3 - 2 * u)
}

/** Camera shake for an earth event of `strength` at `dist` m from the player: full near, none far. */
export function shakeAt(strength: number, dist: number): number {
  const { near, far } = EARTH.shake
  if (dist <= near) return strength
  if (dist >= far) return 0
  const u = (dist - near) / (far - near)
  return strength * (1 - u) * (1 - u)
}

/** How far segment `i` of `n` of a stone wall has risen at `t` s (0 buried .. 1 up), middle first. */
export function wallRise(t: number, i: number, n: number = EARTH.wall.segments): number {
  const mid = (n - 1) / 2
  const delay = Math.abs(i - mid) * EARTH.wall.stagger
  const u = (t - delay) / EARTH.wall.rise
  if (u <= 0) return 0
  if (u >= 1) return 1
  // eases in, with a little shudder at the top
  return u * u * (3 - 2 * u)
}

/** How many dust puffs / chips to lay over `metres` rolled (with the carried fraction). */
export function alongPath(metres: number, perMetre: number, carry: number): { n: number; carry: number } {
  const want = metres * perMetre + carry
  const n = Math.floor(want)
  return { n, carry: want - n }
}

/** Dust colour: brown on grass and dirt, greyer on stone. `stone` 0..1. */
export function dustColor(stone: number): number {
  const s = Math.max(0, Math.min(1, stone))
  const r = Math.round(0xb0 + (0xa8 - 0xb0) * s)
  const g = Math.round(0x9c + (0xa2 - 0x9c) * s)
  const b = Math.round(0x80 + (0x9a - 0x80) * s)
  return (r << 16) | (g << 8) | b
}

/** Look plan Step 60: earth effects take the colour of the ground they were torn from. Dust is the ground's
 *  colour lifted toward pale (fine dust is lighter than the soil it came from) and mixed with the plain dust;
 *  rock chunks are tinted by the ground's hue (the scanned rock texture keeps its detail). */
export const GROUND_TINT = {
  /** how far dust is lifted toward white */
  dustLift: 0.42,
  /** share of the ground in the dust colour */
  dustMix: 0.65,
  /** share of the ground's hue in the rock tint */
  rockMix: 0.6,
  /** the tint's brightness (1 = the rock's own) */
  rockLevel: 0.92,
  /** grit (chips): the ground darkened */
  gritDark: 0.62,
}

function rgb(hex: number): [number, number, number] {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]
}

function hexOf(r: number, g: number, b: number): number {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)))
  return (c(r) << 16) | (c(g) << 8) | c(b)
}

/** Dust over ground of colour `ground` (0xRRGGBB); `stone` as in `dustColor`. */
export function dustFromGround(ground: number, stone = 0): number {
  const [r, g0, b] = rgb(ground)
  // (what grows on it does not fly: over grass the dust is the earth under it, never green)
  const g = Math.min(g0, r * 0.94)
  const [dr, dg, db] = rgb(dustColor(stone))
  const L = GROUND_TINT.dustLift
  const k = GROUND_TINT.dustMix
  const lift = (v: number) => v + (1 - v) * L
  return hexOf(dr + (lift(r) - dr) * k, dg + (lift(g) - dg) * k, db + (lift(b) - db) * k)
}

/** The colour to multiply a rock chunk's material by over ground `ground`: its hue, about the rock's brightness. */
export function rockTint(ground: number): number {
  const [r, g, b] = rgb(ground)
  const lum = Math.max(0.05, r * 0.299 + g * 0.587 + b * 0.114)
  const k = GROUND_TINT.rockMix
  const lv = GROUND_TINT.rockLevel
  const t = (v: number) => Math.min(1, (1 - k + (k * v) / lum) * lv)
  return hexOf(t(r), t(g), t(b))
}

/** A chip of grit over ground `ground`: the ground, darker, a little varied by `roll` 0..1. */
export function gritFromGround(ground: number, roll: number): number {
  const [r, g, b] = rgb(ground)
  const d = GROUND_TINT.gritDark * (0.8 + 0.4 * roll)
  return hexOf(r * d, g * d, b * d)
}
