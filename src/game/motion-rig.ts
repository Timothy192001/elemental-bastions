/**
 * The body every fighter shares (100-clip motion library): the 65-joint Quaternius UAL skeleton that the captains, the
 * hooded V68 and every character-forge export are rigged on. Pure: names, parents, layer masks and one rig's rest
 * measurements. No three.js here, so clips can be blended and checked in plain node.
 *
 * Conventions: a figure faces +Z, its left hand is on +X, y is up, yaw grows from +Z toward +X (a turn to its left),
 * the same as the game's `yaw`. `root` is the ground point between the feet: a pose never moves it, a clip's travel is
 * kept apart as root motion (motion-clip.ts).
 */

/** Finger bones per hand, in chain order. The leaf joints at the tips never move and are left out everywhere. */
const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const

const LIST: [string, string][] = [
  ['root', ''],
  ['pelvis', 'root'],
  ['spine_01', 'pelvis'],
  ['spine_02', 'spine_01'],
  ['spine_03', 'spine_02'],
  ['neck_01', 'spine_03'],
  ['Head', 'neck_01'],
]
for (const s of ['l', 'r']) {
  LIST.push([`thigh_${s}`, 'pelvis'], [`calf_${s}`, `thigh_${s}`], [`foot_${s}`, `calf_${s}`], [`ball_${s}`, `foot_${s}`])
}
for (const s of ['l', 'r']) {
  LIST.push([`clavicle_${s}`, 'spine_03'], [`upperarm_${s}`, `clavicle_${s}`], [`lowerarm_${s}`, `upperarm_${s}`], [`hand_${s}`, `lowerarm_${s}`])
}
for (const s of ['l', 'r']) {
  for (const f of FINGERS) for (let i = 1; i <= 3; i++) LIST.push([`${f}_0${i}_${s}`, i === 1 ? `hand_${s}` : `${f}_0${i - 1}_${s}`])
}

// the loose cloth of a dropped-in fighter (character-forge's 13): only some bodies have these, and no body needs them
const FIRST_CLOTH = LIST.length
for (const s of ['l', 'r']) {
  LIST.push([`skirt_front_${s}`, `thigh_${s}`], [`skirt_back_${s}`, `thigh_${s}`], [`hem_front_${s}`, `calf_${s}`], [`hem_back_${s}`, `calf_${s}`])
  LIST.push([`sleeve_${s}`, `upperarm_${s}`], [`cuff_${s}`, `lowerarm_${s}`])
}
LIST.push(['hood', 'Head'])

/** The bones that move, parents before children. Index 0 is `root`, 1 the pelvis; then the fingers, then loose cloth. */
export const BONES: readonly string[] = LIST.map((b) => b[0])
export const BONE_COUNT = BONES.length
/** First finger bone: everything before it is the body proper. */
export const FINGER_START = BONES.indexOf('thumb_01_l')
/** First cloth bone: the fingers end here. A pose keeps these as the turn away from where the cloth rests (`RigRest.cloth`),
 *  so a clip or a body without them simply leaves the cloth as it was cut. */
export const CLOTH_START = FIRST_CLOTH
const INDEX = new Map(BONES.map((n, i) => [n, i]))
/** Each bone's parent index (-1 for `root`). */
export const PARENT: readonly number[] = LIST.map((b) => INDEX.get(b[1]) ?? -1)
/** The same bone on the other side of the body (itself for the spine). */
export const TWIN: readonly number[] = BONES.map((n, i) => (/_[lr]$/.test(n) ? INDEX.get(n.replace(/_([lr])$/, (_, s) => (s === 'l' ? '_r' : '_l')))! : i))

export function boneIndex(name: string): number {
  return INDEX.get(name) ?? -1
}

/** Bones by the names code uses most. */
export const BONE = {
  root: 0,
  pelvis: 1,
  spine1: INDEX.get('spine_01')!,
  spine2: INDEX.get('spine_02')!,
  spine3: INDEX.get('spine_03')!,
  neck: INDEX.get('neck_01')!,
  head: INDEX.get('Head')!,
  thighL: INDEX.get('thigh_l')!,
  calfL: INDEX.get('calf_l')!,
  footL: INDEX.get('foot_l')!,
  ballL: INDEX.get('ball_l')!,
  thighR: INDEX.get('thigh_r')!,
  calfR: INDEX.get('calf_r')!,
  footR: INDEX.get('foot_r')!,
  ballR: INDEX.get('ball_r')!,
  clavL: INDEX.get('clavicle_l')!,
  armL: INDEX.get('upperarm_l')!,
  foreL: INDEX.get('lowerarm_l')!,
  handL: INDEX.get('hand_l')!,
  clavR: INDEX.get('clavicle_r')!,
  armR: INDEX.get('upperarm_r')!,
  foreR: INDEX.get('lowerarm_r')!,
  handR: INDEX.get('hand_r')!,
} as const

/** Bones without which a model cannot be driven: the checker and the loader ask for these. */
export const NEEDED: readonly string[] = BONES.slice(0, FINGER_START)

const LOWER = new Map(BONES.map((n) => [n.toLowerCase(), n]))

/**
 * The shared rig's name for a node's name, or '' when it is not one of its bones. Exporters decorate names
 * (`Armature|pelvis`, `mixamorig:...`, `pelvis.001`, `upperarm.L`), so prefixes, copy numbers and side spellings are
 * smoothed over; a different skeleton's own names (Hips, LeftArm) stay unknown on purpose: its bones turn on other axes.
 */
export function canonBone(name: string): string {
  if (INDEX.has(name)) return name
  let n = name.replace(/^.*[|:/]/, '').replace(/\.\d{3}$/, '').replace(/_\d{3}$/, '')
  n = n.replace(/[.\s-]+/g, '_').toLowerCase()
  n = n.replace(/_left$/, '_l').replace(/_right$/, '_r')
  return LOWER.get(n) ?? ''
}

// ---------------------------------------------------------------------------------------------- layers

/** How much of each bone a layer owns, 0..1 (one value per bone of BONES). */
export type Mask = Float32Array

export function makeMask(share: (name: string, index: number) => number): Mask {
  const m = new Float32Array(BONE_COUNT)
  for (let i = 0; i < BONE_COUNT; i++) m[i] = Math.min(1, Math.max(0, share(BONES[i], i)))
  return m
}

/** the legs, and the skirt that hangs on them */
const LEG = /^(thigh|calf|foot|ball|skirt|hem)_/
/** The spine hands over from legs to chest in steps, so a strike's twist runs up the back instead of folding at the belt. */
const SPINE_SHARE: Record<string, number> = { spine_01: 0.45, spine_02: 0.8 }

export const MASK = {
  full: makeMask(() => 1),
  /** Chest, arms and head: what a cast keeps while the legs walk on. */
  upper: makeMask((n, i) => (i <= BONE.pelvis || LEG.test(n) ? 0 : (SPINE_SHARE[n] ?? 1))),
  lower: makeMask((n, i) => (i <= BONE.pelvis || LEG.test(n) ? 1 : 1 - (SPINE_SHARE[n] ?? 1))),
  armL: makeMask((n) => (/^(clavicle|upperarm|lowerarm|hand|sleeve|cuff|thumb|index|middle|ring|pinky)_.*l$/.test(n) ? 1 : 0)),
  armR: makeMask((n) => (/^(clavicle|upperarm|lowerarm|hand|sleeve|cuff|thumb|index|middle|ring|pinky)_.*r$/.test(n) ? 1 : 0)),
  arms: makeMask((n) => (/^(clavicle|upperarm|lowerarm|hand|sleeve|cuff|thumb|index|middle|ring|pinky)_/.test(n) ? 1 : 0)),
  fingers: makeMask((_, i) => (i >= FINGER_START && i < CLOTH_START ? 1 : 0)),
  head: makeMask((n) => (n === 'Head' || n === 'hood' ? 1 : n === 'neck_01' ? 0.6 : 0)),
} as const

// ---------------------------------------------------------------------------------------------- one rig's measurements

/** A rig at rest: where each joint sits in its parent, in metres. Read from a GLB (`rigFrom`) or taken as UAL_REST. */
export interface RigRest {
  /** each bone's place in its parent's space (metres, the armature's scale taken in) */
  offset: Float32Array
  /** each bone's resting turn in its parent's space (loose cloth: none, a pose counts from `cloth`) */
  turn: Float32Array
  /** the resting turns of the loose cloth, 4 per bone from CLOTH_START on */
  cloth: Float32Array
  /** thigh + shin (metres): how far this body's hips sink and step for the same pose */
  leg: number
  /** the pelvis joint's height at rest (metres) */
  hip: number
  /** the sole below the ankle joint when standing flat, and the ball's (metres) */
  ankle: number
  ball: number
}

export interface RigNode {
  name: string
  parent: string
  /** local place and turn; `scale` is every scale from the scene root down to the armature multiplied together */
  position: ArrayLike<number>
  quaternion: ArrayLike<number>
}

/**
 * Measure a rig from its nodes (any order, any extra nodes). `scale` is the armature's own scale, which exporters leave
 * on the node above `root`. Returns null and lists what is missing when a bone the game needs is not there.
 */
export function rigFrom(nodes: Iterable<RigNode>, scale = 1): { rest: RigRest | null; missing: string[] } {
  const by = new Map<string, RigNode>()
  for (const n of nodes) {
    const c = canonBone(n.name)
    if (c && !by.has(c)) by.set(c, n)
  }
  const missing = NEEDED.filter((n) => !by.has(n))
  if (missing.length) return { rest: null, missing }
  const offset = new Float32Array(BONE_COUNT * 3)
  const turn = new Float32Array(BONE_COUNT * 4)
  const cloth = new Float32Array((BONE_COUNT - CLOTH_START) * 4)
  for (let i = 0; i < BONE_COUNT; i++) {
    const n = by.get(BONES[i])
    turn[i * 4 + 3] = 1
    if (i >= CLOTH_START) {
      const at = (i - CLOTH_START) * 4
      cloth[at + 3] = 1
      if (n) cloth.set(Array.from({ length: 4 }, (_, k) => n.quaternion[k]), at)
      continue
    }
    if (!n) continue
    for (let k = 0; k < 3; k++) offset[i * 3 + k] = n.position[k] * scale
    for (let k = 0; k < 4; k++) turn[i * 4 + k] = n.quaternion[k]
  }
  return { rest: measure(offset, turn, cloth), missing: [] }
}

const len = (o: Float32Array, i: number) => Math.hypot(o[i * 3], o[i * 3 + 1], o[i * 3 + 2])

function measure(offset: Float32Array, turn: Float32Array, cloth: Float32Array): RigRest {
  const rest: RigRest = { offset, turn, cloth, leg: len(offset, BONE.calfL) + len(offset, BONE.footL), hip: 0, ankle: 0, ball: 0 }
  // the rest pose's heights, by walking the chain once
  const y = (bone: number) => restPoint(rest, bone)[1]
  rest.hip = y(BONE.pelvis)
  rest.ankle = Math.max(0.02, y(BONE.footL))
  rest.ball = Math.max(0, y(BONE.ballL))
  return rest
}

/** A joint's place at rest in the figure's own space (y up, facing +Z). */
export function restPoint(rest: RigRest, bone: number): [number, number, number] {
  let p: [number, number, number] = [0, 0, 0]
  for (let b = bone; b >= 0; b = PARENT[b]) {
    const o = rest.offset
    const t = rest.turn
    p = turnBy(t[b * 4], t[b * 4 + 1], t[b * 4 + 2], t[b * 4 + 3], p)
    p = [p[0] + o[b * 3], p[1] + o[b * 3 + 1], p[2] + o[b * 3 + 2]]
  }
  return p
}

function turnBy(x: number, y: number, z: number, w: number, v: [number, number, number]): [number, number, number] {
  const tx = 2 * (y * v[2] - z * v[1])
  const ty = 2 * (z * v[0] - x * v[2])
  const tz = 2 * (x * v[1] - y * v[0])
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]
}
