// Awakening, made bigger (Tim 14 Dec: "once you get the super mode, make it more visual and more powerful
// as well with more moves inside of it and very fluid and detailed"). Pure rules, no DOM or three.js.
//
// Awakening is the Surge's held mode (surge.ts AWAKEN: how long, how much harder). On top of that:
// - going in: a shock rolls out of the fighter (knocks foes back) and the aura flares;
// - Element Echo: every melee blow of an awakened fighter echoes as a burst of their element round the foe
//   struck, hurting the foes beside it;
// - Element Trail: an awakened dash leaves its element on the ground behind it (fire burns, water freezes and
//   slows, earth pushes up rock spikes, air leaves a gale that throws), hurting foes who cross it once each;
// - the aura: a flowing shell of the element round the body, a turning ring of light at the feet and the
//   element's particles rising off them; it breathes, flares on each blow and flickers in the last seconds;
// - harder to stop: damage taken x0.75 and a little faster.

import type { ElementId } from './elements.ts'

export const AWAKEN_FX = {
  /** the shock going in: radius, damage, knock */
  shock: { r: 6.5, damage: 18, knock: 22 },
  /** damage taken while awakened, and run speed */
  taken: 0.75,
  speed: 1.12,
  /** Element Echo: share of the blow, radius round the foe struck, at most this many foes, one per this long */
  echo: { share: 0.4, r: 2.8, most: 4, every: 0.12 },
  /** Element Trail: a mark every `spacing` m of a dash, lasting `life` s, hitting within `r` */
  trail: { spacing: 0.75, life: 1.8, r: 1.25, most: 24 },
  /** what the trail does per element: damage once per foe per mark, burn / slow seconds, knock, launch */
  trailHit: {
    fire: { damage: 14, burn: 2.5, slow: 0, knock: 4, launch: 0 },
    water: { damage: 10, burn: 0, slow: 2.4, knock: 3, launch: 0 },
    earth: { damage: 18, burn: 0, slow: 0, knock: 10, launch: 4 },
    air: { damage: 10, burn: 0, slow: 0, knock: 18, launch: 2 },
  } as Record<ElementId, { damage: number; burn: number; slow: number; knock: number; launch: number }>,
  /** the aura: shell radius / height, breathing pace (Hz), flare on a blow and its fade (s), warning at the end */
  aura: { r: 0.62, h: 2.15, breathe: 0.9, flare: 0.6, flareFade: 0.35, warn: 2.2 },
  /** particles a second off an awakened body, per quality tier */
  rate: { low: 10, medium: 24, high: 40 } as Record<'low' | 'medium' | 'high', number>,
  /** colours: deep, bright, hot (the core) */
  colors: {
    fire: [0xff3c0a, 0xff9a2e, 0xfff1c4],
    water: [0x0a5cff, 0x4fc4ff, 0xe8fbff],
    earth: [0x3fa83a, 0x9be36b, 0xf4ffd8],
    air: [0x9fb8d8, 0xdfeeff, 0xffffff],
  } as Record<ElementId, [number, number, number]>,
} as const

/** Damage the echo deals to a foe `d` m from the one struck: `share` of the blow, falling to half at the edge. */
export function echoDamage(blow: number, d: number): number {
  const E = AWAKEN_FX.echo
  if (d > E.r || blow <= 0) return 0
  return blow * E.share * (1 - 0.5 * Math.max(0, d) / E.r)
}

/**
 * Where to drop trail marks along a dash step from (ax, az) to (bx, bz), given `carry` metres already run
 * since the last mark. Returns the marks and the new carry.
 */
export function trailDrops(ax: number, az: number, bx: number, bz: number, carry: number): { marks: { x: number; z: number }[]; carry: number } {
  const S = AWAKEN_FX.trail.spacing
  const len = Math.hypot(bx - ax, bz - az)
  const marks: { x: number; z: number }[] = []
  let at = S - Math.max(0, Math.min(S, carry))
  while (at <= len + 1e-9) {
    const u = len > 0 ? at / len : 0
    marks.push({ x: ax + (bx - ax) * u, z: az + (bz - az) * u })
    at += S
  }
  const run = Math.max(0, Math.min(S, carry)) + len
  return { marks, carry: run - marks.length * S }
}

/** A trail mark's strength `age` s after it was laid: quick to rise, holds, fades over its last 40%. */
export function trailLevel(age: number): number {
  const L = AWAKEN_FX.trail.life
  if (age < 0 || age >= L) return 0
  const rise = Math.min(1, age / 0.08)
  const fade = Math.min(1, (L - age) / (L * 0.4))
  return rise * fade
}

/**
 * The aura's strength: it swells in over the first half second, breathes, flares after a blow (`sinceBlow`
 * s ago) and flickers in its last `warn` seconds (`left` s of Awakening left), so you can feel it ending.
 */
export function auraLevel(t: number, left: number, sinceBlow: number): number {
  const A = AWAKEN_FX.aura
  const swell = Math.min(1, Math.max(0, t) / 0.5)
  const breathe = 0.85 + 0.15 * Math.sin(t * Math.PI * 2 * A.breathe)
  const flare = sinceBlow >= 0 && sinceBlow < A.flareFade ? A.flare * (1 - sinceBlow / A.flareFade) : 0
  let k = swell * breathe + flare
  if (left < A.warn) {
    // flickers faster as it runs out, never fully out until it ends
    const f = 0.5 + 0.5 * Math.cos(t * (14 + (A.warn - left) * 10))
    k *= 0.55 + 0.45 * f
  }
  return Math.max(0, Math.min(1 + A.flare, k))
}

/** The shock going in: knock on a foe `d` m away (full close in, a third at the edge, none past it). */
export function shockKnock(d: number): number {
  const S = AWAKEN_FX.shock
  if (d > S.r) return 0
  return S.knock * (1 - (2 / 3) * Math.max(0, d) / S.r)
}

/** Colour channels 0..1 of a hex colour (for shaders). */
export function rgb(hex: number): [number, number, number] {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]
}
