// A stand-in for motion-graph.ts while it is missing: clips played straight, no blending.
import { clipFeet, clipTime, samplePose, toPoseClip, type PoseClip } from '../../src/game/motion-clip.ts'
import { makePose, restPose } from '../../src/game/motion-pose.ts'
import type { RigRest } from '../../src/game/motion-rig.ts'
import { ROLES, guardRole, guessRole, idleRole, type RoleId } from '../../src/game/motion-roles.ts'
import type { MotionClip, MotionGraph, MotionLibrary } from '../../src/game/motion-types.ts'

export function stubGraph(lib: MotionLibrary): MotionGraph {
  const pose = restPose(makePose(), lib.rest)
  let t = 0
  let state = 'idle'
  return {
    pose,
    get state() { return state },
    lift: 0,
    step: new Float32Array(4),
    event() {},
    refresh() {},
    update(dt, input) {
      t += dt
      const m = input.move
      const v = Math.hypot(input.vx, input.vz)
      const role: RoleId = input.guard ? guardRole(input.bend) : v > 0.3 ? (v > 2.5 ? 'jog.f' : 'walk.f') : idleRole(input.bend)
      const c = (m && (ROLES.some((r) => r.id === m.clip) ? lib.get(m.clip as RoleId) : lib.named(m.clip))) || lib.get(role)
      state = m ? `move:${m.clip}` : role
      samplePose(pose, c.clip, m ? m.t : clipTime(c.clip, t))
    },
  }
}
