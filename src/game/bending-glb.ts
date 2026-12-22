// Trial 2: what is in a dropped character file, read from its bytes before three.js is asked to build it. Pure: no DOM,
// no three.js. `readGlb` lists the clips, the skeleton, the compression used; `glbProblem` says in plain English why a
// file cannot be the game's character (somebody who has never seen a glTF reads this line on their phone); `packProblem`
// says it of a file of movements, `rigProblem` of a skeleton that has the right names and is made differently.

import type { ClipInfo } from './bending-moves.ts'
import { BONES, NEEDED, PARENT, restPoint, type RigRest } from './motion-rig.ts'

/** The bones a body cannot do without (the skeleton all of the game's characters share). */
export const BODY_BONES: readonly string[] = [
  'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head',
  'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r',
  'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r',
]

const FINGER_BONES: readonly string[] = ['l', 'r'].flatMap((side) =>
  ['thumb', 'index', 'middle', 'ring', 'pinky'].flatMap((f) => [`${f}_01_${side}`, `${f}_02_${side}`, `${f}_03_${side}`, `${f}_04_leaf_${side}`]),
)

const KNOWN = new Map([...BODY_BONES, ...FINGER_BONES, 'root', 'Head_leaf', 'ball_leaf_l', 'ball_leaf_r'].map((n) => [n.toLowerCase(), n]))

/**
 * A joint's name as the game knows it: what exporters put round it is taken off ("Armature|pelvis", "rig:Head",
 * "hand_l.001") and its capitals are put right. A bone the game does not know (robe, hood) keeps its own name.
 */
export function boneName(raw: string): string {
  const cut = raw.slice(Math.max(raw.lastIndexOf('|'), raw.lastIndexOf(':')) + 1).trim()
  return KNOWN.get(cut.toLowerCase()) ?? KNOWN.get(cut.replace(/\.\d{3}$/, '').toLowerCase()) ?? raw
}

export interface GlbInfo {
  /** bytes the file says it has (more than there are: it was cut short) */
  length: number
  /** the clips in the file and how long each is */
  clips: ClipInfo[]
  /** how many meshes with a skin / meshes in all */
  skinned: number
  meshes: number
  /** the joints of the skin that knows most of the body's bones, by the game's names */
  joints: string[]
  /** the body bones that skin does not have */
  missing: string[]
  /** triangles of everything the file shows */
  triangles: number
  /** every glTF extension the file uses */
  extensions: string[]
  /** other files it points to (a real .glb has none) */
  outside: string[]
}

interface Json {
  asset?: { version?: string }
  scenes?: { nodes?: number[] }[]
  nodes?: { name?: string; mesh?: number; skin?: number; children?: number[] }[]
  meshes?: { primitives?: { mode?: number; indices?: number; attributes?: Record<string, number> }[] }[]
  skins?: { joints?: number[] }[]
  accessors?: { count?: number; min?: number[]; max?: number[] }[]
  animations?: { name?: string; samplers?: { input?: number }[] }[]
  buffers?: { uri?: string }[]
  images?: { uri?: string }[]
  extensionsUsed?: string[]
  extensionsRequired?: string[]
}

const u8 = (b: ArrayBuffer | Uint8Array): Uint8Array => (b instanceof Uint8Array ? b : new Uint8Array(b))
const u32 = (b: Uint8Array, at: number): number => (at + 4 <= b.length ? (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0 : 0)
const text = (b: Uint8Array, from: number, to: number): string => new TextDecoder().decode(b.subarray(from, Math.min(to, b.length)))

/** Whether the bytes start as a .glb does. A server that has no such file often sends a web page instead. */
export function isGlb(bytes: ArrayBuffer | Uint8Array): boolean {
  const b = u8(bytes)
  return b.length >= 12 && b[0] === 0x67 && b[1] === 0x6c && b[2] === 0x54 && b[3] === 0x46 // "glTF"
}

/** The file's list of contents, or null when it cannot be read. */
function contents(b: Uint8Array): Json | null {
  if (!isGlb(b)) return null
  const n = u32(b, 12)
  if (u32(b, 16) !== 0x4e4f534a || 20 + n > b.length) return null // "JSON"
  try {
    const js = JSON.parse(text(b, 20, 20 + n)) as Json
    return js && typeof js === 'object' ? js : null
  } catch {
    return null
  }
}

/** What is in the file, or null when it is no .glb or its list of contents is damaged. */
export function readGlb(bytes: ArrayBuffer | Uint8Array): GlbInfo | null {
  const b = u8(bytes)
  const js = contents(b)
  if (!js) return null
  const nodes = js.nodes ?? []
  const acc = js.accessors ?? []
  const clips = (js.animations ?? []).map((a, i): ClipInfo => {
    let from = Infinity
    let to = 0
    for (const s of a.samplers ?? []) {
      const t = acc[s.input ?? -1]
      from = Math.min(from, t?.min?.[0] ?? 0)
      to = Math.max(to, t?.max?.[0] ?? 0)
    }
    return { name: a.name ?? `animation_${i}`, seconds: Math.max(0, to - (from === Infinity ? 0 : from)) }
  })
  let joints: string[] = []
  let missing: string[] = [...BODY_BONES]
  for (const s of js.skins ?? []) {
    const names = (s.joints ?? []).map((j) => boneName(nodes[j]?.name ?? ''))
    const lacks = BODY_BONES.filter((x) => !names.includes(x))
    if (lacks.length < missing.length || !joints.length) {
      joints = names
      missing = lacks
    }
  }
  let triangles = 0
  let skinned = 0
  let meshes = 0
  for (const n of nodes) {
    if (n.mesh === undefined) continue
    meshes++
    if (n.skin !== undefined) skinned++
    for (const p of js.meshes?.[n.mesh]?.primitives ?? []) {
      if (p.mode !== undefined && p.mode !== 4) continue
      triangles += Math.floor((acc[p.indices ?? p.attributes?.POSITION ?? -1]?.count ?? 0) / 3)
    }
  }
  const outside = [...(js.buffers ?? []), ...(js.images ?? [])].map((x) => x.uri ?? '').filter((u) => u && !u.startsWith('data:'))
  return {
    length: u32(b, 8), clips, skinned, meshes, joints, missing, triangles,
    extensions: [...new Set([...(js.extensionsUsed ?? []), ...(js.extensionsRequired ?? [])])], outside,
  }
}

const mb = (n: number): string => (n < 1e5 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(1)} MB`)

/** A list the way people say it: "a, b and c", at most six and then "and N more". */
function sayList(names: readonly string[]): string {
  if (names.length > 7) return `${names.slice(0, 6).join(', ')} and ${names.length - 6} more`
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** What a file that is no .glb seems to be instead. */
function otherFile(b: Uint8Array): string {
  const head = text(b, 0, 400).trimStart()
  if (b.length === 0) return 'The file is empty.'
  if (/^<(!doctype|html|\?xml|head|body)/i.test(head)) return 'This is a web page, not a character file. Save the real V68.glb and pick that.'
  if (head.startsWith('{') && /"asset"/.test(text(b, 0, 4000))) return 'This is a .gltf, which keeps its parts in other files. Export again as "glTF Binary (.glb)": one file with everything in it.'
  if (head.startsWith('BLENDER')) return 'This is a Blender project. In Blender choose File > Export > glTF 2.0 and the format "glTF Binary (.glb)".'
  if (head.startsWith('Kaydara FBX') || head.startsWith('; FBX')) return 'This is an FBX file. The game needs "glTF Binary (.glb)": open it in Blender and export it as that.'
  if (head.startsWith('PK')) return 'This is a zip. Unpack it and pick the .glb inside.'
  return 'This is not a .glb file. Export the character as "glTF Binary (.glb)".'
}

/** What is in a file, or in plain words why it cannot be opened at all. */
function opened(b: Uint8Array): GlbInfo | string {
  if (!isGlb(b)) return otherFile(b)
  if (u32(b, 4) !== 2) return 'This is an old kind of glTF file. Export it again as glTF 2.0 Binary (.glb).'
  if (u32(b, 8) > b.length) return `The file is cut short: ${mb(b.length)} of ${mb(u32(b, 8))} are there. Copy or download it again.`
  return readGlb(b) ?? 'The file is damaged: its list of contents cannot be read. Export it again.'
}
const apartFrom = (info: GlbInfo): string =>
  `The file needs other files that are not in it (${sayList(info.outside)}). Export again as "glTF Binary (.glb)": one file with everything in it.`

/** What no phone or browser can hold as one fighter: a sculpt, or its pictures as they were painted. */
const TOO_BIG = { bytes: 160e6, triangles: 1.5e6 }

/** Why this file cannot be the character, in words for somebody who does not build games; null when it can. */
export function glbProblem(bytes: ArrayBuffer | Uint8Array): string | null {
  const b = u8(bytes)
  const info = opened(b)
  if (typeof info === 'string') return info
  if (info.extensions.includes('KHR_draco_mesh_compression')) {
    return 'The body is packed with Draco compression, which the game cannot unpack. Export again without it (in Blender: Data > Compression off).'
  }
  if (info.extensions.includes('KHR_texture_basisu')) {
    return 'The pictures on the body are packed as KTX2, which the game cannot unpack. Export again without KTX2 (use WebP, JPEG or PNG).'
  }
  if (info.outside.length) return apartFrom(info)
  if (info.meshes === 0) return 'There is no body in this file, only bones or movements. Export the character\'s meshes with it.'
  if (info.skinned === 0) return 'The body is not tied to a skeleton, so it cannot move. Export the meshes together with their armature (in Blender: Data > Armature, and Skinning on).'
  if (info.missing.length) {
    const all = info.missing.length === BODY_BONES.length
    return `The skeleton ${all ? 'is a different one: it has none of the bones the game moves' : 'has bones missing'} (${sayList(info.missing)}). Use the game's own skeleton and keep its bone names.`
  }
  if (b.length > TOO_BIG.bytes || info.triangles > TOO_BIG.triangles) {
    return `The character is far too big for a browser game (${mb(b.length)}, ${(info.triangles / 1e6).toFixed(1)} million triangles). Aim for under 80,000 triangles and 20 MB.`
  }
  return null
}

/** Why this file cannot be a pack of movements; null when it can (its bones are looked at when its clips are read). */
export function packProblem(bytes: ArrayBuffer | Uint8Array): string | null {
  const info = opened(u8(bytes))
  if (typeof info === 'string') return info
  if (info.clips.length === 0) return `There ${info.meshes ? 'is a shape in this file, but no movement and no body the game knows' : 'are no movements in this file'}. Export the clips with it (in Blender: Animation, mode "Actions").`
  return info.outside.length ? apartFrom(info) : null
}

// How the shared skeleton's bones lie in themselves, told by its T-pose (x: the figure's left, y: up, z: ahead): each
// bone's own y axis runs along it, and this is where that y and its x point. A clip turns the bones by these axes, so a
// skeleton with the same names and other axes would come out twisted. The pose it rests in does not matter.
type Axes = readonly [y: readonly number[], x: readonly number[]]
const SPINE: Axes = [[0, 1, 0], [1, 0, 0]]
const LEG: Axes = [[0, -1, 0], [1, 0, 0]]
const FOOT: Axes = [[0, -0.45, 0.89], [1, 0, 0]]
const AXES: Readonly<Record<string, Axes>> = {
  pelvis: SPINE, spine_01: SPINE, spine_02: SPINE, spine_03: SPINE, neck_01: SPINE, Head: SPINE,
  thigh_l: LEG, calf_l: LEG, foot_l: FOOT, thigh_r: LEG, calf_r: LEG, foot_r: FOOT,
  upperarm_l: [[1, 0, 0], [0, -1, 0]], lowerarm_l: [[1, 0, 0], [0, -1, 0]], hand_l: [[1, 0, 0], [0, -1, 0]],
  upperarm_r: [[-1, 0, 0], [0, 1, 0]], lowerarm_r: [[-1, 0, 0], [0, 1, 0]], hand_r: [[-1, 0, 0], [0, 1, 0]],
}
/** Bones that must run along their own y axis, by the joint at their far end. */
const ALONG = new Set(['spine_02', 'spine_03', 'neck_01', 'Head', 'calf_l', 'calf_r', 'foot_l', 'foot_r', 'ball_l', 'ball_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r'])
/** the furthest a bone of the same skeleton may differ (degrees; the game's own characters stay under 10) */
const ASKEW = 45

type V = [number, number, number]
const dot = (a: readonly number[], b: readonly number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: readonly number[], b: readonly number[]): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: readonly number[]): V => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
const less = (a: readonly number[], b: readonly number[]): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const degrees = (a: readonly number[], b: readonly number[]): number => (Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) * 180) / Math.PI
const turned = (q: ArrayLike<number>, v: readonly number[]): V => {
  const u = [q[0], q[1], q[2]]
  const t = cross(u, v).map((x) => x * 2)
  const c = cross(u, t)
  return [v[0] + q[3] * t[0] + c[0], v[1] + q[3] * t[1] + c[1], v[2] + q[3] * t[2] + c[2]]
}

/** Why the game's movements would twist a skeleton that has all the right names; null when they fit it. */
export function rigProblem(rest: RigRest): string | null {
  const at = (n: string): V => restPoint(rest, BONES.indexOf(n))
  const point = new Map(BONES.map((n) => [n, at(n)]))
  // the figure's own axes, whichever way its file has it lying
  const up = unit(less(point.get('Head')!, point.get('foot_l')!.map((x, i) => (x + point.get('foot_r')![i]) / 2)))
  const side = less(point.get('thigh_l')!, point.get('thigh_r')!)
  const left = unit(side.map((x, i) => x - up[i] * dot(side, up)))
  const ahead = cross(left, up)
  const own = (v: readonly number[]): V => [dot(v, left), dot(v, up), dot(v, ahead)]
  /** a direction in a bone's own space, in the figure's */
  const seen = (bone: number, v: V): V => {
    for (let b = bone; b >= 0; b = PARENT[b]) v = turned(rest.turn.subarray(b * 4, b * 4 + 4), v)
    return own(v)
  }
  const odd: string[] = []
  for (const name of NEEDED) {
    const i = BONES.indexOf(name)
    const o = Array.from(rest.offset.subarray(i * 3, i * 3 + 3))
    if (ALONG.has(name) && degrees(unit(o), [0, 1, 0]) > ASKEW) {
      odd.push(BONES[PARENT[i]])
      continue
    }
    const axes = AXES[name]
    if (!axes) continue
    // the reference bone swung the short way onto this one; what is left between their x axes is the twist
    const y = seen(i, [0, 1, 0])
    const c = cross(axes[0], y)
    const d = dot(axes[0], y)
    if (d < -0.94) continue // (nearly the opposite way: no short way to tell a twist by)
    const l = Math.hypot(1 + d, ...c)
    if (degrees(turned([c[0] / l, c[1] / l, c[2] / l, (1 + d) / l], axes[1]), seen(i, [1, 0, 0])) > ASKEW) odd.push(name)
  }
  if (!odd.length) return null
  return `The skeleton has the right names, but its bones are turned another way than the game's (${sayList([...new Set(odd)])}), so every movement would twist it. Keep the skeleton the way it came, and export without changing its bone axes.`
}
