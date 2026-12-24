// When each lamp of the city catches and how it burns. Pure.
import { clamp, makeRng } from '../../core/index.ts'
import { mod } from './phases.ts'

/** `window` is lamplight behind panes; the rest are open or caged fire. */
export type LampKind = 'brazier' | 'torch' | 'lantern' | 'window'

export const LAMP_KINDS: readonly LampKind[] = ['brazier', 'torch', 'lantern', 'window']

export const IGNITE = {
  /** Darkness at which the first and the last lamp are lit: the lamplighters walk from one end of the city to the other. */
  first: 0.3,
  last: 0.8,
  /** How far one lamp is off its turn. */
  stray: 0.07,
  /** A lamp goes out at this much less darkness than it was lit at, so none flickers on the line. */
  hold: 0.1,
  /** Seconds to burn up / to die down. */
  up: { brazier: 1.1, torch: 0.6, lantern: 0.5, window: 1.6 },
  down: { brazier: 2.6, torch: 1.4, lantern: 0.7, window: 0.9 },
  /** The burst as oil or pitch catches: how much brighter, and for how long (s). */
  flare: { brazier: 0.9, torch: 0.7, lantern: 0.25, window: 0 },
  flareTime: 2.4,
  /** How much the light wavers. */
  waver: { brazier: 0.2, torch: 0.24, lantern: 0.07, window: 0.03 },
  /** Windows nobody is behind; and when the others go to bed (from .. to, hours past midnight may be negative). */
  empty: 0.16,
  bedtime: [-2.2, 3.2],
} as const

export interface Lamp {
  kind: LampKind
  /** The darkness it is lit at; above 1 for a window that stays dark. */
  at: number
  /** Hour a window goes dark, -2.2 (21:48) .. 3.2; null for fire, which burns till morning. */
  bed: number | null
  phase: number
  on: boolean
  level: number
  /** Seconds since it caught. */
  since: number
}

/** `order` 0..1 is the lamp's place on the lamplighters' round. */
export function makeLamp(kind: LampKind, order: number, seed: number): Lamp {
  const r = makeRng(seed)
  const at = IGNITE.first + (IGNITE.last - IGNITE.first) * clamp(order, 0, 1) + (r() - 0.5) * 2 * IGNITE.stray
  const window = kind === 'window'
  const [from, to] = IGNITE.bedtime
  const dark = window && r() < IGNITE.empty
  return { kind, at: dark ? 2 : at, bed: window ? from + (to - from) * r() : null, phase: r() * 100, on: false, level: 0, since: 99 }
}

/** Whether a lamp should be burning. */
export function wantsLight(lamp: Lamp, darkness: number, hour: number): boolean {
  if (darkness < lamp.at - (lamp.on ? IGNITE.hold : 0)) return false
  if (lamp.bed === null) return true
  // from noon to noon, so that an evening is one stretch of numbers
  return mod(hour + 12, 24) - 12 < lamp.bed
}

/** Steps a lamp; true if it caught in this step. */
export function stepLamp(lamp: Lamp, darkness: number, hour: number, dt: number): boolean {
  const want = wantsLight(lamp, darkness, hour)
  const caught = want && !lamp.on
  if (caught) lamp.since = 0
  lamp.on = want
  lamp.since += dt
  const pace = want ? IGNITE.up[lamp.kind] : IGNITE.down[lamp.kind]
  lamp.level += ((want ? 1 : 0) - lamp.level) * (1 - Math.exp((-3 * dt) / pace))
  if (!want && lamp.level < 0.004) lamp.level = 0
  return caught
}

/** Puts a lamp straight where it belongs, with no lighting to watch: as a city is loaded. */
export function settleLamp(lamp: Lamp, darkness: number, hour: number): void {
  lamp.on = wantsLight(lamp, darkness, hour)
  lamp.level = lamp.on ? 1 : 0
  lamp.since = 99
}

/** How bright a lamp is now: 0 out, about 1 burning, more as it catches. */
export function lampLight(lamp: Lamp, time: number): number {
  if (lamp.level <= 0) return 0
  const t = time + lamp.phase
  // three waves that never line up, and a slow one that lets it sink now and then
  const w = Math.sin(t * 11.3) * 0.32 + Math.sin(t * 17.9 + 1.3) * 0.25 + Math.sin(t * 6.1 + 0.7) * 0.28 + Math.sin(t * 1.37) * 0.15
  const flare = IGNITE.flare[lamp.kind] * Math.exp((-3 * lamp.since) / IGNITE.flareTime)
  return lamp.level * (1 + IGNITE.waver[lamp.kind] * w + flare)
}
