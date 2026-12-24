// What the drawing side needs from the traps. Pure: how each trap looks right now, as plain numbers, and where to hand it.
import { clamp } from '../../../core/index.ts'
import { TRAPS, type Trap, type TrapEvent, type TrapField } from './traps.ts'

export interface TrapLook {
  /** 0 = shut, or under the ground; 1 = pit open, spikes up, ice spread, mine burst. */
  open: number
  /** How brightly the element shows, 0-1. */
  glow: number
  /** 1 = there, 0 = nothing left to draw. */
  opacity: number
  /** Metres to draw it at: the plate before it goes off, the blast after. */
  radius: number
}

export const TRAP_LOOK = {
  /** Seconds to open once it goes off. */
  opens: 0.12,
  /** Seconds a spent trap still stands, then takes to go. */
  stays: 1.5,
  fades: 1.5,
  /** Glow of an armed trap: how low, how much it breathes, and how fast (rad/s). */
  armed: { low: 0.18, breath: 0.08, rate: 2.4 },
} as const

export function trapLook(trap: Trap, out: TrapLook): TrapLook {
  const spec = TRAPS[trap.kind]
  const { armed, opens, stays, fades } = TRAP_LOOK
  const { phase, t } = trap
  out.opacity = 1
  out.open = 0
  out.radius = spec.trigger
  if (phase === 'arming') {
    out.glow = armed.low * clamp(t / spec.arm, 0, 1)
  } else if (phase === 'armed') {
    out.glow = armed.low + armed.breath * Math.sin(t * armed.rate)
  } else if (phase === 'triggered') {
    out.glow = armed.low + (1 - armed.low) * clamp(t / spec.fuse, 0, 1)
  } else {
    out.radius = spec.radius
    out.open = phase === 'spent' && spec.lasts ? 1 : clamp(t / opens, 0, 1)
    const gone = phase === 'spent' ? clamp((t - stays) / fades, 0, 1) : 0
    out.opacity = 1 - gone
    out.glow = phase === 'active' ? 1 : 1 - clamp(t / stays, 0, 1)
  }
  return out
}

/** What a trap renderer implements. */
export interface TrapVisuals<Id extends string | number = string | number> {
  /** Each trap still to be seen, every tick. `look` is one object used again: do not keep it. */
  draw(trap: Trap, look: Readonly<TrapLook>): void
  /** Bursts, sounds, hit sparks. */
  event?(e: TrapEvent<Id>): void
}

const look: TrapLook = { open: 0, glow: 0, opacity: 0, radius: 0 }

/** Hands one tick to the renderer: first what happened (the list `stepTraps` returned), then how every trap looks. */
export function showTraps<Id extends string | number>(
  field: TrapField<Id>, events: readonly TrapEvent<Id>[], visuals: TrapVisuals<Id>,
): void {
  if (visuals.event) for (const e of events) visuals.event(e)
  for (const trap of field.traps) if (trapLook(trap, look).opacity > 0) visuals.draw(trap, look)
}
