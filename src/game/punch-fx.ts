// Bending punches and the bending dash (MASTER_PLAN 8.1): the look rules, pure (no three.js, no DOM).
//
// The sword is gone. Every fighter fights bare-handed, and each element shows in the hands:
//   Fire  - flames lick up off both fists while punching; each punch throws a short cone of flame.
//   Water - a skin of water wraps each fist; each punch flings a spray that splashes where it ends.
//   Earth - a shell of rock grows over each fist (a stone gauntlet) and crumbles after; each punch
//           throws grit and a few chunks of rock.
//   Air   - wisps of wind spin round the forearms; each punch is a gust that ripples the air,
//           flattens the grass and blows dust and leaves away.
//
// The dash is pushed by the element, from the side of the body opposite the way you go:
//   dash forward  -> the element bursts out BEHIND you (it shoves you forward);
//   dash backward -> it bursts out IN FRONT of you (it shoves you back), and you keep facing forward.
//   Fire: jets of flame out of the palms and heels.   Water: a jet of water with mist and a wet streak.
//   Earth: a slab of rock bursts up out of the ground and kicks you off it, the boots skid in dust.
//   Air: a gust blasts out, rippling the air, flattening the grass and blowing the leaves.

import { COMBO_LAST } from './combo.ts'
import type { ElementId } from './elements.ts'

export const FIST = {
  // The fists show the element while a combo runs and this long after it ends (seconds), growing in
  // over `grow` and fading over `fade`.
  hold: 0.55,
  grow: 0.12,
  fade: 0.3,
  // Per element, per second per fist while fully shown (Low quality takes half, see `share`).
  fire: { flames: 46, embers: 6, size: [6, 10] as const, rise: 0.9 },
  water: { drips: 7, spray: 10, radius: 0.12 },
  earth: { grit: 5, radius: 0.13 },
  air: { wisps: 22, swirl: 3.2, size: [5, 8] as const },
  // The burst each punch throws forward from the striking fist at the moment it lands.
  burst: {
    fire: { n: 26, speed: 9, spread: 0.22, life: 0.3, size: 14 },
    water: { n: 22, speed: 8, spread: 0.2, life: 0.45, size: 10 },
    earth: { n: 12, speed: 8.5, spread: 0.25, life: 0.6, size: 1, chunks: 3 },
    air: { n: 16, speed: 11, spread: 0.3, life: 0.35, size: 9 },
  },
  // The last hit (the finisher) throws a bigger burst.
  finisherScale: 1.6,
  // How far the burst reaches (metres): for the splash, the grass press and the dust at its end.
  reach: 2.4,
  // Quality share of particle counts (Low, Medium, High).
  tierShare: [0.5, 0.8, 1] as const,
} as const

/** 0..1: how strongly the fists show the element, `since` seconds after the combo last ran (0 = running). */
export function fistLevel(runningFor: number, since: number): number {
  const grow = Math.min(1, Math.max(0, runningFor / FIST.grow))
  if (since <= FIST.hold) return grow
  return grow * Math.max(0, 1 - (since - FIST.hold) / FIST.fade)
}

/** Particle count for a burst at a quality tier (0 Low, 1 Medium, 2 High). */
export function share(n: number, tier: number): number {
  const k = FIST.tierShare[Math.max(0, Math.min(2, tier))]
  return Math.max(1, Math.round(n * k))
}

/** A direction inside a cone around `yaw` (radians, 0 = +z), given two random numbers 0..1; y is up. */
export function coneDir(yaw: number, spread: number, r1: number, r2: number): [number, number, number] {
  const a = yaw + (r1 - 0.5) * 2 * spread
  const up = (r2 - 0.5) * 2 * spread * 0.6
  const c = Math.cos(up)
  return [Math.sin(a) * c, Math.sin(up), Math.cos(a) * c]
}

/** The burst for a punch: the finisher is bigger. */
export function burstFor(element: ElementId, step: number): { n: number; speed: number; spread: number; life: number; size: number } {
  const b = FIST.burst[element]
  const last = step >= COMBO_LAST
  const k = last ? FIST.finisherScale : 1
  return { n: Math.round(b.n * k), speed: b.speed * (last ? 1.15 : 1), spread: b.spread * (last ? 1.3 : 1), life: b.life, size: b.size * (last ? 1.2 : 1) }
}

// ---------------- the dash ----------------

export const DASH_FX = {
  // Effects run over the first `burst` seconds of the dash (the push), then a short trail.
  burst: 0.16,
  // Where the push comes out, metres in front of / behind the body's middle, and how high.
  offset: 0.55,
  // How far (m/s) the pushed element flies away from the body.
  fire: { perSec: 420, kick: 28, speed: 11, life: 0.36, size: [16, 26] as const, light: true },
  water: { perSec: 200, speed: 9, life: 0.5, size: [9, 14] as const, wet: true },
  earth: { slab: 0.9, chunks: 5, dustPerSec: 80, crack: 1.4 },
  air: { perSec: 140, speed: 12, life: 0.35, size: [8, 13] as const, ripple: 0.9, press: 1 },
  // Body lean (radians, + = forward): into a forward dash, back against a backward one.
  leanForward: 0.42,
  leanBack: -0.24,
} as const

/** Where the element is pushed out: behind the body for a forward dash, in front for a backward one. */
export function thrustSide(back: boolean): 'front' | 'back' {
  return back ? 'front' : 'back'
}

/**
 * The direction (unit, world x / z) the element flies out in, for a fighter facing (faceX, faceZ):
 * always opposite the way the dash goes, so a backward dash blasts it out ahead of you.
 */
export function thrustDir(back: boolean, faceX: number, faceZ: number): [number, number] {
  const len = Math.hypot(faceX, faceZ) || 1
  const k = back ? 1 : -1
  return [(faceX / len) * k, (faceZ / len) * k]
}

/** Where the push comes out (world x / z) for a fighter at (x, z). */
export function thrustPoint(back: boolean, x: number, z: number, faceX: number, faceZ: number): [number, number] {
  const [dx, dz] = thrustDir(back, faceX, faceZ)
  return [x + dx * DASH_FX.offset, z + dz * DASH_FX.offset]
}

/** 0..1 how hard the push is `t` seconds into the dash: full at once, easing off after `burst`. */
export function pushLevel(t: number, dashTime: number): number {
  if (t < 0 || t > dashTime) return 0
  if (t <= DASH_FX.burst) return 1
  return Math.max(0, 1 - (t - DASH_FX.burst) / Math.max(0.01, dashTime - DASH_FX.burst)) * 0.45
}

/** The body lean wanted during a dash (radians, + = forward). */
export function dashLean(back: boolean): number {
  return back ? DASH_FX.leanBack : DASH_FX.leanForward
}
