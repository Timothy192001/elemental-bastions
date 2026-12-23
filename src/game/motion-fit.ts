/**
 * The export's clips on the game's own clock (100-clip motion library). An animator makes whole gestures: a landing that
 * begins high in the air, a guard raised and lowered again in one clip, a dodge with its run-up and its way back into the
 * stance. The game calls for a landing when the feet are down, holds a guard for as long as the button is held, and has
 * its own length for a dodge and for a fall. This finds the moments in a clip those must agree on: by the marks it names,
 * else by how its body moves. Pure, tested in motion-fit.test.ts.
 */
import { FPS, framePose, type PoseClip } from './motion-clip.ts'
import { quatApart } from './motion-math.ts'
import { makePose } from './motion-pose.ts'
import { FINGER_START } from './motion-rig.ts'
import type { RoleId } from './motion-roles.ts'
import type { ClipMark } from './motion-types.ts'

export const FIT = {
  /** seconds a jump still stands on the ground when the game lets go of it (its crouch is over by then) */
  takeoff: 0.13,
  /** a landing begins this long before its feet are down */
  touch: 1 / FPS,
  /** a root that rises or falls less than this in the whole clip never leaves the ground (leg lengths) */
  high: 0.1,
  /** how much of a lean round a bend is held: this long before and after its deepest */
  lean: 0.12,
}

export interface Fit {
  /** seconds at the clip's start that the game has no use for: the fall before a landing, a jump's slow crouch */
  from: number
  /** what is kept up for as long as the game wants: a guard from its catching pose to where it lets go, the breaths of
   *  somebody worn out, the deepest of a lean */
  hold: readonly [number, number] | null
  /** the part the game's own time is for: a dodge from the push to the landing, a fall until the back is down, a kip-up
   *  until it stands. What comes after only settles */
  go: readonly [number, number] | null
}

const LIFTS = /leap|takeoff|lift|jump|^off$/
const LANDS = /land|touch|^down$|ground/
const CATCHES = /block|catch|parry|guard|brace|shield|deflect/
const GOES = /evade|slip|dodge|dash|push|leap|duck|mist|roll|jet/
const THERE = /land|recover|reform|touch|stop|stand|^down$|^off$|^end$/
const FALLEN = /slam|floor|ground|land|^down$/

const EVADES = /^(dash|dodge|duck|backflip|water\.mist)/

const plain = (name: string): string => name.toLowerCase().replace(/[^a-z\d]/g, '')

/** The first mark called so, from `after` on. */
function mark(fx: readonly ClipMark[], is: RegExp, after = -1): number | null {
  let t: number | null = null
  for (const m of fx) if (m.t > after && is.test(plain(m.name)) && (t === null || m.t < t)) t = m.t
  return t
}

const up = (c: PoseClip, f: number): number => c.root[f * 4 + 1]

/** When the root leaves its height at the clip's start for good, or null when it hardly moves. */
function rises(c: PoseClip): number | null {
  if (up(c, c.frames - 1) - up(c, 0) < FIT.high) return null
  let f = 0
  while (f < c.frames - 1 && up(c, f + 1) - up(c, 0) < 0.02) f++
  return f / FPS
}

/** When the root has come down to where it stays, or null when it never fell. */
function falls(c: PoseClip): number | null {
  const low = up(c, c.frames - 1)
  if (up(c, 0) - low < FIT.high) return null
  let f = c.frames - 1
  while (f > 0 && up(c, f - 1) - low < 0.02) f--
  return f / FPS
}

/** The second at which the body is least like it is at the clip's start. */
function furthest(c: PoseClip): number {
  const a = framePose(makePose(), c, 0)
  const b = makePose()
  let most = 0
  let at = 0
  for (let f = 1; f < c.frames; f++) {
    framePose(b, c, f)
    let d = 0
    for (let i = 1; i < FINGER_START; i++) d += quatApart(a.rot, i * 4, b.rot, i * 4)
    if (d > most) {
      most = d
      at = f / FPS
    }
  }
  return at
}

/** What a clip playing `role` must do on the game's clock. `cancel`, `hold`: what its export says of them, if anything. */
export function fitToGame(role: RoleId, c: PoseClip, fx: readonly ClipMark[], cancel: readonly [number, number] | null = null, hold: readonly [number, number] | null = null): Fit {
  const fit: { -readonly [K in keyof Fit]: Fit[K] } = { from: 0, hold: null, go: null }
  const end = c.duration
  const free = cancel && cancel[0] > 0.1 && cancel[0] < end ? cancel[0] : null
  if (role === 'jump') fit.from = Math.max(0, (rises(c) === null ? 0 : (mark(fx, LIFTS) ?? rises(c)!)) - FIT.takeoff)
  else if (role === 'land.soft' || role === 'land.roll') {
    const down = falls(c)
    fit.from = Math.max(0, (down === null ? 0 : (mark(fx, LANDS) ?? down)) - FIT.touch)
  } else if (c.loop) return fit
  else if (role.startsWith('guard.')) {
    const caught = mark(fx, CATCHES)
    const w = hold ?? [caught ?? end * 0.25, free ?? end * 0.65]
    const at = caught !== null && caught >= w[0] - 0.05 && caught < w[1] ? caught : w[0] + (w[1] - w[0]) / 3
    fit.hold = [at, Math.min(end, Math.max(at + 0.1, w[1]))]
  } else if (role === 'recover') {
    const breaths = fx.filter((m) => /breath|pant/.test(plain(m.name))).map((m) => m.t).sort((a, b) => a - b)
    fit.hold = breaths.length > 1 ? [breaths[0], breaths[breaths.length - 1]] : [end * 0.35, end * 0.65]
  } else if (role === 'stone.ride.leanL' || role === 'stone.ride.leanR') {
    const at = furthest(c)
    fit.hold = [Math.max(0, at - FIT.lean), Math.min(end, at + FIT.lean)]
  } else if (EVADES.test(role)) {
    const off = mark(fx, GOES)
    const there = off === null ? null : (mark(fx, THERE, off) ?? free)
    if (off !== null && there !== null && there - off > 0.1) fit.go = [off, there]
  } else if (role === 'knockdown') {
    const down = mark(fx, FALLEN)
    if (down !== null) fit.go = [0, down]
  } else if ((role === 'kipup' || role === 'knockback') && free !== null) fit.go = [0, free]
  return fit
}
