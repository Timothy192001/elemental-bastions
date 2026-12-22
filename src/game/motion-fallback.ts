/**
 * Stand-ins (100-clip motion library): a good clip for every one of the 100 roles made from what the game already has,
 * for as long as character-forge's own is not there. Pure, tested in motion-library.test.ts.
 */
import { cleanClipName } from './bending-moves.ts'
import { blankClip, cutClip, FPS, mirrorClip, reachAt, type PoseClip } from './motion-clip.ts'
import { makePose, restPose } from './motion-pose.ts'
import { putPose } from './motion-clip.ts'
import { BONE, type RigRest } from './motion-rig.ts'
import { roleById, ROLES, type RoleId } from './motion-roles.ts'
import type { ClipMark } from './motion-types.ts'

export interface StandIn {
  clip: PoseClip
  fx: readonly ClipMark[]
  /** the moment that matters most (s) */
  strike: number
  combo: readonly [number, number] | null
}

/** One of the game's clips by name, or null. */
export type GameClips = (name: string) => PoseClip | null

// ---- moves that came in one piece --------------------------------------------------------------------------

const frame = (f: number): number => (f - 1) / FPS

interface Part {
  role: RoleId
  from: number
  to: number
  marks: readonly (readonly [string, number])[]
}
const WHOLE: readonly { is: RegExp; frames: number; parts: readonly Part[] }[] = [
  {
    is: /rockgauntlets(uppercuthammer)?$/,
    frames: 58,
    parts: [
      { role: 'earth.gauntlets', from: 1, to: 20, marks: [['gloves', 13]] },
      { role: 'earth.gauntlets.uppercut', from: 15, to: 34, marks: [['uppercut', 25]] },
      { role: 'earth.gauntlets.hammer', from: 31, to: 58, marks: [['hammer', 41], ['off', 49]] },
    ],
  },
]

const bare = (name: string): string => cleanClipName(name).toLowerCase().replace(/_v\d+$/, '').replace(/[^a-z0-9]/g, '')

/** The roles a one-piece move holds, or null when this clip is not one. */
export function wholeParts(name: string): RoleId[] | null {
  const w = WHOLE.find((x) => x.is.test(bare(name)))
  return w ? w.parts.map((p) => p.role) : null
}

export interface Cut {
  clip: PoseClip
  from: number
  to: number
  fx: ClipMark[]
  strike: number
}

/** A role's share of a move that came in one piece; `fx` are the marks its export names, if any. */
export function cutWhole(whole: PoseClip, role: RoleId, fx: readonly ClipMark[]): Cut | null {
  const w = WHOLE.find((x) => x.is.test(bare(whole.name)))
  const p = w?.parts.find((x) => x.role === role)
  if (!w || !p) return null
  const k = whole.duration / frame(w.frames)
  const from = frame(p.from) * k
  const to = Math.min(whole.duration, frame(p.to) * k)
  const marks = p.marks.map(([name, f]) => ({ t: (fx.find((m) => m.name === name)?.t ?? frame(f) * k) - from, name }))
  return { clip: cutClip(whole, role, from, to, to - from, roleById(role)!.loop), from, to, fx: marks, strike: marks[0]?.t ?? 0 }
}

// ---- the stand-ins -----------------------------------------------------------------------------------------

/** source clip, from, to (shares of it), mirrored */
type Rough = readonly [string, number, number, boolean?]
const ROUGH: Partial<Record<RoleId, Rough>> = {
  'idle.earth': ['Kata_Horse_Loop', 0, 1],
  'idle.stone': ['BendWS_I00_CombatIdle_v02', 0, 1],
  'idle.water': ['Kata_Kamae_Loop', 0, 1],
  'idle.fire': ['Kata_Kamae_Loop', 0, 1],
  'idle.air': ['Idle_Loop', 0, 1],
  'walk.f': ['Walk_Loop', 0, 1],
  'walk.b': ['Walk_Loop', 1, 0],
  'walk.l': ['Walk_Loop', 0, 1],
  'walk.r': ['Walk_Loop', 0, 1, true],
  'jog.f': ['Jog_Fwd_Loop', 0, 1],
  'jog.b': ['Jog_Fwd_Loop', 1, 0],
  'jog.l': ['Jog_Fwd_Loop', 0, 1],
  'jog.r': ['Jog_Fwd_Loop', 0, 1, true],
  sprint: ['Sprint_Loop', 0, 1],
  start: ['Jog_Fwd_Loop', 0, 0.6],
  stop: ['Jog_Fwd_Loop', 0.6, 0],
  jump: ['Jump_Start', 0, 0.4],
  apex: ['Jump_Loop', 0, 1],
  'land.soft': ['Jump_Land', 0, 0.4],
  'land.roll': ['Roll', 0, 1],
  'dodge.spin': ['BendWS_S04_DodgeSpin_v02', 0, 1],
  'dash.f': ['Sword_Dash', 0, 0.5],
  'dash.b': ['Kata_Palm', 1, 0],
  'dash.l': ['Sword_Dash', 0, 0.5],
  'dash.r': ['Sword_Dash', 0, 0.5, true],
  duck: ['Roll', 0, 0.3],
  backflip: ['Roll', 1, 0],
  'guard.earth': ['Sword_Block', 0, 1],
  'guard.water': ['Kata_WaterWall', 0, 1],
  'guard.fire': ['Kata_Kamae_Loop', 0, 1],
  'guard.air': ['Kata_AirWall', 0, 1],
  'hit.front': ['Hit_Chest', 0, 1],
  'hit.back': ['Hit_Head', 0, 1],
  'hit.left': ['Hit_Head', 0, 1],
  'hit.right': ['Hit_Head', 0, 1, true],
  knockback: ['Hit_Knockback', 0, 1],
  knockdown: ['Death01', 0, 1],
  kipup: ['Death01', 1, 0],
  breakfree: ['BendWS_S05_BreakFree_v02', 0, 1],
  recover: ['Idle_Loop', 0, 1],
  'earth.splitstone': ['Bend_E01_Splitstone_v01', 0, 1],
  'earth.wall': ['Bend_E02_StoneWall_v01', 0, 1],
  'earth.slab': ['Bend_E03_SlabShot_v01', 0, 1],
  'earth.slab.charged': ['Bend_E03_SlabShot_v01', 0, 1],
  'earth.gauntlets.hook': ['Melee_Hook', 0, 1],
  'stone.block': ['Bend_S01_EarthBlock_v01', 0, 1],
  'stone.spikes': ['Bend_S02_MountainSpikes_v01', 0, 1],
  'stone.spikes.line': ['Kata_GroundWave', 0, 1],
  'stone.ride.mount': ['BendWS_S03_StoneRide_v02', 0, 0.27],
  'stone.ride.surf': ['Kata_Fly_Surf_Loop', 0, 1],
  'stone.ride.leanL': ['Kata_Fly_Surf_Loop', 0, 1],
  'stone.ride.leanR': ['Kata_Fly_Surf_Loop', 0, 1],
  'stone.ride.dismount': ['BendWS_S03_StoneRide_v02', 0.64, 1],
  'earth.stomp': ['Kata_StompPunch', 0, 1],
  'earth.boulder': ['Kata_LiftThrow', 0, 1],
  'earth.fissure': ['Kata_GroundWave', 0, 1],
  'earth.pillar': ['Kata_PillarRise', 0, 1],
  'earth.shield': ['Kata_EarthWall', 0, 1],
  'earth.finisher': ['Kata_LiftThrow', 0, 1],
  'water.jet': ['BendWS_W01_WaterJet_v02', 0, 1],
  'water.jet.sweep': ['Kata_WaterJet', 0, 1],
  'ice.wall': ['BendWS_W02_IceWall_v02', 0, 1],
  'ice.spikes': ['BendWS_W03_IceSpikes_v02', 0, 1],
  'ice.spikes.barrage': ['Kata_Barrage', 0, 1],
  'water.tide.sphere': ['BendWS_W04_TidalRush_v02', 0, 0.3],
  'water.tide.surge': ['BendWS_W04_TidalRush_v02', 0.27, 1],
  'water.whip.1': ['Kata_Sweep', 0, 1],
  'water.whip.2': ['Kata_Sweep', 0, 1, true],
  'water.whip.3': ['Kata_Rise', 0, 1],
  'water.whip.4': ['Kata_Tide', 0, 1],
  'ice.nova': ['Kata_StompPunch', 0, 1],
  'water.surf': ['Kata_Fly_Surf_Loop', 0, 1],
  'water.ring': ['Kata_WaterWall', 0, 1],
  'water.heal': ['Kata_Heal', 0, 1],
  'water.mist': ['Sword_Dash', 0, 0.5],
  'ice.prison': ['Kata_IcePrison', 0, 1],
  'water.finisher': ['Kata_Tide', 0, 1],
  'fire.jab.l': ['Kata_Punch', 0, 1, true],
  'fire.jab.r': ['Kata_Punch', 0, 1],
  'fire.kick': ['Kata_SpinKick', 0, 1],
  'fire.arc.l': ['Melee_Hook', 0, 1, true],
  'fire.arc.r': ['Melee_Hook', 0, 1],
  'fire.dash': ['Kata_Fly_Jet_Loop', 0, 1],
  'fire.ball': ['Kata_Cannon', 0, 1],
  'fire.lightning': ['Kata_Lightning', 0, 1],
  'fire.finisher': ['Kata_Cannon', 0, 1],
  'air.push': ['Kata_Palm', 0, 1],
  'air.cyclone': ['Kata_SpinKick', 0, 1],
  'air.scooter': ['Kata_Fly_Surf_Loop', 0, 1],
  'air.leap': ['NinjaJump_Start', 0, 1],
  'air.slam': ['Kata_AxeKick', 0, 1],
  'air.blade': ['Kata_Chop', 0, 1],
  'air.vacuum': ['Kata_Updraft', 1, 0],
  'air.deflect': ['Kata_AirWall', 0, 1],
  'air.emote': ['Kata_Armour', 0, 1],
}

export function standIn(role: RoleId, rest: RigRest, get: GameClips): StandIn {
  const def = roleById(role) ?? ROLES[0]
  for (const name of ['Bend_E04_RockGauntlets_UppercutHammer_v01']) {
    if (!wholeParts(name)?.includes(role)) continue
    const c = get(name)
    const cut = c && cutWhole(c, role, [])
    if (cut) return { clip: cut.clip, fx: cut.fx, strike: cut.strike, combo: null }
  }
  const [name, from, to, flip] = ROUGH[role] ?? ['Idle_Loop', 0, 1]
  const src = get(name) ?? get('Idle_Loop') ?? still(rest)
  let clip = cutClip(src, role, from * src.duration, to * src.duration, def.seconds, def.loop)
  if (flip) clip = mirrorClip(clip, role)
  const l = reachAt(clip, rest, BONE.handL)
  const r = reachAt(clip, rest, BONE.handR)
  return { clip, fx: [], strike: (l.far > r.far ? l.at : r.at) * clip.duration, combo: null }
}

/** The resting pose, for a body without a single clip. */
function still(rest: RigRest): PoseClip {
  const c = blankClip('still', 31, true)
  const p = restPose(makePose(), rest)
  for (let f = 0; f < c.frames; f++) putPose(c, f, p)
  return c
}
