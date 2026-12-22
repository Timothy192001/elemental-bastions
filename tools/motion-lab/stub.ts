// A stand-in for motion-library.ts and motion-graph.ts while either is missing: clips by name, played straight, no blending.
import { clipFeet, clipTime, samplePose, toPoseClip, type PoseClip } from '../../src/game/motion-clip.ts'
import { makePose, restPose } from '../../src/game/motion-pose.ts'
import type { RigRest } from '../../src/game/motion-rig.ts'
import { ROLES, guardRole, guessRole, idleRole, type RoleId } from '../../src/game/motion-roles.ts'
import type { MotionClip, MotionGraph, MotionLibrary } from '../../src/game/motion-types.ts'
import type { ClipSource } from '../../src/game/motion-body.ts'

const NAMES: Partial<Record<string, string>> = {
  'walk.f': 'Walk_Loop', 'jog.f': 'Jog_Fwd_Loop', sprint: 'Sprint_Loop', jump: 'Jump_Start', apex: 'Jump_Loop', 'land.soft': 'Jump_Land',
  'land.roll': 'Roll', knockdown: 'Hit_Knockback', knockback: 'Hit_Chest', 'fire.jab.l': 'Kata_Punch', 'fire.kick': 'Kata_SpinKick',
}

export function stubLibrary(rest: RigRest, sources: readonly ClipSource[]): MotionLibrary {
  const all = new Map<string, MotionClip>()
  const by = new Map<RoleId, MotionClip>()
  const wrap = (clip: PoseClip, role: RoleId | null, from: MotionClip['from']): MotionClip => ({
    role, clip, from, feet: clipFeet(clip, rest), fx: [{ t: clip.duration / 2, name: 'strike' }], hit: null, cancel: null, combo: null, stamina: null, cooldown: null, strike: clip.duration / 2,
  })
  for (const s of sources) {
    for (const c of s.clips) {
      if (all.has(c.name)) continue
      const role = guessRole(c.name)?.role ?? null
      const m = wrap(toPoseClip(c, { rest: s.rest, scale: s.scale }), role, s.from)
      all.set(c.name, m)
      if (role && !by.has(role)) by.set(role, m)
    }
  }
  const stand = all.get('Kata_Kamae_Loop') ?? [...all.values()][0]
  for (const r of ROLES) {
    if (by.has(r.id)) continue
    by.set(r.id, all.get(NAMES[r.id] ?? '') ?? stand)
  }
  return { rest, version: 1, get: (r) => by.get(r)!, named: (n) => all.get(n) ?? null, real: () => false }
}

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
