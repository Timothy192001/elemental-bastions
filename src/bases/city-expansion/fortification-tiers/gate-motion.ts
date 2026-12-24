// How the War Gate moves. Pure: a small state stepped by seconds, and what it means for the leaves and the grille.
import { clamp } from '../../core/index.ts'
import type { GateKind } from './specs.ts'

export const GATE_MOTION = {
  /** Seconds the winch needs to lift the portcullis the whole way, and how unevenly its ratchet pulls. */
  lift: 3.6,
  ratchet: 14,
  /** Falling: metres a second squared over the whole lift's metres, and how much of a landing it gives back. */
  fall: 3.4,
  bounce: 0.16,
  /** Seconds the leaves take, and how far they swing (radians). */
  swing: 2.2,
  open: 1.72,
  /** A walker fits through once both parts are this far open. */
  passable: 0.75,
} as const

export interface GateState {
  kind: GateKind
  /** Whether it is on its way to open. */
  opening: boolean
  /** 0 down .. 1 up. Always 1 on a gate with no portcullis. */
  lift: number
  /** Per second; only while it falls. */
  liftSpeed: number
  /** 0 shut .. 1 wide open, in time; `leafAngle` eases it. */
  swing: number
}

export type GateEvent = 'lift' | 'lifted' | 'drop' | 'slam' | 'swing' | 'open' | 'shut'

export function makeGateState(kind: GateKind, open = false): GateState {
  return { kind, opening: open, lift: open || kind === 'leaves' ? 1 : 0, liftSpeed: 0, swing: open ? 1 : 0 }
}

/**
 * One tick toward open or shut. The leaves open as the grille clears them and shut behind it as it falls.
 * What happened comes back as events, for sound and dust.
 */
export function stepGate(s: GateState, open: boolean, dt: number): GateEvent[] {
  const events: GateEvent[] = []
  const t = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0
  s.opening = open
  if (s.kind === 'portcullis') {
    if (open && s.lift < 1) {
      if (s.lift === 0) events.push('lift')
      s.liftSpeed = 0
      // Pawl by pawl: quick at the pull, nearly still as it catches.
      const pull = 1 + 0.75 * Math.sin(s.lift * GATE_MOTION.ratchet * Math.PI * 2)
      s.lift = Math.min(1, s.lift + (t / GATE_MOTION.lift) * pull * 1.5)
      if (s.lift === 1) events.push('lifted')
    } else if (!open && (s.lift > 0 || s.liftSpeed !== 0)) {
      if (s.lift === 1 && s.liftSpeed === 0) events.push('drop')
      s.liftSpeed -= GATE_MOTION.fall * t
      s.lift += s.liftSpeed * t
      if (s.lift <= 0) {
        s.lift = 0
        if (s.liftSpeed < -0.5) {
          events.push('slam')
          s.liftSpeed *= -GATE_MOTION.bounce
        } else s.liftSpeed = 0
      }
    }
  }
  const goal = open && s.lift > 0.6 ? 1 : 0
  if (s.swing !== goal && (goal === 1 || !open)) {
    if (goal === 1 && s.swing === 0) events.push('swing')
    s.swing = clamp(s.swing + (goal ? 1 : -1) * (t / GATE_MOTION.swing), 0, 1)
    if (s.swing === 1) events.push('open')
    if (s.swing === 0) events.push('shut')
  }
  return events
}

/** Radians a leaf has turned: heavy to start, and settling at the end. */
export function leafAngle(s: Readonly<GateState>): number {
  const t = s.swing
  return GATE_MOTION.open * t * t * t * (t * (t * 6 - 15) + 10)
}

/** Whether a walker can go through. */
export function gatePassable(s: Readonly<GateState>): boolean {
  return s.lift >= GATE_MOTION.passable && s.swing >= GATE_MOTION.passable
}
