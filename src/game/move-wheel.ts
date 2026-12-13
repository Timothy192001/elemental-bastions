/**
 * The move wheel, pure: hold the Moves button (phone), Z (keyboard) or D-pad left (controller) and a ring of every
 * element move shows; push toward one and let go to put it on its button. Attack-button moves fill the top half,
 * skill-button moves the bottom half, so a move is always found in the same place.
 */
export const WHEEL = {
  /** a drag shorter than this (px) picks nothing (let go there to cancel, or tap a move) */
  dead: 26,
  /** a press shorter than this (s) leaves the wheel open to tap a move */
  tapOpen: 0.25,
  /** the world runs at this speed while the wheel is open (never stops: other fighters still move) */
  slow: 0.35,
  /** controller: stick push that counts */
  stickDead: 0.45,
} as const

export type WheelItem = { key: string; button: 'attack' | 'skill'; name: string; on: boolean }

/** Screen angle (radians, 0 = right, clockwise with y down) of item i of n: attack items over the top, skill underneath. */
export function wheelAngle(i: number, items: readonly WheelItem[]): number {
  const att = items.filter((x) => x.button === 'attack').length
  const sk = items.length - att
  if (i < att) {
    // the top half, from the left (180°) round to the right (360°)
    return Math.PI + (Math.PI * (i + 0.5)) / att
  }
  const j = i - att
  // the bottom half, from the right (0°) round to the left (180°)
  return (Math.PI * (j + 0.5)) / Math.max(1, sk)
}

/** The item a drag of (dx, dy) points at (screen pixels, y down), or -1 inside the dead zone. */
export function wheelPick(dx: number, dy: number, items: readonly WheelItem[], dead: number = WHEEL.dead): number {
  if (!items.length || Math.hypot(dx, dy) < dead) return -1
  const a = Math.atan2(dy, dx)
  let best = -1
  let bestD = Infinity
  for (let i = 0; i < items.length; i++) {
    let d = Math.abs(a - wheelAngle(i, items)) % (Math.PI * 2)
    if (d > Math.PI) d = Math.PI * 2 - d
    if (d < bestD) {
      bestD = d
      best = i
    }
  }
  return best
}

/** Where item i sits on a wheel of radius r round (0, 0). */
export function wheelSpot(i: number, items: readonly WheelItem[], r: number): { x: number; y: number } {
  const a = wheelAngle(i, items)
  return { x: Math.cos(a) * r, y: Math.sin(a) * r }
}

/**
 * The wheel on a controller (Tim, 13 Dec: "the same controls as the iPhone ... easier to cycle through the wheel").
 * Like the phone's Moves button: hold D-pad left, point either stick at a move, let go to put it on its button.
 * A quick tap leaves it open instead: point with a stick or step round with LB / RB (or D-pad up / down), A picks,
 * B or D-pad left closes.
 */
export interface PadWheelIn {
  /** D-pad left held, and pressed this frame */
  hold: boolean
  pressed: boolean
  /** the stronger stick (x right, y down), -1..1 */
  sx: number
  sy: number
  /** a step round the ring this frame: +1 clockwise, -1 back */
  step: number
  /** A pressed / B pressed this frame */
  confirm: boolean
  cancel: boolean
}

export interface PadWheelState {
  open: boolean
  /** opened by a tap: stays open until a pick or close */
  tap: boolean
  /** seconds the open press has been held */
  held: number
  hot: number
}

export type PadWheelEvent = { kind: 'open' } | { kind: 'tap' } | { kind: 'hot'; i: number } | { kind: 'pick'; i: number } | { kind: 'close' }

export function newPadWheel(): PadWheelState {
  return { open: false, tap: false, held: 0, hot: -1 }
}

/** One frame of the controller's wheel (`items`: the moves on it). Returns what happened (several can, in order). */
export function stepPadWheel(s: PadWheelState, inp: PadWheelIn, dt: number, items: readonly WheelItem[]): PadWheelEvent[] {
  const out: PadWheelEvent[] = []
  const n = items.length
  if (!s.open) {
    if (inp.pressed && n > 0) {
      s.open = true
      s.tap = false
      s.held = 0
      s.hot = -1
      out.push({ kind: 'open' })
    }
    return out
  }
  const close = () => {
    s.open = false
    s.tap = false
    s.hot = -1
    out.push({ kind: 'close' })
  }
  const hot = (i: number) => {
    if (i === s.hot) return
    s.hot = i
    out.push({ kind: 'hot', i })
  }
  // a stick pushed far enough points at a move
  if (Math.hypot(inp.sx, inp.sy) >= WHEEL.stickDead) hot(wheelPick(inp.sx * 100, inp.sy * 100, items, 1))
  if (inp.step !== 0 && n > 0) hot(s.hot < 0 ? (inp.step > 0 ? 0 : n - 1) : (((s.hot + inp.step) % n) + n) % n)
  if (!s.tap) {
    s.held += dt
    if (inp.cancel) {
      close()
      return out
    }
    if (!inp.hold) {
      if (s.hot >= 0) {
        const i = s.hot
        close()
        out.push({ kind: 'pick', i })
      } else if (s.held < WHEEL.tapOpen) {
        s.tap = true
        out.push({ kind: 'tap' })
      } else close()
    }
    return out
  }
  if (inp.cancel || inp.pressed) {
    close()
    return out
  }
  if (inp.confirm && s.hot >= 0) {
    const i = s.hot
    close()
    out.push({ kind: 'pick', i })
  }
  return out
}
