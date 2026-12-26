// Every number of the feature, and what can be reckoned without a scene (pure): where the tinker's brazier stands, when
// somebody's foot comes down, how the wind moves the wall cloth, what the city hums.
import type { FactionId, Rng } from '../../bases/core/index.ts'
import { pushOut, type Shape } from '../../bases/walker/index.ts'

export type Quality = 'low' | 'medium' | 'high'
export interface Spot { x: number; z: number }

// --- the brazier by the small market

export const BRAZIER = {
  /** its foot, and the room a walker needs round it (m) */
  radius: 0.42, room: 1.35, height: 0.95,
  /** where the coals lie (m) */
  coals: 0.9,
  /** sparks in the pool (a quarter of them rises all the time, the rest is for the coals' crackle) */
  sparks: { low: 72, medium: 104, high: 136 } as Readonly<Record<Quality, number>>,
  /** seconds between two crackles */
  crackle: [4, 9],
} as const

/** Tried in turn, x on the market's side: at the end of the row of stalls, clear of the cart's round and the building plots. */
export const SPOTS: readonly Spot[] = [{ x: 30.6, z: 16.9 }, { x: 30.9, z: 17.7 }, { x: 31.6, z: 20.4 }, { x: 29.6, z: 21.6 }, { x: 24.6, z: 13.2 }, { x: 24.6, z: 2.4 }]

/** The first place with room, off everybody's places and doors (`keep`); null where the yard is full. */
export function brazierSpot(side: number, shapes: readonly Shape[], keep: readonly Spot[]): Spot | null {
  for (const s of SPOTS) {
    const at = { x: s.x * side, z: s.z }
    const out = pushOut(shapes, at.x, at.z, BRAZIER.room)
    if (!out.free || Math.hypot(out.x - at.x, out.z - at.z) > 1e-3) continue
    if (keep.every((k) => Math.hypot(k.x - at.x, k.z - at.z) > BRAZIER.room)) return at
  }
  return null
}

// --- feet

export const FEET = {
  /** metres from one foot to the other, and how far off the middle line it comes down */
  step: 0.6, wide: 0.09, ahead: 0.2,
  /** slower than this they only shift about (m/s) */
  moving: 0.35,
  /** how hard, 0..1, for the thicker of the two running puffs: a stroller's own could not be seen at all */
  hard: 0.25,
  /** only this near the player (m) */
  near: { low: 13, medium: 20, high: 26 } as Readonly<Record<Quality, number>>,
} as const

/** Metres since somebody's last footfall, and which foot is next. */
export class Tread {
  private gone: number
  side: 1 | -1 = 1

  constructor(from = 0) {
    this.gone = from
  }

  /** True in the step a foot comes down; `side` is then the one that did. */
  step(speed: number, dt: number): boolean {
    if (!(speed > FEET.moving)) return false
    this.gone += speed * dt
    if (this.gone < FEET.step) return false
    this.gone %= FEET.step
    this.side = this.side === 1 ? -1 : 1
    return true
  }
}

// --- the wall banners

export const SWAY = {
  /** the clock goes round in this many seconds, and every wave a whole number of times */
  loop: 120,
  /** how far the hem stands out, as a share of how freely it hangs */
  deep: 0.13,
  /** a metre down the cloth it moves about half as freely as it could */
  stiff: 0.8,
  /** radians a metre down, turns a loop, share */
  waves: [[1.9, 34, 0.3], [4.6, 61, 0.2]],
  /** Reduce motion: the wind's pace */
  calm: 0.35,
} as const

const turns = (n: number): number => (n * Math.PI * 2) / SWAY.loop

/** Metres the cloth stands further out than it was made. Never under 0: there is a wall behind it. */
export function swayOut(down: number, phase: number, t: number): number {
  let w = 0.5
  SWAY.waves.forEach(([d, n, k], i) => { w += k * Math.sin(down * d - t * turns(n) + phase * (i + 1)) })
  return ((SWAY.deep * down * down) / (down + SWAY.stiff)) * w
}

const f = (v: number): string => v.toFixed(5)
/** The same on the graphics card: x is how far out, y how much more a metre further down. */
export const SWAY_GLSL = /* glsl */ `
attribute vec4 aHang; // the way it faces (x, z), metres under its pole, its own number
uniform float uHang;
vec2 ebalSway() {
  float d = aHang.z;
  vec2 w = vec2(0.5, 0.0);
  float q;
${SWAY.waves.map(([d, n, k], i) => `  q = d * ${f(d)} - uHang * ${f(turns(n))} + aHang.w * ${f(i + 1)};
  w += ${f(k)} * vec2(sin(q), ${f(d)} * cos(q));`).join('\n')}
  float far = d + ${f(SWAY.stiff)};
  float free = ${f(SWAY.deep)} * d * d / far;
  return vec2(free * w.x, free * w.y + ${f(SWAY.deep)} * d * (d + ${f(SWAY.stiff * 2)}) / (far * far) * w.x);
}
`

// --- the hum

export interface Hum {
  /** what is sung (Hz): out of the scale the game's music is in, D E-flat G A C */
  notes: readonly number[]
  /** the vowel: two resonances (Hz) */
  vowel: readonly [number, number]
  /** seconds to swell, to hold and to fade */
  breath: readonly [number, number, number]
  gain: number
}

/** A few people humming at their work, each faction in its own register. Far quieter than the wind over the walls. */
export const HUMS: Readonly<Record<FactionId, Hum>> = {
  stone: { notes: [73.42, 98, 110, 130.81], vowel: [280, 620], breath: [2.4, 3.6, 3], gain: 0.05 },
  flame: { notes: [98, 110, 146.83, 155.56], vowel: [430, 840], breath: [1.5, 2.6, 2.2], gain: 0.045 },
  tide: { notes: [146.83, 196, 220, 261.63], vowel: [340, 900], breath: [2.8, 2.4, 3.4], gain: 0.045 },
  gale: { notes: [220, 261.63, 293.66, 392], vowel: [620, 1180], breath: [1.8, 2, 3], gain: 0.035 },
}
/** Seconds of quiet between two phrases. */
export const REST = [2, 7] as const

export interface Phrase { low: number; high: number; seconds: number }

/** The next phrase, into `out`: two of the notes, never the same upper one twice running. */
export function nextPhrase(hum: Hum, rnd: Rng, out: Phrase): Phrase {
  const { notes, breath } = hum
  let i = 1 + Math.floor(rnd() * (notes.length - 1))
  if (notes[i] === out.high) i = 1 + (i % (notes.length - 1))
  out.low = notes[0]
  out.high = notes[i]
  out.seconds = breath[0] + breath[1] + breath[2] + REST[0] + rnd() * (REST[1] - REST[0])
  return out
}
