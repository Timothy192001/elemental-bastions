// Pure: how the lanterns and windows of a city look, when each of them is lit, how its flame wavers, and where it hangs.
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import type { FirePlace } from '../../bases/city-details/lighting-atmosphere/places.ts'

export interface LanternLook {
  /** Sides of the cage, its half width at the foot and the shoulder, and its height (m). */
  sides: number
  foot: number
  shoulder: number
  tall: number
  /** The cap over it: how far it stands out and how high it rises. */
  brim: number
  cap: number
  /** The metal and its worn edges, and what a flame in it looks like. */
  metal: number
  worn: number
  metalness: number
  roughness: number
  fire: number
  /** Lamplight in the rooms behind the glass. */
  room: number
}

/** Warm in every city: Stone and Flame forge theirs of iron, Tide and Gale cast them of bronze. */
export const LOOKS: Readonly<Record<FactionId, LanternLook>> = {
  stone: { sides: 4, foot: 0.15, shoulder: 0.19, tall: 0.42, brim: 0.27, cap: 0.17, metal: 0x34332f, worn: 0x6d675a, metalness: 0.55, roughness: 0.62, fire: 0xff7f24, room: 0xff7a20 },
  flame: { sides: 6, foot: 0.11, shoulder: 0.19, tall: 0.44, brim: 0.24, cap: 0.3, metal: 0x2b2523, worn: 0x6b4a3a, metalness: 0.6, roughness: 0.55, fire: 0xff6a1c, room: 0xff701a },
  tide: { sides: 8, foot: 0.13, shoulder: 0.17, tall: 0.46, brim: 0.23, cap: 0.2, metal: 0x6a5233, worn: 0xa98a57, metalness: 0.7, roughness: 0.42, fire: 0xff8f38, room: 0xff8a34 },
  gale: { sides: 12, foot: 0.12, shoulder: 0.18, tall: 0.4, brim: 0.3, cap: 0.13, metal: 0x7d6035, worn: 0xbf9b5e, metalness: 0.7, roughness: 0.4, fire: 0xff9338, room: 0xff8e36 },
}

/** The city's own lantern level (`AtmosphereLook.lamps`: 0 at midday, 0.35 in the golden hour, 0.9 at twilight, 1 at night)
 *  at which the first and the last of them are lit, and how much further it is until one burns in full. */
export const LIGHTING = { first: 0.14, last: 0.62, over: 0.26 } as const

const smooth = (t: number): number => {
  const k = Math.min(1, Math.max(0, t))
  return k * k * (3 - 2 * k)
}

/** How brightly something burns (0..1) that is lit at `mark`, the city's lanterns being at `lamps`. The shader's rule. */
export const litAt = (lamps: number, mark: number): number => smooth((lamps - mark) / LIGHTING.over)

/** `share` 0..1: how early its turn comes. */
export const markOf = (share: number): number => LIGHTING.first + (LIGHTING.last - LIGHTING.first) * share

/** Flames that waver together share one of these: so many numbers a frame are worked out, however many flames there are. */
export const CHANNELS = 8

/** A few wavering levels round 1 that every flame of the city borrows from. Nothing is allocated in a frame. */
export class FlickerPool {
  readonly level = new Float32Array(CHANNELS).fill(1)
  private time = 0
  private readonly calm: number

  /** `calm`: for people who asked for less motion. */
  constructor(calm = false) {
    this.calm = calm ? 0.2 : 1
  }

  update(dt: number): void {
    this.time = (this.time + dt) % 3600
    for (let i = 0; i < CHANNELS; i++) {
      const t = this.time * (1 + i * 0.043) + i * 17.3
      const breath = Math.sin(t * 1.7) * 0.5 + Math.sin(t * 4.3 + i) * 0.3 + Math.sin(t * 9.7 + i * 2.1) * 0.2
      // now and then a draught takes hold of it
      const draught = Math.max(0, Math.sin(t * 0.37 + i * 1.9) - 0.86) / 0.14
      this.level[i] = 1 + this.calm * (breath * 0.075 - draught * (0.1 + 0.06 * Math.sin(t * 13.1)))
    }
  }
}

export interface Hung {
  /** The ring it hangs from. */
  x: number
  y: number
  z: number
  yaw: number
  /** Which flicker, and the level at which it is lit. */
  channel: number
  mark: number
}

/** An iron stem on a street lantern's own top, bent over the way. */
export interface Crook {
  x: number
  z: number
  foot: number
  top: number
  yaw: number
}

export interface Chain {
  from: { x: number; y: number; z: number }
  to: { x: number; y: number; z: number }
}

/** A bracket on a wall: the wall's face, and which way it looks. */
export interface Bracket {
  x: number
  y: number
  z: number
  yaw: number
}

export interface LanternPlan {
  lanterns: Hung[]
  crooks: Crook[]
  chains: Chain[]
  brackets: Bracket[]
}

/** The street lanterns' stone or metal ends under this (m, at scale 1): the stem is set into it. */
export const STEM = { foot: 2.28, top: 3.72, out: 0.78, drop: 0.12 } as const
/** Chains between two stems over the avenue: how far they hang through, and where along them lanterns hang. */
export const SPAN = { least: 5, most: 9, sag: 0.34, at: [0.33, 0.67] } as const
export const BRACKET = { out: 0.62, drop: 0.12 } as const

/** Half as wide as the avenue with what stands beside it. */
const AVENUE = 4.6

/** A chain's height under its ends, `t` (0..1) along it. */
export const sagAt = (t: number): number => SPAN.sag * 4 * t * (1 - t)

/** Lanterns over the avenue and the streets, on the lanterns that stand there already: nothing new is in anybody's way.
 *  `walls`: the places found on the gate's walls. They are lit from the gate inward. */
export function planLanterns(fires: readonly FirePlace[], walls: readonly Bracket[], seed: number): LanternPlan {
  const rnd = makeRng(seed * 6271 + 41)
  const plan: LanternPlan = { lanterns: [], crooks: [], chains: [], brackets: [...walls] }
  const hang = (x: number, y: number, z: number, yaw: number): void => {
    const share = Math.min(1, Math.max(0, (44 - z) / 70)) * 0.75 + rnd() * 0.25
    plan.lanterns.push({ x, y, z, yaw, channel: Math.floor(rnd() * CHANNELS), mark: markOf(share) })
  }
  const posts = fires.filter((f) => f.kind === 'lantern')
  for (const p of posts) {
    const avenue = Math.abs(p.x) < AVENUE
    // over the avenue they look straight across it, so that two of them face each other
    const yaw = avenue ? (-Math.sign(p.x) * Math.PI) / 2 : p.yaw
    const k = p.scale
    const top = p.y + STEM.top
    plan.crooks.push({ x: p.x, z: p.z, foot: p.y + STEM.foot * k, top, yaw })
    hang(p.x + Math.sin(yaw) * STEM.out, top - STEM.drop, p.z + Math.cos(yaw) * STEM.out, yaw)
  }
  for (const a of posts) {
    if (a.x >= 0 || a.x < -AVENUE) continue
    const b = posts.find((q) => q.x > 0 && q.x < AVENUE && Math.abs(q.z - a.z) < 0.4)
    if (!b || b.x - a.x < SPAN.least || b.x - a.x > SPAN.most) continue
    const y = a.y + STEM.top + 0.1
    plan.chains.push({ from: { x: a.x, y, z: a.z }, to: { x: b.x, y, z: b.z } })
    for (const t of SPAN.at) hang(a.x + (b.x - a.x) * t, y - sagAt(t) - 0.02, a.z + (b.z - a.z) * t, 0)
  }
  for (const w of walls) hang(w.x + Math.sin(w.yaw) * BRACKET.out, w.y - BRACKET.drop, w.z + Math.cos(w.yaw) * BRACKET.out, w.yaw)
  return plan
}
