/**
 * Stand-ins (100-clip motion library): a good clip for every one of the 100 roles made from what the game already has,
 * for as long as character-forge's own is not there. Some are parts of a clip (cut, turned round, stretched); most of
 * the footwork is posed by numbers on top of one: where each foot stands, how low the hips are, which way the chest
 * points, with arms and legs solved to fit. Everything is worked out on the game's own rig and kept in leg lengths, so
 * one set does for every body. Pure, tested in motion-library.test.ts; look at it with tools/motion-lab/strip.ts.
 *
 * Space: x = the figure's left, y = up, z = the way it faces; angles in recipes are degrees: yaw + = to its left,
 * pitch + = bent forward, roll + = leaning to its right.
 */
import { BEND_MOVES, cleanClipName, pathAt } from './bending-moves.ts'
import { align, blankClip, clipFeet, closeLoop, cutClip, FPS, framePose, mirrorClip, putPose, samplePose, type PoseClip } from './motion-clip.ts'
import { LEG_BONES, placeBall, solveLeg } from './motion-legs.ts'
import { clamp, clamp01, mix, quatAxis, quatBetween, quatCopy, quatInvMul, quatMix, quatMul, quatMulInv, quatNormalize, quatTurn, ramp, smooth, type Nums } from './motion-math.ts'
import { blendPoses, copyPose, layerPose, makeJoints, makePose, mixPose, placeJoints, restPose, turnBone, type Joints, type Pose } from './motion-pose.ts'
import { BONE, FINGER_START, MASK, restPoint, type RigRest } from './motion-rig.ts'
import { roleById, type RoleId } from './motion-roles.ts'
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

const RAD = Math.PI / 180
type V3 = readonly [number, number, number]

export const STAND_IN = {
  /** taking the snap out of a stretch: how much each of the frames round a frame counts */
  calm: [0.11, 0.22, 0.34, 0.22, 0.11],
  /** planting a move's feet: how far the clip may have a foot from where it stands before it steps (m; `near`: at the end of
   *  the move), how long a step takes (s, and m/s on top), how far on in the clip it looks (frames), from when on in one
   *  foot's step the other may leave, how high it is lifted (m, share of the way, at most), how deep the hips may give (m) */
  plant: { far: 0.14, near: 0.015, quick: 0.1, pace: 5, ahead: 2, lap: 0.7, lift: 0.025, rise: 0.12, high: 0.1, give: 0.16 },
  /** a run: share kept of the hips' rise and fall and of the back's twisting (the game's run clips bound like a hare) */
  bounce: 0.45,
  twist: 0.6,
  /** a strafe: share of the heading the pelvis turns to, the feet point to, the knees point to */
  strafeHips: 0.4,
  strafeFeet: 0.55,
  strafeKnees: 0.62,
  /** ... how much wider the feet's two lines are kept than in a straight run, so the legs pass each other */
  strafeWide: 1.3,
  /** how high the foot swings backwards against forwards */
  backLift: 0.62,
  /** a planted foot in a standing clip: no lower than this under the floor (m) before its knee gives */
  sink: 0.002,
  dash: 2.6,
  flipBack: 1.6,
  flipUp: 0.62,
}

// ---- moves that came in one piece --------------------------------------------------------------------------

const frame = (f: number): number => (f - 1) / FPS

interface Part {
  role: RoleId
  /** frames of the whole move */
  from: number
  to: number
  /** the marks inside it: names an export may use, then the frame when it names none */
  marks: readonly (readonly [string, number])[]
}
const WHOLE: readonly { is: RegExp; frames: number; parts: readonly Part[] }[] = [
  {
    is: /rockgauntlets(uppercuthammer)?$/,
    frames: 58,
    parts: [
      { role: 'earth.gauntlets', from: 1, to: 20, marks: [['gloves|gauntlets', 13]] },
      { role: 'earth.gauntlets.uppercut', from: 15, to: 34, marks: [['uppercut', 25]] },
      { role: 'earth.gauntlets.hammer', from: 30, to: 58, marks: [['hammer', 41], ['off|drop', 49]] },
    ],
  },
  {
    is: /^bends03stoneride$/,
    frames: 73,
    parts: [
      { role: 'stone.ride.mount', from: 1, to: 20, marks: [['ride', 11], ['go', 14]] },
      { role: 'stone.ride.surf', from: 20, to: 46, marks: [] },
      { role: 'stone.ride.dismount', from: 47, to: 73, marks: [['land|down', 61]] },
    ],
  },
  {
    is: /^bendwss03stoneride$/,
    frames: 73,
    parts: [
      { role: 'stone.ride.mount', from: 1, to: 21, marks: [['ride', 14], ['go', 20]] },
      { role: 'stone.ride.dismount', from: 46, to: 73, marks: [['land|down', 60]] },
    ],
  },
  {
    is: /^bendw04tidalrush$/,
    frames: 61,
    parts: [
      { role: 'water.tide.sphere', from: 1, to: 22, marks: [['sphere|gather', 8]] },
      { role: 'water.tide.surge', from: 18, to: 58, marks: [['rush|surge', 27], ['off', 40]] },
    ],
  },
  {
    is: /^water_?tidal_?rush$/,
    frames: 61,
    parts: [
      { role: 'water.tide.sphere', from: 1, to: 22, marks: [['sphere|gather', 8]] },
      { role: 'water.tide.surge', from: 18, to: 61, marks: [['rush|surge', 27], ['off', 40]] },
    ],
  },
  {
    is: /^bendwsw04tidalrush$/,
    frames: 61,
    parts: [
      { role: 'water.tide.sphere', from: 1, to: 24, marks: [['sphere|gather', 5]] },
      { role: 'water.tide.surge', from: 18, to: 56, marks: [['rush|surge', 27]] },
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
  /** seconds of the whole clip */
  from: number
  to: number
  /** the marks inside, from the cut's own start */
  fx: ClipMark[]
  strike: number
}

/** A role's share of a move that came in one piece; `fx` are the marks its export names, if any. */
export function cutWhole(whole: PoseClip, role: RoleId, fx: readonly ClipMark[]): Cut | null {
  const w = WHOLE.find((x) => x.is.test(bare(whole.name)))
  const p = w?.parts.find((x) => x.role === role)
  if (!w || !p) return null
  const def = roleById(role)!
  const k = whole.duration / frame(w.frames)
  // the export's own frame for the first mark moves the whole cut along
  const named = (names: string) => fx.find((m) => names.split('|').includes(m.name))?.t
  const first = p.marks[0]
  const shift = first ? (named(first[0]) ?? frame(first[1]) * k) - frame(first[1]) * k : 0
  const from = clamp(frame(p.from) * k + (p.from === 1 ? 0 : shift), 0, whole.duration)
  const to = clamp(frame(p.to) * k + (p.to === w.frames ? 0 : shift), from + 0.1, whole.duration)
  const marks = p.marks
    .map(([names, f]) => ({ t: (named(names) ?? frame(f) * k + shift) - from, name: fx.find((m) => names.split('|').includes(m.name))?.name ?? names.split('|')[0] }))
    .filter((m) => m.t >= 0 && m.t <= to - from)
  const clip = cutClip(whole, role, from, to)
  if (def.loop) closeLoop(clip, 0.45)
  return { clip, from, to, fx: marks, strike: marks[0]?.t ?? 0 }
}

// ---- posing by numbers -------------------------------------------------------------------------------------

/** Where a foot is: the ground point under its ankle when it stands flat, the way it points (radians), how high it is
 *  held (m) and how far it is tipped (radians: + = heel up, on its toes; - = toes up, on its heel). */
export interface Footing {
  x: number
  z: number
  yaw: number
  up: number
  tip: number
}

interface Flat {
  foot: Float32Array
  ball: Float32Array
  /** the ball joint ahead of the ankle, the slope between them at rest */
  ahead: number
  slope: number
}
const FLATS = new WeakMap<RigRest, Flat>()
function flatOf(rest: RigRest): Flat {
  let f = FLATS.get(rest)
  if (f) return f
  const p = restPose(makePose(), rest)
  const j = placeJoints(makeJoints(), p, rest, FINGER_START)
  f = { foot: new Float32Array(8), ball: new Float32Array(8), ahead: 0, slope: 0 }
  for (const s of [0, 1] as const) {
    quatCopy(f.foot, s * 4, j.turn, LEG_BONES[s].foot * 4)
    quatCopy(f.ball, s * 4, j.turn, LEG_BONES[s].ball * 4)
  }
  const a = restPoint(rest, BONE.footL)
  const b = restPoint(rest, BONE.ballL)
  f.ahead = Math.hypot(b[0] - a[0], b[2] - a[2])
  f.slope = Math.atan2(a[1] - b[1], f.ahead)
  FLATS.set(rest, f)
  return f
}

/** The heel's point on the ground behind the ankle (m). */
const HEEL = 0.055
const J = makeJoints()
const F = new Float32Array(24)
const V = new Float32Array(6)

/** Read a foot's place off a posed figure (`j` = its joints). Its heading is read off its side, not off where the toes
 *  are, so it holds while the sole looks back and up in a stride. */
export function footing(j: Joints, rest: RigRest, side: 0 | 1): Footing {
  const flat = flatOf(rest)
  const a = LEG_BONES[side].foot * 3
  const b = LEG_BONES[side].ball * 3
  quatMulInv(F, 0, j.turn, LEG_BONES[side].foot * 4, flat.foot, side * 4)
  quatTurn(V, 0, F, 0, 1, 0, 0)
  quatTurn(V, 3, F, 0, 0, 0, 1)
  const yaw = Math.atan2(-V[2], V[0])
  const tip = Math.atan2(-V[4], V[3] * Math.sin(yaw) + V[5] * Math.cos(yaw))
  if (tip > 0) return { x: j.pos[b] - Math.sin(yaw) * flat.ahead, z: j.pos[b + 2] - Math.cos(yaw) * flat.ahead, yaw, up: j.pos[b + 1] - rest.ball, tip }
  const back = rest.ankle * Math.sin(-tip) - HEEL * Math.cos(tip) + HEEL
  return { x: j.pos[a] + Math.sin(yaw) * back, z: j.pos[a + 2] + Math.cos(yaw) * back, yaw, up: j.pos[a + 1] - rest.ankle * Math.cos(tip) - HEEL * Math.sin(-tip), tip }
}

/** Put a foot there: the leg is solved to it, the knee points along `knee` (yaw), the toes stay flat while they are down. */
export function setFoot(p: Pose, j: Joints, rest: RigRest, side: 0 | 1, at: Footing, knee: number): void {
  const flat = flatOf(rest)
  const b = LEG_BONES[side]
  const { tip, up } = at
  quatAxis(F, 0, 0, 1, 0, at.yaw)
  quatAxis(F, 4, 1, 0, 0, tip)
  quatMul(F, 8, F, 0, F, 4)
  quatMul(F, 12, F, 8, flat.foot, side * 4)
  // it tips about the ball with the heel up, about the heel with the toes up
  const py = tip > 0 ? rest.ball : 0
  const pz = tip > 0 ? flat.ahead : -HEEL
  quatTurn(V, 0, F, 8, 0, rest.ankle - py, -pz)
  quatTurn(V, 3, F, 0, 0, py, pz)
  F[20] = at.x + V[0] + V[3]
  F[21] = up + V[1] + V[4]
  F[22] = at.z + V[2] + V[5]
  solveLeg(p, j, rest, side, [F[20], F[21], F[22]], [Math.sin(knee), 0, Math.cos(knee)], [F[12], F[13], F[14], F[15]])
  quatAxis(F, 4, 1, 0, 0, tip > 0 ? tip * smooth(up / 0.1) : tip)
  quatMul(F, 8, F, 0, F, 4)
  quatMul(F, 16, F, 8, flat.ball, side * 4)
  quatInvMul(p.rot, b.ball * 4, j.turn, b.foot * 4, F, 16)
  quatNormalize(p.rot, b.ball * 4)
  placeBall(p, j, rest, side)
}

const W = new Float32Array(28)
/** Bring a wrist to a place (figure space, m): upper arm and forearm turned, the elbow toward `hint`. The hand keeps its
 *  bend in the wrist. */
export function solveArm(p: Pose, j: Joints, side: 0 | 1, target: V3, hint: V3): void {
  const [clav, up, fore, hand] = side ? [BONE.clavR, BONE.armR, BONE.foreR, BONE.handR] : [BONE.clavL, BONE.armL, BONE.foreL, BONE.handL]
  const P = j.pos
  const s = [P[up * 3], P[up * 3 + 1], P[up * 3 + 2]]
  const a = [P[fore * 3] - s[0], P[fore * 3 + 1] - s[1], P[fore * 3 + 2] - s[2]]
  const b = [P[hand * 3] - P[fore * 3], P[hand * 3 + 1] - P[fore * 3 + 1], P[hand * 3 + 2] - P[fore * 3 + 2]]
  const l1 = Math.hypot(a[0], a[1], a[2])
  const l2 = Math.hypot(b[0], b[1], b[2])
  // the hinge the elbow bends about now: read off the bend, and off the upper arm's own x the straighter the arm is (a bend
  // of a few degrees points anywhere)
  const n = cross(a, b)
  const bent = Math.hypot(n[0], n[1], n[2]) / (l1 * l2)
  const own = ramp(bent, 0.45, 0.1)
  quatTurn(W, 24, j.turn, up * 4, 1, 0, 0)
  for (let i = 0; i < 3; i++) n[i] = (n[i] / (bent * l1 * l2 || 1)) * (1 - own) + W[24 + i] * own
  const w = [target[0] - s[0], target[1] - s[1], target[2] - s[2]]
  const far = Math.hypot(w[0], w[1], w[2]) || 1e-6
  const d = clamp(far, Math.abs(l1 - l2) + 0.12, (l1 + l2) * 0.985)
  for (let k = 0; k < 3; k++) w[k] /= far
  const h = hint[0] * w[0] + hint[1] * w[1] + hint[2] * w[2]
  const out = unit([hint[0] - w[0] * h, hint[1] - w[1] * h, hint[2] - w[2] * h])
  const along = clamp((l1 * l1 - l2 * l2 + d * d) / (2 * d), -l1, l1)
  const off = Math.sqrt(Math.max(0, l1 * l1 - along * along))
  const a2 = [w[0] * along + out[0] * off, w[1] * along + out[1] * off, w[2] * along + out[2] * off]
  const b2 = [w[0] * d - a2[0], w[1] * d - a2[1], w[2] * d - a2[2]]
  const m = unit(cross(a2, b2))
  turnTo(0, a, n, a2, m)
  turnTo(4, b, n, b2, m)
  quatMul(W, 8, W, 0, j.turn, up * 4)
  quatMul(W, 12, W, 4, j.turn, fore * 4)
  quatInvMul(p.rot, up * 4, j.turn, clav * 4, W, 8)
  quatInvMul(p.rot, fore * 4, W, 8, W, 12)
  quatNormalize(p.rot, up * 4)
  quatNormalize(p.rot, fore * 4)
}
const cross = (a: Nums, b: Nums): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: number[]): number[] => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
/** W[o..] = the turn that takes line a (with n beside it) to line c (with m beside it). */
function turnTo(o: number, a: Nums, n: Nums, c: Nums, m: Nums): void {
  quatBetween(W, o, a[0], a[1], a[2], c[0], c[1], c[2])
  quatTurn(W, 20, W, o, n[0], n[1], n[2])
  const l = unit([c[0], c[1], c[2]])
  const t = [W[20], W[21], W[22]]
  const k = t[0] * l[0] + t[1] * l[1] + t[2] * l[2]
  for (let i = 0; i < 3; i++) t[i] -= l[i] * k
  const x = cross(t, m)
  quatAxis(W, 16, l[0], l[1], l[2], Math.atan2(x[0] * l[0] + x[1] * l[1] + x[2] * l[2], t[0] * m[0] + t[1] * m[1] + t[2] * m[2]))
  quatMul(W, o, W, 16, W, o)
}

/** Turn a bone by yaw, pitch and roll in the figure's space (degrees). */
function turnBy(p: Pose, bone: number, yaw: number, pitch: number, roll: number): void {
  turnBone(p, bone, 0, 0, 1, roll * RAD)
  turnBone(p, bone, 1, 0, 0, pitch * RAD)
  turnBone(p, bone, 0, 1, 0, yaw * RAD)
}
/** Bend the back, a third at each spine bone. */
function bend(p: Pose, yaw: number, pitch: number, roll: number): void {
  for (const b of [BONE.spine1, BONE.spine2, BONE.spine3]) turnBy(p, b, yaw / 3, pitch / 3, roll / 3)
}
function nod(p: Pose, yaw: number, pitch: number, roll = 0): void {
  turnBy(p, BONE.neck, yaw * 0.4, pitch * 0.4, roll * 0.4)
  turnBy(p, BONE.head, yaw * 0.6, pitch * 0.6, roll * 0.6)
}

/** Change the body over feet that stay where they are. */
function overFeet(p: Pose, rest: RigRest, edit: () => void, knees?: readonly [number, number]): void {
  placeJoints(J, p, rest, FINGER_START)
  const feet = [footing(J, rest, 0), footing(J, rest, 1)] as const
  const at = knees ?? [kneeYaw(J, 0), kneeYaw(J, 1)]
  edit()
  placeJoints(J, p, rest, FINGER_START)
  setFoot(p, J, rest, 0, feet[0], at[0])
  setFoot(p, J, rest, 1, feet[1], at[1])
}
/** The way a knee points over the ground (a straight leg: the way its foot does). */
function kneeYaw(j: Joints, side: 0 | 1): number {
  const b = LEG_BONES[side]
  const P = j.pos
  const h = b.thigh * 3
  const k = b.calf * 3
  const a = b.foot * 3
  const t = [b.ball * 3, a]
  const line = unit([P[a] - P[h], P[a + 1] - P[h + 1], P[a + 2] - P[h + 2]])
  const v = [P[k] - P[h], P[k + 1] - P[h + 1], P[k + 2] - P[h + 2]]
  const d = v[0] * line[0] + v[1] * line[1] + v[2] * line[2]
  const x = v[0] - line[0] * d
  const z = v[2] - line[2] * d
  const foot = [P[t[0]] - P[t[1]], P[t[0] + 2] - P[t[1] + 2]]
  const w = smooth(Math.hypot(x, z) / 0.06)
  const f = Math.hypot(foot[0], foot[1]) || 1
  return Math.atan2(mix((foot[0] / f) * 0.06, x, w), mix((foot[1] / f) * 0.06, z, w))
}

/** Smooth numbers through keys [seconds, value, value ...]: easy in and out at every turning point, never past a key. */
export function curve(...keys: readonly (readonly number[])[]): (t: number) => number[] {
  const n = keys.length
  const size = keys[0].length - 1
  const slope = keys.map(() => new Array<number>(size).fill(0))
  for (let v = 0; v < size; v++)
    for (let i = 1; i < n - 1; i++) {
      const h0 = keys[i][0] - keys[i - 1][0]
      const h1 = keys[i + 1][0] - keys[i][0]
      const d0 = (keys[i][v + 1] - keys[i - 1][v + 1]) / h0
      const d1 = (keys[i + 1][v + 1] - keys[i][v + 1]) / h1
      if (d0 * d1 <= 0) continue
      const w0 = 2 * h1 + h0
      const w1 = h1 + 2 * h0
      slope[i][v] = (w0 + w1) / (w0 / d0 + w1 / d1)
    }
  return (t) => {
    if (t <= keys[0][0]) return keys[0].slice(1)
    if (t >= keys[n - 1][0]) return keys[n - 1].slice(1)
    let i = 0
    while (t > keys[i + 1][0]) i++
    const h = keys[i + 1][0] - keys[i][0]
    const u = (t - keys[i][0]) / h
    const u2 = u * u
    const u3 = u2 * u
    const o: number[] = []
    for (let v = 0; v < size; v++)
      o.push((2 * u3 - 3 * u2 + 1) * keys[i][v + 1] + (u3 - 2 * u2 + u) * h * slope[i][v] + (3 * u2 - 2 * u3) * keys[i + 1][v + 1] + (u3 - u2) * h * slope[i + 1][v])
    return o
  }
}

// ---- making clips ------------------------------------------------------------------------------------------

/** What a recipe works with: the game's clips, the rig they are on, and the stand-ins already made. */
interface Kit {
  rest: RigRest
  clip: (name: string, ...or: string[]) => PoseClip
  role: (id: RoleId) => PoseClip
}

/** Fill a clip frame by frame: `draw` poses the figure at `t` seconds and may set the travel so far. */
function make(name: string, seconds: number, loop: boolean, draw: (p: Pose, t: number, root: Float32Array) => void): PoseClip {
  const frames = Math.max(2, Math.round(seconds * FPS) + 1)
  const c = blankClip(name, frames, loop)
  const p = makePose()
  const root = new Float32Array(4)
  for (let f = 0; f < frames; f++) {
    root.fill(0)
    draw(p, f / FPS, root)
    for (let i = 4; i < p.rot.length; i += 4) quatNormalize(p.rot, i)
    putPose(c, f, p)
    c.root.set(root, f * 4)
  }
  return align(c)
}

/** Seconds of a clip played on another clock: keys [seconds of the new clip, seconds of the old one]. */
function timed(c: PoseClip, name: string, loop: boolean, ...keys: readonly (readonly [number, number])[]): PoseClip {
  const time = curve(...keys)
  return make(name, keys[keys.length - 1][0], loop, (p, t) => {
    samplePose(p, c, time(t)[0])
  })
}

/** Take the snap out of a stretch of a clip: a knee that shoots straight within one frame, a thigh spun about itself. Every
 *  frame there becomes the average of those round it, less so toward the ends of the stretch. */
function calmed(c: PoseClip, from = 0, to = c.duration): PoseClip {
  const was = cutClip(c, c.name, 0, c.duration)
  const poses = STAND_IN.calm.map(() => makePose())
  const half = (poses.length - 1) / 2
  return over(c, (p, t) => {
    const f = Math.round(t * FPS)
    const w = ramp(t, from, from + 0.08) * ramp(t, to, to - 0.08)
    if (w <= 0) return
    for (let i = 0; i < poses.length; i++) framePose(poses[i], was, clamp(f + i - half, 0, c.frames - 1))
    mixPose(p, copyPose(A, p), blendPoses(B, poses, STAND_IN.calm), w)
  })
}

interface Piece {
  c: PoseClip
  from: number
  to: number
  /** how long it lasts here (default: as long as it is) */
  seconds?: number
}
const A = makePose()
const B = makePose()
/** Pieces of clips one after the other, each flowing into the next over `over` seconds. */
function joined(name: string, pieces: readonly Piece[], over: number): PoseClip {
  const start: number[] = [0]
  for (const x of pieces) start.push(start[start.length - 1] + (x.seconds ?? Math.abs(x.to - x.from)))
  const at = (i: number, t: number): number => {
    const x = pieces[i]
    const span = start[i + 1] - start[i]
    return clamp(x.from + ((x.to - x.from) * (t - start[i])) / span, 0, x.c.duration)
  }
  return make(name, start[pieces.length], false, (p, t) => {
    let i = 0
    while (i < pieces.length - 1 && t > start[i + 1] - over / 2) i++
    samplePose(p, pieces[i].c, at(i, t))
    if (i > 0 && t < start[i] + over / 2) {
      samplePose(A, pieces[i - 1].c, at(i - 1, t))
      copyPose(B, p)
      mixPose(p, A, B, smooth((t - start[i] + over / 2) / over))
    }
  })
}

/** Keep every foot out of the ground, and in a clip that stands (`stand`) at least one on it. */
function settle(c: PoseClip, rest: RigRest, stand = true): PoseClip {
  const p = makePose()
  for (let f = 0; f < c.frames; f++) {
    framePose(p, c, f)
    placeJoints(J, p, rest, FINGER_START)
    const feet = [footing(J, rest, 0), footing(J, rest, 1)]
    if (stand) {
      const low = Math.min(feet[0].up, feet[1].up)
      if (low > STAND_IN.sink) {
        const knees = [kneeYaw(J, 0), kneeYaw(J, 1)]
        p.hips[1] -= low / rest.leg
        for (const x of feet) x.up -= low
        placeJoints(J, p, rest, FINGER_START)
        for (const s of [0, 1] as const) setFoot(p, J, rest, s, feet[s], knees[s])
      }
    }
    for (const s of [0, 1] as const) {
      if (feet[s].up >= -STAND_IN.sink) continue
      const a = LEG_BONES[s].foot * 3
      solveLeg(p, J, rest, s, [J.pos[a], J.pos[a + 1] - feet[s].up, J.pos[a + 2]])
    }
    putPose(c, f, p)
  }
  return align(c)
}

type Spot = readonly [number, number]
interface Swing {
  from: Spot
  to: Spot
  at: number
  till: number
  /** the clip itself has the foot up (a kick, a stamp): its own way through the air is kept */
  own: boolean
}
/** Stretches of frames in which `up` is off the ground, and somewhere properly so. */
function flights(up: readonly number[]): [number, number][] {
  const o: [number, number][] = []
  for (let f = 1; f < up.length; f++) {
    if (up[f] < 0.012) continue
    const a = f - 1
    let top = 0
    while (f < up.length && up[f] >= 0.012) top = Math.max(top, up[f++])
    if (top > STAND_IN.plant.high * 1.2 && f < up.length) o.push([a, f])
  }
  return o
}

/**
 * A move with its feet planted. The game's katas were made to be carried along: on the spot their feet skate. Here a foot stays
 * where it stands (it may turn on its ball) until the clip wants it a good step away; then it is picked up and set down there,
 * the other one after it. The hips go with the feet they have, and give a little where a leg would not reach.
 */
function planted(c: PoseClip, rest: RigRest, since = 0): PoseClip {
  const S = STAND_IN.plant
  const p = makePose()
  const first = Math.round(since * FPS)
  const last = c.frames - 1
  const want: Footing[][] = []
  const knees: number[][] = []
  for (let f = 0; f <= last; f++) {
    want.push(prints(framePose(p, c, f), rest))
    knees.push([kneeYaw(J, 0), kneeYaw(J, 1)])
  }
  const toe = flatOf(rest).ahead
  const ball = (f: number, s: number): Spot => [want[f][s].x + toe * Math.sin(want[f][s].yaw), want[f][s].z + toe * Math.cos(want[f][s].yaw)]
  const apart = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1])
  const takes = (d: number): number => Math.max(3, Math.round((S.quick + d / S.pace) * FPS))
  const airs = [0, 1].map((s) => flights(want.map((w) => w[s].up)))
  const on: Spot[] = [ball(first, 0), ball(first, 1)]
  const swing: (Swing | null)[] = [null, null]
  /** `by`: the clip's own foot, moved over by this much */
  const plan: { at: Spot; up: number; tip: number; by?: Spot }[][] = []
  for (let f = first; f <= last; f++) {
    for (const s of [0, 1]) {
      const w = swing[s]
      if (w && f >= w.till) {
        on[s] = w.to
        swing[s] = null
      }
      const air = airs[s].find((a) => a[0] === f)
      if (air) swing[s] = { from: swing[s] ? plan[f - 1][s].at : on[s], to: ball(Math.min(last, air[1] + S.ahead), s), at: f, till: air[1], own: true }
    }
    // whoever stands furthest from where it should be takes a step; toward the end, home
    const left = last - f
    const home = [0, 1].map((s) => apart(swing[s]?.to ?? on[s], ball(last, s)))
    const back = home.map((d) => (d > S.near ? takes(d) : 0))
    const rush = left <= back[0] + back[1] - (back[0] && back[1] ? 2 : 0) + 1
    let who = -1
    let most = rush ? S.near : S.far
    for (const s of [0, 1]) {
      const other = swing[1 - s]
      if (swing[s] || airs[s].some((a) => f < a[1] && a[0] - f < 5)) continue
      if (!rush && airs[1 - s].some((a) => f < a[1] && a[0] - f < 6)) continue
      if (other && !rush && (other.own || (f - other.at) / (other.till - other.at) < S.lap)) continue
      const d = rush ? home[s] : apart(on[s], ball(Math.min(last, f + 6 + S.ahead), s))
      if (d > most) [who, most] = [s, d]
    }
    if (who >= 0) {
      const n = Math.min(takes(most), Math.max(1, left))
      const go = rush || left < n + back[0] + back[1] ? last : Math.min(last, f + n + S.ahead)
      swing[who] = { from: on[who], to: ball(go, who), at: f, till: f + n, own: false }
    }
    plan[f] = [0, 1].map((s) => {
        const w = swing[s]
        const tip = clamp(want[f][s].tip, -0.5, 1)
        if (!w) return { at: on[s], up: 0, tip }
        const u = clamp01((f - w.at) / Math.max(1, w.till - w.at))
        const e = smooth(u)
        const a = ball(f, s)
        const b = ball(w.at, s)
        const z = ball(w.till, s)
        if (w.own) {
          const by: Spot = [(w.from[0] - b[0]) * (1 - e) + (w.to[0] - z[0]) * e, (w.from[1] - b[1]) * (1 - e) + (w.to[1] - z[1]) * e]
          return { at: [a[0] + by[0], a[1] + by[1]], up: Math.max(0, want[f][s].up), tip: want[f][s].tip, by }
        }
        const d = apart(w.from, w.to)
        const hump = Math.sin(Math.PI * u)
        return {
          at: [mix(w.from[0], w.to[0], e), mix(w.from[1], w.to[1], e)],
          up: Math.min(S.high, S.lift + S.rise * d) * hump,
          tip: tip + 0.6 * Math.sin(Math.PI * Math.pow(u, 0.7)) * (1 - u) - 0.2 * hump * u,
        }
      })
  }
  // both on their way at once: no hop out of it
  plan.forEach((x, f) => {
    const m = Math.min(x[0].up, x[1].up) - 0.02
    if (m > 0 && !airs.some((a) => a.some(([i, j]) => f >= i && f <= j))) for (const w of x) w.up -= m
  })
  // the hips go where their feet are, a little evened out
  const near = [0.06, 0.12, 0.2, 0.24, 0.2, 0.12, 0.06]
  const even = (f: number, v: (f: number) => number): number => near.reduce((n, k, i) => n + k * v(clamp(f + i - 3, first, last)), 0) * clamp01(Math.min(f - first, last - f) / 3)
  const off = (k: 0 | 1) => (f: number): number => [0, 1].reduce((n, s) => n + (plan[f][s].at[k] - ball(f, s)[k]) / 2, 0)
  const place = (f: number, s: number): Footing => {
    const x = plan[f][s]
    const yaw = want[f][s].yaw
    return { x: x.at[0] - toe * Math.sin(yaw), z: x.at[1] - toe * Math.cos(yaw), yaw, up: x.up, tip: x.tip }
  }
  const deep = new Float32Array(c.frames)
  for (let f = first; f <= last; f++) {
    framePose(p, c, f)
    p.hips[0] += even(f, off(0)) / rest.leg
    p.hips[2] += even(f, off(1)) / rest.leg
    putPose(c, f, p)
    placeJoints(J, p, rest, FINGER_START)
    for (const s of [0, 1] as const) {
      const h = LEG_BONES[s].thigh * 3
      const x = place(f, s)
      const flat = Math.hypot(J.pos[h] - x.x, J.pos[h + 2] - x.z)
      const reach = rest.leg * 0.985
      const most = Math.sqrt(Math.max(0.04, reach * reach - flat * flat)) + rest.ankle + x.up + Math.max(0, Math.sin(x.tip)) * toe
      deep[f] = Math.max(deep[f], Math.min(S.give, J.pos[h + 1] - most))
    }
  }
  for (let f = first; f <= last; f++) {
    framePose(p, c, f)
    // as deep as the frames round it ask for, so it neither snaps nor falls short
    let give = 0
    for (let i = -3; i <= 3; i++) give = Math.max(give, deep[clamp(f + i, first, last)] * (1 - Math.abs(i) / 5))
    p.hips[1] -= give / rest.leg
    placeJoints(J, p, rest, FINGER_START)
    const moved = [even(f, off(0)), -give, even(f, off(1))]
    for (const s of [0, 1] as const) {
      const by = plan[f][s].by
      const a = LEG_BONES[s].foot * 3
      if (by) solveLeg(p, J, rest, s, [J.pos[a] - moved[0] + by[0], J.pos[a + 1] - moved[1], J.pos[a + 2] - moved[2] + by[1]])
      else setFoot(p, J, rest, s, place(f, s), knees[f][s])
    }
    putPose(c, f, p)
  }
  return align(c)
}

/** A clip's pose at a time, copied. */
const poseAt = (c: PoseClip, t: number): Pose => samplePose(makePose(), c, t)

/** Open or closed hands from another pose, the rest of the figure left alone. */
const hands = (p: Pose, from: Pose, w = 1): Pose => mixPose(p, p, from, w, MASK.fingers)

// ---- running -----------------------------------------------------------------------------------------------

/** A run with less bounce in the hips and less twist in the back, on the same footfalls. */
function calmRun(c: PoseClip, rest: RigRest, name: string, lift: number): PoseClip {
  const o = cutClip(c, name, 0, c.duration, c.duration, true)
  const n = o.frames - 1
  let mean = 0
  const spine = [BONE.spine1, BONE.spine2, BONE.spine3]
  const middle = new Float32Array(12)
  for (let f = 0; f < n; f++) {
    mean += o.hips[f * 3 + 1] / n
    spine.forEach((b, i) => {
      const at = (f * (o.rot.length / o.frames)) + b * 4
      const s = f && middle[i * 4] * o.rot[at] + middle[i * 4 + 1] * o.rot[at + 1] + middle[i * 4 + 2] * o.rot[at + 2] + middle[i * 4 + 3] * o.rot[at + 3] < 0 ? -1 : 1
      for (let k = 0; k < 4; k++) middle[i * 4 + k] += o.rot[at + k] * s
    })
  }
  for (let i = 0; i < 3; i++) quatNormalize(middle, i * 4)
  const p = makePose()
  for (let f = 0; f < o.frames; f++) {
    framePose(p, o, f)
    overFeet(p, rest, () => {
      p.hips[1] = mean + (p.hips[1] - mean) * STAND_IN.bounce
      spine.forEach((b, i) => quatMix(p.rot, b * 4, middle, i * 4, p.rot, b * 4, STAND_IN.twist))
      if (lift) {
        bend(p, 0, -lift, 0)
        nod(p, 0, lift * 0.8)
      }
    })
    putPose(o, f, p)
  }
  return align(o)
}

/** Let the feet roll: the source clips slap a foot flat, or off its heel, within one frame. */
function rollFeet(c: PoseClip, rest: RigRest): PoseClip {
  const n = c.frames - 1
  const p = makePose()
  const feet: Footing[][] = []
  const knees: number[][] = []
  for (let f = 0; f < n; f++) {
    feet.push(prints(framePose(p, c, f), rest))
    knees.push([kneeYaw(J, 0), kneeYaw(J, 1)])
  }
  for (let f = 0; f <= n; f++) {
    framePose(p, c, f)
    placeJoints(J, p, rest, FINGER_START)
    for (const s of [0, 1] as const) {
      const at = (d: number): number => feet[(f + d + n) % n][s].tip
      setFoot(p, J, rest, s, { ...feet[f % n][s], tip: at(-2) * 0.1 + at(-1) * 0.24 + at(0) * 0.32 + at(1) * 0.24 + at(2) * 0.1 }, knees[f % n][s])
    }
    putPose(c, f, p)
  }
  return align(c)
}

/**
 * A stride turned toward another heading (radians, + = left): each foot's way over the ground is turned about the body,
 * the legs are solved to it, the pelvis goes part of the way along and the chest keeps facing the front.
 */
function turnStride(c: PoseClip, rest: RigRest, name: string, heading: number, opt: { arms: number; upright: number; lean: number }): PoseClip {
  const o = cutClip(c, name, 0, c.duration, c.duration, true)
  const p = makePose()
  const cs = Math.cos(heading)
  const sn = Math.sin(heading)
  const middle = armsMiddle(c)
  for (let f = 0; f < o.frames; f++) {
    framePose(p, o, f)
    placeJoints(J, p, rest, FINGER_START)
    const feet = [footing(J, rest, 0), footing(J, rest, 1)]
    const turn = heading * STAND_IN.strafeHips
    turnBone(p, BONE.pelvis, 0, 1, 0, turn)
    bend(p, -turn / RAD, -opt.upright, -opt.lean * Math.sign(heading))
    nod(p, 0, opt.upright * 0.7, opt.lean * Math.sign(heading) * 0.8)
    calmArms(p, middle, opt.arms)
    placeJoints(J, p, rest, FINGER_START)
    for (const s of [0, 1] as const) {
      const x = feet[s].x * STAND_IN.strafeWide
      const z = feet[s].z
      setFoot(p, J, rest, s, { ...feet[s], x: x * cs + z * sn, z: -x * sn + z * cs, yaw: feet[s].yaw + heading * STAND_IN.strafeFeet }, heading * STAND_IN.strafeKnees)
    }
    putPose(o, f, p)
  }
  return align(o)
}

/** The stride run backwards: shorter, lower steps taken as much quicker, the trunk upright. */
function backStride(c: PoseClip, rest: RigRest, name: string, opt: { arms: number; upright: number; step: number }): PoseClip {
  const o = cutClip(c, name, c.duration, 0, c.duration * opt.step, true)
  const p = makePose()
  const middle = armsMiddle(c)
  for (let f = 0; f < o.frames; f++) {
    framePose(p, o, f)
    placeJoints(J, p, rest, FINGER_START)
    const feet = [footing(J, rest, 0), footing(J, rest, 1)]
    const knees = [kneeYaw(J, 0), kneeYaw(J, 1)]
    bend(p, 0, -opt.upright, 0)
    nod(p, 0, opt.upright * 0.7)
    calmArms(p, middle, opt.arms)
    placeJoints(J, p, rest, FINGER_START)
    for (const s of [0, 1] as const) {
      const up = Math.max(0, feet[s].up)
      setFoot(p, J, rest, s, { ...feet[s], z: feet[s].z * opt.step, up: feet[s].up - up * (1 - STAND_IN.backLift), tip: feet[s].tip * 0.7 }, knees[s])
    }
    putPose(o, f, p)
  }
  return align(o)
}

const ARMS = [BONE.clavL, BONE.armL, BONE.foreL, BONE.clavR, BONE.armR, BONE.foreR]
/** The middle of an arm swing. */
function armsMiddle(c: PoseClip): Float32Array {
  const m = new Float32Array(ARMS.length * 4)
  const size = c.rot.length / c.frames
  for (let f = 0; f < c.frames - 1; f++) ARMS.forEach((b, i) => { for (let k = 0; k < 4; k++) m[i * 4 + k] += c.rot[f * size + b * 4 + k] })
  ARMS.forEach((_, i) => quatNormalize(m, i * 4))
  return m
}
const calmArms = (p: Pose, middle: Float32Array, keep: number): void => ARMS.forEach((b, i) => quatMix(p.rot, b * 4, middle, i * 4, p.rot, b * 4, keep))

// ---- steps -------------------------------------------------------------------------------------------------

/** A foot's way over the ground: where it stands and from when to when (world: the figure's first facing). Between two
 *  stands it swings over. */
interface Stand {
  from: number
  to: number
  x: number
  z: number
  yaw: number
}

interface StepStyle {
  /** how high it swings (m) */
  lift: number
  /** degrees the heel is up as it leaves, and the foot is tipped as it lands (- = heel first) */
  off: number
  on: number
  /** swing round the figure's middle instead of straight across */
  round?: boolean
}

function step(stands: readonly Stand[], t: number, s: StepStyle): Footing {
  let i = stands.findIndex((x) => t <= x.to)
  if (i < 0) i = stands.length - 1
  const a = stands[i]
  if (t >= a.from || i === 0) {
    const leaves = i < stands.length - 1 ? ramp(t, a.to - 0.12, a.to) : 0
    const landed = i > 0 ? 1 - ramp(t, a.from, a.from + 0.07) : 0
    return { x: a.x, z: a.z, yaw: a.yaw, up: 0, tip: (s.off * leaves + s.on * landed) * RAD }
  }
  const b = stands[i - 1]
  const u = clamp01((t - b.to) / (a.from - b.to))
  const e = smooth(u)
  let x = mix(b.x, a.x, e)
  let z = mix(b.z, a.z, e)
  if (s.round) {
    const r = mix(Math.hypot(b.x, b.z), Math.hypot(a.x, a.z), e)
    const from = Math.atan2(b.x, b.z)
    let to = Math.atan2(a.x, a.z)
    while (to < from) to += Math.PI * 2
    x = Math.sin(mix(from, to, e)) * r
    z = Math.cos(mix(from, to, e)) * r
  }
  return { x, z, yaw: mix(b.yaw, a.yaw, e), up: s.lift * Math.sin(Math.PI * Math.pow(u, 0.85)), tip: mix(s.off * (1 - ramp(u, 0, 0.6)), s.on, ramp(u, 0.6, 1)) * RAD }
}

/** A standing foot turned on its ball. */
function onBall<T extends { x: number; z: number; yaw: number }>(f: T, rest: RigRest, by: number): T {
  const toe = flatOf(rest).ahead
  return { ...f, x: f.x + toe * (Math.sin(f.yaw) - Math.sin(f.yaw + by)), z: f.z + toe * (Math.cos(f.yaw) - Math.cos(f.yaw + by)), yaw: f.yaw + by }
}

/** A place in the world seen from the figure standing at `root`. */
function seen(f: Footing, root: ArrayLike<number>): Footing {
  const s = Math.sin(root[3])
  const c = Math.cos(root[3])
  const dx = f.x - root[0]
  const dz = f.z - root[2]
  return { ...f, x: dx * c - dz * s, z: dx * s + dz * c, yaw: f.yaw - root[3] }
}

/** Stand the figure on both feet given in the world, the knees between the feet's way and the hips'. */
function standOn(p: Pose, rest: RigRest, root: ArrayLike<number>, left: Footing, right: Footing, knee = 0.6): void {
  placeJoints(J, p, rest, FINGER_START)
  ;[left, right].forEach((f, s) => {
    const x = seen(f, root)
    setFoot(p, J, rest, s as 0 | 1, x, x.yaw * knee)
  })
}

// ---- stances -----------------------------------------------------------------------------------------------

/** A stance by numbers: metres and degrees on the game's rig. */
interface Stance {
  /** arms, wrists and fingers start from this pose */
  arms: Pose
  /** x, z, yaw of each foot */
  left: V3
  right: V3
  /** the hips against standing upright: left, up, forward */
  hips: V3
  /** yaw, pitch, roll of the pelvis, and of the chest (both against facing straight ahead) */
  pelvis: V3
  chest: V3
  /** the head against looking straight ahead: yaw, pitch */
  head?: readonly [number, number]
  /** wrists, and where the elbows point */
  handL?: V3
  handR?: V3
  elbowL?: V3
  elbowR?: V3
  /** heels up (degrees), left and right */
  tips?: readonly [number, number]
}

const TRUNK = [BONE.pelvis, BONE.spine1, BONE.spine2, BONE.spine3, BONE.neck, BONE.head]
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]

/** Pose the figure in a stance. */
function stand(p: Pose, rest: RigRest, s: Stance): void {
  copyPose(p, s.arms)
  for (const b of TRUNK) quatCopy(p.rot, b * 4, rest.turn, b * 4)
  for (let k = 0; k < 3; k++) p.hips[k] = s.hips[k] / rest.leg
  turnBy(p, BONE.pelvis, ...s.pelvis)
  bend(p, s.chest[0] - s.pelvis[0], s.chest[1] - s.pelvis[1], s.chest[2] - s.pelvis[2])
  nod(p, (s.head?.[0] ?? 0) - s.chest[0], (s.head?.[1] ?? 0) - s.chest[1], -s.chest[2])
  placeJoints(J, p, rest, FINGER_START)
  if (s.handL) solveArm(p, J, 0, s.handL, s.elbowL ?? [0.5, -1, -0.3])
  if (s.handR) solveArm(p, J, 1, s.handR, s.elbowR ?? [-0.5, -1, -0.3])
  placeJoints(J, p, rest, FINGER_START)
  setFoot(p, J, rest, 0, { x: s.left[0], z: s.left[1], yaw: s.left[2] * RAD, up: 0, tip: (s.tips?.[0] ?? 0) * RAD }, s.left[2] * RAD * 0.8 + s.pelvis[0] * RAD * 0.2)
  setFoot(p, J, rest, 1, { x: s.right[0], z: s.right[1], yaw: s.right[2] * RAD, up: 0, tip: (s.tips?.[1] ?? 0) * RAD }, s.right[2] * RAD * 0.8 + s.pelvis[0] * RAD * 0.2)
}

/** A stance that breathes and sways: `sway` moves the numbers over one turn of the loop (w = 0..2PI). */
function standing(name: string, seconds: number, rest: RigRest, s: Stance, sway: (w: number, s: Stance) => Partial<Stance>): PoseClip {
  return make(name, seconds, true, (p, t) => {
    const w = (t / seconds) * Math.PI * 2
    stand(p, rest, { ...s, ...sway(w, s) })
  })
}

// ---- the recipes -------------------------------------------------------------------------------------------

interface Made {
  clip: PoseClip
  strike?: number
  fx?: readonly (readonly [string, number])[]
  /** pressing again goes on to the next move from here */
  combo?: number
}
type Recipe = (k: Kit) => Made

const COMBAT = 'BendWS_I00_CombatIdle_v02'

/** The stance everything neutral starts from and ends in. */
const ready = (k: Kit): PoseClip => k.clip(COMBAT, 'Kata_Kamae_Loop')

/** Both feet of a pose. */
const prints = (p: Pose, rest: RigRest): [Footing, Footing] => {
  placeJoints(J, p, rest, FINGER_START)
  return [footing(J, rest, 0), footing(J, rest, 1)]
}

/** The travel of a clip in its own words: `way` gives left, up, forward (m) and yaw (radians) at each second. */
function carried(c: PoseClip, way: (t: number) => readonly number[]): PoseClip {
  for (let f = 0; f < c.frames; f++) c.root.set(way(f / FPS), f * 4)
  return c
}

/** How far a stride has carried the body at each frame: the standing foot is the measure, the mean speed in the air. */
function strideWay(c: PoseClip, rest: RigRest): (t: number) => number {
  const feet = clipFeet(c, rest)
  const p = makePose()
  const z: [Float32Array, Float32Array] = [new Float32Array(c.frames), new Float32Array(c.frames)]
  for (let f = 0; f < c.frames; f++) prints(framePose(p, c, f), rest).forEach((x, i) => (z[i][f] = x.z))
  const sum = new Float32Array(c.frames)
  for (let f = 1; f < c.frames; f++) {
    let d = 0
    let n = 0
    for (const i of [0, 1] as const) {
      const down = i ? feet.right.down : feet.left.down
      if (!down[f] || !down[f - 1]) continue
      d += z[i][f - 1] - z[i][f]
      n++
    }
    sum[f] = sum[f - 1] + (n ? d / n : feet.speed / FPS)
  }
  const all = sum[c.frames - 1]
  return (t) => {
    const turns = Math.floor(t / c.duration)
    const x = clamp((t - turns * c.duration) * FPS, 0, c.frames - 1)
    const f = Math.min(c.frames - 2, Math.floor(x))
    return turns * all + mix(sum[f], sum[f + 1], x - f)
  }
}

/** Between two angles the short way round. */
const mixYaw = (a: number, b: number, u: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * u
const mixFoot = (a: Footing, b: Footing, u: number): Footing => ({
  x: mix(a.x, b.x, u), z: mix(a.z, b.z, u), yaw: mixYaw(a.yaw, b.yaw, u), up: mix(a.up, b.up, u), tip: mix(a.tip, b.tip, u),
})

/** From the ready stance into the run: the front foot holds the ground while the back one swings through. */
function startRun(k: Kit): PoseClip {
  const jog = k.role('jog.f')
  const way = strideWay(jog, k.rest)
  const idle = poseAt(ready(k), 0)
  const from = prints(idle, k.rest)
  const p1 = makePose()
  // the moment of the stride at which the left foot stands where it does in the stance
  let t0 = 0.06
  for (let t = 0.04; t < 0.24; t += 0.005) if (Math.abs(prints(samplePose(p1, jog, t), k.rest)[0].z - from[0].z) < Math.abs(prints(samplePose(p1, jog, t0), k.rest)[0].z - from[0].z)) t0 = t
  // the stride picks up speed
  const T = 0.6
  const clock = (t: number): number => {
    let x = 0
    for (let i = 0; i < 24; i++) x += mix(0.22, 1, smooth(((i + 0.5) / 24) * t / 0.4)) * (t / 24)
    return t0 + x
  }
  const lean = curve([0, 0, 0], [0.12, 14, -0.05], [0.3, 9, -0.03], [T, 0, 0])
  return make('start', T, false, (p, t, root) => {
    const at = clock(t)
    root[2] = way(at) - way(t0)
    samplePose(p1, jog, at)
    const run = prints(p1, k.rest)
    mixPose(p, idle, p1, smooth(t / 0.26))
    const [pitch, down] = lean(t)
    bend(p, 0, pitch, 0)
    nod(p, 0, -pitch * 0.7)
    p.hips[1] += down / k.rest.leg
    p.hips[2] += (pitch * 0.004) / k.rest.leg
    const l = mixFoot(seen(from[0], root), run[0], ramp(t, 0.1, 0.34))
    if (t < 0.2) l.up = Math.max(0, l.up * ramp(t, 0.1, 0.2))
    const u = ramp(t, 0.03, 0.3)
    const r = mixFoot(seen(from[1], root), run[1], u)
    r.up = Math.max(0, r.up) + 0.07 * Math.sin(Math.PI * u)
    r.tip += 0.5 * Math.sin(Math.PI * Math.min(1, u * 1.4)) * (1 - u)
    placeJoints(J, p, k.rest, FINGER_START)
    setFoot(p, J, k.rest, 0, l, l.yaw * 0.6)
    setFoot(p, J, k.rest, 1, r, r.yaw * 0.6)
  })
}

/** Out of the run into the stance: the right heel is thrown out in front, the body leans back against it and sinks. */
function stopRun(k: Kit): PoseClip {
  const jog = k.role('jog.f')
  const way = strideWay(jog, k.rest)
  const feet = clipFeet(jog, k.rest)
  const idle = poseAt(ready(k), 0)
  const to = prints(idle, k.rest)
  const T = 0.6
  const lands = feet.right.lands * jog.duration
  const hit = 0.07
  const p1 = makePose()
  const dig = prints(samplePose(p1, jog, lands), k.rest)[1]
  const before = way(lands) - way(lands - hit)
  const planted = before + dig.z + 0.06
  const end = planted - to[1].z
  // most of the speed goes into the first step, the rest into the one thrown out in front
  const left = end - before
  const go = (t: number): number => {
    if (t <= hit) return way(lands - hit + t) - way(lands - hit)
    const x = 1 - Math.exp((-(t - hit) * feet.speed) / left)
    return before + left * x + left * (1 - x) * ramp(t, 0.36, 0.5)
  }
  const body = curve([0, 0, 0, 0], [hit, -8, -0.05, -0.04], [0.19, -27, -0.18, -0.13], [0.3, -20, -0.17, -0.1], [0.45, 6, -0.04, 0.01], [T, 0, 0, 0])
  const right: Footing = { ...to[1], x: mix(dig.x, to[1].x, 0.6), z: planted, yaw: to[1].yaw * 0.7, up: 0, tip: 0 }
  return make('stop', T, false, (p, t, root) => {
    root[2] = go(t)
    samplePose(p1, jog, lands - hit + Math.min(t, hit + 0.03))
    const run = prints(p1, k.rest)
    mixPose(p, p1, idle, smooth((t - 0.02) / 0.34))
    const [pitch, down, back] = body(t)
    turnBy(p, BONE.pelvis, 0, pitch * 0.45, 0)
    bend(p, 0, pitch * 0.55, 0)
    nod(p, 0, -pitch * 0.7)
    p.hips[1] += down / k.rest.leg
    p.hips[2] += back / k.rest.leg
    const r = mixFoot(run[1], { ...seen(right, root), tip: -0.45 * (1 - ramp(t, hit, 0.2)) }, ramp(t, 0, hit))
    const u = ramp(t, 0.02, 0.25)
    const l = mixFoot(run[0], { ...seen({ ...to[0], z: end + to[0].z, tip: 0, up: 0 }, root), tip: -0.4 * (1 - ramp(t, 0.24, 0.36)) }, u)
    l.up = Math.max(0, l.up) + 0.03 * Math.sin(Math.PI * u)
    placeJoints(J, p, k.rest, FINGER_START)
    setFoot(p, J, k.rest, 0, l, l.yaw * 0.6)
    setFoot(p, J, k.rest, 1, r, r.yaw * 0.6)
  })
}

/** Turning on the spot to the left: the eyes go first, the near foot opens the turn, the far one follows round. */
function pivot(k: Kit, degrees: number, seconds: number): PoseClip {
  const idle = poseAt(ready(k), 0)
  const at = prints(idle, k.rest)
  const T = seconds
  const all = degrees * RAD
  const yaw = curve([0, 0], [T * 0.12, 0.03], [T * 0.5, 0.55], [T * 0.86, 0.99], [T, 1])
  const eyes = curve([0, 0], [T * 0.25, 1], [T * 0.7, 0.25], [T, 0])
  const sink = curve([0, 0, 0], [T * 0.3, -0.06, -0.035], [T * 0.62, -0.055, 0.035], [T, 0, 0])
  const turned = (f: Footing): Footing => ({ ...f, x: f.x * Math.cos(all) + f.z * Math.sin(all), z: -f.x * Math.sin(all) + f.z * Math.cos(all), yaw: f.yaw + all })
  const steps = at.map((f, i) => {
    const o = turned(f)
    const [off, on] = i ? [T * 0.5, T * 0.86] : [T * 0.1, T * 0.46]
    return [{ from: 0, to: off, x: f.x, z: f.z, yaw: f.yaw }, { from: on, to: T, x: o.x, z: o.z, yaw: o.yaw }]
  })
  const style: StepStyle = { lift: 0.075, off: 26, on: 6, round: true }
  return make(degrees > 120 ? 'pivot.180' : 'pivot.90', T, false, (p, t, root) => {
    copyPose(p, idle)
    root[3] = yaw(t)[0] * all
    const [down, side] = sink(t)
    p.hips[1] += down / k.rest.leg
    p.hips[0] += side / k.rest.leg
    const e = eyes(t)[0]
    const lead = Math.min(38, degrees * 0.34) * e
    bend(p, lead * 0.5, 7 * e, -5 * e)
    nod(p, lead * 0.8, -5 * e, 4 * e)
    const foot = (i: 0 | 1): Footing => {
      const f = step(steps[i], t, style)
      // the foot that still stands turns on its ball with the body, as far as an ankle goes
      const first = steps[i][0]
      if (t <= first.to) {
        const o = onBall(f, k.rest, clamp(root[3] * 0.6, 0, 45 * RAD) * ramp(t, 0, first.to))
        o.tip = Math.max(f.tip, i ? 0.35 * ramp(t, T * 0.15, first.to) : 0)
        return o
      }
      if (t < steps[i][1].from) {
        const u = ramp(t, first.to, steps[i][1].from)
        const o = onBall(first, k.rest, clamp(yaw(first.to)[0] * all * 0.6, 0, 45 * RAD))
        f.x += (o.x - first.x) * (1 - u)
        f.z += (o.z - first.z) * (1 - u)
        f.yaw = mix(o.yaw, steps[i][1].yaw, u)
      }
      return f
    }
    standOn(p, k.rest, root, foot(0), foot(1))
  })
}

/** One long low burst: the near foot reaches, the other drives, both are off the ground in between. */
function dash(k: Kit, id: RoleId, way: 'f' | 'b' | 'l' | 'r'): PoseClip {
  const T = 0.45
  const idle = poseAt(ready(k), 0)
  const at = prints(idle, k.rest)
  const far = way === 'f' ? STAND_IN.dash : STAND_IN.dash - 0.2
  const go = curve([0, 0], [0.05, 0.03], [0.12, 0.17], [0.22, 0.53], [0.3, 0.82], [0.38, 0.965], [T, 1])
  const dx = way === 'l' ? far : way === 'r' ? -far : 0
  const dz = way === 'f' ? far : way === 'b' ? -far : 0
  // the foot on the side it goes to reaches first
  const first = way === 'f' || way === 'l' ? 0 : 1
  const steps = at.map((f, i) => {
    const [off, on] = i === first ? [0.03, 0.29] : [0.125, 0.4]
    return [{ from: 0, to: off, x: f.x, z: f.z, yaw: f.yaw }, { from: on, to: T, x: f.x + dx, z: f.z + dz, yaw: f.yaw }]
  })
  const style: StepStyle = { lift: way === 'b' ? 0.09 : 0.13, off: 46, on: way === 'b' ? 18 : -8 }
  const reach = way === 'f' ? poseAt(k.clip('Sword_Dash'), 0.5) : way === 'b' ? poseAt(k.clip('Punch_Cross'), 0) : poseAt(k.clip('Sword_Block', 'Punch_Cross'), 0.35)
  const s = way === 'l' ? 1 : way === 'r' ? -1 : 0
  // hips up/down, pitch, roll, yaw, and how much of the arms' pose
  const body = way === 'f'
    ? curve([0, 0, 0, 0, 0, 0], [0.07, -0.16, 22, 0, 0, 0.35], [0.2, -0.2, 40, 0, 0, 1], [0.31, -0.25, 24, 0, 0, 0.8], [T, -0.06, 5, 0, 0, 0.12])
    : way === 'b'
      ? curve([0, 0, 0, 0, 0, 0], [0.07, -0.17, 12, 0, 0, 0.6], [0.2, -0.13, 26, 0, 0, 1], [0.32, -0.23, 22, 0, 0, 0.9], [T, -0.06, 6, 0, 0, 0.3])
      : curve([0, 0, 0, 0, 0, 0], [0.07, -0.17, 10, -12 * s, 8 * s, 0.4], [0.2, -0.17, 15, -20 * s, 24 * s, 0.75], [0.32, -0.24, 15, 14 * s, 12 * s, 0.6], [T, -0.06, 4, 3 * s, 0, 0.15])
  return make(id, T, false, (p, t, root) => {
    const u = go(t)[0]
    root[0] = dx * u
    root[2] = dz * u
    const [down, pitch, roll, yaw, arms] = body(t)
    copyPose(p, idle)
    mixPose(p, p, reach, arms, MASK.arms)
    turnBy(p, BONE.pelvis, yaw, pitch * 0.35, roll * 0.5)
    bend(p, -yaw * 0.6, pitch * 0.65, roll * 0.5)
    nod(p, -yaw * 0.4, -pitch * 0.75, -roll * 0.7)
    p.hips[1] += down / k.rest.leg
    standOn(p, k.rest, root, step(steps[0], t, style), step(steps[1], t, style), 0.7)
  })
}

/** A soft slide away, the arms drawing the mist closed behind it. */
function mistStep(k: Kit): PoseClip {
  const T = 0.7
  const idle = poseAt(ready(k), 0)
  const at = prints(idle, k.rest)
  const [dx, dz] = [-0.75, -1.25]
  const go = curve([0, 0], [0.08, 0.02], [0.24, 0.36], [0.44, 0.86], [0.56, 0.98], [T, 1])
  const steps = at.map((f, i) => {
    const [off, on] = i ? [0.05, 0.36] : [0.2, 0.52]
    return [{ from: 0, to: off, x: f.x, z: f.z, yaw: f.yaw }, { from: on, to: T, x: f.x + dx, z: f.z + dz, yaw: f.yaw }]
  })
  const style: StepStyle = { lift: 0.05, off: 24, on: 14 }
  const body = curve([0, 0, 0, 0, 0], [0.12, -0.12, 9, 0, 0.6], [0.32, -0.13, -4, -26, 1], [0.5, -0.1, 3, 14, 0.8], [T, 0, 0, 0, 0])
  return make('water.mist', T, false, (p, t, root) => {
    const u = go(t)[0]
    root[0] = dx * u
    root[2] = dz * u
    const [down, pitch, yaw, arms] = body(t)
    copyPose(p, idle)
    p.hips[1] += down / k.rest.leg
    turnBy(p, BONE.pelvis, yaw * 0.5, pitch * 0.3, 0)
    bend(p, yaw * 0.5, pitch * 0.7, 0)
    nod(p, -yaw * 0.8, -pitch * 0.6)
    placeJoints(J, p, k.rest, FINGER_START)
    const w = (t / T) * Math.PI * 2
    for (const s of [0, 1] as const) {
      const x = s ? -1 : 1
      const h = (s ? BONE.handR : BONE.handL) * 3
      // out from the hips, up and round, together in front of the face, down
      const to = [x * (0.2 + 0.26 * Math.sin(w * 0.8 + 0.3)), 1.18 + down + 0.3 * -Math.cos(w * 0.9), 0.34 - 0.08 * Math.sin(w)]
      solveArm(p, J, s, [mix(J.pos[h], to[0], arms), mix(J.pos[h + 1], to[1], arms), mix(J.pos[h + 2], to[2], arms)], [x, -0.6, -0.2])
    }
    standOn(p, k.rest, root, step(steps[0], t, style), step(steps[1], t, style), 0.7)
  })
}

/** Under the blow: the knees fold, the trunk dips and slips to the side, the hands stay up. */
function duck(k: Kit): PoseClip {
  const idle = poseAt(ready(k), 0)
  const guard = poseAt(k.clip('Punch_Cross'), 0)
  const body = curve([0, 0, 0, 0, 0], [0.13, -0.33, 34, -8, 0.05], [0.26, -0.38, 40, 4, 0], [0.38, -0.3, 30, 12, -0.05], [0.6, 0, 0, 0, 0])
  return make('duck', 0.6, false, (p, t) => {
    copyPose(p, idle)
    const [down, pitch, roll, side] = body(t)
    const w = clamp01(-down / 0.33)
    mixPose(p, p, guard, w * 0.9, MASK.arms)
    overFeet(p, k.rest, () => {
      p.hips[1] += down / k.rest.leg
      p.hips[0] += side / k.rest.leg
      p.hips[2] -= (w * 0.06) / k.rest.leg
      turnBy(p, BONE.pelvis, 0, pitch * 0.3, roll * 0.3)
      bend(p, 0, pitch * 0.7, roll * 0.7)
      nod(p, 0, -pitch * 0.62, -roll * 0.6)
    })
  })
}

/** Backwards over the hands' height: a deep push, the knees come over, the feet come round under it. */
function backflip(k: Kit): PoseClip {
  const T = 0.9
  const idle = poseAt(ready(k), 0)
  const deep = poseAt(k.clip('Jump_Land'), 0.16)
  const up = poseAt(k.clip('Kata_Rise'), 0.52)
  const tuck = poseAt(k.clip('NinjaJump_Idle_Loop'), 0.3)
  const low = Math.min(...prints(tuck, k.rest).map((f) => f.up))
  tuck.hips[1] -= low / k.rest.leg
  const OFF = 0.2
  const ON = 0.68
  const turn = curve([0, 0], [OFF - 0.06, -4], [OFF + 0.04, -28], [0.32, -120], [0.46, -238], [0.6, -330], [ON, -352], [ON + 0.08, -360], [T, -360])
  const back = curve([0, 0], [OFF - 0.06, -0.04], [OFF, -0.14], [ON, -STAND_IN.flipBack * 0.95], [ON + 0.1, -STAND_IN.flipBack], [T, -STAND_IN.flipBack])
  const shape = curve([0, 1, 0, 0, 0], [0.1, 0, 1, 0, 0], [OFF, 0, 0, 1, 0], [0.33, 0, 0, 0.1, 0.9], [0.5, 0, 0, 0.12, 0.88], [ON - 0.02, 0, 0.55, 0.45, 0], [ON + 0.07, 0, 1, 0, 0], [T, 1, 0, 0, 0])
  const poses = [idle, deep, up, tuck]
  const stands = [prints(deep, k.rest), prints(idle, k.rest)]
  return make('backflip', T, false, (p, t, root) => {
    const w = shape(t)
    copyPose(p, poses[0])
    let sum = 0
    poses.forEach((x, i) => {
      if (w[i] <= 0.001) return
      sum += w[i]
      mixPose(p, p, x, w[i] / sum)
    })
    root[2] = back(t)[0]
    const u = clamp01((t - OFF) / (ON - OFF))
    const air = 4 * u * (1 - u)
    const a = turn(t)[0]
    // it turns about its middle, a hand above the hips
    const mid = 0.12
    turnBone(p, BONE.pelvis, 1, 0, 0, a * RAD)
    p.hips[1] += (STAND_IN.flipUp * air + mid * (1 - Math.cos(a * RAD))) / k.rest.leg
    p.hips[2] += (-mid * Math.sin(a * RAD)) / k.rest.leg
    if (t < OFF || t > ON) {
      // on the ground: the feet hold
      const start = t < OFF
      const at = start ? stands[0] : stands[1]
      const w2 = start ? ramp(t, 0, 0.1) : 1 - ramp(t, ON, T - 0.06)
      const own = prints(p, k.rest)
      for (const i of [0, 1] as const) {
        const hold = start ? mixFoot(stands[1][i], stands[0][i], w2) : mixFoot(at[i], stands[0][i], w2)
        const f = { ...hold, z: hold.z - (start ? root[2] : 0) * 0.7, up: Math.max(0, start ? 0 : own[i].up * (1 - ramp(t, ON, ON + 0.05))), tip: start ? 0.6 * ramp(t, OFF - 0.08, OFF) : 0.3 * (1 - ramp(t, ON, ON + 0.09)) }
        setFoot(p, J, k.rest, i, f, f.yaw * 0.6)
      }
    }
  })
}

/** Struck: the body gives way from the blow over feet that hold, the head whips after it, the arms are left behind. */
function struck(k: Kit, id: RoleId, from: 'front' | 'back' | 'left' | 'right'): PoseClip {
  const idle = poseAt(ready(k), 0)
  const a = curve([0, 0.25], [0.07, 1], [0.17, 0.62], [0.3, -0.14], [0.45, 0])
  const late = curve([0, -0.2], [0.05, -0.45], [0.13, 1], [0.24, 0.3], [0.34, -0.12], [0.45, 0])
  const s = from === 'left' ? 1 : from === 'right' ? -1 : 0
  const f = from === 'front' ? 1 : from === 'back' ? -1 : 0
  return make(id, 0.45, false, (p, t) => {
    copyPose(p, idle)
    const x = a(t)[0]
    const y = late(t)[0]
    overFeet(p, k.rest, () => {
      p.hips[0] -= (0.075 * s * x) / k.rest.leg
      p.hips[2] -= (0.085 * f * x) / k.rest.leg
      p.hips[1] -= (0.05 * Math.abs(x)) / k.rest.leg
      turnBy(p, BONE.pelvis, -9 * s * x, -5 * f * x, 5 * s * x)
      bend(p, (-16 * s + 8 * f) * x, -26 * f * x, 21 * s * x)
      nod(p, -14 * s * y, -24 * f * y, 20 * s * y)
      // the arms hang back where the body was
      const swing = (30 * f - 6 * Math.abs(s)) * x
      for (const b of [BONE.armL, BONE.armR]) turnBy(p, b, 0, -swing, -14 * s * x)
      turnBy(p, BONE.foreL, 0, -10 * Math.abs(x), 0)
      turnBy(p, BONE.foreR, 0, -10 * Math.abs(x), 0)
    })
  })
}

/** Driven back: folded over the blow, three catching steps, then up again into the stance. */
function knockback(k: Kit): PoseClip {
  const T = 0.8
  const idle = poseAt(ready(k), 0)
  const at = prints(idle, k.rest)
  const D = -1.35
  const go = curve([0, 0], [0.1, 0.17], [0.3, 0.62], [0.52, 0.93], [0.66, 1], [T, 1])
  const l: Stand[] = [
    { from: 0, to: 0.16, x: at[0].x, z: at[0].z, yaw: at[0].yaw },
    { from: 0.35, to: T, x: at[0].x, z: D + at[0].z, yaw: at[0].yaw },
  ]
  const r: Stand[] = [
    { from: 0, to: 0.02, x: at[1].x, z: at[1].z, yaw: at[1].yaw },
    { from: 0.2, to: 0.37, x: at[1].x - 0.04, z: D * 0.62 + at[1].z, yaw: at[1].yaw },
    { from: 0.55, to: T, x: at[1].x, z: D + at[1].z, yaw: at[1].yaw },
  ]
  const style: StepStyle = { lift: 0.09, off: 14, on: 20 }
  const body = curve([0, 6, -0.02, -0.02, 0], [0.09, 34, -0.13, -0.1, 1], [0.26, 14, -0.16, -0.06, 0.7], [0.45, -7, -0.12, 0.04, 0.3], [0.62, 6, -0.06, 0, 0], [T, 0, 0, 0, 0])
  return make('knockback', T, false, (p, t, root) => {
    copyPose(p, idle)
    root[2] = D * go(t)[0]
    const [pitch, down, back, arms] = body(t)
    p.hips[1] += down / k.rest.leg
    p.hips[2] += back / k.rest.leg
    turnBy(p, BONE.pelvis, 0, pitch * 0.35, 0)
    bend(p, 0, pitch * 0.65, 0)
    nod(p, 0, -pitch * 0.5)
    for (const [b, side] of [[BONE.armL, 1], [BONE.armR, -1]] as const) turnBy(p, b, 0, -34 * arms, 22 * arms * side)
    standOn(p, k.rest, root, step(l, t, style), step(r, t, style))
  })
}

/** Lying on the back: where a knockdown ends and a kip-up begins. */
const lying = (k: Kit): Pose => {
  const c = k.clip('Hit_Knockback', 'Death01')
  return poseAt(c, c.duration)
}

function knockdown(k: Kit): PoseClip {
  const c = k.clip('Hit_Knockback', 'Death01')
  const idle = poseAt(ready(k), 0)
  const time = curve([0, 0], [0.1, 0.05], [0.4, 0.27], [0.55, 0.39], [0.95, 0.72], [1.2, c.duration])
  const o = make('knockdown', 1.2, false, (p, t) => {
    samplePose(p, c, time(t)[0])
    const w = 1 - ramp(t, 0, 0.13)
    if (w > 0) mixPose(p, copyPose(A, p), idle, w)
  })
  return carried(o, curveWay([0, 0], [0.08, -0.06], [0.45, -1.15], [0.62, -1.4], [0.8, -1.5], [1.2, -1.5]))
}
/** Travel straight ahead (+) or back (-) through keys [seconds, metres]. */
function curveWay(...keys: readonly (readonly [number, number])[]): (t: number) => readonly number[] {
  const go = curve(...keys)
  return (t) => [0, 0, go(t)[0], 0]
}

/** From the back onto the feet: the knees come over the head, the legs whip up and round, the feet land under the hips. */
function kipup(k: Kit): PoseClip {
  const roll = k.clip('Roll')
  const lie = lying(k)
  const idle = poseAt(ready(k), 0)
  const T = 0.9
  const time = curve([0, 0.55], [0.24, 0.56], [0.36, 0.66], [0.5, 0.82], [0.62, 0.95], [T, 1.2])
  return make('kipup', T, false, (p, t) => {
    samplePose(p, roll, time(t)[0])
    const w = 1 - ramp(t, 0, 0.24)
    if (w > 0) mixPose(p, copyPose(A, p), lie, w)
    // the whip lifts it clear of the ground before the feet come down
    const u = clamp01((t - 0.3) / 0.3)
    p.hips[1] += (0.2 * 4 * u * (1 - u)) / k.rest.leg
    const e = ramp(t, 0.62, T)
    if (e > 0) mixPose(p, copyPose(A, p), idle, e)
  })
}

/** Bent over, hands on the thighs, two deep breaths, and up again. */
function recover(k: Kit): PoseClip {
  const T = 2
  const idle = poseAt(ready(k), 0)
  const arms = poseAt(k.clip('Idle_Loop'), 0)
  const s: Stance = {
    arms, left: [0.2, 0.08, 18], right: [-0.2, -0.06, -24], hips: [0, -0.17, -0.12], pelvis: [0, 24, 0], chest: [-4, 58, 0], head: [0, 34],
  }
  const p1 = makePose()
  const feet = prints(idle, k.rest)
  const shape = curve([0, 0], [0.4, 1], [1.55, 1], [T, 0])
  return make('recover', T, false, (p, t) => {
    const breath = Math.sin((t / 0.86) * Math.PI * 2)
    stand(p1, k.rest, { ...s, hips: add(s.hips, [0, 0.012 * breath, 0]), chest: [-4, 58 - 4.5 * breath, 0], head: [0, 34 + 3 * breath] })
    placeJoints(J, p1, k.rest, FINGER_START)
    for (const i of [0, 1] as const) {
      const b = LEG_BONES[i]
      const knee = [0, 1, 2].map((n) => mix(J.pos[b.thigh * 3 + n], J.pos[b.calf * 3 + n], 0.8))
      solveArm(p1, J, i, [knee[0] + (i ? -0.02 : 0.02), knee[1] + 0.085, knee[2] + 0.03], [i ? -1 : 1, 0.1, -0.35])
      turnBy(p1, i ? BONE.armR : BONE.armL, 0, 0, (i ? 1 : -1) * breath)
    }
    const w = shape(t)[0]
    mixPose(p, idle, p1, w)
    // the feet widen in two small steps and come back the same way
    placeJoints(J, p, k.rest, FINGER_START)
    ;[0, 1].forEach((i) => {
      const a = feet[i]
      const wide = i ? s.right : s.left
      const b: Footing = { x: wide[0], z: wide[1], yaw: wide[2] * RAD, up: 0, tip: 0 }
      const [u, v] = i ? [ramp(t, 0.2, 0.42), ramp(t, 1.55, 1.75)] : [ramp(t, 0.02, 0.24), ramp(t, 1.75, 1.95)]
      const f = mixFoot(a, b, u * (1 - v))
      f.up = 0.045 * (Math.sin(Math.PI * u) + Math.sin(Math.PI * v))
      f.tip = 0
      setFoot(p, J, k.rest, i as 0 | 1, f, f.yaw * 0.7)
    })
  })
}

/** A clip made in place, carried along the way bending-moves.ts gives for it. */
function onPath(c: PoseClip, name: string, id: keyof typeof BEND_MOVES, from: number, to: number): PoseClip {
  const plan = BEND_MOVES[id].plans.find((p) => p.clip === c.name)
  const o = cutClip(c, name, from, to)
  if (!plan?.path) return o
  const at = (t: number) => pathAt(plan, 1 + (from + t) * FPS)
  const a = { ...at(0) }
  const s = Math.sin(a.turn * RAD)
  const cs = Math.cos(a.turn * RAD)
  return carried(o, (t) => {
    const b = at(t)
    const dx = b.left - a.left
    const dz = b.fwd - a.fwd
    return [dx * cs - dz * s, b.up - a.up, dx * s + dz * cs, (b.turn - a.turn) * RAD]
  })
}

/** The five fighting stances. */
const STANCES: Record<'earth' | 'stone' | 'water' | 'fire' | 'air', (k: Kit) => PoseClip> = {
  // wide and low, one palm out, one fist at the ribs: nothing moves but the breath
  earth: (k) =>
    standing('idle.earth', 2, k.rest, {
      arms: poseAt(k.clip('Kata_Horse_Loop'), 0), left: [0.31, 0.12, 32], right: [-0.31, -0.1, -38], hips: [0, -0.24, -0.01],
      pelvis: [-6, 5, 0], chest: [-10, 7, 0], handL: [0.17, 1.2, 0.44], handR: [-0.21, 1.02, 0.12], elbowL: [0.7, -1, -0.1], elbowR: [-0.5, -0.4, -1],
    }, (w, s) => {
      const b = Math.sin(w)
      return { hips: add(s.hips, [0.006 * Math.cos(w), 0.007 * b, 0]), chest: [-10, 7 - 1.6 * b, 0], handL: add(s.handL!, [0, 0.011 * Math.sin(w - 0.6), 0]), handR: add(s.handR!, [0, 0.009 * Math.sin(w - 0.5), 0]) }
    }),
  // set like a wall: fists up in front, square and heavy
  stone: (k) =>
    standing('idle.stone', 2, k.rest, {
      arms: hands(poseAt(ready(k), 0), poseAt(k.clip('Kata_Punch'), 0.3)), left: [0.2, 0.2, 14], right: [-0.2, -0.18, -48], hips: [0, -0.15, 0.01],
      pelvis: [-14, 4, 0], chest: [-20, 9, 0], handL: [0.13, 1.26, 0.36], handR: [-0.13, 1.18, 0.26], elbowL: [0.45, -1, -0.2], elbowR: [-0.5, -1, -0.25],
    }, (w, s) => {
      const b = Math.sin(w)
      return { hips: add(s.hips, [0.008 * Math.cos(w), 0.006 * b, 0.004 * Math.cos(w)]), chest: [-20 + 1.2 * Math.cos(w), 9 - 1.4 * b, 0], handL: add(s.handL!, [0, 0.012 * Math.sin(w - 0.6), 0.004 * b]), handR: add(s.handR!, [0, 0.011 * Math.sin(w - 0.8), 0]) }
    }),
  // the weight on the back leg, both hands drawing slow circles round an unseen ball
  water: (k) =>
    standing('idle.water', 2.4, k.rest, {
      arms: hands(poseAt(ready(k), 0), poseAt(k.clip('Kata_Palm'), 0.3)), left: [0.07, 0.27, 6], right: [-0.1, -0.17, -52], hips: [-0.03, -0.14, -0.075],
      pelvis: [-22, 0, 0], chest: [-26, 1, 0], handL: [0.09, 1.3, 0.43], handR: [-0.05, 1.03, 0.29], elbowL: [0.6, -1, -0.1], elbowR: [-0.8, -0.7, -0.3],
    }, (w, s) => ({
      hips: add(s.hips, [0.014 * Math.cos(w), 0.008 * Math.sin(w), 0.016 * Math.sin(w)]),
      chest: [-26 + 5 * Math.cos(w), 1 - 1.5 * Math.sin(w), 1.5 * Math.cos(w)],
      handL: add(s.handL!, [0.05 * Math.cos(w), 0.05 * Math.sin(w), 0.03 * Math.sin(w)]),
      handR: add(s.handR!, [-0.055 * Math.cos(w), -0.05 * Math.sin(w), -0.03 * Math.sin(w)]),
    })),
  // up on the toes, fists high, never still
  fire: (k) =>
    standing('idle.fire', 1.6, k.rest, {
      arms: poseAt(k.clip('Punch_Cross'), 0), left: [0.11, 0.22, 8], right: [-0.14, -0.21, -34], hips: [0, -0.075, 0.03],
      pelvis: [-18, 6, 0], chest: [-24, 12, 0], head: [0, 5], handL: [0.12, 1.41, 0.36], handR: [-0.07, 1.36, 0.23], elbowL: [0.35, -1, -0.1], elbowR: [-0.5, -1, -0.1], tips: [6, 22],
    }, (w, s) => {
      const hop = Math.cos(2 * w)
      return { hips: add(s.hips, [0.02 * Math.sin(w), 0.019 * hop, 0.012 * Math.sin(w)]), chest: [-24 + 3 * Math.sin(w), 12 - 1.5 * hop, 2 * Math.sin(w)], handL: add(s.handL!, [0.014 * Math.sin(w), 0.018 * Math.cos(2 * w - 0.7), 0.014 * Math.sin(w + 1)]), handR: add(s.handR!, [0.012 * Math.sin(w), 0.018 * Math.cos(2 * w - 0.9), 0.01 * Math.cos(w)]), tips: [6 + 5 * hop, 22 + 6 * hop] }
    }),
  // tall and side-on, the leading palm at the eyes, drifting like a flag in a light wind
  air: (k) =>
    standing('idle.air', 2.2, k.rest, {
      arms: hands(poseAt(ready(k), 0), poseAt(k.clip('Kata_Palm'), 0.3)), left: [0.03, 0.2, -6], right: [-0.07, -0.19, -74], hips: [0, -0.035, 0],
      pelvis: [-36, 0, 0], chest: [-44, -3, 0], handL: [0.08, 1.44, 0.5], handR: [0.03, 1.17, 0.33], elbowL: [0.5, -1, 0], elbowR: [-0.8, -0.8, -0.1], tips: [0, 12],
    }, (w, s) => ({
      hips: add(s.hips, [0.016 * Math.sin(w), 0.01 * Math.cos(w), 0.012 * Math.cos(w)]),
      chest: [-44 + 3.5 * Math.sin(w), -3 + 1.5 * Math.cos(w), 2.5 * Math.sin(w)],
      handL: add(s.handL!, [0.035 * Math.sin(w - 0.5), 0.03 * Math.cos(w - 0.5), 0.012 * Math.sin(w)]),
      handR: add(s.handR!, [0.04 * Math.sin(w - 1.1), 0.028 * Math.cos(w - 1.3), 0.014 * Math.cos(w)]),
      tips: [0, 12 + 4 * Math.cos(w)],
    })),
}

const GUARDS: Record<'earth' | 'water' | 'fire' | 'air', (k: Kit) => PoseClip> = {
  // both forearms upright like two slabs
  earth: (k) =>
    standing('guard.earth', 0.9, k.rest, {
      arms: hands(poseAt(k.clip('Kata_EarthWall'), 0.46), poseAt(k.clip('Kata_Punch'), 0.3)), left: [0.24, 0.19, 18], right: [-0.24, -0.17, -46], hips: [0, -0.2, 0.02],
      pelvis: [-8, 6, 0], chest: [-10, 13, 0], head: [0, 6], handL: [0.12, 1.42, 0.33], handR: [-0.1, 1.4, 0.32], elbowL: [0.2, -1, 0.05], elbowR: [-0.2, -1, 0.05],
    }, (w, s) => ({ hips: add(s.hips, [0, 0.005 * Math.sin(w), 0.005 * Math.cos(w)]), chest: [-10, 13 - Math.sin(w), 0], handL: add(s.handL!, [0, 0.007 * Math.sin(w - 0.5), 0]), handR: add(s.handR!, [0, 0.007 * Math.sin(w - 0.7), 0]) })),
  // the palms turn whatever comes aside, round and round
  water: (k) =>
    standing('guard.water', 1, k.rest, {
      arms: hands(poseAt(ready(k), 0), poseAt(k.clip('Kata_Palm'), 0.3)), left: [0.09, 0.27, 6], right: [-0.13, -0.18, -50], hips: [-0.02, -0.15, -0.06],
      pelvis: [-18, 1, 0], chest: [-18, 4, 0], handL: [0.13, 1.36, 0.42], handR: [-0.08, 1.16, 0.4], elbowL: [0.7, -1, 0], elbowR: [-0.8, -1, 0],
    }, (w, s) => ({ hips: add(s.hips, [0.01 * Math.cos(w), 0.004 * Math.sin(w), 0]), chest: [-18 + 4 * Math.cos(w), 4, 1.5 * Math.cos(w)], handL: add(s.handL!, [0.055 * Math.cos(w), 0.055 * Math.sin(w), 0.012 * Math.sin(w)]), handR: add(s.handR!, [-0.055 * Math.cos(w), -0.055 * Math.sin(w), 0.012 * Math.cos(w)]) })),
  // tucked in behind two fists
  fire: (k) =>
    standing('guard.fire', 0.8, k.rest, {
      arms: poseAt(k.clip('Punch_Cross'), 0), left: [0.13, 0.22, 10], right: [-0.16, -0.21, -36], hips: [0, -0.13, 0.03],
      pelvis: [-14, 8, 0], chest: [-16, 20, 0], head: [0, 12], handL: [0.1, 1.45, 0.31], handR: [-0.07, 1.43, 0.28], elbowL: [0.15, -1, 0], elbowR: [-0.15, -1, 0], tips: [0, 16],
    }, (w, s) => ({ hips: add(s.hips, [0.008 * Math.sin(w), 0.008 * Math.cos(w), 0]), chest: [-16 + 1.5 * Math.sin(w), 20 - Math.cos(w), 0], handL: add(s.handL!, [0, 0.008 * Math.cos(w - 0.6), 0]), handR: add(s.handR!, [0, 0.008 * Math.cos(w - 0.8), 0]), tips: [0, 16 + 3 * Math.cos(w)] })),
  // side-on and leaning away, one long arm between it and the foe
  air: (k) =>
    standing('guard.air', 1, k.rest, {
      arms: hands(poseAt(ready(k), 0), poseAt(k.clip('Kata_Palm'), 0.3)), left: [0.04, 0.24, -4], right: [-0.08, -0.2, -74], hips: [0, -0.08, -0.06],
      pelvis: [-42, 0, 0], chest: [-54, -9, 0], head: [0, 2], handL: [0.06, 1.46, 0.46], handR: [-0.06, 1.24, 0.3], elbowL: [0.6, -1, 0.1], elbowR: [-1, -0.5, 0], tips: [0, 10],
    }, (w, s) => ({ hips: add(s.hips, [0.01 * Math.sin(w), 0.006 * Math.cos(w), 0.008 * Math.cos(w)]), chest: [-54 + 4 * Math.sin(w), -9, 2 * Math.sin(w)], handL: add(s.handL!, [0.05 * Math.sin(w), 0.035 * Math.cos(w), 0]), handR: add(s.handR!, [0.05 * Math.sin(w + 2.4), 0.04 * Math.cos(w + 2.4), 0]) })),
}

/** Part of the way from one standing figure to another: the body is mixed, each foot goes from its one place to its
 *  other, lifted over the ground when they are apart. */
function between(p: Pose, a: Pose, b: Pose, w: number, rest: RigRest): Pose {
  if (w <= 0) return copyPose(p, a)
  if (w >= 1) return copyPose(p, b)
  const fa = prints(a, rest)
  const ka = [kneeYaw(J, 0), kneeYaw(J, 1)]
  const fb = prints(b, rest)
  const kb = [kneeYaw(J, 0), kneeYaw(J, 1)]
  mixPose(p, a, b, w)
  placeJoints(J, p, rest, FINGER_START)
  // both far apart: one after the other, the one that is up first
  const far = fa.map((f, i) => Math.hypot(f.x - fb[i].x, f.z - fb[i].z))
  const two = far[0] > 0.06 && far[1] > 0.06
  const first = fa[0].up + fb[0].up >= fa[1].up + fb[1].up ? 0 : 1
  for (const s of [0, 1] as const) {
    const u = !two ? smooth(w) : s === first ? smooth(w / 0.58) : smooth((w - 0.42) / 0.58)
    const f = mixFoot(fa[s], fb[s], u)
    f.up = Math.max(0, f.up) + Math.min(0.08, 0.3 * far[s]) * Math.sin(Math.PI * u)
    setFoot(p, J, rest, s, f, mixYaw(ka[s], kb[s], u))
  }
  return p
}

/** A clip that comes out of the pose `first` and goes into the pose `last`. */
function ended(c: PoseClip, rest: RigRest, first: Pose | null, into: number, last: Pose | null, out: number): PoseClip {
  const x = makePose()
  return over(c, (p, t) => {
    const a = first ? 1 - ramp(t, 0, into) : 0
    if (a > 0) between(p, first!, copyPose(x, p), 1 - a, rest)
    const b = last ? ramp(t, c.duration - out, c.duration) : 0
    if (b > 0) between(p, copyPose(x, p), last!, b, rest)
  })
}

type Keys = readonly (readonly [number, number])[]
/** A kata on a move's own clock, out of the ready stance and back into it. */
function kata(k: Kit, c: PoseClip, name: string, keys: Keys, into = 0.18, out = 0.3): PoseClip {
  const r = poseAt(ready(k), 0)
  return settle(ended(timed(c, name, false, ...keys), k.rest, r, into, r, out), k.rest)
}

/** A whole Bend move, as it is. */
const whole = (k: Kit, name: string, role: string, ...or: string[]): PoseClip => {
  const c = k.clip(name, ...or)
  return cutClip(c, role, 0, c.duration)
}

/** The body of one clip over the legs of another. */
function layered(name: string, seconds: number, legs: (t: number) => Pose, body: (t: number) => Pose, w: (t: number) => number, more?: (p: Pose, t: number) => void): PoseClip {
  const a = makePose()
  const b = makePose()
  return make(name, seconds, false, (p, t) => {
    copyPose(a, legs(t))
    copyPose(b, body(t))
    layerPose(p, a, b, w(t))
    more?.(p, t)
  })
}

const GAUNTLETS = 'Bend_E04_RockGauntlets_UppercutHammer_v01'
const RIDE = 'BendWS_S03_StoneRide_v02'

/** The left hook between the uppercut and the hammer, on the gauntlets' own legs. */
function hook(k: Kit): PoseClip {
  const g = k.clip(GAUNTLETS, COMBAT)
  const from = poseAt(g, frame(34))
  const to = poseAt(g, frame(30))
  const m = mirrorClip(k.clip('Melee_Hook'), 'hook')
  const time = curve([0, 0.02], [0.15, 0.15], [0.34, 0.285], [0.46, 0.34], [0.7, 0.47])
  const x = makePose()
  const y = makePose()
  const w = curve([0, 0], [0.14, 0.95], [0.34, 0.95], [0.7, 0])
  const hip = curve([0, 0, 0, 0], [0.16, 24, -0.05, 0], [0.3, -26, -0.1, 0.08], [0.45, -18, -0.07, 0.05], [0.7, 0, 0, 0])
  return layered('earth.gauntlets.hook', 0.7, (t) => between(x, from, to, ramp(t, 0.3, 0.7), k.rest), (t) => hands(samplePose(y, m, time(t)[0]), from), (t) => w(t)[0], (p, t) => {
    const [yaw, down, fwd] = hip(t)
    overFeet(p, k.rest, () => {
      turnBy(p, BONE.pelvis, yaw, 0, 0)
      bend(p, 0, -22 * w(t)[0] * ramp(t, 0.2, 0.32), 0)
      nod(p, 0, 12 * w(t)[0] * ramp(t, 0.2, 0.32))
      p.hips[1] += down / k.rest.leg
      p.hips[2] += fwd / k.rest.leg
    })
  })
}

/** Standing on the slab: knees and hips take up the ground, the arms keep the balance; `lean` degrees to the left (+). */
function riding(k: Kit, id: RoleId, lean: number): PoseClip {
  const base = poseAt(k.clip(RIDE, 'Kata_Fly_Surf_Loop'), 1.55)
  const s = Math.sign(lean)
  const a = Math.abs(lean)
  return make(id, 1, true, (p, t) => {
    const w = t * Math.PI * 2
    copyPose(p, base)
    overFeet(p, k.rest, () => {
      p.hips[1] += (-0.03 - a * 0.002 + 0.016 * Math.sin(2 * w)) / k.rest.leg
      p.hips[0] += (s * a * 0.0058 + 0.02 * Math.sin(w)) / k.rest.leg
      p.hips[2] += (0.012 * Math.cos(2 * w)) / k.rest.leg
      turnBy(p, BONE.pelvis, 0, 0, -lean * 0.35 - 2 * Math.sin(w))
      bend(p, lean * 0.4, 3 * Math.sin(2 * w + 0.8), -lean * 0.75 + 3.5 * Math.sin(w - 0.4))
      nod(p, lean * 0.3, -2 * Math.sin(2 * w + 0.5), lean * 0.75 - 2 * Math.sin(w - 0.8))
      // the arm on the inside dips to the ground, the other one rises against it
      turnBy(p, BONE.armL, 0, 4 * Math.sin(w), -lean * 0.9 + 5 * Math.sin(w - 0.9))
      turnBy(p, BONE.armR, 0, -4 * Math.sin(w), -lean * 0.9 + 5 * Math.sin(w - 0.9))
    })
  })
}

/** On the crest of a wave: low and side-on, rolling with the swell. */
function waveSurf(k: Kit): PoseClip {
  const base = poseAt(k.clip('Kata_Fly_Surf_Loop', 'Kata_Fly_Spout_Loop'), 0)
  return make('water.surf', 1.2, true, (p, t) => {
    const w = (t / 1.2) * Math.PI * 2
    copyPose(p, base)
    overFeet(p, k.rest, () => {
      p.hips[1] += (0.05 + 0.03 * Math.sin(w)) / k.rest.leg
      p.hips[0] += (0.03 * Math.sin(w + 1)) / k.rest.leg
      p.hips[2] += (0.035 * Math.cos(w)) / k.rest.leg
      turnBy(p, BONE.pelvis, -14, 3 * Math.cos(w), 5 * Math.sin(w + 0.6))
      bend(p, 6 * Math.sin(w), 6 + 5 * Math.sin(w - 0.6), 7 * Math.sin(w + 0.3))
      nod(p, 10, -5 - 4 * Math.sin(w - 0.9), -8 * Math.sin(w))
      turnBy(p, BONE.armL, 0, 9 * Math.sin(w - 0.8), 13 * Math.sin(w - 1.1))
      turnBy(p, BONE.armR, 0, -9 * Math.sin(w - 0.8), -13 * Math.sin(w - 1.1))
      turnBy(p, BONE.foreL, 0, 0, 12 * Math.sin(w - 1.9))
      turnBy(p, BONE.foreR, 0, 0, -12 * Math.sin(w - 1.9))
    })
  })
}

/** The jet held and swept from the right to the left over feet that stay. */
function jetSweep(k: Kit): PoseClip {
  const c = k.clip('BendWS_W01_WaterJet_v02', 'Kata_WaterJet')
  const u = c.duration / 1.4
  const o = timed(c, 'water.jet.sweep', false, [0, 0], [0.5, frame(16) * u], [0.62, frame(21) * u], [1.2, frame(28) * u], [1.6, c.duration])
  const yaw = curve([0, 0], [0.42, -34], [0.62, -40], [1.15, 40], [1.26, 38], [1.6, 0])
  return over(o, (p, t) => {
    const a = yaw(t)[0]
    overFeet(p, k.rest, () => {
      turnBy(p, BONE.pelvis, a * 0.4, 0, 0)
      bend(p, a * 0.6, 0, a * 0.06)
      nod(p, a * 0.12, 0)
      p.hips[1] -= (0.045 * ramp(t, 0.35, 0.62) * (1 - ramp(t, 1.2, 1.5))) / k.rest.leg
      p.hips[0] += (a * 0.0009) / k.rest.leg
    })
  })
}

/** Pulled back to the hip and held there while it charges, then thrown with the whole body. */
function chargedSlab(k: Kit): PoseClip {
  const c = k.clip('Bend_E03_SlabShot_v01', 'Kata_Cannon')
  const o = timed(c, 'earth.slab.charged', false, [0, 0], [0.24, frame(6)], [0.55, frame(13)], [0.86, frame(15)], [1.02, frame(20)], [1.6, c.duration])
  const coil = curve([0, 0], [0.3, 0.2], [0.62, 1], [0.88, 1.1], [1.0, -0.55], [1.14, -0.35], [1.6, 0])
  return over(o, (p, t) => {
    const w = coil(t)[0]
    // it shakes with what it is holding
    const shake = Math.sin(t * 62) * 0.006 * ramp(t, 0.5, 0.8) * (1 - ramp(t, 0.86, 0.94))
    overFeet(p, k.rest, () => {
      p.hips[1] -= (0.085 * Math.abs(w)) / k.rest.leg
      p.hips[2] -= (0.06 * w) / k.rest.leg
      p.hips[0] += shake / k.rest.leg
      turnBy(p, BONE.pelvis, -10 * w, 0, 0)
      bend(p, -16 * w, 3 * w, 0)
      nod(p, 22 * w, -2 * w)
    })
  })
}

/** Out of a crouch flat into the air on two jets, and a skid to land. */
function jetDash(k: Kit): PoseClip {
  const T = 0.6
  const idle = poseAt(ready(k), 0)
  const jet = poseAt(k.clip('Kata_Fly_Jet_Loop', 'Sword_Dash'), 0)
  const go = curve([0, 0], [0.07, 0.02], [0.16, 0.24], [0.34, 0.76], [0.44, 0.94], [T, 1])
  const at = prints(idle, k.rest)
  const w = curve([0, 0], [0.08, 0.15], [0.17, 1], [0.32, 1], [0.44, 0.12], [T, 0])
  const body = curve([0, 0, 0], [0.07, -0.2, 18], [0.17, 0.02, 12], [0.33, 0.02, 6], [0.44, -0.24, -12], [0.52, -0.16, -4], [T, 0, 0])
  return make('fire.dash', T, false, (p, t, root) => {
    root[2] = 4 * go(t)[0]
    const [down, pitch] = body(t)
    const fly = w(t)[0]
    mixPose(p, idle, jet, fly)
    p.hips[1] += (down + 0.06 * fly) / k.rest.leg
    turnBy(p, BONE.pelvis, 0, 24 * fly, 0)
    bend(p, 0, pitch - 8 * fly, 0)
    nod(p, 0, -pitch * 0.7 - 14 * fly)
    placeJoints(J, p, k.rest, FINGER_START)
    const own = [footing(J, k.rest, 0), footing(J, k.rest, 1)]
    for (const s of [0, 1] as const) {
      const off = s ? 0.12 : 0.07
      const hold = { ...seen(at[s], root), tip: 0.7 * ramp(t, 0.02, off) }
      const land = { ...at[s], z: at[s].z + 0.1 * (1 - ramp(t, 0.42, T)), tip: -0.3 * (1 - ramp(t, 0.44, 0.52)) }
      const air = { ...own[s], up: Math.max(0.1, own[s].up) }
      const f = t < 0.3 ? mixFoot(hold, air, ramp(t, off - 0.02, off + 0.1)) : mixFoot(air, land, ramp(t, 0.31, 0.43))
      setFoot(p, J, k.rest, s, f, f.yaw * 0.5)
    }
  })
}

/** Once round on the ball of the right foot, the arms out, the left leg flying low. */
function cyclone(k: Kit): PoseClip {
  const T = 1.1
  const idle = poseAt(ready(k), 0)
  const wide = poseAt(k.clip('Kata_AirWall', 'Kata_Fly_Spout_Loop'), 0.38)
  const at = prints(idle, k.rest)
  const yaw = curve([0, 0], [0.2, -0.06], [0.42, 0.18], [0.72, 0.82], [0.88, 0.98], [T, 1])
  const w = curve([0, 0], [0.22, 0.25], [0.45, 1], [0.7, 1], [T, 0])
  const pin = at[1]
  return make('air.cyclone', T, false, (p, t, root) => {
    const a = yaw(t)[0] * Math.PI * 2
    const u = w(t)[0]
    mixPose(p, idle, wide, u)
    p.hips[1] += (-0.09 * ramp(t, 0.05, 0.25) * (1 - ramp(t, 0.3, 0.45)) - 0.05 * ramp(t, 0.72, 0.85) * (1 - ramp(t, 0.9, T))) / k.rest.leg
    bend(p, 0, -4 * u, 4 * u)
    // the standing foot comes in under the body and the body goes round it
    const f: Footing = { x: mix(pin.x, -0.05, u), z: mix(pin.z, 0, u), yaw: mix(pin.yaw, -0.1, u), up: 0, tip: 0.55 * u + 0.25 * (1 - u) * ramp(t, 0.1, 0.3) * (1 - ramp(t, 0.85, T)) }
    const c = Math.cos(a)
    const s = Math.sin(a)
    root[3] = a
    root[0] = pin.x - (f.x * c + f.z * s)
    root[2] = pin.z - (-f.x * s + f.z * c)
    const l: Footing = { x: mix(at[0].x, 0.26, u), z: mix(at[0].z, -0.34, u), yaw: mix(at[0].yaw, 0.7, u), up: 0.2 * u, tip: 0.7 * u }
    placeJoints(J, p, k.rest, FINGER_START)
    setFoot(p, J, k.rest, 0, l, l.yaw)
    setFoot(p, J, k.rest, 1, f, f.yaw)
  })
}

/** The kata spins on two flat feet: here it goes round on the ball of the right one with the left drawn up to it. */
function whirl(k: Kit, c: PoseClip): PoseClip {
  return over(c, (p, t) => {
    const w = ramp(t, 0.2, 0.36) * (1 - ramp(t, 0.58, 0.74))
    const [l, r] = prints(p, k.rest)
    const knees = [kneeYaw(J, 0), kneeYaw(J, 1)]
    // its shins turn about themselves by up to a quarter a frame: the legs are bent afresh from the resting ones
    for (const b of LEG_BONES) for (const i of [b.thigh, b.calf]) quatCopy(p.rot, i * 4, k.rest.turn, i * 4)
    placeJoints(J, p, k.rest, FINGER_START)
    const a = r.yaw + 0.5
    const at = (x: number, z: number, yaw: number, up: number, tip: number): Footing => ({ x: x * Math.cos(a) + z * Math.sin(a), z: -x * Math.sin(a) + z * Math.cos(a), yaw, up, tip })
    setFoot(p, J, k.rest, 0, mixFoot(l, at(0.09, -0.12, a + 0.25, 0.1, 0.7), w), mixYaw(knees[0], a + 0.2, w))
    setFoot(p, J, k.rest, 1, mixFoot(r, at(-0.03, 0.03, a - 0.3, 0, 0.5), w), mixYaw(knees[1], a - 0.1, w))
  })
}

/** Sitting on a spinning ball of air, the arms for balance. */
function scooter(k: Kit): PoseClip {
  const sit = poseAt(k.clip('Kata_Charge_Air_Loop', 'NinjaJump_Idle_Loop'), 0)
  const arms = poseAt(k.clip('Kata_Fly_Surf_Loop', 'Kata_Fly_Spout_Loop'), 0)
  return make('air.scooter', 1, true, (p, t) => {
    const w = t * Math.PI * 2
    copyPose(p, sit)
    mixPose(p, p, arms, 0.75, MASK.arms)
    p.hips[1] += (0.02 * Math.sin(2 * w)) / k.rest.leg
    p.hips[0] += (0.025 * Math.sin(w)) / k.rest.leg
    turnBy(p, BONE.pelvis, 0, 9 + 2 * Math.cos(2 * w), 4 * Math.sin(w))
    bend(p, 4 * Math.sin(w), 5 - 2 * Math.cos(2 * w), 5 * Math.sin(w + 0.4))
    nod(p, 0, -12, -7 * Math.sin(w + 0.2))
    turnBy(p, BONE.armL, 0, 0, -9 + 8 * Math.sin(w - 0.8))
    turnBy(p, BONE.armR, 0, 0, 9 + 8 * Math.sin(w - 0.8))
    turnBy(p, BONE.calfL, 0, 6 * Math.sin(w), 0)
    turnBy(p, BONE.calfR, 0, -6 * Math.sin(w), 0)
  })
}

/** Down out of the air, both palms into the ground, and up again. */
function airSlam(k: Kit): PoseClip {
  const c = k.clip('NinjaJump_Land', 'Jump_Land')
  const r = poseAt(ready(k), 0)
  const o = timed(c, 'air.slam', false, [0, 0], [0.3, 0.05], [0.42, 0.18], [0.72, 0.32], [1.1, 0.85])
  const body = curve([0, 0, -6, 1], [0.2, 0, -12, 1], [0.44, 1, 26, 0], [0.7, 0.9, 20, 0], [0.92, 0, 0, 0], [1.1, 0, 0, 0])
  over(o, (p, t) => {
    const [w, pitch, high] = body(t)
    p.hips[1] += (0.34 * (1 - ramp(t, 0.24, 0.4))) / k.rest.leg
    overFeet(p, k.rest, () => {
      bend(p, 0, pitch, 0)
      nod(p, 0, -pitch * 0.8)
      if (w > 0) p.hips[1] -= (0.07 * w) / k.rest.leg
    })
    placeJoints(J, p, k.rest, FINGER_START)
    for (const s of [0, 1] as const) {
      const x = s ? -1 : 1
      const h = (s ? BONE.handR : BONE.handL) * 3
      const own = [J.pos[h], J.pos[h + 1], J.pos[h + 2]]
      const up = [0.26 * x, 1.75 + p.hips[1] * k.rest.leg, 0.1]
      const down = [0.2 * x, 0.09, 0.42]
      const at = (i: number): number => mix(mix(own[i], up[i], clamp01(high)), down[i], clamp01(w))
      // over and down in front, not through the shoulder
      const arc = Math.sin(Math.PI * clamp01(w)) * (1 - ramp(t, 0.44, 0.5))
      solveArm(p, J, s, [at(0) + 0.08 * x * arc, at(1), at(2) + 0.3 * arc], [x, 0.15, -0.25])
    }
  })
  return settle(ended(o, k.rest, null, 0, r, 0.32), k.rest, false)
}

/** Everything thrown out in front, then hauled in to the hip. */
function vacuum(k: Kit): PoseClip {
  const c = k.clip('Kata_Cannon', 'Kata_Palm')
  const r = poseAt(ready(k), 0)
  const o = timed(c, 'air.vacuum', false, [0, 0.36], [0.26, 0.52], [0.42, 0.5], [0.66, 0.3], [0.86, 0.22], [1.1, 0.12])
  over(o, (p, t) => {
    const pull = ramp(t, 0.42, 0.68) * (1 - ramp(t, 0.8, 1.1))
    const out = ramp(t, 0.05, 0.28) * (1 - ramp(t, 0.4, 0.6))
    overFeet(p, k.rest, () => {
      p.hips[2] += (0.07 * out - 0.12 * pull) / k.rest.leg
      p.hips[1] -= (0.05 * out + 0.07 * pull) / k.rest.leg
      turnBy(p, BONE.pelvis, -14 * pull, 0, 0)
      bend(p, -20 * pull, 7 * out - 9 * pull, 0)
      nod(p, 30 * pull, -5 * out + 6 * pull)
    })
  })
  return settle(ended(o, k.rest, r, 0.2, r, 0.3), k.rest)
}

/** One big turn of both hands with the whole body behind it: what came in goes round and out again. */
function deflect(k: Kit): PoseClip {
  const r = poseAt(ready(k), 0)
  const arms = hands(poseAt(ready(k), 0), poseAt(k.clip('Kata_Palm'), 0.3))
  const s: Stance = { arms, left: [0.13, 0.26, 10], right: [-0.16, -0.2, -52], hips: [0, -0.15, -0.02], pelvis: [-20, 2, 0], chest: [-24, 4, 0] }
  const turn = curve([0, 0], [0.16, 0.12], [0.5, 0.95], [0.8, 1.05])
  const yaw = curve([0, -24, 0], [0.18, -44, -0.03], [0.44, 26, 0.03], [0.6, 18, 0.05], [0.8, -20, 0])
  const o = make('air.deflect', 0.8, false, (p, t) => {
    const w = turn(t)[0] * Math.PI * 2 + 2.3
    const [a, side] = yaw(t)
    const push = ramp(t, 0.4, 0.52)
    const hl: V3 = [0.07 + 0.25 * Math.cos(w) + side, 1.24 + 0.27 * Math.sin(w), 0.4 + 0.12 * push]
    const hr: V3 = [-0.05 - 0.24 * Math.cos(w) + side, 1.22 - 0.26 * Math.sin(w), 0.36 + 0.14 * push]
    stand(p, k.rest, { ...s, hips: add(s.hips, [side, -0.02 * Math.sin(Math.PI * clamp01(t / 0.6)), 0.05 * push]), pelvis: [a * 0.6, 2, 0], chest: [a, 4, -a * 0.1], head: [0, 0], handL: hl, handR: hr, elbowL: [0.9, -0.6, -0.1], elbowR: [-0.9, -0.6, -0.1] })
  })
  return settle(ended(o, k.rest, r, 0.16, r, 0.26), k.rest)
}

/** Two slow circles gather the charge between the hands, then it is drawn and let go. */
function lightning(k: Kit): PoseClip {
  const r = poseAt(ready(k), 0)
  const c = k.clip('Kata_Lightning', 'Kata_Palm')
  const s: Stance = { arms: poseAt(ready(k), 0), left: [0.13, 0.25, 8], right: [-0.15, -0.2, -48], hips: [0, -0.12, 0], pelvis: [-16, 3, 0], chest: [-20, 4, 0] }
  const p1 = makePose()
  const p2 = makePose()
  const time = curve([0, 0.12], [0.6, 0.16], [0.8, 0.3], [0.94, 0.42], [1.04, 0.52], [1.3, 0.87])
  const o = make('fire.lightning', 1.3, false, (p, t) => {
    samplePose(p, c, time(t)[0])
    const w = 1 - ramp(t, 0.5, 0.74)
    if (w <= 0) return
    const a = 1.2 + t * 9.6
    const b = Math.sin(t * 9.6)
    stand(p1, k.rest, {
      ...s, chest: [-20 + 12 * b, 4, 0], hips: add(s.hips, [0.015 * b, 0, 0]),
      handL: [0.13 + 0.2 * Math.cos(a), 1.22 + 0.22 * Math.sin(a), 0.4], handR: [-0.13 - 0.2 * Math.cos(a + 0.5), 1.2 - 0.22 * Math.sin(a + 0.5), 0.36], elbowL: [1, -0.7, 0], elbowR: [-1, -0.7, 0],
    })
    between(p, p1, copyPose(p2, p), 1 - w, k.rest)
  })
  return settle(ended(o, k.rest, r, 0.2, r, 0.24), k.rest)
}

/** Fist into palm, a bow with the eyes down, and up again. */
function salute(k: Kit): PoseClip {
  const T = 2
  const r = poseAt(ready(k), 0)
  const arms = hands(poseAt(k.clip('Kata_Palm'), 0.3), poseAt(k.clip('Kata_Kamae_Loop'), 0))
  const s: Stance = { arms, left: [0.075, 0.01, 10], right: [-0.075, 0, -10], hips: [0, -0.004, 0], pelvis: [0, 0, 0], chest: [0, 0, 0] }
  const bow = curve([0, 0], [0.55, 0], [0.95, 1], [1.2, 1], [1.6, 0], [T, 0])
  const o = make('air.emote', T, false, (p, t) => {
    const b = bow(t)[0]
    const lift = ramp(t, 0.1, 0.5)
    const a = b * 34 * RAD
    // the hands stay in front of the breastbone as it goes down
    const y = 0.32 * Math.cos(a) - 0.3 * Math.sin(a)
    const z = 0.32 * Math.sin(a) + 0.3 * Math.cos(a)
    const at = (x: number, d: number): V3 => [x, 0.97 + y - (1 - lift) * 0.1, z - 0.06 * b + d]
    stand(p, k.rest, { ...s, hips: [0, -0.004 - 0.01 * b, -0.07 * b], pelvis: [0, 16 * b, 0], chest: [0, 34 * b, 0], head: [0, 40 * b], handL: at(0.075, 0.01), handR: at(-0.085, 0), elbowL: [1, -0.45, -0.2], elbowR: [-1, -0.45, -0.2] })
  })
  return settle(ended(o, k.rest, r, 0.42, r, 0.4), k.rest)
}

const RECIPES: Record<RoleId, Recipe> = {
  // ---- locomotion
  'idle.earth': (k) => ({ clip: STANCES.earth(k) }),
  'idle.stone': (k) => ({ clip: STANCES.stone(k) }),
  'idle.water': (k) => ({ clip: STANCES.water(k) }),
  'idle.fire': (k) => ({ clip: STANCES.fire(k) }),
  'idle.air': (k) => ({ clip: STANCES.air(k) }),
  'walk.f': (k) => ({ clip: settle(rollFeet(cutClip(k.clip('Walk_Loop'), 'walk.f', 0, k.clip('Walk_Loop').duration, undefined, true), k.rest), k.rest, false) }),
  'walk.b': (k) => ({ clip: settle(backStride(k.role('walk.f'), k.rest, 'walk.b', { arms: 0.8, upright: 2, step: 0.8 }), k.rest, false) }),
  'walk.l': (k) => ({ clip: settle(turnStride(k.role('walk.f'), k.rest, 'walk.l', Math.PI / 2, { arms: 0.5, upright: 0, lean: 1 }), k.rest, false) }),
  'walk.r': (k) => ({ clip: settle(turnStride(k.role('walk.f'), k.rest, 'walk.r', -Math.PI / 2, { arms: 0.5, upright: 0, lean: 1 }), k.rest, false) }),
  'jog.f': (k) => ({ clip: settle(rollFeet(calmRun(k.clip('Jog_Fwd_Loop'), k.rest, 'jog.f', 3), k.rest), k.rest, false) }),
  'jog.b': (k) => ({ clip: settle(backStride(k.role('jog.f'), k.rest, 'jog.b', { arms: 0.55, upright: 25, step: 0.8 }), k.rest, false) }),
  'jog.l': (k) => ({ clip: settle(turnStride(k.role('jog.f'), k.rest, 'jog.l', Math.PI / 2, { arms: 0.6, upright: 8, lean: 5 }), k.rest, false) }),
  'jog.r': (k) => ({ clip: settle(turnStride(k.role('jog.f'), k.rest, 'jog.r', -Math.PI / 2, { arms: 0.6, upright: 8, lean: 5 }), k.rest, false) }),
  sprint: (k) => ({ clip: settle(rollFeet(calmRun(k.clip('Sprint_Loop'), k.rest, 'sprint', 12), k.rest), k.rest, false) }),
  start: (k) => ({ clip: startRun(k), strike: 0.12 }),
  stop: (k) => ({ clip: stopRun(k), strike: 0.07 }),
  'pivot.90': (k) => ({ clip: pivot(k, 90, 0.5), strike: 0.2 }),
  'pivot.180': (k) => ({ clip: pivot(k, 180, 0.63), strike: 0.26 }),
  jump: (k) => ({ clip: raise(timed(k.clip('Jump_Start'), 'jump', false, [0, 0.01], [0.08, 0.05], [0.2, 0.18], [0.4, 0.42]), k.rest), strike: 0.13 }),
  apex: (k) => ({ clip: raise(closeLoop(cutClip(k.clip('Jump_Loop'), 'apex', 0, 0.8), 0.6), k.rest, true) }),
  'land.soft': (k) => {
    const c = k.clip('Jump_Land')
    const up = poseAt(c, c.duration)
    const deep = curve([0, 0], [0.1, 0.42], [0.4, 0.85], [0.45, 1])
    return { clip: settle(over(timed(c, 'land.soft', false, [0, 0.02], [0.11, 0.17], [0.2, 0.4], [0.45, 1.05]), (p, t) => mixPose(p, copyPose(A, p), up, deep(t)[0])), k.rest), strike: 0.05 }
  },
  'land.roll': (k) => {
    const c = timed(k.clip('Roll'), 'land.roll', false, [0, 0.02], [0.1, 0.1], [0.22, 0.22], [0.36, 0.42], [0.5, 0.6], [0.65, 0.78], [0.79, 0.95], [1.05, 1.28])
    // the clip dives; coming down from a height the body only goes over
    const low = curve([0, 0], [0.12, -0.1], [0.26, -0.33], [0.36, -0.14], [0.43, 0])
    over(c, (p, t) => (p.hips[1] += low(t)[0] / k.rest.leg))
    calmed(c, 0, 0.3)
    return { clip: carried(settle(c, k.rest, false), curveWay([0, 0], [0.16, 0.28], [0.65, 1.9], [0.85, 2.35], [1.05, 2.5])), strike: 0.05 }
  },
  // ---- dodges, blocks, recoveries
  'dodge.spin': (k) => {
    const c = k.clip('BendWS_S04_DodgeSpin_v02', 'Roll')
    return { clip: onPath(c, 'dodge.spin', 'dodge', 0, c.duration), fx: [['slip', 0.07], ['recover', 0.9]] }
  },
  'dash.f': (k) => ({ clip: dash(k, 'dash.f', 'f'), strike: 0.12 }),
  'dash.b': (k) => ({ clip: dash(k, 'dash.b', 'b'), strike: 0.12 }),
  'dash.l': (k) => ({ clip: dash(k, 'dash.l', 'l'), strike: 0.12 }),
  'dash.r': (k) => ({ clip: dash(k, 'dash.r', 'r'), strike: 0.12 }),
  duck: (k) => ({ clip: duck(k), strike: 0.2 }),
  backflip: (k) => ({ clip: backflip(k), strike: 0.2 }),
  'guard.earth': (k) => ({ clip: GUARDS.earth(k) }),
  'guard.water': (k) => ({ clip: GUARDS.water(k) }),
  'guard.fire': (k) => ({ clip: GUARDS.fire(k) }),
  'guard.air': (k) => ({ clip: GUARDS.air(k) }),
  'hit.front': (k) => ({ clip: struck(k, 'hit.front', 'front'), strike: 0.07 }),
  'hit.back': (k) => ({ clip: struck(k, 'hit.back', 'back'), strike: 0.07 }),
  'hit.left': (k) => ({ clip: struck(k, 'hit.left', 'left'), strike: 0.07 }),
  'hit.right': (k) => ({ clip: struck(k, 'hit.right', 'right'), strike: 0.07 }),
  knockback: (k) => ({ clip: knockback(k), strike: 0.09 }),
  knockdown: (k) => ({ clip: knockdown(k), strike: 0.45 }),
  kipup: (k) => ({ clip: kipup(k), strike: 0.6 }),
  breakfree: (k) => {
    const c = k.clip('BendWS_S05_BreakFree_v02', 'Kata_Charge_Air_Loop')
    return { clip: cutClip(c, 'breakfree', 0, c.duration), fx: [['crack', frame(8)], ['burst', frame(32)]], strike: frame(32) }
  },
  recover: (k) => ({ clip: recover(k), strike: 0.4 }),
  // ---- earth
  'earth.splitstone': (k) => ({ clip: whole(k, 'Bend_E01_Splitstone_v01', 'earth.splitstone', 'Kata_LiftThrow'), fx: [['wedge', frame(20)], ['split', frame(24)]] }),
  'earth.wall': (k) => ({ clip: whole(k, 'Bend_E02_StoneWall_v01', 'earth.wall', 'Kata_EarthWall'), fx: [['stomp', frame(14)], ['wall', frame(22)]], strike: frame(22) }),
  'earth.slab': (k) => ({ clip: whole(k, 'Bend_E03_SlabShot_v01', 'earth.slab', 'Kata_Cannon'), fx: [['slab', frame(6)], ['launch', frame(20)]], strike: frame(20) }),
  'earth.slab.charged': (k) => ({ clip: chargedSlab(k), fx: [['slab', 0.24], ['launch', 1.02]], strike: 1.02 }),
  'earth.gauntlets': (k) => ({ clip: cutClip(k.clip(GAUNTLETS, 'Kata_Armour'), 'earth.gauntlets', 0, frame(20)), fx: [['gloves', frame(13)]], combo: 0.5 }),
  'earth.gauntlets.uppercut': (k) => ({ clip: cutClip(k.clip(GAUNTLETS, 'Kata_PillarRise'), 'earth.gauntlets.uppercut', frame(15), frame(34)), fx: [['uppercut', frame(11)]], combo: 0.4 }),
  'earth.gauntlets.hook': (k) => ({ clip: hook(k), fx: [['hook', 0.31]], combo: 0.42 }),
  'earth.gauntlets.hammer': (k) => ({ clip: cutClip(k.clip(GAUNTLETS, 'Kata_LiftThrow'), 'earth.gauntlets.hammer', frame(30), frame(58)), fx: [['hammer', frame(12)], ['off', frame(20)]] }),
  'stone.block': (k) => ({ clip: whole(k, 'Bend_S01_EarthBlock_v01', 'stone.block', 'Kata_EarthWall'), fx: [['block', frame(12)], ['push', frame(30)], ['off', frame(36)]] }),
  'stone.spikes': (k) => ({ clip: whole(k, 'Bend_S02_MountainSpikes_v01', 'stone.spikes', 'Kata_GroundWave'), fx: [['spikes', frame(18)], ['wave2', frame(29)]] }),
  'stone.spikes.line': (k) => ({ clip: kata(k, k.clip('Kata_StompPunch'), 'stone.spikes.line', [[0, 0], [0.34, 0.17], [0.52, 0.33], [0.78, 0.41], [1.0, 0.59], [1.22, 0.66], [1.6, 0.87]], 0.26, 0.4), fx: [['spikes', 0.52], ['wave2', 0.98]] }),
  'stone.ride.mount': (k) => ({ clip: cutClip(k.clip(RIDE, 'Kata_EarthWall'), 'stone.ride.mount', 0, frame(21)), fx: [['ride', frame(14)]] }),
  'stone.ride.surf': (k) => ({ clip: riding(k, 'stone.ride.surf', 0) }),
  'stone.ride.leanL': (k) => ({ clip: riding(k, 'stone.ride.leanL', 24) }),
  'stone.ride.leanR': (k) => ({ clip: riding(k, 'stone.ride.leanR', -24) }),
  'stone.ride.dismount': (k) => {
    const c = k.clip(RIDE, 'Jump_Land')
    return { clip: cutClip(c, 'stone.ride.dismount', c.duration - frame(28), c.duration), fx: [['land', frame(15)]] }
  },
  'earth.stomp': (k) => {
    const c = joined('earth.stomp', [{ c: k.clip('Kata_StompPunch'), from: 0, to: 0.36, seconds: 0.4 }, { c: k.clip('Kata_Armour'), from: 0.2, to: 0.7, seconds: 0.6 }], 0.12)
    const r = poseAt(ready(k), 0)
    return { clip: settle(ended(c, k.rest, r, 0.16, r, 0.34), k.rest), fx: [['stomp', 0.37]] }
  },
  'earth.boulder': (k) => ({ clip: kata(k, k.clip('Kata_LiftThrow'), 'earth.boulder', [[0, 0], [0.34, 0.2], [0.5, 0.26], [0.82, 0.52], [0.96, 0.57], [1.1, 0.7], [1.4, 1.03]], 0.24, 0.3), fx: [['lift', 0.5], ['throw', 1.06]], strike: 1.06 }),
  'earth.fissure': (k) => ({ clip: kata(k, k.clip('Kata_AxeKick'), 'earth.fissure', [[0, 0], [0.28, 0.17], [0.39, 0.245], [0.62, 0.4], [0.96, 0.5], [1.3, 0.73]], 0.2, 0.3), fx: [['crack', 0.56]] }),
  'earth.pillar': (k) => ({ clip: kata(k, k.clip('Kata_Rise'), 'earth.pillar', [[0, 0], [0.3, 0.2], [0.46, 0.32], [0.64, 0.5], [0.88, 0.66], [1.2, 0.93]], 0.2, 0.3), fx: [['pillar', 0.62]] }),
  'earth.shield': (k) => {
    const c = joined('earth.shield', [{ c: timed(k.clip('Kata_EarthWall'), 'block', false, [0, 0.02], [0.22, 0.12], [0.42, 0.3], [0.72, 0.52]), from: 0, to: 0.72 }, { c: k.clip('Kata_Cannon'), from: 0.3, to: 0.83, seconds: 0.62 }], 0.2)
    const r = poseAt(ready(k), 0)
    return { clip: settle(ended(c, k.rest, r, 0.26, r, 0.28), k.rest), fx: [['wall', 0.44], ['push', 0.89]], strike: 0.44 }
  },
  'earth.finisher': (k) => {
    const c = timed(k.clip('Sword_Heavy_Combo', 'Kata_LiftThrow'), 'earth.finisher', false, [0, 1.85], [0.5, 2.13], [0.72, 2.3], [0.92, 2.46], [1.04, 2.61], [1.2, 2.9], [1.5, 3.1], [2, 3.7])
    const r = poseAt(ready(k), 0)
    return { clip: settle(calmed(ended(c, k.rest, r, 0.44, r, 0.4), 0, 0.7), k.rest), fx: [['slam', 1.06]] }
  },
  // ---- water and ice
  'water.jet': (k) => ({ clip: whole(k, 'BendWS_W01_WaterJet_v02', 'water.jet', 'Kata_WaterJet'), fx: [['gather', frame(8)], ['jet', frame(21)], ['off', frame(29)]], strike: frame(21) }),
  'water.jet.sweep': (k) => ({ clip: jetSweep(k), fx: [['gather', 0.25], ['jet', 0.62], ['off', 1.22]], strike: 0.62 }),
  'ice.wall': (k) => ({ clip: whole(k, 'BendWS_W02_IceWall_v02', 'ice.wall', 'Kata_WaterWall'), fx: [['gather', frame(8)], ['waterWall', frame(20)], ['freeze', frame(30)]], strike: frame(30) }),
  'ice.spikes': (k) => ({ clip: whole(k, 'BendWS_W03_IceSpikes_v02', 'ice.spikes', 'Kata_Barrage'), fx: [['gather', frame(6)], ['right', frame(16)], ['left', frame(21)], ['right', frame(26)]], strike: frame(16) }),
  'ice.spikes.barrage': (k) => {
    const c = k.clip('BendWS_W03_IceSpikes_v02', 'Kata_Barrage')
    const u = c.duration / 1.5
    const at = (f: number) => frame(f) * u
    return {
      clip: joined('ice.spikes.barrage', [{ c, from: 0, to: at(29), seconds: 0.78 }, { c, from: at(13), to: c.duration, seconds: 0.92 }], 0.1),
      fx: [['gather', 0.14], ['right', 0.42], ['left', 0.56], ['right', 0.7], ['right', 0.86], ['left', 1.0], ['right', 1.14]],
      strike: 0.42,
    }
  },
  'water.tide.sphere': (k) => ({ clip: cutClip(k.clip('BendWS_W04_TidalRush_v02', 'Kata_Tide'), 'water.tide.sphere', 0, frame(24)), fx: [['sphere', frame(5)]], combo: 0.5 }),
  'water.tide.surge': (k) => ({ clip: cutClip(k.clip('BendWS_W04_TidalRush_v02', 'Kata_Tide'), 'water.tide.surge', frame(18), frame(54)), fx: [['rush', frame(10)]] }),
  'water.whip.1': (k) => ({ clip: settle(ended(timed(k.clip('Sword_Regular_A'), 'water.whip.1', false, [0, 0.02], [0.18, 0.17], [0.34, 0.3], [0.6, 0.42]), k.rest, poseAt(ready(k), 0), 0.14, null, 0), k.rest), fx: [['lash', 0.28]], combo: 0.36 }),
  'water.whip.2': (k) => ({ clip: settle(timed(k.clip('Sword_Regular_B'), 'water.whip.2', false, [0, 0], [0.19, 0.18], [0.35, 0.31], [0.6, 0.5]), k.rest), fx: [['lash', 0.28]], combo: 0.36 }),
  'water.whip.3': (k) => {
    const b = k.clip('Sword_Regular_B')
    const c = timed(k.clip('Sword_Heavy_Combo'), 'water.whip.3', false, [0, 0.9], [0.25, 1.03], [0.41, 1.16], [0.63, 1.21])
    return { clip: settle(calmed(ended(c, k.rest, poseAt(b, 0.5), 0.26, null, 0)), k.rest), fx: [['lash', 0.36]], combo: 0.42 }
  },
  'water.whip.4': (k) => {
    const c = timed(k.clip('Sword_Regular_C'), 'water.whip.4', false, [0, 0.2], [0.24, 0.4], [0.37, 0.56], [0.49, 0.69], [0.66, 0.85], [0.97, 1.2])
    return { clip: settle(calmed(ended(c, k.rest, poseAt(k.clip('Sword_Heavy_Combo'), 1.21), 0.22, poseAt(ready(k), 0), 0.3), 0, 0.4), k.rest), fx: [['lash', 0.46]] }
  },
  'ice.nova': (k) => ({ clip: kata(k, k.clip('Kata_GroundWave'), 'ice.nova', [[0, 0], [0.26, 0.15], [0.44, 0.31], [0.8, 0.48], [1.2, 0.8]], 0.2, 0.32), fx: [['freeze', 0.45]] }),
  'water.surf': (k) => ({ clip: waveSurf(k) }),
  'water.ring': (k) => ({ clip: whirl(k, kata(k, k.clip('Kata_AirWall'), 'water.ring', [[0, 0], [0.24, 0.08], [0.52, 0.23], [0.72, 0.36], [0.92, 0.44], [1.2, 0.6]], 0.2, 0.32)), fx: [['ring', 0.55]] }),
  'water.heal': (k) => ({ clip: kata(k, k.clip('Kata_Heal'), 'water.heal', [[0, 0], [0.5, 0.16], [0.85, 0.32], [1.2, 0.5], [1.6, 0.64], [2, 0.87]], 0.4, 0.45), fx: [['heal', 0.95]] }),
  'water.mist': (k) => ({ clip: mistStep(k), fx: [['mist', 0.12]] }),
  'ice.prison': (k) => ({ clip: kata(k, k.clip('Kata_IcePrison'), 'ice.prison', [[0, 0], [0.32, 0.09], [0.48, 0.2], [0.85, 0.46], [1.2, 0.67]], 0.2, 0.32), fx: [['freeze', 0.48]] }),
  'water.finisher': (k) => {
    const w = k.clip('BendWS_W04_TidalRush_v02', 'Kata_Cannon')
    const c = joined('water.finisher', [{ c: k.clip('Kata_Tide'), from: 0, to: 0.6, seconds: 1.02 }, { c: w, from: frame(15), to: Math.min(w.duration, frame(54)), seconds: 1.18 }], 0.3)
    return { clip: settle(ended(c, k.rest, poseAt(ready(k), 0), 0.24, null, 0), k.rest, false), fx: [['gather', 0.3], ['wave', 1.38]], strike: 1.38 }
  },
  // ---- fire and air
  'fire.jab.r': (k) => {
    const c = k.clip('Punch_Cross')
    return { clip: ended(timed(c, 'fire.jab.r', false, [0, 0.13], [0.09, 0.22], [0.17, 0.36], [0.27, 0.48], [0.47, 0.7]), k.rest, null, 0, poseAt(c, 0), 0.2), fx: [['flame', 0.135]], combo: 0.24 }
  },
  'fire.jab.l': (k) => {
    const c = k.clip('Punch_Cross')
    const m = mirrorClip(c, 'jab')
    const time = curve([0, 0.13], [0.09, 0.22], [0.17, 0.36], [0.27, 0.48], [0.47, 0.75])
    const guard = poseAt(c, 0)
    const w = curve([0, 0], [0.07, 1], [0.27, 1], [0.47, 0])
    const legs = curve([0, 0, 0], [0.17, 16, 0.05], [0.28, 12, 0.03], [0.47, 0, 0])
    const y = makePose()
    return {
      clip: layered('fire.jab.l', 0.47, () => guard, (t) => samplePose(y, m, time(t)[0]), (t) => w(t)[0], (p, t) => overFeet(p, k.rest, () => {
        const [yaw, fwd] = legs(t)
        turnBy(p, BONE.pelvis, -yaw, 0, 0)
        p.hips[2] += fwd / k.rest.leg
        p.hips[1] -= (fwd * 0.5) / k.rest.leg
      })),
      fx: [['flame', 0.135]],
      combo: 0.24,
    }
  },
  'fire.kick': (k) => ({ clip: kata(k, k.clip('Kata_SpinKick'), 'fire.kick', [[0, 0], [0.24, 0.19], [0.38, 0.33], [0.52, 0.42], [1, 0.8]], 0.14, 0.32), fx: [['flame', 0.37]] }),
  'fire.arc.r': (k) => ({ clip: kata(k, k.clip('Sword_Attack'), 'fire.arc.r', [[0, 0.1], [0.17, 0.27], [0.28, 0.4], [0.42, 0.56], [0.7, 1.15]], 0.12, 0.26), fx: [['flame', 0.28]], combo: 0.42 }),
  'fire.arc.l': (k) => ({ clip: kata(k, mirrorClip(k.clip('Sword_Attack'), 'arc'), 'fire.arc.l', [[0, 0.1], [0.17, 0.27], [0.28, 0.4], [0.42, 0.56], [0.7, 1.15]], 0.16, 0.26), fx: [['flame', 0.28]], combo: 0.42 }),
  'fire.dash': (k) => ({ clip: jetDash(k), fx: [['flame', 0.09]] }),
  'fire.ball': (k) => ({ clip: kata(k, k.clip('Kata_Cannon'), 'fire.ball', [[0, 0], [0.26, 0.12], [0.44, 0.31], [0.58, 0.46], [0.76, 0.62], [1, 0.83]], 0.16, 0.26), fx: [['gather', 0.26], ['ball', 0.57]], strike: 0.57 }),
  'fire.lightning': (k) => ({ clip: lightning(k), fx: [['draw', 0.8], ['bolt', 0.98]], strike: 0.98 }),
  'fire.finisher': (k) => {
    const c = joined('fire.finisher', [{ c: k.clip('Kata_SpinKick'), from: 0, to: 0.68, seconds: 0.86 }, { c: k.clip('Kata_Cannon'), from: 0.06, to: 0.83, seconds: 1.14 }], 0.24)
    const r = poseAt(ready(k), 0)
    return { clip: settle(ended(c, k.rest, r, 0.14, r, 0.32), k.rest), fx: [['flame', 0.42], ['blast', 1.45]], strike: 1.45 }
  },
  'air.push': (k) => ({ clip: kata(k, k.clip('Kata_Palm'), 'air.push', [[0, 0], [0.16, 0.13], [0.28, 0.27], [0.44, 0.44], [0.7, k.clip('Kata_Palm').duration]], 0.12, 0.24), fx: [['gust', 0.27]], combo: 0.4 }),
  'air.cyclone': (k) => ({ clip: cyclone(k), fx: [['whirl', 0.42]] }),
  'air.scooter': (k) => ({ clip: scooter(k) }),
  'air.leap': (k) => {
    const c = raise(timed(k.clip('NinjaJump_Start', 'Jump_Start'), 'air.leap', false, [0, 0], [0.14, 0.05], [0.24, 0.13], [0.42, 0.28], [0.9, 0.7]), k.rest)
    return { clip: ended(c, k.rest, poseAt(ready(k), 0), 0.12, null, 0), fx: [['leap', 0.22]] }
  },
  'air.slam': (k) => ({ clip: airSlam(k), fx: [['slam', 0.42]] }),
  'air.blade': (k) => ({ clip: kata(k, k.clip('Kata_Chop'), 'air.blade', [[0, 0], [0.22, 0.15], [0.32, 0.24], [0.5, 0.4], [0.8, 0.63]], 0.14, 0.26), fx: [['blade', 0.32]], combo: 0.46 }),
  'air.vacuum': (k) => ({ clip: vacuum(k), fx: [['pull', 0.52]] }),
  'air.deflect': (k) => ({ clip: deflect(k), fx: [['deflect', 0.4]] }),
  'air.emote': (k) => ({ clip: salute(k) }),
}

/** Change every frame of a clip. */
function over(c: PoseClip, edit: (p: Pose, t: number) => void): PoseClip {
  const p = makePose()
  for (let f = 0; f < c.frames; f++) {
    framePose(p, c, f)
    edit(p, f / FPS)
    for (let i = 4; i < p.rot.length; i += 4) quatNormalize(p.rot, i)
    putPose(c, f, p)
  }
  return align(c)
}

/** A clip in the air: no foot under the floor its height is counted from (`all`: the lowest one just on it). */
function raise(c: PoseClip, rest: RigRest, all = false): PoseClip {
  const p = makePose()
  const low = new Float32Array(c.frames)
  for (let f = 0; f < c.frames; f++) low[f] = Math.min(...prints(framePose(p, c, f), rest).map((x) => x.up))
  const least = Math.min(...low)
  for (let f = 0; f < c.frames; f++) c.hips[f * 3 + 1] -= (all ? least : Math.min(0, low[f])) / rest.leg
  return c
}

/** Moves made from katas and sword cuts that were animated to be carried along: standing still their feet would skate. The
 *  second from which they are planted. */
const SKATES: ReadonlyMap<RoleId, number> = new Map<RoleId, number>([
  ...(
    [
      'earth.boulder', 'earth.fissure', 'earth.shield', 'earth.pillar', 'earth.stomp', 'earth.finisher', 'stone.spikes.line',
      'water.whip.1', 'water.whip.2', 'water.whip.3', 'water.whip.4', 'water.heal', 'water.finisher', 'ice.nova', 'ice.prison',
      'fire.jab.l', 'fire.jab.r', 'fire.arc.l', 'fire.arc.r', 'fire.ball', 'fire.lightning', 'fire.finisher',
      'air.push', 'air.blade', 'air.vacuum',
    ] as const
  ).map((id): [RoleId, number] => [id, 0]),
  // out of its spin
  ['water.ring', 0.56],
])

/** A stand-in for a role, made from the game's clips (`get`), which were made on the body `rest`. */
export function standIn(role: RoleId, rest: RigRest, get: GameClips): StandIn {
  const made = new Map<RoleId, PoseClip>()
  const kit: Kit = {
    rest,
    clip: (...names) => {
      for (const n of names) {
        const c = get(n)
        if (c) return c
      }
      return get('Idle_Loop') ?? still(rest)
    },
    role: (id) => {
      let c = made.get(id)
      if (!c) made.set(id, (c = RECIPES[id](kit).clip))
      return c
    },
  }
  const m = RECIPES[role](kit)
  const from = SKATES.get(role)
  if (from !== undefined) planted(m.clip, rest, from)
  m.clip.name = role
  const fx = (m.fx ?? []).map(([name, t]) => ({ name, t }))
  const strike = m.strike ?? fx[0]?.t ?? m.clip.duration * 0.4
  return { clip: m.clip, fx, strike, combo: m.combo !== undefined ? [m.combo, m.clip.duration] : null }
}

/** The resting pose, for a body without a single clip. */
function still(rest: RigRest): PoseClip {
  const c = blankClip('still', 31, true)
  const p = restPose(makePose(), rest)
  for (let f = 0; f < c.frames; f++) putPose(c, f, p)
  return c
}
