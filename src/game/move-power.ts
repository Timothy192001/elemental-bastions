// How big and loud each element's moves look (Tim, 13 Dec: "make them much bigger, more powerful looking and more
// distinct with each one ... just exaggerate the details for each element"). Pure: numbers and shapes over time,
// no three.js. impact-visuals.ts draws the blasts these describe; the element visuals multiply their particle
// counts by `POWER[el].count`, fx.ts its particle sizes by `POWER[el].size`.
//
// Each element's impact has its own shape, so a glance tells them apart:
//   fire  - a pillar of flame shooting up out of a hot ring, a white-gold flash, black smoke
//   water - a crown of water flaring out and up, a fast pale ring, a burst of spray
//   earth - a low brown dust wall rolling out wide and slow, rock flung up, the ground shaking hardest
//   air   - a tall spinning funnel and the widest, fastest ring, no flash

export type PowerEl = 'fire' | 'water' | 'earth' | 'air'

export interface BlastSpec {
  /** ground ring: radius (m) at size 1, seconds, thickness share of the radius */
  ring: { r: number; time: number; width: number }
  /** column: height and radius (m) at size 1, top radius over bottom (crown > 1, funnel < 1), seconds, spin (rad/s) */
  column: { h: number; r: number; flare: number; time: number; spin: number }
  /** a flash ball: radius (m) at size 1 and seconds (0 = none) */
  flash: { r: number; time: number }
  /** camera shake (trauma) at size 1 for the player's own moves */
  shake: number
}

export const POWER: Record<PowerEl, { count: number; size: number; blast: BlastSpec }> = {
  fire: {
    count: 1.7,
    size: 1.4,
    blast: {
      ring: { r: 4.6, time: 0.5, width: 0.32 },
      column: { h: 6.5, r: 1.1, flare: 0.55, time: 0.85, spin: 1.5 },
      flash: { r: 2.4, time: 0.28 },
      shake: 0.22,
    },
  },
  water: {
    count: 1.6,
    size: 1.35,
    blast: {
      ring: { r: 5.4, time: 0.42, width: 0.22 },
      column: { h: 3.4, r: 1.0, flare: 2.6, time: 0.75, spin: 0.6 },
      flash: { r: 1.6, time: 0.18 },
      shake: 0.16,
    },
  },
  earth: {
    count: 1.8,
    size: 1.45,
    blast: {
      ring: { r: 6.2, time: 0.75, width: 0.42 },
      column: { h: 2.4, r: 2.2, flare: 1.5, time: 1.1, spin: 0.25 },
      flash: { r: 0, time: 0 },
      shake: 0.32,
    },
  },
  air: {
    count: 1.6,
    size: 1.3,
    blast: {
      ring: { r: 7.2, time: 0.38, width: 0.14 },
      column: { h: 7.5, r: 1.4, flare: 0.35, time: 0.9, spin: 9 },
      flash: { r: 0, time: 0 },
      shake: 0.18,
    },
  },
}

/** No blast drawn under this size (a jab's spark), none bigger than this (a whole-screen wall of flame). */
export const BLAST_SIZE = { min: 0.3, max: 3.2 }

/** A particle count raised for the element, never past `cap`. */
// Duel mode (Tim 13 Dec: "just one on one ... really exaggerate"): one fighter a side leaves room for more.
// game.ts sets it at each match start (1, 1 outside a duel).
const BOOST = { count: 1, blast: 1 }
export function setPowerBoost(count: number, blast: number): void {
  BOOST.count = count
  BOOST.blast = blast
}
export function powerBoost(): { readonly count: number; readonly blast: number } {
  return BOOST
}

export function powerCount(el: PowerEl, n: number, cap = 400): number {
  return Math.min(cap, Math.round(n * POWER[el].count * BOOST.count))
}

/** How a blast looks `t` s after it went off, `size` 1 = a technique's hit. All zero once it is over. */
export interface BlastLook {
  ringR: number
  ringA: number
  colH: number
  colR: number
  colA: number
  spin: number
  flashR: number
  flashA: number
  done: boolean
}

const ease = (k: number): number => 1 - (1 - k) * (1 - k) * (1 - k)

export function blastAt(el: PowerEl, size: number, t: number, out: BlastLook = {
  ringR: 0, ringA: 0, colH: 0, colR: 0, colA: 0, spin: 0, flashR: 0, flashA: 0, done: false,
}): BlastLook {
  const b = POWER[el].blast
  const s = Math.min(BLAST_SIZE.max, Math.max(0, size))
  // bigger blasts last a little longer, so a meteor hangs in the air longer than a fireball
  const slow = 0.75 + 0.25 * s
  const rk = Math.min(1, Math.max(0, t / (b.ring.time * slow)))
  out.ringR = b.ring.r * s * (0.15 + 0.85 * ease(rk))
  out.ringA = t < 0 || rk >= 1 ? 0 : (1 - rk) * (1 - rk) * Math.min(1, t / 0.03)
  const ck = Math.min(1, Math.max(0, t / (b.column.time * slow)))
  // the column shoots up fast (a third of its time), then thins and fades
  const up = Math.min(1, ck / 0.3)
  out.colH = b.column.h * Math.sqrt(s) * ease(up) * (1 + 0.15 * ck)
  out.colR = b.column.r * s * (0.6 + 0.4 * ease(up)) * (1 + 0.35 * ck)
  out.colA = t < 0 || ck >= 1 ? 0 : (ck < 0.3 ? 1 : 1 - (ck - 0.3) / 0.7) ** 1.4
  out.spin = b.column.spin * t
  if (b.flash.time > 0) {
    const fk = Math.min(1, Math.max(0, t / b.flash.time))
    out.flashR = b.flash.r * Math.sqrt(s) * (0.4 + 0.6 * ease(fk))
    out.flashA = t < 0 || fk >= 1 ? 0 : 1 - fk
  } else {
    out.flashR = 0
    out.flashA = 0
  }
  out.done = t >= 0 && rk >= 1 && ck >= 1 && out.flashA === 0
  return out
}

/** Camera shake for a blast the player made (0 when it is too small to feel). */
export function blastShake(el: PowerEl, size: number): number {
  if (size < BLAST_SIZE.min) return 0
  return POWER[el].blast.shake * Math.min(1.6, size)
}
