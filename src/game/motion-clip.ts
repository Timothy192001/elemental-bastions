/**
 * Animation clips as plain numbers (100-clip motion library): every bone at 30 frames a second, the hips, and the clip's
 * own travel kept apart as root motion. Made once from a GLB's tracks (three.js's or our own reader's: only names, times
 * and values are looked at) and then sampled, cut, turned round, mirrored and measured without three.js. Pure, tested in
 * motion-clip.test.ts.
 */
import { BONE, BONES, BONE_COUNT, CLOTH_START, FINGER_START, TWIN, canonBone, type RigRest } from './motion-rig.ts'
import { clamp, quatCopy, quatInvMul, quatMix, quatMul, quatMulInv, quatNormalize, quatTurn, quatYaw, wrap } from './motion-math.ts'
import { makeJoints, makePose, mirrorPose, placeJoints, ROOT_TURN, turnBone, type Pose } from './motion-pose.ts'

export const FPS = 30

export interface PoseClip {
  name: string
  frames: number
  /** seconds from the first frame to the last (a loop's last frame is its first again) */
  duration: number
  loop: boolean
  /** frames * BONE_COUNT * 4, sign-aligned from frame to frame */
  rot: Float32Array
  /** frames * 3: the pelvis against its resting place, in leg lengths (left, up, forward), travel taken out */
  hips: Float32Array
  /** frames * 4: travel since the first frame in the figure's own first facing: left, up, forward (metres), yaw */
  root: Float32Array
  /** the clip poses the fingers itself */
  fingers: boolean
}

/** One animated property, as three.js names it (`pelvis.quaternion`) or as a GLB does (bone + path). */
export interface Track {
  bone: string
  path: 'position' | 'quaternion'
  times: ArrayLike<number>
  values: ArrayLike<number>
}
export interface TrackClip {
  name: string
  duration: number
  tracks: Track[]
}

/** Read an object shaped like a THREE.AnimationClip. Scale and morph tracks are left out. */
export function fromThree(clip: { name: string; duration: number; tracks: { name: string; times: ArrayLike<number>; values: ArrayLike<number> }[] }): TrackClip {
  const tracks: Track[] = []
  for (const t of clip.tracks) {
    const dot = t.name.lastIndexOf('.')
    const path = t.name.slice(dot + 1)
    if (path !== 'position' && path !== 'quaternion') continue
    tracks.push({ bone: t.name.slice(0, dot).replace(/^.*\.bones\[(.*)\]$/, '$1'), path, times: t.times, values: t.values })
  }
  return { name: clip.name, duration: clip.duration, tracks }
}

const A = new Float32Array(16)

/** The value of a track at `t`, straight between its keys. */
function readTrack(o: Float32Array, i: number, tr: Track, t: number, size: 3 | 4): void {
  const n = tr.times.length
  const T = tr.times
  const V = tr.values
  let hi = 0
  if (t >= T[n - 1]) hi = n
  else {
    let lo = 0
    hi = n
    while (lo < hi) {
      const m = (lo + hi) >> 1
      if (T[m] <= t) lo = m + 1
      else hi = m
    }
  }
  const b = clamp(hi, 0, n - 1)
  const a = clamp(hi - 1, 0, n - 1)
  const u = a === b ? 0 : (t - T[a]) / (T[b] - T[a] || 1)
  if (size === 3) {
    for (let k = 0; k < 3; k++) o[i + k] = V[a * 3 + k] + (V[b * 3 + k] - V[a * 3 + k]) * u
    return
  }
  for (let k = 0; k < 4; k++) {
    A[8 + k] = V[a * 4 + k]
    A[12 + k] = V[b * 4 + k]
  }
  quatMix(o, i, A, 8, A, 12, u)
}

export interface ConvertOptions {
  /** the rig the clip was made on (its hips height and leg length) */
  rest: RigRest
  /** the armature's scale the pelvis positions are written in */
  scale?: number
  loop?: boolean
  name?: string
}

/**
 * Make a PoseClip. The travel of `root` becomes root motion and the pose keeps still under it. Every bone without a
 * track rests, so a clip made for a part of the body still gives a whole pose.
 */
export function toPoseClip(src: TrackClip, opt: ConvertOptions): PoseClip {
  const { rest, scale = 1 } = opt
  const frames = Math.max(1, Math.round(src.duration * FPS) + 1)
  const c = blankClip(opt.name ?? src.name, frames, opt.loop ?? /loop|idle/i.test(src.name))
  const by = new Map<string, Track>()
  for (const t of src.tracks) {
    const n = canonBone(t.bone)
    if (n) by.set(`${n}.${t.path}`, t)
  }
  c.fingers = by.has('index_01_l.quaternion') || by.has('index_01_r.quaternion')
  const start = new Float32Array(7)
  for (let f = 0; f < frames; f++) {
    const t = Math.min(src.duration, f / FPS)
    for (let b = 1; b < BONE_COUNT; b++) {
      const at = (f * BONE_COUNT + b) * 4
      const tr = by.get(`${BONES[b]}.quaternion`)
      if (tr) {
        readTrack(c.rot, at, tr, t, 4)
        if (b >= CLOTH_START) quatInvMul(c.rot, at, rest.cloth, (b - CLOTH_START) * 4, c.rot, at)
      }
      else quatCopy(c.rot, at, rest.turn, b * 4)
    }
    c.rot[f * BONE_COUNT * 4 + 3] = 1
    // the root: its turn against standing upright is the figure's own turn in space
    const rp = by.get('root.position')
    const rq = by.get('root.quaternion')
    if (rp) readTrack(A, 0, rp, t, 3)
    else A[0] = A[1] = A[2] = 0
    if (rq) readTrack(A, 4, rq, t, 4)
    else quatCopy(A, 4, ROOT_TURN, 0)
    quatMulInv(A, 4, A, 4, ROOT_TURN, 0)
    if (f === 0) {
      for (let k = 0; k < 3; k++) start[k] = A[k]
      start[3] = quatYaw(A, 4)
    }
    // travel is kept in the figure's first facing; only yaw is travel, any other lean of the root goes to the pelvis
    const yaw = quatYaw(A, 4)
    const dx = (A[0] - start[0]) * scale
    const dz = (A[2] - start[2]) * scale
    const s0 = Math.sin(start[3])
    const c0 = Math.cos(start[3])
    c.root[f * 4] = dx * c0 - dz * s0
    c.root[f * 4 + 1] = (A[1] - start[1]) * scale
    c.root[f * 4 + 2] = dx * s0 + dz * c0
    c.root[f * 4 + 3] = f === 0 ? 0 : c.root[(f - 1) * 4 + 3] + wrap(yaw - start[3] - c.root[(f - 1) * 4 + 3])
    // lean left on the root after taking the yaw out
    A[8] = 0
    A[9] = Math.sin(-yaw / 2)
    A[10] = 0
    A[11] = Math.cos(-yaw / 2)
    quatMul(A, 4, A, 8, A, 4)
    quatNormalize(A, 4)
    // the pelvis: place and turn in the figure's space
    const pp = by.get('pelvis.position')
    if (pp) {
      readTrack(A, 0, pp, t, 3)
      for (let k = 0; k < 3; k++) A[k] = A[k] * scale - rest.offset[BONE.pelvis * 3 + k]
      quatTurn(A, 0, ROOT_TURN, 0, A[0], A[1], A[2])
    } else A[0] = A[1] = A[2] = 0
    if (Math.abs(A[7]) < 0.999999) {
      // carry the lean over: turn the pelvis and its place about the ground point
      quatTurn(A, 8, ROOT_TURN, 0, rest.offset[BONE.pelvis * 3], rest.offset[BONE.pelvis * 3 + 1], rest.offset[BONE.pelvis * 3 + 2])
      const px = A[8]
      const py = A[9]
      const pz = A[10]
      quatTurn(A, 0, A, 4, A[0] + px, A[1] + py, A[2] + pz)
      A[0] -= px
      A[1] -= py
      A[2] -= pz
      const at = (f * BONE_COUNT + BONE.pelvis) * 4
      // root space turn = inverse(ROOT_TURN) * lean * ROOT_TURN * pelvis
      quatMul(A, 8, A, 4, ROOT_TURN, 0)
      A[12] = -ROOT_TURN[0]
      A[13] = -ROOT_TURN[1]
      A[14] = -ROOT_TURN[2]
      A[15] = ROOT_TURN[3]
      quatMul(A, 8, A, 12, A, 8)
      quatMul(c.rot, at, A, 8, c.rot, at)
      quatNormalize(c.rot, at)
    }
    for (let k = 0; k < 3; k++) c.hips[f * 3 + k] = A[k] / rest.leg
  }
  align(c)
  return c
}

export function blankClip(name: string, frames: number, loop: boolean): PoseClip {
  return {
    name, frames, loop, fingers: true,
    duration: (frames - 1) / FPS,
    rot: new Float32Array(frames * BONE_COUNT * 4),
    hips: new Float32Array(frames * 3),
    root: new Float32Array(frames * 4),
  }
}

/** Neighbouring frames on the same side of the quaternion sphere, so frames can be mixed by plain numbers. */
export function align(c: PoseClip): PoseClip {
  for (let f = 1; f < c.frames; f++)
    for (let b = 0; b < BONE_COUNT; b++) {
      const i = (f * BONE_COUNT + b) * 4
      const j = i - BONE_COUNT * 4
      const r = c.rot
      if (r[i] * r[j] + r[i + 1] * r[j + 1] + r[i + 2] * r[j + 2] + r[i + 3] * r[j + 3] < 0) for (let k = 0; k < 4; k++) r[i + k] = -r[i + k]
    }
  return c
}

// ---------------------------------------------------------------------------------------------- reading a clip

/** A time inside the clip: loops wrap, others hold their ends. */
export function clipTime(c: PoseClip, t: number): number {
  if (c.duration <= 0) return 0
  if (!c.loop) return clamp(t, 0, c.duration)
  const m = t % c.duration
  return m < 0 ? m + c.duration : m
}

/** The clip's pose at `t` seconds. */
export function samplePose(o: Pose, c: PoseClip, t: number): Pose {
  const x = clipTime(c, t) * FPS
  const f = Math.min(c.frames - 1, Math.floor(x))
  const g = Math.min(c.frames - 1, f + 1)
  const u = x - f
  const a = f * BONE_COUNT * 4
  const b = g * BONE_COUNT * 4
  const n = BONE_COUNT * 4
  const r = c.rot
  if (u < 1e-4 || f === g) for (let i = 0; i < n; i++) o.rot[i] = r[a + i]
  else {
    for (let i = 0; i < n; i++) o.rot[i] = r[a + i] + (r[b + i] - r[a + i]) * u
    for (let i = 4; i < n; i += 4) quatNormalize(o.rot, i)
  }
  for (let k = 0; k < 3; k++) o.hips[k] = c.hips[f * 3 + k] + (c.hips[g * 3 + k] - c.hips[f * 3 + k]) * u
  return o
}

/** Travel since the clip's start at `t` seconds: left, up, forward (metres), yaw. A loop's travel goes on adding up. */
export function sampleRoot(o: Float32Array | number[], c: PoseClip, t: number): void {
  if (c.duration <= 0) {
    o[0] = o[1] = o[2] = o[3] = 0
    return
  }
  const turns = c.loop ? Math.floor(t / c.duration) : 0
  const x = clamp(t - turns * c.duration, 0, c.duration) * FPS
  const f = Math.min(c.frames - 1, Math.floor(x))
  const g = Math.min(c.frames - 1, f + 1)
  const u = x - f
  for (let k = 0; k < 4; k++) o[k] = c.root[f * 4 + k] + (c.root[g * 4 + k] - c.root[f * 4 + k]) * u
  if (turns !== 0) {
    const e = (c.frames - 1) * 4
    for (let k = 0; k < 4; k++) o[k] += c.root[e + k] * turns
  }
}

const R0 = new Float32Array(4)
const R1 = new Float32Array(4)
/** The step the root takes from t0 to t1, in the facing it has at t0. */
export function rootStep(o: Float32Array | number[], c: PoseClip, t0: number, t1: number): void {
  sampleRoot(R0, c, t0)
  sampleRoot(R1, c, t1)
  const dx = R1[0] - R0[0]
  const dz = R1[2] - R0[2]
  const s = Math.sin(R0[3])
  const k = Math.cos(R0[3])
  o[0] = dx * k - dz * s
  o[1] = R1[1] - R0[1]
  o[2] = dx * s + dz * k
  o[3] = R1[3] - R0[3]
}

/** Does the clip carry the figure anywhere? */
export function travels(c: PoseClip): boolean {
  const e = (c.frames - 1) * 4
  let far = Math.abs(c.root[e + 3]) > 0.2 || Math.hypot(c.root[e], c.root[e + 2]) > 0.08
  for (let f = 0; f < c.frames && !far; f++) far = Math.hypot(c.root[f * 4], c.root[f * 4 + 1], c.root[f * 4 + 2]) > 0.12
  return far
}

// ---------------------------------------------------------------------------------------------- making clips from clips

const P0 = makePose()
const P1 = makePose()

export function putPose(c: PoseClip, f: number, p: Pose): void {
  c.rot.set(p.rot, f * BONE_COUNT * 4)
  c.hips.set(p.hips, f * 3)
}

/** Seconds from..to of a clip (to < from plays it backwards), stretched to `seconds` when given. Travel restarts at 0. */
export function cutClip(c: PoseClip, name: string, from: number, to: number, seconds = Math.abs(to - from), loop = false): PoseClip {
  const frames = Math.max(2, Math.round(seconds * FPS) + 1)
  const o = blankClip(name, frames, loop)
  o.fingers = c.fingers
  const s = new Float32Array(4)
  for (let f = 0; f < frames; f++) {
    const t = from + ((to - from) * f) / (frames - 1)
    putPose(o, f, samplePose(P0, c, t))
    rootStep(s, c, from, t)
    o.root.set(s, f * 4)
  }
  return align(o)
}

/** Left and right swapped, travel too. */
export function mirrorClip(c: PoseClip, name: string): PoseClip {
  const o = blankClip(name, c.frames, c.loop)
  o.fingers = c.fingers
  for (let f = 0; f < c.frames; f++) {
    framePose(P0, c, f)
    putPose(o, f, mirrorPose(P1, P0))
    o.root[f * 4] = -c.root[f * 4]
    o.root[f * 4 + 1] = c.root[f * 4 + 1]
    o.root[f * 4 + 2] = c.root[f * 4 + 2]
    o.root[f * 4 + 3] = -c.root[f * 4 + 3]
  }
  return align(o)
}

/**
 * The same clip with its own turn in the body instead of under it. The game turns a figure to face its foe and knows nothing
 * of a whirl: left on the root, the spin would never be seen. A clip that comes back to where it set out from keeps its
 * steps with it (a whirl goes round the foot it stands on). One that does not turn is handed back as it is.
 */
export function turnIn(c: PoseClip, rest: RigRest): PoseClip {
  let most = 0
  for (let f = 0; f < c.frames; f++) most = Math.max(most, Math.abs(c.root[f * 4 + 3]))
  if (most < 0.35) return c
  const e = (c.frames - 1) * 4
  const home = Math.hypot(c.root[e], c.root[e + 2]) < 0.3
  const o = cutClip(c, c.name, 0, c.duration)
  o.root = Float32Array.from(c.root, (v, i) => (i % 4 === 3 || (home && i % 4 !== 1) ? 0 : v))
  return editClip(o, (p, _u, f) => {
    const a = c.root[f * 4 + 3]
    const s = Math.sin(a)
    const k = Math.cos(a)
    const x = p.hips[0]
    const z = p.hips[2]
    p.hips[0] = x * k + z * s + (home ? c.root[f * 4] / rest.leg : 0)
    p.hips[2] = z * k - x * s + (home ? c.root[f * 4 + 2] / rest.leg : 0)
    turnBone(p, BONE.pelvis, 0, 1, 0, a)
  })
}

export function framePose(o: Pose, c: PoseClip, f: number): Pose {
  const n = BONE_COUNT * 4
  const a = f * n
  for (let i = 0; i < n; i++) o.rot[i] = c.rot[a + i]
  for (let k = 0; k < 3; k++) o.hips[k] = c.hips[f * 3 + k]
  return o
}

/** Rework every frame by hand: `edit(pose, share 0..1, frame)` changes the pose in place. */
export function editClip(c: PoseClip, edit: (p: Pose, u: number, f: number) => void): PoseClip {
  const p = makePose()
  for (let f = 0; f < c.frames; f++) {
    framePose(p, c, f)
    edit(p, c.frames > 1 ? f / (c.frames - 1) : 0, f)
    for (let i = 4; i < p.rot.length; i += 4) quatNormalize(p.rot, i)
    putPose(c, f, p)
  }
  return align(c)
}

/** Make a loop meet itself: the gap between the last frame and the first is spread over the last `share` of the clip. */
export function closeLoop(c: PoseClip, share = 0.5): PoseClip {
  const last = framePose(makePose(), c, c.frames - 1)
  const first = framePose(makePose(), c, 0)
  const fix = new Float32Array(BONE_COUNT * 4)
  for (let b = 1; b < BONE_COUNT; b++) quatMulInv(fix, b * 4, first.rot, b * 4, last.rot, b * 4)
  const id = new Float32Array([0, 0, 0, 1])
  const d = new Float32Array(4)
  editClip(c, (p, u) => {
    const x = clamp((u - (1 - share)) / share, 0, 1)
    const w = x * x * (3 - 2 * x)
    if (w <= 0) return
    for (let b = 1; b < BONE_COUNT; b++) {
      quatMix(d, 0, id, 0, fix, b * 4, w)
      quatMul(p.rot, b * 4, d, 0, p.rot, b * 4)
    }
    for (let k = 0; k < 3; k++) p.hips[k] += (first.hips[k] - last.hips[k]) * w
  })
  c.loop = true
  return c
}

// ---------------------------------------------------------------------------------------------- what the feet do

export interface FootTrack {
  /** per frame: 1 while this foot carries weight, soft at the ends */
  down: Float32Array
  /** the share of the clip (0..1) at which the foot comes down first, -1 when it never lifts */
  lands: number
}

export interface ClipFeet {
  left: FootTrack
  right: FootTrack
  /** how fast the ground runs under the standing foot: the speed this clip looks right at (m/s on the given body) */
  speed: number
  /** the way that ground speed goes, 0 = forward, PI/2 = to the left */
  heading: number
}

/** Sole contact is read from how high and how fast ankle and ball move. */
export const FEET = { high: 0.05, slow: 0.55, soft: 0.05 }

/** When each foot stands, and the ground speed and heading that keep it from sliding. */
export function clipFeet(c: PoseClip, rest: RigRest): ClipFeet {
  const j = makeJoints()
  const p = makePose()
  const n = c.frames
  const bones = [
    [BONE.footL, BONE.ballL, rest.ankle, rest.ball],
    [BONE.footR, BONE.ballR, rest.ankle, rest.ball],
  ]
  const at = [new Float32Array(n * 3), new Float32Array(n * 3)]
  const low = [new Float32Array(n), new Float32Array(n)]
  for (let f = 0; f < n; f++) {
    framePose(p, c, f)
    placeJoints(j, p, rest, FINGER_START)
    bones.forEach(([foot, ball, ha, hb], i) => {
      // the point between ankle and ball, as the body sees it: a clip that carries its own travel strides as fast as one
      // that is played in place
      at[i][f * 3] = (j.pos[foot * 3] + j.pos[ball * 3]) / 2
      at[i][f * 3 + 2] = (j.pos[foot * 3 + 2] + j.pos[ball * 3 + 2]) / 2
      low[i][f] = Math.min(j.pos[foot * 3 + 1] - ha, j.pos[ball * 3 + 1] - hb) + c.root[f * 4 + 1]
    })
  }
  // the ground is wherever the lower foot gets to
  const floor = Math.min(...low[0], ...low[1])
  const tracks = [0, 1].map((i) => {
    const raw = new Float32Array(n)
    for (let f = 0; f < n; f++) raw[f] = low[i][f] - floor < FEET.high ? 1 : 0
    // a foot that is low for a single frame while the other stands is only passing by
    if (n > 6)
      for (let f = 0; f < n; f++) {
        const a = raw[(f + n - 1) % n]
        const b = raw[(f + 1) % n]
        if (raw[f] !== a && raw[f] !== b) raw[f] = a
      }
    let lands = -1
    for (let f = 1; f < n; f++)
      if (raw[f] && !raw[f - 1]) {
        lands = f / (n - 1)
        break
      }
    if (lands < 0 && c.loop && raw[0] && !raw[n - 2 < 0 ? 0 : n - 2]) lands = 0
    return { down: raw, lands }
  })
  // ground speed: how the standing feet move against the body, averaged over the frames they stand
  let sx = 0
  let sz = 0
  let count = 0
  for (let i = 0; i < 2; i++)
    for (let f = 1; f < n; f++) {
      if (!tracks[i].down[f] || !tracks[i].down[f - 1]) continue
      sx -= at[i][f * 3] - at[i][(f - 1) * 3]
      sz -= at[i][f * 3 + 2] - at[i][(f - 1) * 3 + 2]
      count++
    }
  if (count) {
    sx *= FPS / count
    sz *= FPS / count
  }
  return { left: tracks[0], right: tracks[1], speed: Math.hypot(sx, sz), heading: Math.atan2(sx, sz) }
}

/** When a hand or foot strikes: the moment it is furthest out in front, 0..1 of the clip. `twin` reads the other side. */
export function reachAt(c: PoseClip, rest: RigRest, bone: number, twin = false): { at: number; far: number } {
  const b = twin ? TWIN[bone] : bone
  const j = makeJoints()
  const p = makePose()
  let best = -1
  let at = 0
  for (let f = 0; f < c.frames; f++) {
    framePose(p, c, f)
    placeJoints(j, p, rest, FINGER_START)
    const d = Math.hypot(j.pos[b * 3] - j.pos[3], j.pos[b * 3 + 1] - j.pos[4], j.pos[b * 3 + 2] - j.pos[5])
    if (d > best) {
      best = d
      at = f
    }
  }
  return { at: c.frames > 1 ? at / (c.frames - 1) : 0, far: best }
}
