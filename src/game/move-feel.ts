// Look plan Step 32: the movement feel numbers. `measureFeel` runs move.ts's own rules (no browser) and reports
// today's numbers; `MOVE_FEEL.target` holds the ranges from LOOK.md's movement paragraph and the plan, so later
// steps (33-36) can tune `MOVE` and see the numbers land. Nothing here changes how the game plays: the sprint
// factor moved here from game.ts unchanged. Print with `node --experimental-strip-types tools/move-feel.ts`.
import { FLIGHT, MOVE, makeMoveState, stepMove, type MoveIntent, type MoveState } from './move.ts'

export const MOVE_FEEL = {
  /** Sprint multiplies the run speed, including the Base runner. */
  sprint: 1.848,
  /** the step the measurements use (s) */
  dt: 1 / 120,
  /** target ranges [min, max] (seconds or metres); a number outside its range is what Steps 33-36 tune */
  target: {
    fullRun: [0.18, 0.25],
    fullSprint: [0.2, 0.35],
    stopSprint: [0.3, 0.4],
    // Keep the braking time. At 8.6 m/s run speed a full sprint now stops in 2.45 m.
    stopSprintDist: [0.9, 2.5],
    turn180: [0.25, 0.42],
    jumpHeight: [1.1, 1.5],
    airTime: [0.6, 0.85],
    dashDist: [4.5, 6.5],
    sidestepDist: [1.2, 2.6],
    rollDist: [3.5, 5],
    rollTime: [0.32, 0.5],
    footSlide: [0, 0.1],
  } as Record<string, readonly [number, number]>,
}

/** Step 35.2: uphill slower, downhill faster: `k` share at `deg` degrees, capped at `cap` either way. */
export const SLOPE_SPEED = { k: 0.15, deg: 20, cap: 0.22 }

/** Speed factor for moving along ground that rises `rise` metres per metre (negative = downhill). */
export function slopeSpeedK(rise: number): number {
  if (!Number.isFinite(rise)) return 1
  const a = Math.atan(rise) / ((SLOPE_SPEED.deg * Math.PI) / 180)
  return 1 - Math.max(-SLOPE_SPEED.cap, Math.min(SLOPE_SPEED.cap, a * SLOPE_SPEED.k))
}

export interface FeelNumbers {
  runSpeed: number
  sprintSpeed: number
  /** seconds from standing to 98% of run / sprint speed */
  fullRun: number
  fullSprint: number
  /** seconds and metres from a sprint to a stop (under 0.1 m/s) */
  stopSprint: number
  stopSprintDist: number
  /** seconds from a run one way to 98% of a run the other way */
  turn180: number
  /** metres and seconds of a standing jump (from the press, crouch included) */
  jumpHeight: number
  airTime: number
  doubleJumpHeight: number
  /** metres covered by a forward dash, a dodge tap (sidestep) and a held dodge (roll); roll seconds */
  dashDist: number
  sidestepDist: number
  rollDist: number
  rollTime: number
  /** flight top speed and fuel per element */
  flight: Record<string, { speed: number; seconds: number }>
}

const still = (): MoveIntent => ({ wantX: 0, wantZ: 0, jump: false, dodge: false, faceX: 0, faceZ: 1 })

function settle(s: MoveState, want: number, dt: number, until: (s: MoveState, t: number) => boolean, limit = 5): number {
  let t = 0
  while (t < limit) {
    stepMove(s, { ...still(), wantZ: want }, dt)
    t += dt
    if (until(s, t)) return t
  }
  return limit
}

/** Today's movement numbers at a run speed (m/s; a captain's `playerSpeed`). */
export function measureFeel(runSpeed: number): FeelNumbers {
  const dt = MOVE_FEEL.dt
  const sprintSpeed = runSpeed * MOVE_FEEL.sprint
  let s = makeMoveState()
  const fullRun = settle(s, runSpeed, dt, (m) => m.vz >= runSpeed * 0.98)
  s = makeMoveState()
  const fullSprint = settle(s, sprintSpeed, dt, (m) => m.vz >= sprintSpeed * 0.98)
  // stop from a sprint
  let dist = 0
  const stopSprint = settle(s, 0, dt, (m) => {
    dist += Math.abs(m.vz) * dt
    return Math.hypot(m.vx, m.vz) < 0.1
  })
  // reverse at a run
  s = makeMoveState()
  settle(s, runSpeed, dt, (m) => m.vz >= runSpeed * 0.999)
  const turn180 = settle(s, -runSpeed, dt, (m) => m.vz <= -runSpeed * 0.98)
  // a standing jump, then the double jump at its top
  s = makeMoveState()
  let top = 0
  let t = 0
  stepMove(s, { ...still(), jump: true }, dt)
  t += dt
  while (t < 3) {
    stepMove(s, still(), dt)
    t += dt
    top = Math.max(top, s.y)
    if (s.landed || (s.grounded && t > 0.2)) break
  }
  const jumpHeight = top
  const airTime = t
  s = makeMoveState()
  stepMove(s, { ...still(), jump: true }, dt)
  let peak = 0
  for (let i = 0; i < 360; i++) {
    stepMove(s, still(), dt)
    if (s.vy <= 0 && !s.grounded) break
  }
  const first = s.y
  stepMove(s, { ...still(), jump: true }, dt)
  for (let i = 0; i < 360 && !s.grounded; i++) {
    stepMove(s, still(), dt)
    peak = Math.max(peak, s.y)
  }
  const doubleJumpHeight = peak - first
  // dash, sidestep, roll: metres covered until each ends
  const travel = (it: MoveIntent, held: MoveIntent, done: (m: MoveState) => boolean): { d: number; t: number } => {
    const m = makeMoveState()
    let d = 0, tt = 0
    stepMove(m, it, dt)
    d += Math.hypot(m.vx, m.vz) * dt
    tt += dt
    while (tt < 2 && !done(m)) {
      stepMove(m, held, dt)
      d += Math.hypot(m.vx, m.vz) * dt
      tt += dt
    }
    return { d, t: tt }
  }
  const dash = travel({ ...still(), dash: true }, still(), (m) => m.dashT < 0)
  const side = travel({ ...still(), wantX: runSpeed, dodge: true, dodgeHeld: true }, { ...still(), dodgeHeld: false }, (m) => m.dodgeT < 0)
  const roll = travel({ ...still(), wantZ: runSpeed, dodge: true, dodgeHeld: true }, { ...still(), dodgeHeld: true }, (m) => m.dodgeT < 0)
  const flight: FeelNumbers['flight'] = {}
  for (const [el, f] of Object.entries(FLIGHT)) flight[el] = { speed: f.speed, seconds: f.duration }
  return {
    runSpeed,
    sprintSpeed,
    fullRun,
    fullSprint,
    stopSprint,
    stopSprintDist: dist,
    turn180,
    jumpHeight,
    airTime,
    doubleJumpHeight,
    dashDist: dash.d,
    sidestepDist: side.d,
    rollDist: roll.d,
    rollTime: roll.t,
    flight,
  }
}

/** Each measured number against its target: 'ok', 'low' or 'high'. */
export function feelReport(n: FeelNumbers): Record<string, { value: number; target: readonly [number, number]; verdict: 'ok' | 'low' | 'high' }> {
  const out: Record<string, { value: number; target: readonly [number, number]; verdict: 'ok' | 'low' | 'high' }> = {}
  for (const [k, range] of Object.entries(MOVE_FEEL.target)) {
    const v = (n as unknown as Record<string, number>)[k]
    if (typeof v !== 'number') continue
    out[k] = { value: v, target: range, verdict: v < range[0] ? 'low' : v > range[1] ? 'high' : 'ok' }
  }
  return out
}

// the ground numbers the measurements depend on, re-exported for the print tool
export const FEEL_INPUTS = { groundAccel: MOVE.groundAccel, groundDecel: MOVE.groundDecel, jumpSpeed: MOVE.jumpSpeed, gravity: MOVE.gravity, fallGravity: MOVE.fallGravity }
