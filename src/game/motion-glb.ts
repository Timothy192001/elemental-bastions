/**
 * A small GLB reader for what moves (100-clip motion library): node names, rest places, skins and animation tracks, and
 * nothing that is drawn. Animation packs go through here instead of three.js's loader, so a pack costs no materials or
 * textures, and the same code reads the same files in the tests and in the checker (tools/forge). Pure.
 *
 * Float and normalised integer keys are read directly; EXT_meshopt_compression needs three.js's decoder handed in.
 */
import { canonBone, rigFrom, type RigNode, type RigRest } from './motion-rig.ts'
import type { TrackClip } from './motion-clip.ts'

export interface MeshoptLike {
  ready: Promise<unknown>
  decodeGltfBuffer(target: Uint8Array, count: number, size: number, source: Uint8Array, mode: string, filter?: string): void
}

interface GltfAccessor {
  bufferView?: number
  byteOffset?: number
  componentType: number
  count: number
  type: string
  normalized?: boolean
  min?: number[]
  max?: number[]
}
interface GltfNode {
  name?: string
  children?: number[]
  translation?: number[]
  rotation?: number[]
  scale?: number[]
  matrix?: number[]
  mesh?: number
  skin?: number
}
interface GltfAnimation {
  name?: string
  extras?: Record<string, unknown>
  channels: { sampler: number; target: { node?: number; path: string } }[]
  samplers: { input: number; output: number; interpolation?: string }[]
}
export interface Gltf {
  asset?: { generator?: string; version?: string }
  extensionsUsed?: string[]
  extensionsRequired?: string[]
  scene?: number
  scenes?: { nodes?: number[] }[]
  nodes?: GltfNode[]
  meshes?: { name?: string; primitives: { attributes: Record<string, number>; indices?: number; material?: number; mode?: number }[] }[]
  materials?: { name?: string }[]
  textures?: unknown[]
  images?: { uri?: string; bufferView?: number; mimeType?: string }[]
  skins?: { joints: number[]; inverseBindMatrices?: number; name?: string }[]
  animations?: GltfAnimation[]
  accessors?: GltfAccessor[]
  bufferViews?: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number; extensions?: Record<string, MeshoptView> }[]
  buffers?: { byteLength: number; uri?: string }[]
}
interface MeshoptView {
  buffer: number
  byteOffset?: number
  byteLength: number
  byteStride: number
  count: number
  mode: string
  filter?: string
}

const SIZE: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }
const FULL: Record<number, number> = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535, 5125: 4294967295, 5126: 1 }
const WIDE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }

/** Everything a GLB says about its skeleton and clips. */
export interface GlbMotion {
  json: Gltf
  /** the rig's rest measurements, or null with what is missing when it is not the shared skeleton */
  rest: RigRest | null
  missing: string[]
  /** every scale above the skeleton multiplied together (metres per unit of its positions) */
  scale: number
  clips: (TrackClip & { extras: Record<string, unknown> })[]
}

/** The two parts of a GLB. Throws with a plain message on anything else. */
export function splitGlb(data: ArrayBuffer): { json: Gltf; bin: Uint8Array } {
  const v = new DataView(data)
  if (data.byteLength < 20 || v.getUint32(0, true) !== 0x46546c67) throw new Error('not a GLB file')
  if (v.getUint32(4, true) !== 2) throw new Error('not a glTF 2 file')
  const n = v.getUint32(12, true)
  if (20 + n > data.byteLength) throw new Error('the file is cut short')
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 20, n))) as Gltf
  const at = 20 + n
  const bin = at + 8 <= data.byteLength ? new Uint8Array(data, at + 8, Math.min(v.getUint32(at, true), data.byteLength - at - 8)) : new Uint8Array(0)
  return { json, bin }
}

/** Read accessors as plain floats. */
export function reader(json: Gltf, bin: Uint8Array, meshopt?: MeshoptLike): (index: number) => Float32Array {
  const views = new Map<number, Uint8Array>()
  const view = (i: number): Uint8Array => {
    const hit = views.get(i)
    if (hit) return hit
    const bv = json.bufferViews![i]
    const mo = bv.extensions?.EXT_meshopt_compression
    let out: Uint8Array
    if (mo) {
      if (!meshopt) throw new Error('meshopt compression needs its decoder')
      out = new Uint8Array(mo.count * mo.byteStride)
      const src = bin.subarray(mo.byteOffset ?? 0, (mo.byteOffset ?? 0) + mo.byteLength)
      meshopt.decodeGltfBuffer(out, mo.count, mo.byteStride, src, mo.mode, mo.filter)
    } else {
      if (json.buffers?.[bv.buffer]?.uri) throw new Error('the data sits in another file')
      out = bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength)
    }
    views.set(i, out)
    return out
  }
  return (index) => {
    const a = json.accessors![index]
    const wide = WIDE[a.type]
    const out = new Float32Array(a.count * wide)
    if (a.bufferView === undefined) return out
    const src = view(a.bufferView)
    const size = SIZE[a.componentType]
    const bv = json.bufferViews![a.bufferView]
    const stride = bv.extensions?.EXT_meshopt_compression?.byteStride ?? bv.byteStride ?? size * wide
    const dv = new DataView(src.buffer, src.byteOffset, src.byteLength)
    const full = FULL[a.componentType]
    for (let e = 0; e < a.count; e++)
      for (let c = 0; c < wide; c++) {
        const at = (a.byteOffset ?? 0) + e * stride + c * size
        let x = 0
        switch (a.componentType) {
          case 5120: x = dv.getInt8(at); break
          case 5121: x = dv.getUint8(at); break
          case 5122: x = dv.getInt16(at, true); break
          case 5123: x = dv.getUint16(at, true); break
          case 5125: x = dv.getUint32(at, true); break
          default: x = dv.getFloat32(at, true)
        }
        out[e * wide + c] = a.normalized ? Math.max(-1, x / full) : x
      }
    return out
  }
}

const lengthOf = (m: number[], c: number) => Math.hypot(m[c * 4], m[c * 4 + 1], m[c * 4 + 2])

/** The skeleton and the clips of a GLB (all of them, or those `want` says yes to). */
export function readMotion(data: ArrayBuffer, opts: { meshopt?: MeshoptLike; want?: (name: string) => boolean } = {}): GlbMotion {
  const { json, bin } = splitGlb(data)
  const acc = reader(json, bin, opts.meshopt)
  const nodes = json.nodes ?? []
  const parent: number[] = nodes.map(() => -1)
  nodes.forEach((n, i) => n.children?.forEach((c) => (parent[c] = i)))
  const scaleOf = (n: GltfNode): number => (n.matrix ? lengthOf(n.matrix, 0) : (n.scale?.[0] ?? 1))
  // the armature: every scale from the scene down to the node that holds `root`
  const rootAt = nodes.findIndex((n) => canonBone(n.name ?? '') === 'root')
  let scale = 1
  for (let i = rootAt >= 0 ? parent[rootAt] : -1; i >= 0; i = parent[i]) scale *= scaleOf(nodes[i])
  // the bind pose is where the skin was made; a file may be saved in another pose, so prefer it over the nodes
  const bind = bindPose(json, acc, parent)
  const list: RigNode[] = nodes.map((n, i) => ({
    name: n.name ?? '',
    parent: parent[i] >= 0 ? (nodes[parent[i]].name ?? '') : '',
    position: bind.get(i)?.position ?? n.translation ?? [0, 0, 0],
    quaternion: bind.get(i)?.quaternion ?? n.rotation ?? [0, 0, 0, 1],
  }))
  // (a mesh may be called `Head` too)
  const { rest, missing } = rigFrom(list.filter((_, i) => nodes[i].mesh === undefined), scale)
  const clips: GlbMotion['clips'] = []
  for (const a of json.animations ?? []) {
    const name = a.name ?? `clip ${clips.length + 1}`
    if (opts.want && !opts.want(name)) continue
    let first = LONGEST
    let duration = 0
    const tracks: TrackClip['tracks'] = []
    for (const ch of a.channels) {
      const node = ch.target.node === undefined ? undefined : nodes[ch.target.node]
      if (!node?.name || node.mesh !== undefined) continue
      const path = ch.target.path === 'translation' ? 'position' : ch.target.path === 'rotation' ? 'quaternion' : null
      if (!path || !canonBone(node.name)) continue
      const s = a.samplers[ch.sampler]
      let times = acc(s.input)
      let values = acc(s.output)
      const wide = path === 'position' ? 3 : 4
      if (s.interpolation === 'CUBICSPLINE') values = middles(values, wide)
      if (s.interpolation === 'STEP' && times.length > 1) [times, values] = steps(times, values, wide)
      if (!playable(times, values, wide)) continue
      first = Math.min(first, times[0])
      duration = Math.max(duration, times[times.length - 1])
      tracks.push({ bone: node.name, path, times, values })
    }
    if (!tracks.length) continue
    // an action that starts on frame 1 may be written from 1/30 s on: every clip begins at 0
    if (first !== 0) {
      duration -= first
      for (const t of tracks) t.times = Float32Array.from(t.times, (x) => x - first)
    }
    clips.push({ name, duration, tracks, extras: a.extras ?? {} })
  }
  return { json, rest, missing, scale, clips }
}

/** The longest clip that is believed (s): one stray key an hour on is a slip, not an hour of movement. */
const LONGEST = 60

/** Can this track be played? One without keys, or with a hole in its numbers, would take the whole body with it. */
function playable(t: Float32Array, v: Float32Array, wide: number): boolean {
  const n = t.length
  return n > 0 && v.length >= n * wide && t.every(Number.isFinite) && Math.abs(t[0]) <= LONGEST && t[n - 1] <= LONGEST && v.every(Number.isFinite)
}

/** A cubic spline's keys without their tangents: at 30 keys a second the straight line between them is as good. */
function middles(v: Float32Array, wide: number): Float32Array {
  const n = v.length / (wide * 3)
  const o = new Float32Array(n * wide)
  for (let i = 0; i < n; i++) for (let k = 0; k < wide; k++) o[i * wide + k] = v[(i * 3 + 1) * wide + k]
  return o
}

/** Held keys written so that reading straight between them still holds: each value again just before the next. */
function steps(t: Float32Array, v: Float32Array, wide: number): [Float32Array, Float32Array] {
  const n = t.length
  const T = new Float32Array(n * 2 - 1)
  const V = new Float32Array((n * 2 - 1) * wide)
  for (let i = 0; i < n; i++) {
    T[i * 2] = t[i]
    for (let k = 0; k < wide; k++) V[i * 2 * wide + k] = v[i * wide + k]
    if (i + 1 < n) {
      T[i * 2 + 1] = t[i + 1] - 1e-4
      for (let k = 0; k < wide; k++) V[(i * 2 + 1) * wide + k] = v[i * wide + k]
    }
  }
  return [T, V]
}

/** Each joint's resting place and turn in its parent, worked out from the first skin's inverse bind matrices. */
function bindPose(json: Gltf, acc: (i: number) => Float32Array, parent: number[]): Map<number, { position: number[]; quaternion: number[] }> {
  const out = new Map<number, { position: number[]; quaternion: number[] }>()
  const skin = json.skins?.[0]
  if (!skin || skin.inverseBindMatrices === undefined) return out
  const m = acc(skin.inverseBindMatrices)
  const world = new Map<number, number[]>()
  skin.joints.forEach((j, i) => {
    const w = invertRigid(Array.from(m.subarray(i * 16, i * 16 + 16)))
    if (w) world.set(j, w)
  })
  for (const [j, w] of world) {
    let p = parent[j]
    while (p >= 0 && !world.has(p)) p = parent[p]
    if (p < 0) continue // the topmost joint keeps the node's own numbers
    const pw = world.get(p)!
    const inv = invertRigid(pw)
    if (!inv) continue
    const l = mul(inv, w)
    out.set(j, { position: [l[12], l[13], l[14]], quaternion: turnOf(l) })
  }
  return out
}

function mul(a: number[], b: number[]): number[] {
  const o = new Array<number>(16).fill(0)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]
  return o
}

/** Inverse of a turn + even scale + shift. Null when it is flat. */
function invertRigid(m: number[]): number[] | null {
  const s2 = m[0] * m[0] + m[1] * m[1] + m[2] * m[2]
  if (!(s2 > 1e-12)) return null
  const o = [m[0] / s2, m[4] / s2, m[8] / s2, 0, m[1] / s2, m[5] / s2, m[9] / s2, 0, m[2] / s2, m[6] / s2, m[10] / s2, 0, 0, 0, 0, 1]
  for (let r = 0; r < 3; r++) o[12 + r] = -(o[r] * m[12] + o[4 + r] * m[13] + o[8 + r] * m[14])
  return o
}

function turnOf(m: number[]): number[] {
  const s = lengthOf(m, 0) || 1
  const a = m[0] / s
  const b = m[5] / s
  const c = m[10] / s
  const m01 = m[4] / s
  const m02 = m[8] / s
  const m10 = m[1] / s
  const m12 = m[9] / s
  const m20 = m[2] / s
  const m21 = m[6] / s
  const t = a + b + c
  let q: number[]
  if (t > 0) {
    const k = 0.5 / Math.sqrt(t + 1)
    q = [(m21 - m12) * k, (m02 - m20) * k, (m10 - m01) * k, 0.25 / k]
  } else if (a > b && a > c) {
    const k = 2 * Math.sqrt(Math.max(1e-12, 1 + a - b - c))
    q = [0.25 * k, (m01 + m10) / k, (m02 + m20) / k, (m21 - m12) / k]
  } else if (b > c) {
    const k = 2 * Math.sqrt(Math.max(1e-12, 1 + b - a - c))
    q = [(m01 + m10) / k, 0.25 * k, (m12 + m21) / k, (m02 - m20) / k]
  } else {
    const k = 2 * Math.sqrt(Math.max(1e-12, 1 + c - a - b))
    q = [(m02 + m20) / k, (m12 + m21) / k, 0.25 * k, (m10 - m01) / k]
  }
  const l = Math.hypot(...q) || 1
  return q.map((x) => x / l)
}
