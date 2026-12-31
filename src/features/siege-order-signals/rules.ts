// The arm signals of a hero who gives an order: which one, when, and where the arm is at each moment of it. Pure.
import { ramp, smooth } from '../../game/motion-math.ts'

/** forward: thrown at the wall. point: held out down a road. hold: a raised fist. rally: a hand circling overhead.
 *  volley: a raised hand that drops at the foe. */
export type SignId = 'forward' | 'point' | 'hold' | 'rally' | 'volley'

/** What is read of an order of the attacker's (`CommandRequest`). */
export interface Told {
  command: string
  lane?: string
  target?: string
}

export const SIGNAL = {
  /** seconds in which the arm leaves the guard, and in which it goes back to it at the end */
  rise: 0.28,
  settle: 0.32,
  /** any move takes the arm back at once, and lets it go on after: time constants (s) */
  leave: 0.04,
  enter: 0.1,
  /** an order given in the middle of a blow is still signalled this long after it (s) */
  patience: 0.5,
  /** faster than this (m/s) the stride keeps its arms; from the second number on wholly: a sprint is never touched */
  speed: [4.9, 5.9],
  /** the chest turns this share of the way to where the arm points, and the head goes on from there (at most, radians) */
  chest: 0.4,
  chestMost: 0.5,
  head: 0.7,
  headMost: 0.65,
  /** the arm goes no further round than this from straight ahead (radians): not through the back */
  round: 1.9,
  /** where the order leads, this far up the road (m) */
  ahead: 24,
} as const

/** Numbers of a key: when (s); 1 = turned to where the order leads; the upper arm and the forearm, each out to the arm's own
 *  side, up and ahead; the chest's turn that brings the arm's shoulder forward (radians). */
const WIDE = 9
const KEYS: Readonly<Record<SignId, Float32Array>> = {
  forward: Float32Array.of(
    0.0, 0, 0.55, 0.35, 0.25, 0.1, 1, 0.1, 0,
    0.3, 0, 0.4, 1, -0.1, 0.05, 1, -0.25, -0.24,
    0.5, 1, 0.34, 0.34, 1, 0.16, 0.66, 1, 0.3,
    1.05, 1, 0.34, 0.31, 1, 0.16, 0.62, 1, 0.26,
  ),
  point: Float32Array.of(
    0.0, 1, 0.3, -0.35, 1, 0.0, 0.5, 1, 0,
    0.28, 1, 0.1, 0.08, 1, 0.0, 0.3, 1, 0.16,
    1.0, 1, 0.1, 0.06, 1, 0.0, 0.28, 1, 0.14,
  ),
  hold: Float32Array.of(
    0.0, 0, 0.6, 0.1, 0.4, 0.05, 1, 0.3, 0,
    0.24, 0, 0.62, 0.8, 0.16, 0.05, 1, 0.06, 0.05,
    1.05, 0, 0.62, 0.76, 0.16, 0.05, 1, 0.06, 0.05,
  ),
  rally: Float32Array.of(
    0.0, 0, 0.55, 0.35, 0.3, 0.1, 1, 0.2, 0,
    0.24, 0, 0.3, 1, 0.06, 0.06, 1, 0.02, 0.05,
    1.35, 0, 0.3, 1, 0.06, 0.06, 1, 0.02, 0.05,
  ),
  volley: Float32Array.of(
    0.0, 0, 0.55, 0.35, 0.25, 0.1, 1, 0.1, 0,
    0.24, 0, 0.36, 1, 0.04, 0.1, 1, 0.0, -0.1,
    0.52, 0, 0.36, 1, 0.02, 0.1, 1, -0.05, -0.12,
    0.74, 1, 0.34, 0.2, 1, 0.14, 0.5, 1, 0.28,
    1.15, 1, 0.34, 0.17, 1, 0.14, 0.46, 1, 0.24,
  ),
}
/** The rally's circle: how wide against the arm's height, how often a second, and from when to when (s). */
const CIRCLE = { wide: 0.62, turns: 1.7, from: 0.3, to: 1.35 } as const

/** How long a signal is, the way back to the guard included (s). */
export const lengthOf = (id: SignId): number => KEYS[id][KEYS[id].length - WIDE] + SIGNAL.settle

/** The signal for an order that was taken. */
export function signOf(r: Told): SignId | null {
  switch (r.command) {
    case 'attack-wall':
    case 'scatter':
      return 'forward'
    case 'flank-left':
    case 'flank-right':
    case 'shield-march':
    case 'focus-turrets':
      return 'point'
    case 'regroup':
      return 'hold'
    case 'follow-hero':
      return 'rally'
  }
  return null
}

/** Which arm: the one on the side the order leads to, else the right. 0 = left, 1 = right. */
export const armFor = (bearing: number): 0 | 1 => (bearing > 0.35 ? 0 : 1)

/** Whether the body only stands or walks in this state of the library's graph; every blow, block, hit, jump and roll has a
 *  name of its own. */
export const armFree = (state: string): boolean => state === 'idle' || state === 'loco' || state === 'start' || state === 'stop' || state === 'pivot'

/** Where the arm is: upper arm, forearm (figure space: left, up, ahead; not one long), then the chest's own turn. */
export type Reach = Float64Array
export const makeReach = (): Reach => new Float64Array(7)

/**
 * The arm `side` (0 left, 1 right) at second `t` of a signal that leads to `bearing` (radians from straight ahead, the left
 * is positive). `calm`: no wind-up and no circling.
 */
export function reachAt(o: Reach, id: SignId, t: number, side: 0 | 1, bearing: number, calm: boolean): void {
  const keys = KEYS[id]
  const last = keys.length - WIDE
  let b = 0
  while (b < last && keys[b] <= t) b += WIDE
  // (in a calm signal the arm goes straight to where it stays)
  if (calm) b = last
  const a = calm ? last : Math.max(0, b - WIDE)
  const u = b === a ? 1 : smooth((t - keys[a]) / (keys[b] - keys[a]))
  const out = side === 0 ? 1 : -1
  const sin = Math.sin(bearing)
  const cos = Math.cos(bearing)
  for (let i = 0; i < 7; i++) o[i] = 0
  for (let n = 0; n < 2; n++) {
    const k = n === 0 ? a : b
    const w = n === 0 ? 1 - u : u
    const s = keys[k + 1] === 1 ? sin : 0
    const c = keys[k + 1] === 1 ? cos : 1
    for (let j = 0; j < 2; j++) {
      const at = k + 2 + j * 3
      const x = keys[at] * out
      const z = keys[at + 2]
      o[j * 3] += (x * c + z * s) * w
      o[j * 3 + 1] += keys[at + 1] * w
      o[j * 3 + 2] += (z * c - x * s) * w
    }
    // (the shoulder that comes forward is the left one in a turn to the right)
    o[6] -= keys[k + 8] * out * w
  }
  if (id !== 'rally' || calm) return
  const k = ramp(t, CIRCLE.from, CIRCLE.from + 0.15) * (1 - ramp(t, CIRCLE.to - 0.1, CIRCLE.to + 0.1)) * CIRCLE.wide
  const turn = (t - CIRCLE.from) * CIRCLE.turns * Math.PI * 2
  o[3] += Math.sin(turn) * k * out
  o[5] += Math.cos(turn) * k
  o[0] += Math.sin(turn) * k * 0.3 * out
  o[2] += Math.cos(turn) * k * 0.3
}

/** One signal at a time: how far it is, and how much of it the body shows. */
export class Signal {
  id: SignId | null = null
  t = 0
  /** how much of the body is free for it (0..1) */
  private free = 0
  private waits = 0

  begin(id: SignId): void {
    this.id = id
    this.t = 0
    this.waits = 0
  }

  /** The signal and the body's freedom together, 0..1. */
  get shown(): number {
    const { id, t } = this
    if (!id) return 0
    return this.free * smooth(t / SIGNAL.rise) * (1 - smooth((t - lengthOf(id) + SIGNAL.settle) / SIGNAL.settle))
  }

  step(dt: number, free: boolean, speed: number): void {
    if (!this.id || !(dt > 0)) return
    const want = free ? 1 - ramp(speed, SIGNAL.speed[0], SIGNAL.speed[1]) : 0
    // a signal that has not begun waits for the end of a blow, but not for long
    if (this.t === 0 && want < 0.5) {
      this.free = 0
      if ((this.waits += dt) > SIGNAL.patience) this.id = null
      return
    }
    if (this.t === 0) this.free = want
    this.free = want + (this.free - want) * Math.exp(-dt / (want < this.free ? SIGNAL.leave : SIGNAL.enter))
    this.t += dt
    // (whoever strikes or sprints in the middle of it has given it up: the arm does not come back for the rest)
    if (this.t >= lengthOf(this.id) || (want < 0.05 && this.free < 0.02)) this.stop()
  }

  stop(): void {
    this.id = null
    this.t = this.free = 0
  }
}
