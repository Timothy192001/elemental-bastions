// Combat depth Steps 25-27: Ultimates (D4). Pure: no DOM, no Three. Three Surge segments buy an element's
// Ultimate: a 0.25 s white-gold flash everyone sees (a dodge then escapes it), then, if anyone is caught, a short
// cinematic (others stand frozen, a fixed side camera unless Reduce motion, tap to skip) and the blow: 30% of a
// captain's health (20% of a rival's or warlord's), soldiers caught in it fall. Awakening's Release is the same at
// 70%; Last Breath is a lighter one (one foe in front, 25%, 1.2 s). The Harmonist keeps the Harmony Storm.

import type { ElementId } from './elements.ts'

export type UltKind = 'ultimate' | 'release' | 'lastBreath'

export interface UltMove {
  name: string
  /** area radius round the caster (Air: how far it reaches for foes) */
  radius: number
  /** cinematic length (s) and when in it the damage lands */
  cine: number
  hitAt: number
  /** Air: most foes it blinks through */
  most: number
}

/** Tuning (D4). */
export const ULTIMATE = {
  startup: 0.25,
  /** share of max health per kind of foe; others (soldiers, shields, brutes) fall */
  share: { captain: 0.3, hero: 0.3, rival: 0.2, warlord: 0.2 } as Record<string, number>,
  release: 0.7,
  moves: {
    fire: { name: 'Phoenix Dive', radius: 7, cine: 1.6, hitAt: 1.0, most: 99 },
    water: { name: 'Maelstrom', radius: 8, cine: 2.0, hitAt: 1.55, most: 99 },
    earth: { name: "Mountain's Fall", radius: 7, cine: 1.5, hitAt: 0.35, most: 99 },
    air: { name: "Heaven's Gale", radius: 14, cine: 1.8, hitAt: 1.45, most: 6 },
  } as Record<ElementId, UltMove>,
  /** Phoenix Dive: leap height; burn after */
  leap: 8,
  burn: 4,
  /** Maelstrom: pulled in until this share of the cinematic, frozen until the burst */
  pullUntil: 0.6,
  /** Mountain's Fall: launch height, spikes in the ring */
  launch: 3,
  spikes: 12,
  /** the camera: to the side of the caster, this far and high (none with Reduce motion) */
  camDist: 9,
  camHigh: 3.2,
  /** extra particles allowed by tier (Rule 8 budget) */
  particles: { low: 600, medium: 1500, high: 2400 },
}

/** Last Breath (D4): one foe in front. */
export const BREATH_MOVE: UltMove = { name: 'Last Breath', radius: 4, cine: 1.2, hitAt: 0.7, most: 1 }
export const BREATH_FLASH = 0.3

export function ultMove(el: ElementId, kind: UltKind): UltMove {
  return kind === 'lastBreath' ? BREATH_MOVE : ULTIMATE.moves[el]
}

export function flashTime(kind: UltKind): number {
  return kind === 'lastBreath' ? BREATH_FLASH : ULTIMATE.startup
}

/** Who is caught: indices of `foes` (positions relative to the caster, and whether each is dodging now). Area
 * moves take everyone in the radius; Heaven's Gale the nearest `most`; Last Breath the nearest in a 4 m cone. */
export function ultTargets(el: ElementId, kind: UltKind, faceX: number, faceZ: number, foes: readonly { dx: number; dz: number; dodging: boolean }[]): number[] {
  const m = ultMove(el, kind)
  const list: { i: number; d: number }[] = []
  for (let i = 0; i < foes.length; i++) {
    const f = foes[i]
    if (f.dodging) continue
    const d = Math.hypot(f.dx, f.dz)
    if (d > m.radius) continue
    if (kind === 'lastBreath' && d > 1e-6 && (faceX * f.dx + faceZ * f.dz) / d < 0.4) continue
    list.push({ i, d })
  }
  list.sort((a, b) => a.d - b.d)
  return list.slice(0, m.most).map((o) => o.i)
}

/** Damage to one target (kind is the balance kind: captain, hero, rival, warlord, soldier, vanguard, brute).
 * Soldiers and the like fall: the result is their health. */
export function ultDamage(kind: string, hp: number, maxHp: number, uk: UltKind): number {
  if (uk === 'lastBreath') return maxHp * 0.25
  const share = ULTIMATE.share[kind]
  if (share === undefined) return hp
  return maxHp * share * (uk === 'release' ? ULTIMATE.release : 1)
}

/** Where the cinematic is, 0..1 of its length. */
export function cineShare(t: number, m: UltMove): number {
  return Math.max(0, Math.min(1, t / m.cine))
}

/** Phoenix Dive: the caster's height above the ground at cinematic time t (up to the leap, then the dive). */
export function phoenixHeight(t: number, m: UltMove): number {
  const up = m.hitAt * 0.55
  if (t <= up) return ULTIMATE.leap * Math.sin((t / up) * Math.PI * 0.5)
  if (t >= m.hitAt) return 0
  const k = (t - up) / (m.hitAt - up)
  return ULTIMATE.leap * (1 - k * k)
}

/** Heaven's Gale: which target the caster is at, at cinematic time t (-1 = before the first / back home). */
export function galeStep(t: number, m: UltMove, n: number): number {
  if (n <= 0) return -1
  const span = m.hitAt * 0.85
  if (t < 0.1 || t >= span) return -1
  return Math.min(n - 1, Math.floor(((t - 0.1) / (span - 0.1)) * n))
}

/** The camera spot to the caster's side: offset from the caster (x, z) and height. */
export function ultCameraSpot(yaw: number, t: number, m: UltMove): { dx: number; dz: number; dy: number } {
  // a slow drift round over the cinematic
  const a = yaw + Math.PI * 0.5 + cineShare(t, m) * 0.35
  return { dx: Math.sin(a) * ULTIMATE.camDist, dz: Math.cos(a) * ULTIMATE.camDist, dy: ULTIMATE.camHigh }
}
