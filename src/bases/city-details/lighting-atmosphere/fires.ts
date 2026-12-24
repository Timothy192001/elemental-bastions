// Which fires get a real light, and how they flicker. Pure: no DOM, no Three.
//
// A city has forty-odd fires and a phone can pay for a handful of lights, so a fixed pool of lights goes to
// the fires that matter most from where the camera is. The pool never grows or shrinks (three.js compiles
// every material again when the number of lights changes) and a light only moves while it is dark.
import type { FireKind } from './places.ts'

export const FIRE_LIGHT: Readonly<Record<FireKind, { intensity: number; distance: number; flicker: number }>> = {
  brazier: { intensity: 27, distance: 17, flicker: 0.3 },
  lantern: { intensity: 15, distance: 11, flicker: 0.07 },
  hearth: { intensity: 30, distance: 15, flicker: 0.22 },
}

export const FIRE = {
  /** Lights start to fade here (metres from the camera) and are out at `far`. */
  near: 26,
  far: 40,
  /** A fire that already has a light keeps it until another is this much nearer. */
  keep: 0.8,
  /** Seconds to fade a light out or in when it changes fires. */
  fade: 0.35,
  /** How often the pool is dealt again, seconds. */
  every: 0.2,
} as const

/** A flame's brightness at a time: about 1, never far off, never the same twice in a while. The shader has the same. */
export function flicker(time: number, phase: number, depth: number): number {
  const t = time + phase * 7.3
  const slow = Math.sin(t * 2.7) * 0.4 + Math.sin(t * 6.1 + 1.7) * 0.35
  const fast = Math.sin(t * 13.7 + phase) * 0.25
  return 1 + (slow + fast) * depth
}

/** 1 near the camera, 0 past `FIRE.far`. */
export function reachLevel(distance: number): number {
  const t = Math.min(1, Math.max(0, (FIRE.far - distance) / (FIRE.far - FIRE.near)))
  return t * t * (3 - 2 * t)
}

interface FireSpot {
  x: number
  y: number
  z: number
  kind: FireKind
}

/** The fires (by place in the list) that get a light, most important first; at most `most`, `held` ones favoured. */
export function pickFires(
  fires: readonly Readonly<FireSpot>[],
  cam: Readonly<{ x: number; y: number; z: number }>,
  most: number,
  held: ReadonlySet<number>,
  /** False while the lanterns are out: they get no light then. */
  lampsLit = true,
): number[] {
  const scored: { i: number; d: number }[] = []
  for (let i = 0; i < fires.length; i++) {
    const f = fires[i]
    if (f.kind === 'lantern' && !lampsLit) continue
    let d = Math.hypot(f.x - cam.x, f.y - cam.y, f.z - cam.z)
    if (d >= FIRE.far) continue
    // a lantern lights less, so it has to be nearer to be worth one
    if (f.kind === 'lantern') d *= 1.2
    if (held.has(i)) d *= FIRE.keep
    scored.push({ i, d })
  }
  return scored
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .slice(0, most)
    .map((s) => s.i)
}

export interface LightSlot {
  /** The fire this light stands at (-1: none yet). */
  at: number
  /** 0..1; a slot changes fires only at 0. */
  level: number
}

export const newSlots = (count: number): LightSlot[] => Array.from({ length: count }, () => ({ at: -1, level: 0 }))

/** Steps the pool toward the wanted fires. */
export function stepSlots(slots: LightSlot[], wanted: readonly number[], dt: number): void {
  const step = dt / FIRE.fade
  const waiting = wanted.filter((i) => !slots.some((s) => s.at === i))
  for (const s of slots) {
    if (s.at >= 0 && wanted.includes(s.at)) {
      s.level = Math.min(1, s.level + step)
      continue
    }
    s.level = Math.max(0, s.level - step)
    if (s.level === 0) s.at = waiting.shift() ?? -1
  }
}
