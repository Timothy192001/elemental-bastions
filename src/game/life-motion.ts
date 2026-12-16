// Lifelike movement details (Tim 13 Dec: "work on the minor details of the movement to make it look life
// like"), pure. captain.ts turns these numbers into bone turns.
//
// - Exertion: sprinting and fighting wind a captain; it recovers slowly once it eases off.
// - Winded breathing: the breath quickens and deepens with exertion, the shoulders heave, and a winded
//   captain standing still hunches forward a little (the head stays level).
// - The head leads a turn: a runner looks where it is turning a moment before the body gets there.
// - Postural sway: nobody stands perfectly still; the body sways a centimetre or so over its feet.

export const LIFE = {
  exert: {
    runFrom: 4.8, // m/s: below this (walking, an easy jog) nothing builds
    sprintAt: 7.4, // m/s: full rate here
    run: 0.07, // a second, sprinting flat out (about 14 s of sprinting winds you fully)
    fight: 0.05, // a second, striking / casting / charging
    hurt: 0.08, // a second, staggered or knocked about
    recover: 0.075, // a second standing (about 13 s from full to nothing)
    recoverMoving: 0.035, // a second walking or jogging easily
    max: 1,
  },
  breath: {
    fastest: 0.38, // the breath period at full exertion, as a share of the calm one (3.2 s -> 1.2 s)
    deeper: 1.2, // extra depth at full exertion (x2.2)
    moving: 0.55, // share of the winded breath still shown on the move (the run's own motion hides the rest)
    hunch: 0.085, // radians the spine folds forward when winded, standing
    hunchFrom: 0.35, // exertion where the hunch starts
    headBack: 0.6, // share of the hunch the head turns back (eyes stay on the horizon)
  },
  lead: {
    time: 0.16, // seconds of turning the head looks ahead
    max: 0.32, // radians at most
    fromSpeed: 1, // m/s: full lead from here
    standing: 0.55, // share of the lead turning on the spot (the feet step round after the head)
    neck: 0.4, // share of the lead on the neck, the rest on the head
  },
  tired: {
    runFrom: 3.2, // m/s: a tired body shows it from a jog up
    head: 0.1, // radians the head pokes forward (the neck turns it back up: the chin leads)
    shoulders: 0.07, // radians the shoulders ride up
    lean: 0.05, // radians more trunk lean
    pump: 0.22, // share of the arm swing lost (loose, low arms)
  },
  blink: {
    gap: [3, 6] as const, // seconds between blinks, calm
    effort: 1.3, // blinks come this much more often at full exertion
    fighting: 0.5, // ... and this much more often in a fight
    startle: 0.05, // seconds after a hit before the startle blink
  },
  sway: {
    fore: 0.009, // metres front to back
    side: 0.006, // metres side to side
    periods: [6.1, 8.7, 3.3] as const, // seconds; never quite repeating
  },
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))

export interface ExertInput {
  speed: number
  grounded: boolean
  fighting: boolean // striking, casting, charging, blocking a blow
  hurt: boolean
}

/** Steps a captain's exertion (0..1). */
export function stepExertion(e: number, dt: number, inp: ExertInput): number {
  if (dt <= 0) return e
  const X = LIFE.exert
  const run = inp.grounded ? clamp((inp.speed - X.runFrom) / (X.sprintAt - X.runFrom), 0, 1) : 0
  const gain = run * X.run + (inp.fighting ? X.fight : 0) + (inp.hurt ? X.hurt : 0)
  if (gain > 0) return clamp(e + gain * dt, 0, X.max)
  const rec = inp.speed < 0.3 ? X.recover : X.recoverMoving
  return Math.max(0, e - rec * dt)
}

/** How much faster the breath runs (a divisor of the calm period). */
export function breathRate(exert: number): number {
  return 1 + (1 / LIFE.breath.fastest - 1) * clamp(exert, 0, 1)
}

/** How much deeper each breath is. */
export function breathDepth(exert: number): number {
  return 1 + LIFE.breath.deeper * clamp(exert, 0, 1)
}

/** The forward fold of a winded captain standing still (radians). */
export function windedHunch(exert: number): number {
  const B = LIFE.breath
  const k = clamp((exert - B.hunchFrom) / (1 - B.hunchFrom), 0, 1)
  return B.hunch * k * k * (3 - 2 * k)
}

/** How far the head looks into a turn (radians, + = to the body's left), from the turn rate (rad/s). */
export function headLead(turnRate: number, speed: number): number {
  const L = LIFE.lead
  const on = L.standing + (1 - L.standing) * clamp(speed / L.fromSpeed, 0, 1)
  return clamp(turnRate * L.time, -L.max, L.max) * on
}

/** The body's sway over its feet (metres forward, metres to the body's left) at time t; `seed` offsets it. */
export function postureSway(t: number, seed: number): [number, number] {
  const S = LIFE.sway
  const [p1, p2, p3] = S.periods
  const a = (2 * Math.PI) / p1
  const b = (2 * Math.PI) / p2
  const c = (2 * Math.PI) / p3
  const fore = (S.fore * (Math.sin(t * a + seed) + 0.45 * Math.sin(t * c + seed * 2.3))) / 1.45
  const side = (S.side * (Math.sin(t * b + seed * 1.7) + 0.4 * Math.sin(t * c * 1.3 + seed))) / 1.4
  return [fore, side]
}

// Each captain's own manner, so a group of them never moves as clones: a slightly forward or upright
// carriage, a head carried a touch to one side, a bigger or smaller arm swing, its own breathing pace and
// sway. Small on purpose (never the stride's timing: that would make the feet skate).
export const PERSONA = {
  lean: 0.045, // radians of carriage, forward (+) or upright (-), at most
  tilt: 0.05, // radians of head tilt either way, at most
  pump: [0.85, 1.15] as const, // arm swing multiplier
  breath: [0.85, 1.2] as const, // breath pace multiplier
  sway: [0.7, 1.4] as const, // postural sway multiplier
}

export interface Persona {
  lean: number
  tilt: number
  pump: number
  breath: number
  sway: number
}

/** A captain's manner from a seed (the same seed gives the same manner). */
export function persona(seed: number): Persona {
  let x = Math.floor(Math.abs(seed) * 2654435761) % 2147483647 || 1
  const r = () => (x = (x * 48271) % 2147483647) / 2147483647
  const between = (a: readonly [number, number]) => a[0] + (a[1] - a[0]) * r()
  return {
    lean: (r() * 2 - 1) * PERSONA.lean,
    tilt: (r() * 2 - 1) * PERSONA.tilt,
    pump: between(PERSONA.pump),
    breath: between(PERSONA.breath),
    sway: between(PERSONA.sway),
  }
}

export interface TiredRun {
  head: number // radians the neck pokes forward
  shoulders: number // radians the shoulders ride up
  lean: number // radians of extra trunk lean
  pump: number // arm swing multiplier (below 1)
}

/** How a winded runner carries itself (all 0 / 1 when fresh or standing). */
export function tiredRun(exert: number, speed: number): TiredRun {
  const T = LIFE.tired
  const k = clamp(exert, 0, 1) * clamp((speed - T.runFrom) / 1.5, 0, 1)
  return { head: T.head * k, shoulders: T.shoulders * k, lean: T.lean * k, pump: 1 - T.pump * k }
}

/** Seconds to the next blink: quicker with exertion and in a fight; `u` is a 0..1 roll. */
export function blinkGap(exert: number, fighting: boolean, u: number): number {
  const B = LIFE.blink
  const base = B.gap[0] + (B.gap[1] - B.gap[0]) * clamp(u, 0, 1)
  return base / (1 + B.effort * clamp(exert, 0, 1) + (fighting ? B.fighting : 0))
}
