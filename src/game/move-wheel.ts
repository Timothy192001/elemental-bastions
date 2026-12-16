/**
 * The move wheel, pure: hold the Moves button (phone), Z (keyboard) or D-pad left / Share (controller) and a ring of every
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
 * The wheel on a controller (Tim, 13 Dec: "the same controls as the iPhone ... easier to cycle through the wheel";
 * since 14 Dec D-pad left / right also step through the attack moves). Hold D-pad left: the wheel opens; point either
 * stick at a move and let go to put it on its button. A quick tap of D-pad left still steps back one move (`back`).
 * Share / View opens it to browse: point or step round with LB / RB (or D-pad up / down), A picks, B closes.
 */
export const PAD_WHEEL = {
  /** D-pad left held this long (s) opens the wheel; let go sooner and it steps back one move */
  holdOpen: 0.28,
} as const

export interface PadWheelIn {
  /** D-pad left held, and pressed this frame */
  hold: boolean
  pressed: boolean
  /** Share / View pressed this frame: open (or close) the wheel to browse */
  toggle: boolean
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
  /** opened to browse (Share / View): stays open until a pick or close */
  tap: boolean
  /** D-pad left is down and the wheel not open yet: a tap or a hold? */
  pending: boolean
  /** seconds D-pad left has been held */
  held: number
  hot: number
}

export type PadWheelEvent =
  | { kind: 'open' }
  | { kind: 'tap' }
  | { kind: 'back' }
  | { kind: 'hot'; i: number }
  | { kind: 'pick'; i: number }
  | { kind: 'close' }

export function newPadWheel(): PadWheelState {
  return { open: false, tap: false, pending: false, held: 0, hot: -1 }
}

/** One frame of the controller's wheel (`items`: the moves on it). Returns what happened (several can, in order). */
export function stepPadWheel(s: PadWheelState, inp: PadWheelIn, dt: number, items: readonly WheelItem[]): PadWheelEvent[] {
  const out: PadWheelEvent[] = []
  const n = items.length
  if (!s.open) {
    if (inp.toggle && n > 0) {
      s.open = true
      s.tap = true
      s.pending = false
      s.hot = -1
      out.push({ kind: 'open' }, { kind: 'tap' })
      return out
    }
    if (inp.pressed) {
      s.pending = true
      s.held = 0
      return out
    }
    if (!s.pending) return out
    if (!inp.hold) {
      // a quick tap: one move back, as before the wheel
      s.pending = false
      out.push({ kind: 'back' })
      return out
    }
    s.held += dt
    if (s.held >= PAD_WHEEL.holdOpen && n > 0) {
      s.pending = false
      s.open = true
      s.tap = false
      s.hot = -1
      out.push({ kind: 'open' })
    }
    return out
  }
  const close = () => {
    s.open = false
    s.tap = false
    s.pending = false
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
    if (inp.cancel) {
      close()
      return out
    }
    if (!inp.hold) {
      if (s.hot >= 0) {
        const i = s.hot
        close()
        out.push({ kind: 'pick', i })
      } else close()
    }
    return out
  }
  if (inp.cancel || inp.toggle) {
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
