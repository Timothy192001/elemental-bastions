/** Pure flight polish (look plan Step 47): the take-off kick, bank and pitch in flight, the speed streak,
 *  Air's glide bob, and the tumble when the flight meter runs out. Kinds as in move.ts FLIGHT:
 *  jet (Fire), spout (Water), surf (Earth's slab), glide (Air). */

export type FlightLook = 'jet' | 'spout' | 'surf' | 'glide'

export const FLIGHT_FEEL = {
  /** take-off: seconds of the launch pose before full flight */
  takeoff: 0.2,
  /** the launch pose per kind: pitch (rad, + forward), drop (m, the body dips then rises), spin (turns, Air spins up) */
  launch: {
    jet: { pitch: -0.32, drop: 0.12, spin: 0 }, // jets kick down: leans back over the flames
    spout: { pitch: 0.05, drop: -0.1, spin: 0 }, // the spout lifts: stands tall
    surf: { pitch: 0.18, drop: 0.22, spin: 0 }, // the pillar bursts: a crouch and a push
    glide: { pitch: 0, drop: 0.05, spin: 1 }, // spins up into the wind
  } as Record<FlightLook, { pitch: number; drop: number; spin: number }>,
  /** bank into turns: rad of roll per rad/s of turning at `bankSpeed` m/s, up to `bankMax` (25 deg) */
  bankPer: 0.22,
  bankSpeed: 9,
  bankMax: (25 * Math.PI) / 180,
  bankEase: 5,
  /** pitch with climb and dive: rad per m/s of vertical speed (diving leans forward), capped */
  pitchPer: 0.045,
  pitchMax: 0.3,
  /** the speed streak: only above this share of the flight's top speed */
  trailFrom: 0.8,
  trailRate: 18,
  /** Air's glide: bob height (m) and rate (Hz); skims spray over water below `skim` m */
  bob: 0.07,
  bobHz: 0.9,
  skim: 2.2,
  skimRate: 30,
  /** running out of meter: a tumble forward this long, this far round (rad) */
  tumble: 0.55,
  tumbleTurn: 1.25,
}

/** 0..1 through the take-off; 1 once it is done. */
export function takeoffShare(flightT: number): number {
  return Math.max(0, Math.min(1, flightT / FLIGHT_FEEL.takeoff))
}

/** The launch pose's weight: rises fast, eases out by the end of the take-off (0 before and after). */
export function launchWeight(flightT: number): number {
  if (flightT < 0 || flightT >= FLIGHT_FEEL.takeoff) return 0
  const u = takeoffShare(flightT)
  return Math.sin(Math.PI * u) * (1 - 0.3 * u)
}

/** Air's spin-up: the turn (rad) at this point of the take-off; a whole number of turns at the end. */
export function launchSpin(kind: FlightLook, flightT: number): number {
  const turns = FLIGHT_FEEL.launch[kind].spin
  if (!turns || flightT < 0 || flightT >= FLIGHT_FEEL.takeoff) return 0
  const u = takeoffShare(flightT)
  return Math.PI * 2 * turns * u * u * (3 - 2 * u)
}

/** Roll (rad, + = right side down) for a yaw rate (rad/s, + = turning right) at a speed. */
export function bankFor(turnRate: number, speed: number): number {
  const k = Math.min(1, Math.max(0, speed) / FLIGHT_FEEL.bankSpeed)
  const b = turnRate * FLIGHT_FEEL.bankPer * 4 * k
  return Math.max(-FLIGHT_FEEL.bankMax, Math.min(FLIGHT_FEEL.bankMax, b))
}

/** Extra forward pitch (rad) from vertical speed: a dive leans in, a climb leans back. */
export function pitchFor(vy: number): number {
  return Math.max(-FLIGHT_FEEL.pitchMax, Math.min(FLIGHT_FEEL.pitchMax, -vy * FLIGHT_FEEL.pitchPer))
}

/** Streak strength 0..1 from speed against the flight's top speed (nothing below `trailFrom`). */
export function trailLevel(speed: number, top: number): number {
  if (top <= 0) return 0
  const u = speed / top
  return Math.max(0, Math.min(1, (u - FLIGHT_FEEL.trailFrom) / (1 - FLIGHT_FEEL.trailFrom)))
}

/** Air's glide bob (m) at time t. */
export function glideBob(t: number): number {
  return FLIGHT_FEEL.bob * Math.sin(t * Math.PI * 2 * FLIGHT_FEEL.bobHz)
}

/** The tumble's forward turn (rad) t seconds after the meter ran out; 0 when over. Over the top and back. */
export function tumbleAngle(t: number): number {
  if (t < 0 || t >= FLIGHT_FEEL.tumble) return 0
  const u = t / FLIGHT_FEEL.tumble
  return FLIGHT_FEEL.tumbleTurn * Math.sin(Math.PI * u) * (1 - 0.4 * u)
}
