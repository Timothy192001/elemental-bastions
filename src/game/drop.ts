// Combat depth Step 14: the Element Drop (D3, after Ninja Gaiden's Izuna Drop). Pure: no DOM, no Three.
// After a Rising ender, jump and press heavy within `window` s while near the airborne foe: grab, spin, slam down.
// Once per combo (juggle.ts `useDrop`).

export const DROP = {
  /** seconds after the Rising launch in which jump + heavy starts it */
  window: 0.6,
  /** how near the foe must be: across the ground and in height (m) */
  reach: 3.2,
  reachUp: 3,
  /** phases (s): grab (pulled together), spin (rise a little), slam (down to the ground) */
  grab: 0.1,
  spin: 0.3,
  slam: 0.2,
  /** extra height during the spin (m) and turns of the spin */
  spinUp: 0.8,
  turns: 1.5,
  /** the foe is held this far in front of the grabber (m) */
  hold: 0.8,
  /** damage x the grabber's damage, balance added, hit-stop at the slam */
  damage: 2.2,
  balance: 50,
  hitStop: 0.12,
  /** Earth buries them to the waist this long; Air throws them this far on landing */
  earthBury: 0.8,
  airThrow: 3,
}

export type DropPhase = 'grab' | 'spin' | 'slam' | 'done'

/** Can a drop start now? `since`: seconds since the Rising launch; `grabberAir`: the grabber is off the ground. */
export function canDrop(since: number, grabberAir: boolean, foeAir: boolean, flat: number, up: number): boolean {
  return since >= 0 && since <= DROP.window && grabberAir && foeAir && flat <= DROP.reach && Math.abs(up) <= DROP.reachUp
}

export function dropTime(): number {
  return DROP.grab + DROP.spin + DROP.slam
}

export function dropPhase(t: number): DropPhase {
  if (t < DROP.grab) return 'grab'
  if (t < DROP.grab + DROP.spin) return 'spin'
  if (t < dropTime()) return 'slam'
  return 'done'
}

/**
 * Height above the ground of the pair at time `t`, starting from `startY`: eased up during the spin, then down
 * hard (falls faster and faster) to 0 at the slam.
 */
export function dropHeight(t: number, startY: number): number {
  const top = startY + DROP.spinUp
  if (t < DROP.grab) return startY
  if (t < DROP.grab + DROP.spin) {
    const k = (t - DROP.grab) / DROP.spin
    return startY + (top - startY) * Math.sin(k * Math.PI * 0.5)
  }
  const k = Math.min(1, (t - DROP.grab - DROP.spin) / DROP.slam)
  return Math.max(0, top * (1 - k * k))
}

/** The spin's turn (radians) at time `t`. */
export function dropSpin(t: number): number {
  if (t < DROP.grab) return 0
  const k = Math.min(1, (t - DROP.grab) / (DROP.spin + DROP.slam))
  return k * DROP.turns * Math.PI * 2
}
