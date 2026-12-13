// Simple phone controls (three buttons): pure rules for reading a press on a touch button as a tap,
// a hold or a swipe. Kept apart from input.ts so it can be tested in node.
//
// Punch:   tap = punch, hold = charge a bend (unchanged, decided by the game).
// Element: tap = fire the chosen move (hold keeps the flamethrower burning), swipe up = next move,
//          swipe down = previous move.
// Jump:    tap = jump, hold = jump and keep holding (flight), swipe left / right = dodge that way
//          (keep holding to roll), swipe up = dash (stick pulled back = dash backward),
//          swipe down = block for as long as the finger stays down (a well-timed one parries).

export const GESTURE = {
  /** Screen pixels the finger moves before a press counts as a swipe. */
  swipe: 22,
  /** Seconds a still finger stays down before a press counts as a hold. Shorter = snappier jumps. */
  hold: 0.1,
} as const

export type Swipe = 'up' | 'down' | 'left' | 'right'
/** 'wait' = not decided yet (the finger is still down, has not moved far and has not been held long). */
export type Gesture = 'wait' | 'tap' | 'hold' | Swipe

/**
 * What a press is so far. dx / dy: finger movement in screen pixels since it went down (dy grows
 * downward). held: seconds since it went down. released: the finger has just been lifted.
 * A swipe wins over a hold or a tap once it is far enough, whichever came first in the finger's path.
 */
export function readGesture(dx: number, dy: number, held: number, released: boolean): Gesture {
  if (Math.hypot(dx, dy) >= GESTURE.swipe) return swipeDir(dx, dy)
  if (released) return 'tap'
  if (held >= GESTURE.hold) return 'hold'
  return 'wait'
}

/** The main direction of a movement on screen. */
export function swipeDir(dx: number, dy: number): Swipe {
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left'
  return dy > 0 ? 'down' : 'up'
}

/** What the Jump button does for a gesture in simple controls. */
export type JumpAct = 'jump' | 'dodgeLeft' | 'dodgeRight' | 'dash' | 'block' | null
export function jumpAct(g: Gesture): JumpAct {
  switch (g) {
    case 'tap':
    case 'hold':
      return 'jump'
    case 'left':
      return 'dodgeLeft'
    case 'right':
      return 'dodgeRight'
    case 'up':
      return 'dash'
    case 'down':
      return 'block'
    case 'wait':
      return null
  }
}

/** What the element button does for a gesture in simple controls. */
export type ElementAct = 'fire' | 'next' | 'prev' | null
export function elementAct(g: Gesture): ElementAct {
  switch (g) {
    case 'tap':
    case 'hold':
      return 'fire'
    case 'up':
      return 'next'
    case 'down':
      return 'prev'
    case 'left':
    case 'right':
    case 'wait':
      return null
  }
}

/**
 * Look plan Step 40.1: a touch on the look area. A tap (moved under `tap` px, under `tapTime` s) locks on to the
 * foe under it or lets go; a quick sideways flick (over `flick` px in under `flickTime` s, mostly sideways)
 * switches the target; anything else is just looking.
 */
export const LOOK_TOUCH = { tap: 12, tapTime: 0.25, flick: 55, flickTime: 0.22 }
export type LookTouch = 'tap' | 'left' | 'right' | 'look'
export function readLookTouch(dx: number, dy: number, seconds: number, travelled: number): LookTouch {
  if (travelled < LOOK_TOUCH.tap && seconds < LOOK_TOUCH.tapTime) return 'tap'
  if (seconds < LOOK_TOUCH.flickTime && Math.abs(dx) >= LOOK_TOUCH.flick && Math.abs(dx) > 2 * Math.abs(dy)) return dx > 0 ? 'right' : 'left'
  return 'look'
}

// combat-depth 11: the Punch button with Simple phone controls (D13): tap = light, swipe up = heavy, hold = bend
// (charge a bend, as before). Read by heavy-input.ts (the swipe) and game.ts (the rest stays on `attack`).
export type PunchAct = 'light' | 'heavy' | 'bend' | null

export function punchAct(g: Gesture): PunchAct {
  switch (g) {
    case 'tap':
      return 'light'
    case 'up':
      return 'heavy'
    case 'hold':
      return 'bend'
    default:
      return null
  }
}
