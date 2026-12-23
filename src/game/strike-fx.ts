/**
 * The element behind every punch and kick (pure: no DOM, no three.js). Each blow of the five-blow chain (combo.ts), of
 * every fighter in every mode, shows its element twice: a trail that follows the striking fist or foot, and a set of
 * marks where the blow lands:
 *   Earth  a fan of dust and grit, a burst off the stone knuckles, and a shock running out over the ground.
 *   Water  a sweeping ribbon, a ring of spray, and a star of frost.
 *   Fire   a blazing arc, a flash, and lightning snapping off it.
 *   Air    a slicing crescent of wind that flies on, and a swirling ring.
 * The second side of an element (Stone, Ice, Lightning, Sky) shows its own part stronger. strike-visuals.ts draws them.
 */
import type { Cue } from './element-sfx.ts'
import type { ElementId } from './elements.ts'

/** What is heard with the player's blows, quietly under the blow itself. */
export const STRIKE_CUE: Record<ElementId, Cue> = { earth: 'crumble', water: 'splash', fire: 'ignite', air: 'blade' }

export type MarkKind = 'arc' | 'ring' | 'burst' | 'bolt' | 'star'
export const MARK_ID: Record<MarkKind, number> = { arc: 0, ring: 1, burst: 2, bolt: 3, star: 4 }
export const EL_ID: Record<ElementId, number> = { earth: 0, water: 1, fire: 2, air: 3 }

/** How a mark lies: `swing` in the plane the limb went through, `face` square to the blow, `flat` on the ground. */
export type MarkPlane = 'swing' | 'face' | 'flat'

export interface MarkSpec {
  kind: MarkKind
  plane: MarkPlane
  /** radius at its birth and at its end (m) */
  from: number
  to: number
  /** seconds */
  life: number
  alpha: number
  /** metres ahead of the fist or foot, and how fast it flies on (m/s) */
  ahead: number
  drift: number
}

export const STRIKE = {
  /** marks and trails alive at once, for everybody together */
  marks: 96,
  trails: { low: 3, medium: 5, high: 8 },
  /** a trail: places remembered, seconds each lasts, how far up the forearm or the shin it reaches (share) */
  samples: 14,
  trailLife: 0.2,
  trailCover: { fist: 0.75, foot: 0.7 },
  /** the trail runs from this long before the blow until this long after it (s) */
  lead: 0.16,
  tail: 0.12,
  /** a kick's marks are bigger than a fist's, the finisher's bigger still */
  kick: 1.35,
  finisher: 1.7,
  /** other fighters: further than this from the camera nothing is drawn, past half of it no particles (m) */
  far: 34,
  /** the particles of a blow that is not the player's (share), and how many such blows a tick may throw them */
  others: 0.55,
  perTick: 2,
  /** how much a mark of the element's other side is turned up when that side is out, and down when it is not */
  side: { on: 1.25, off: 0.75 },
} as const

const M = (kind: MarkKind, plane: MarkPlane, from: number, to: number, life: number, alpha: number, ahead = 0, drift = 0): MarkSpec => ({
  kind, plane, from, to, life, alpha, ahead, drift,
})

/** What every blow of an element shows; the last of each is the part its second side turns up. */
const EVERY: Record<ElementId, readonly MarkSpec[]> = {
  earth: [
    M('arc', 'swing', 0.42, 0.62, 0.26, 0.85),
    M('burst', 'face', 0.12, 0.42, 0.22, 0.9, 0.08),
    M('ring', 'flat', 0.35, 1.25, 0.42, 0.8, 0.5),
  ],
  water: [
    M('arc', 'swing', 0.46, 0.66, 0.3, 0.95),
    M('ring', 'face', 0.12, 0.5, 0.3, 0.8, 0.12, 0.8),
    M('star', 'face', 0.16, 0.36, 0.3, 0.95, 0.14),
  ],
  fire: [
    M('arc', 'swing', 0.44, 0.68, 0.26, 1),
    M('burst', 'face', 0.14, 0.4, 0.16, 0.9, 0.1),
    M('bolt', 'face', 0.34, 0.52, 0.2, 1, 0.12),
  ],
  air: [
    M('arc', 'face', 0.4, 0.75, 0.3, 0.8, 0.2, 6),
    M('arc', 'swing', 0.44, 0.7, 0.24, 0.7),
    M('ring', 'face', 0.16, 0.62, 0.34, 0.75, 0.3, 2.2),
  ],
}
/** ... and the finisher besides. */
const LAST: Record<ElementId, readonly MarkSpec[]> = {
  earth: [M('ring', 'flat', 0.6, 2.4, 0.55, 0.9)],
  water: [M('ring', 'flat', 0.4, 1.7, 0.45, 0.7), M('star', 'face', 0.2, 0.55, 0.4, 0.9, 0.3)],
  fire: [M('ring', 'flat', 0.4, 1.7, 0.36, 0.9), M('bolt', 'face', 0.5, 0.8, 0.26, 1, 0.2)],
  air: [M('ring', 'flat', 0.4, 2, 0.45, 0.6), M('arc', 'face', 0.5, 1, 0.36, 0.75, 0.4, 8)],
}

const made = new Map<string, readonly MarkSpec[]>()

/** The marks of one blow, sized for a fist, a kick or the finisher. `second`: Stone, Ice, Lightning, Sky. */
export function strikeMarks(el: ElementId, kick: boolean, finisher: boolean, second: boolean): readonly MarkSpec[] {
  const key = `${el}${kick ? 'k' : ''}${finisher ? 'f' : ''}${second ? 's' : ''}`
  let list = made.get(key)
  if (!list) {
    const k = strikeSize(kick, finisher)
    const own = EVERY[el]
    const side = own[own.length - 1]
    list = [...own, ...(finisher ? LAST[el] : [])].map((m) => {
      const s = m === side ? (second ? STRIKE.side.on : STRIKE.side.off) : 1
      return { ...m, from: m.from * k * s, to: m.to * k * s, alpha: Math.min(1, m.alpha * (0.6 + 0.4 * s)) }
    })
    made.set(key, list)
  }
  return list
}

export const strikeSize = (kick: boolean, finisher: boolean): number => (finisher ? STRIKE.finisher : kick ? STRIKE.kick : 1)

/** A mark's radius, `u` of its life gone (0..1): out fast, then easing. */
export function markRadius(m: MarkSpec, u: number): number {
  const v = 1 - Math.min(1, Math.max(0, u))
  return m.from + (m.to - m.from) * (1 - v * v * v)
}

/** ... and how strongly it shows: there at once, gone by the end. */
export function markFade(m: MarkSpec, u: number): number {
  return u < 0 || u >= 1 ? 0 : m.alpha * (1 - u) ** (m.kind === 'ring' ? 1.2 : 0.8)
}

/** Whether the limb leaves its trail, `t` seconds into a blow that lands at `hitAt`. */
export const trailShows = (t: number, hitAt: number): boolean => t >= hitAt - STRIKE.lead && t <= hitAt + STRIKE.tail

/** How strongly a place on the trail shows, `age` seconds after the limb was there. */
export function trailAlpha(age: number): number {
  const u = age / STRIKE.trailLife
  return u >= 1 || u < 0 ? 0 : (1 - u) * (1 - u)
}

/** The way a blow's arc is turned about the line of the blow (radians): each blow of the chain cuts another way. */
export function arcRoll(step: number, kick: boolean): number {
  return kick ? [0, -0.35, 0.3, -0.25, 0.2][step % 5] : [0.9, -0.9, 0.5, -0.5, 0][step % 5]
}
