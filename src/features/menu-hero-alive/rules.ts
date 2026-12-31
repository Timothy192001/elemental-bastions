// What a hero on the main menu does while they wait: whom they look at, which leg they stand on, how they breathe. Pure, on a
// clock and a seed of its own; `body.ts` turns it into a pose. Angles in radians from where the body faces, + to its own left.
import { makeRng } from '../../bases/core/index.ts'
import { clamp, ramp, springTo, wrap } from '../../game/motion-math.ts'

export const WAIT = {
  /** s they look at you, and at something else, before they look away again; the first look at you is a long one */
  you: [3.5, 7], other: [1.1, 2.3], first: 4,
  /** what else there is to look at: across from you, and up */
  sights: [[0.72, 0.03], [-0.78, 0.04], [0.42, 0.15]],
  /** or their own right hand, by the body: it comes up (s), and closes and opens again (s from the start) */
  hand: { at: [-0.24, -0.56], for: 3.8, begin: 0.55, up: 0.85, shut: 1.2, open: 2.5, fist: 0.42 },
  /** the eyes are there at once, the head sets off after them (s) and takes its time */
  eyes: 0.07, late: 0.08, head: 0.75,
  /** the most a head turns, the share of the way it goes, and what an eye goes on its own */
  turn: 0.95, share: 0.88, eye: 0.16, eyeUp: 0.08,
  /** seen from further round than this they let you go, for nobody looks behind themselves */
  lost: [1.25, 1.9],
  /** s on one leg, the first time and after that, and s to get over to the other */
  leg: [6, 11], firstLeg: 3.2, over: 1.9,
  /** a turn of the eyes this large comes with a blink */
  blink: 0.4,
} as const

/** The head's own turn in the pose the menu gives them (`stand` in src/hub/standing.ts). */
export const HEAD_REST = -0.305

/** `Waiting.sight`: their own hand. */
export const HAND: number = WAIT.sights.length

export class Waiting {
  /** 1: all on the left leg (the menu's own pose) .. -1: all on the right one */
  readonly weight = { x: 1, v: 0 }
  /** the head's turn and how far up it looks */
  readonly head = { x: HEAD_REST, v: 0 }
  readonly nod = { x: 0, v: 0 }
  /** what the eyes add to the head */
  eyeYaw = 0
  eyeUp = 0
  /** what they look at: -1 you, `HAND`, else one of `WAIT.sights` */
  sight = -1
  /** 0 the right hand hangs .. 1 it is held up; 0 open .. 1 a fist */
  readonly raise = { x: 0, v: 0 }
  private readonly lift = { x: 0, v: 0 }
  readonly fist = { x: 0, v: 0 }
  /** the weight a moment ago: what hangs comes after it */
  readonly trail = { x: 1, v: 0 }
  /** a turn of the eyes began in this step that a blink goes with */
  blinks = false
  private readonly rng: () => number
  private readonly gazeYaw = { x: HEAD_REST, v: 0 }
  private readonly gazeUp = { x: 0, v: 0 }
  private lookLeft: number
  private legLeft: number = WAIT.firstLeg
  private leg = 1
  private since = 0
  private headYaw: number = HEAD_REST
  private headUp = 0
  /** the last thing they looked at that was not you */
  private before = -1

  constructor(seed: number) {
    this.rng = makeRng(seed)
    this.lookLeft = WAIT.first
  }

  private between(a: number, b: number): number {
    return a + (b - a) * this.rng()
  }

  /** `you`: where whoever looks at the picture is. Allocates nothing. */
  step(dt: number, you: number): void {
    this.blinks = false
    if (!(dt > 0)) return
    this.since += dt
    if ((this.lookLeft -= dt) <= 0) {
      if (this.sight >= 0) {
        this.sight = -1
        this.lookLeft = this.between(WAIT.you[0], WAIT.you[1])
      } else {
        // (the hand comes first, and nothing twice in a row)
        const n = this.before < 0 ? HAND : Math.floor(this.rng() * HAND)
        this.sight = this.before = n < this.before || this.before < 0 ? n : n + 1
        this.lookLeft = this.sight === HAND ? WAIT.hand.for : this.between(WAIT.other[0], WAIT.other[1])
      }
      this.since = 0
      this.blinks = Math.abs(this.aim(you) - this.gazeYaw.x) > WAIT.blink
    }
    const yaw = this.aim(you)
    const up = this.sight < 0 ? 0 : this.sight === HAND ? WAIT.hand.at[1] : WAIT.sights[this.sight][1]
    springTo(this.gazeYaw, yaw, WAIT.eyes, dt)
    springTo(this.gazeUp, up, WAIT.eyes, dt)
    if (this.since >= WAIT.late) {
      this.headYaw = yaw * WAIT.share
      this.headUp = up * 0.85
    }
    springTo(this.head, this.headYaw, WAIT.head, dt)
    springTo(this.nod, this.headUp, WAIT.head, dt)
    this.eyeYaw = clamp(this.gazeYaw.x - this.head.x, -WAIT.eye, WAIT.eye)
    this.eyeUp = clamp(this.gazeUp.x - this.nod.x, -WAIT.eyeUp, WAIT.eyeUp)

    const h = WAIT.hand
    const held = this.sight === HAND
    // (twice over: an arm is heavy and does not set off at once)
    springTo(this.lift, held && this.since < h.for - 0.5 ? 1 : 0, h.begin, dt)
    springTo(this.raise, this.lift.x, h.up, dt)
    springTo(this.fist, held && this.since > h.shut && this.since < h.open ? 1 : 0, h.fist, dt)

    if ((this.legLeft -= dt) <= 0) {
      this.leg = this.leg > 0 ? -this.between(0.75, 1) : this.between(0.75, 1)
      this.legLeft = this.between(WAIT.leg[0], WAIT.leg[1])
    }
    springTo(this.weight, this.leg, WAIT.over, dt)
    springTo(this.trail, this.weight.x, 0.8, dt)
  }

  private aim(you: number): number {
    if (this.sight === HAND) return WAIT.hand.at[0]
    const at = wrap(you)
    const seen = 1 - ramp(Math.abs(at), WAIT.lost[0], WAIT.lost[1])
    const by = this.sight < 0 ? 0 : WAIT.sights[this.sight][0]
    return clamp((at + by) * seen, -WAIT.turn, WAIT.turn)
  }
}

/** 0 let out .. 1 full, `t` s into the menu: in with the menu's own small breath (`Standing.update`), and slower out than in. */
export function breath(t: number): number {
  const s = Math.sin(1.47 * t - 0.25 * Math.cos(1.47 * t))
  return 0.5 + 0.5 * s
}
