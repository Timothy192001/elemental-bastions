// A crew's day, recorded once behind the loading screen: a whole reload, a while of standing by a loaded machine, and the fall. Solving
// thirty skeletons a frame leaves tens of kilobytes behind; laying two recorded moments over each other leaves nothing.
import { BONES, RigSolver, newCloth, newPose } from '../../bases/city-details/living-citizens/rig.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { CREW, crewPose, makeCrewPose } from '../../bases/siege/turrets-visuals/rules.ts'
import { poseFallen } from '../realistic-ai-characters/poses.ts'
import { FALL, lookOf, pose, worksOf } from './rules.ts'

/** Numbers a body takes in the texture of bones. */
export const SIZE = BONES.length * 12
/** Moments kept of each, and the seconds the standing goes round in (its glances and breaths fit in it whole). */
export const TRACK = { work: 144, rest: 96, fall: 40, round: 16 } as const

export interface Tracks { work: Float32Array; rest: Float32Array; fall: Float32Array }

export function record(kind: FactionId, member: number): Tracks {
  const keys = CREW[kind][member], works = worksOf(kind, member > 0)
  const solver = new RigSolver(), cloth = newCloth(kind === 'tide'), w = makeCrewPose(), p = newPose(), look = { yaw: 0, pitch: 0 }
  const track = (n: number, at: (i: number) => void, warm = 0): Float32Array => {
    const out = new Float32Array(n * SIZE)
    for (let i = -warm; i < n; i++) {
      at(i)
      solver.solve(p, cloth, 0, 0.04)
      if (i >= 0) solver.write(out, i * SIZE)
    }
    return out
  }
  const rest = track(TRACK.rest, (i) => {
    // (whole turns of every sine in one round, so that the last moment runs into the first)
    const t = (i / TRACK.rest) * TRACK.round, turn = (Math.PI * 2 * t) / TRACK.round
    crewPose(keys, 1, 0, w)
    w.lean += Math.sin(turn * 5) * 0.012
    pose(p, w, lookOf(w, true, turn, member ? 0.6 : 0.1, look), works)
  }, 12)
  const work = track(TRACK.work, (i) => {
    crewPose(keys, Math.max(0, i) / (TRACK.work - 1), 0, w)
    pose(p, w, lookOf(w, false, 0, 0, look), works)
  }, 12)
  crewPose(keys, 1, 0, w)
  const was = pose(newPose(), w, lookOf(w, true, 0, 0.5, look), works)
  // (one goes down on the back, the other on the face)
  const fall = track(TRACK.fall, (i) => poseFallen(p, was, Math.max(0, i / (TRACK.fall - 1)) * FALL.posed, member ? 0.8 : 0.25))
  return { work, rest, fall }
}

const made = new Map<FactionId, readonly Tracks[]>()
export function tracksOf(kind: FactionId): readonly Tracks[] {
  let t = made.get(kind)
  if (!t) made.set(kind, (t = CREW[kind].map((_, i) => record(kind, i))))
  return t
}
