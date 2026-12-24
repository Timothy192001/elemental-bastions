// The garrison's soldiers: the game's own scanned fighter of the faction, in battle gear, drawn as instanced squads.
//
// Once per faction the fighter is thinned out (lod.ts) and three movements are posed on its real skeleton: standing, the
// salute and the run. Arms are not left as the clips have them: `carry.ts` puts the right hand on a pole arm that stands on
// the ground, the left behind a shield, with the elbows bent and hanging as they do on a person. Each frame's bone matrices
// are kept; the yard blends them and hands every soldier's to the card in one small texture. Pole arm and shield are two
// more bones of that table, so whatever is carried is drawn the same way as whoever carries it.
//
// (The thinning and the texture follow the Training Yard's soldiers; this folder has its own copy so that it stands alone.)
import * as THREE from 'three'
import { makeRng, toElement, type FactionId } from '../../core/index.ts'
import { runLodJob, type Captain } from '../../../game/captain.ts'
import { SHAPES } from '../../../game/hand-pose.ts'
import { gameShelf, wearMotion } from '../../../game/motion-body.ts'
import { pickCharacter, pickOutfit } from '../../../game/motion-cast.ts'
import type { ClusterInput } from '../../../game/lod.ts'
import { samplePose, sampleRoot } from '../../../game/motion-clip.ts'
import { forgeBody, forgeManifest, forgeReady, forgeSources, forgeStatus, loadForge } from '../../../game/motion-loader.ts'
import { makePose } from '../../../game/motion-pose.ts'
import { Carrier, type CarryClip } from './carry.ts'
import { helmetShape, sidearmShape, weaponShape } from './arms.ts'
import { MOST_SHOWN, YARD } from './plan.ts'
import { SQUAD_KINDS, type GearTier, type SquadKind } from './rules.ts'
import { plateShader, type Surfaces } from './surfaces.ts'

export type Quality = 'low' | 'high'
export type ClipId = CarryClip
const CLIP_IDS: readonly ClipId[] = ['stand', 'salute', 'run']

const SOURCE: Readonly<Record<ClipId, { name: string; fps: number; loop: boolean }>> = {
  // (upright and at ease: the factions' own stances are for a fight)
  stand: { name: 'Idle_Loop', fps: 15, loop: true },
  salute: { name: 'Idle_Loop', fps: 24, loop: false },
  run: { name: 'Jog_Forward', fps: 30, loop: true },
}

export const SQUAD = {
  /** Triangles of one soldier close by and far off, and how far off that is (metres from the yard's middle). */
  near: { low: 3600, high: 9500 } as Readonly<Record<Quality, number>>,
  far: { low: 1500, high: 3200 } as Readonly<Record<Quality, number>>,
  farFrom: { low: 16, high: 26 } as Readonly<Record<Quality, number>>,
  /** Seconds the salute lasts. */
  salute: 2.2,
} as const

/** The two bones after the body's own. */
const EXTRA = 2

interface Part {
  geometry: THREE.BufferGeometry
  far: THREE.BufferGeometry
  source: THREE.MeshStandardMaterial
  under: boolean
}

interface BakedClip {
  frames: number
  seconds: number
  loop: boolean
  /** Played this much faster than made, so that running feet keep up with the ground. */
  rate: number
  /** frames x bones x 12: the top three rows of each bone's matrix. */
  bones: Float32Array
}

export interface Bake {
  /** With the pole arm and the shield. */
  bones: number
  parts: Part[]
  /** With the left arm free, and with it behind a shield. */
  clips: Readonly<Record<'free' | 'shield', Readonly<Record<ClipId, BakedClip>>>>
  /** Where a helmet's brow sits, in the space the bones start from. */
  head: { bone: number; at: THREE.Matrix4 }
  triangles: { near: number; far: number }
  /** The least any elbow bends in any frame (degrees). */
  leastElbow: number
}

const bakes = new Map<string, { work: Promise<Bake | null>; users: number }>()

/** The faction's soldier, baked the first time it is asked for. Null when its files could not be had: ask again later. */
export async function takeBake(faction: FactionId, quality: Quality): Promise<{ bake: Bake; release: () => void } | null> {
  const key = `${faction} ${quality}`
  let b = bakes.get(key)
  if (!b) {
    b = { work: makeBake(faction, quality).catch((e) => (console.warn('garrison: no soldiers', e), null)), users: 0 }
    bakes.set(key, b)
  }
  const mine = b
  mine.users++
  const drop = (bake: Bake | null): void => {
    if (--mine.users > 0) return
    if (bakes.get(key) === mine) bakes.delete(key)
    for (const p of bake?.parts ?? []) {
      p.geometry.dispose()
      p.far.dispose()
    }
  }
  const bake = await mine.work
  if (!bake) {
    drop(null)
    return null
  }
  let held = true
  return { bake, release: () => void (held && ((held = false), drop(bake))) }
}

const pause = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

async function makeBake(faction: FactionId, quality: Quality): Promise<Bake | null> {
  const element = toElement(faction)
  await loadForge(false)
  const list = forgeStatus().characters
  const id = pickOutfit(list, element, 'battlegear', 'trial') ?? pickCharacter(list, element, 'trial')
  if (id === null || !(await forgeReady(id))) return null
  const cap = forgeBody(id, element)
  const shelf = await gameShelf()
  if (!cap || !shelf) return null
  try {
    const drive = wearMotion(cap, shelf, { id, sources: forgeSources(id), manifest: forgeManifest(id) })
    if (!drive) return null
    return await bakeBody(cap, drive.body, quality)
  } finally {
    const skeletons = new Set<THREE.Skeleton>()
    cap.root.traverse((o) => {
      const m = o as THREE.SkinnedMesh
      if (m.isSkinnedMesh) skeletons.add(m.skeleton)
    })
    for (const s of skeletons) s.dispose()
  }
}

type Body = NonNullable<ReturnType<typeof wearMotion>>['body']

async function bakeBody(cap: Captain, body: Body, quality: Quality): Promise<Bake | null> {
  const { root } = cap
  const meshes: THREE.SkinnedMesh[] = []
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (m.isSkinnedMesh && m.geometry.index && m.name !== 'crowd' && m.name !== 'lid_shells') meshes.push(m)
  })
  // (a fighter's parts share one skeleton; anything on another cannot come along)
  const bySize = [...meshes].sort((a, b) => b.geometry.getAttribute('position').count - a.geometry.getAttribute('position').count)
  const skeleton = bySize[0]?.skeleton
  if (!skeleton) return null
  const worn = meshes.filter((m) => m.skeleton === skeleton)
  skeleton.pose()
  root.updateMatrixWorld(true)

  const total = worn.reduce((n, m) => n + m.geometry.index!.count / 3, 0)
  const parts: Part[] = []
  for (const m of worn) {
    const p = await thin(m, SQUAD.near[quality] / total, SQUAD.far[quality] / total)
    if (p) parts.push(p)
  }
  const head = headFrame(parts, skeleton)
  if (!head) return null

  const own = skeleton.bones.length
  const n = own + EXTRA
  const pose = makePose()
  const step = new Float32Array(4)
  const turn = new THREE.Matrix4()
  const m = new THREE.Matrix4()
  const carrier = new Carrier(skeleton, cap.animator.hands)
  let leastElbow = 180
  const bakeSet = async (shield: boolean): Promise<Record<ClipId, BakedClip>> => {
    const clips = {} as Record<ClipId, BakedClip>
    carrier.begin(shield)
    for (const id of CLIP_IDS) {
      const { name, fps, loop } = SOURCE[id]
      const clip = body.lib.named(name)
      if (!clip) throw new Error(`no clip ${name}`)
      const whole = clip.clip.duration
      const seconds = id === 'salute' ? SQUAD.salute : whole
      const frames = Math.max(2, Math.round(seconds * fps) + 1)
      const bones = new Float32Array(frames * n * 12)
      const put = (f: number, b: number, from: THREE.Matrix4): void => {
        const e = from.elements
        const at = (f * n + b) * 12
        for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) bones[at + r * 4 + c] = e[c * 4 + r]
      }
      for (let f = 0; f < frames; f++) {
        const u = f / (frames - 1)
        const t = (u * seconds) % whole
        samplePose(pose, clip.clip, loop ? Math.min(u * seconds, whole - 1e-4) : t)
        body.write(pose)
        for (const h of cap.animator.hands) h.apply(h.side === 'r' ? h.grip : shield ? h.fist : id === 'run' ? SHAPES.loose : id === 'salute' && u > 0.12 && u < 0.9 ? h.fist : SHAPES.relaxed)
        sampleRoot(step, clip.clip, 0)
        turn.makeRotationY(step[3]).setPosition(0, step[1], 0)
        root.updateMatrixWorld(true)
        leastElbow = Math.min(leastElbow, carrier.pose(id, u))
        for (let b = 0; b < own; b++) put(f, b, m.multiplyMatrices(skeleton.bones[b].matrixWorld, skeleton.boneInverses[b]).premultiply(turn))
        put(f, own, m.copy(carrier.pole).premultiply(turn))
        put(f, own + 1, m.copy(carrier.shield).premultiply(turn))
      }
      const rate = id === 'run' && clip.feet.speed > 0.3 ? Math.min(1.6, Math.max(0.6, YARD.pace / clip.feet.speed)) : 1
      clips[id] = { frames, seconds, loop, rate, bones }
      await pause()
    }
    return clips
  }
  const clips = { free: await bakeSet(false), shield: await bakeSet(true) }
  const count = (which: 'geometry' | 'far'): number => parts.reduce((s, p) => s + p[which].index!.count / 3, 0)
  return { bones: n, parts, clips, head, triangles: { near: count('geometry'), far: count('far') }, leastElbow }
}

/** The head as it is: where its brow is and how deep it is, from the skin that moves with it. */
function headFrame(parts: readonly Part[], skeleton: THREE.Skeleton): Bake['head'] | null {
  const bone = skeleton.bones.findIndex((b) => /^head$/i.test(b.name))
  const skin = parts.find((p) => p.source.name === 'skin')
  if (bone < 0 || !skin) return null
  const pos = skin.geometry.getAttribute('position')
  const ids = skin.geometry.getAttribute('aBone')
  const w = skin.geometry.getAttribute('aWeight')
  const box = new THREE.Box3()
  const v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) for (let k = 0; k < 4; k++) if (ids.getComponent(i, k) === bone && w.getComponent(i, k) > 0.6) box.expandByPoint(v.fromBufferAttribute(pos, i))
  if (box.isEmpty()) return null
  // (the crown is the surest measure: ears and nose vary)
  const crown = new THREE.Box3()
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) > box.max.y - 0.07) crown.expandByPoint(v.fromBufferAttribute(pos, i))
  const deep = crown.max.z - crown.min.z
  const size = Math.min(1.25, Math.max(0.85, (Math.max(deep, 0.185) + 0.035) / 0.262))
  const at = new THREE.Matrix4().makeScale(size, size, size).setPosition((crown.max.x + crown.min.x) / 2, box.max.y - 0.088 * size, (crown.max.z + crown.min.z) / 2)
  return { bone, at }
}

type Cluster = Required<Pick<ClusterInput, 'positions' | 'index' | 'normals' | 'uvs' | 'uvGrid' | 'groups'>>

/**
 * Close the seams thinning leaves open. Where a texture or a crease splits the skin, two corners lie on one spot, and
 * `clusterSimplify` (game/lod.ts) sends each to its own cluster's middle: a hole. Corners that lay together are put
 * together again. The clusters are worked out here as they are there.
 */
function seams(m: Cluster, cell: number, kept: ReadonlyMap<number, number>): { sameAs: (old: number) => number; move: (old: number, out: Float32Array, i: number) => void } {
  const lead = new Map<number, number>()
  const find = (a: number): number => {
    let x = a
    while (lead.has(x) && lead.get(x) !== x) x = lead.get(x)!
    return x
  }
  if (cell > 0) {
    const { positions: p, normals: n, uvs, groups } = m
    const tiled = Array.prototype.some.call(uvs, (v: number) => v < -0.01 || v > 1.01)
    const count = p.length / 3
    const cube = (i: number): string => `${Math.floor(p[i * 3] / cell)},${Math.floor(p[i * 3 + 1] / cell)},${Math.floor(p[i * 3 + 2] / cell)}`
    const side = (i: number): number => {
      const [x, y, z] = [n[i * 3], n[i * 3 + 1], n[i * 3 + 2]]
      const [a, b, c] = [Math.abs(x), Math.abs(y), Math.abs(z)]
      return a >= b && a >= c ? (x >= 0 ? 0 : 1) : b >= c ? (y >= 0 ? 2 : 3) : z >= 0 ? 4 : 5
    }
    const keyOf = (i: number): string => `${cube(i)}|${side(i)}${tiled ? '' : `|${Math.floor(uvs[i * 2] * m.uvGrid)},${Math.floor(uvs[i * 2 + 1] * m.uvGrid)}`}|${groups[i]}`
    const middle = new Map<string, number>()
    for (const i of kept.keys()) middle.set(keyOf(i), i)
    const spots = new Map<string, number>()
    for (let i = 0; i < count; i++) {
      const r = middle.get(keyOf(i))
      if (r === undefined) continue
      const spot = `${Math.round(p[i * 3] * 2e4)},${Math.round(p[i * 3 + 1] * 2e4)},${Math.round(p[i * 3 + 2] * 2e4)}`
      const other = spots.get(spot)
      if (other === undefined) spots.set(spot, r)
      else {
        const [a, b] = [find(other), find(r)]
        if (a !== b) lead.set(b, a)
      }
    }
  }
  return {
    sameAs: find,
    move(old, out, i) {
      const a = find(old)
      for (let k = 0; k < 3; k++) out[i * 3 + k] = m.positions[a * 3 + k]
    },
  }
}

/** One of the fighter's parts with fewer triangles, on plain attributes; near and far share their corners. */
async function thin(m: THREE.SkinnedMesh, near: number, far: number): Promise<Part | null> {
  const g = m.geometry
  const pos = g.getAttribute('position')
  const nrm = g.getAttribute('normal')
  const uv = g.getAttribute('uv')
  const si = g.getAttribute('skinIndex')
  const sw = g.getAttribute('skinWeight')
  const under = g.getAttribute('aUnder')
  const source = m.material as THREE.MeshStandardMaterial
  const tris = g.index!.count / 3
  const v = new THREE.Vector3()
  const place = new Float32Array(pos.count * 3)
  const face = new Float32Array(pos.count * 3)
  const tex = new Float32Array(pos.count * 2)
  const groups = new Uint16Array(pos.count)
  const nm = new THREE.Matrix3().getNormalMatrix(m.bindMatrix)
  const names = m.skeleton.bones.map((b) => b.name)
  const owner = names.map((name, i) => {
    const finger = /^(index|middle|ring|pinky)_\d+(_leaf)?_(l|r)$/.exec(name)
    const at = finger ? names.indexOf(`${finger[1]}_01_${finger[3]}`) : -1
    return at < 0 ? i : at
  })
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix).toArray(place, i * 3)
    v.fromBufferAttribute(nrm, i).applyMatrix3(nm).normalize().toArray(face, i * 3)
    tex[i * 2] = uv.getX(i)
    tex[i * 2 + 1] = uv.getY(i)
    let best = 0
    for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, best)) best = k
    groups[i] = owner[si.getComponent(i, best)] ?? 0
  }
  // small things (eyes, lashes, buckles) lose less: they are already at their least
  const small = tris < 900 ? 1.6 : source.name === 'skin' ? 1.25 : 1
  const first = await runLodJob({ input: { positions: place, index: g.index!.array, normals: face, uvs: tex, uvGrid: 6, groups }, target: Math.max(40, Math.round(tris * near * small)), maxCell: 0.05 })
  if (!first.index.length) return null
  const to = new Map<number, number>()
  const keep: number[] = []
  const index = Uint32Array.from(first.index, (old) => {
    let at = to.get(old)
    if (at === undefined) {
      to.set(old, (at = keep.length))
      keep.push(old)
    }
    return at
  })
  const pick = (a: Float32Array, size: number): Float32Array<ArrayBuffer> => {
    const out = new Float32Array(keep.length * size)
    keep.forEach((old, i) => {
      for (let k = 0; k < size; k++) out[i * size + k] = a[old * size + k]
    })
    return out
  }
  const positions = pick(place, 3)
  const { sameAs, move } = seams({ positions: place, index: g.index!.array, normals: face, uvs: tex, uvGrid: 6, groups }, first.cell, to)
  keep.forEach((old, i) => move(old, positions, i))
  const normals = pick(face, 3)
  const uvs = pick(tex, 2)
  const second = await runLodJob({ input: { positions, index, normals, uvs, uvGrid: 3, groups: Uint16Array.from(keep, (old) => groups[old]) }, target: Math.max(24, Math.round(tris * far * small)), maxCell: 0.09 })
  const bone = new Uint16Array(keep.length * 4)
  const weight = new Float32Array(keep.length * 4)
  const back = new Float32Array(keep.length)
  keep.forEach((it, i) => {
    // (both sides of a seam hang on the same bones, or it would open as the body moves)
    const old = sameAs(it)
    for (let k = 0; k < 4; k++) {
      bone[i * 4 + k] = si.getComponent(old, k)
      weight[i * 4 + k] = sw.getComponent(old, k)
    }
    back[i] = under ? under.getX(it) : 0
  })
  const make = (tri: Uint32Array): THREE.BufferGeometry => {
    const out = new THREE.BufferGeometry()
    out.setIndex(new THREE.BufferAttribute(tri, 1))
    return out
  }
  const geometry = make(index)
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geometry.setAttribute('aBone', new THREE.BufferAttribute(bone, 4))
  geometry.setAttribute('aWeight', new THREE.BufferAttribute(weight, 4))
  geometry.setAttribute('aUnder', new THREE.BufferAttribute(back, 1))
  const farShape = make(second.index.length ? second.index : index)
  for (const [name, a] of Object.entries(geometry.attributes)) farShape.setAttribute(name, a)
  return { geometry, far: farShape, source, under: !!under && source.userData.under === true }
}

// --------------------------------------------------------------------------------------------- the squads on the card

const HEAD = /* glsl */ `
uniform highp sampler2D uSquad;
attribute vec4 aBone;
attribute vec4 aWeight;
attribute float aUnder;
attribute float aRow;
mat4 rowBone(float b) {
  int x = int(b + 0.5) * 3;
  vec4 r0 = texelFetch(uSquad, ivec2(x, int(aRow + 0.5)), 0);
  vec4 r1 = texelFetch(uSquad, ivec2(x + 1, int(aRow + 0.5)), 0);
  vec4 r2 = texelFetch(uSquad, ivec2(x + 2, int(aRow + 0.5)), 0);
  return mat4(r0.x, r1.x, r2.x, 0.0, r0.y, r1.y, r2.y, 0.0, r0.z, r1.z, r2.z, 0.0, r0.w, r1.w, r2.w, 1.0);
}
`
const SKIN = /* glsl */ `
  mat4 rowSkin = rowBone(aBone.x) * aWeight.x;
  if (aWeight.y > 0.0) rowSkin += rowBone(aBone.y) * aWeight.y;
  if (aWeight.z > 0.0) rowSkin += rowBone(aBone.z) * aWeight.z;
  if (aWeight.w > 0.0) rowSkin += rowBone(aBone.w) * aWeight.w;
`

/** Put a material on the squad's bones. `under`: what lies beneath a robe is drawn a hand further back, so cloth wins. */
function onBones(mat: THREE.Material, squad: { value: THREE.Texture }, under: boolean, more?: FactionId): void {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSquad = squad
    sh.vertexShader = HEAD + sh.vertexShader
      .replace('void main() {', `void main() {\n${SKIN}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(mat3(rowSkin) * normal);')
      .replace('#include <begin_vertex>', 'vec3 transformed = (rowSkin * vec4(position, 1.0)).xyz;')
    if (under) sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  if (aUnder > 0.0) {
    vec4 rowBack = projectionMatrix * vec4(mvPosition.xyz * (1.0 + aUnder * 0.1 / max(0.2, length(mvPosition.xyz))), 1.0);
    gl_Position.z = rowBack.z / rowBack.w * gl_Position.w;
  }`)
    if (more) plateShader(sh, more)
  }
  mat.customProgramCacheKey = () => (more ? 'garrison-row-arms' : under ? 'garrison-row-under' : 'garrison-row')
}

/** What sort of thing a material is, for the soldiers' own colours. */
type Sort = 'skin' | 'hair' | 'cloth' | 'gear'
const sortOf = (name: string): Sort => (name === 'skin' ? 'skin' : /^hair/.test(name) ? 'hair' : /^(coat|under|wrap)/.test(name) ? 'cloth' : 'gear')

const SKIN_TONES = [[1, 1, 1], [0.93, 0.87, 0.81], [0.8, 0.7, 0.62], [0.62, 0.5, 0.42], [1.03, 0.98, 0.95]] as const
const HAIR_TONES = [[1, 1, 1], [0.55, 0.5, 0.48], [1.3, 1.02, 0.8], [0.8, 0.72, 0.68]] as const
/** Better armour is brighter; the first tier is rubbed with soot and fat. */
const GEAR_TONE: readonly (readonly [number, number, number])[] = [[0.62, 0.56, 0.5], [0.76, 0.7, 0.63], [0.95, 0.94, 0.92], [1.12, 1.12, 1.14], [1.3, 1.24, 1.1]]

/** How a soldier stands now. */
export interface SoldierPose {
  x: number
  y: number
  z: number
  yaw: number
  clip: ClipId
  time: number
  /** The clip it comes out of, and how far into the new one it is (1: all the way). */
  was: ClipId
  wasTime: number
  blend: number
}

export const helmed = (kind: SquadKind, armor: GearTier): boolean => kind !== 'skirmisher' || armor >= 3

interface Held { mesh: THREE.InstancedMesh; kind: number; what: 'weapon' | 'sidearm' | 'helmet'; key: string }

export class Soldiers {
  readonly group = new THREE.Group()
  private readonly bake: Bake
  private readonly palette: Float32Array<ArrayBuffer>
  private readonly texture: THREE.DataTexture
  private readonly bodies: { mesh: THREE.InstancedMesh; part: Part; sort: Sort }[] = []
  private readonly held: Held[] = []
  private readonly own: { dispose: () => void }[] = []
  private readonly tall: Float32Array
  private readonly matrices: Float32Array
  private readonly shown: Uint8Array
  private readonly tones: Record<Sort, Float32Array>
  private readonly farFrom: number
  private readonly faction: FactionId
  private far = false
  private dirty = true
  private readonly tiers: { weapon: GearTier; armor: GearTier }[] = SQUAD_KINDS.map(() => ({ weapon: 1, armor: 1 }))
  private triangles = 0

  constructor(bake: Bake, faction: FactionId, surfaces: Surfaces, seed: number, quality: Quality) {
    const most = SQUAD_KINDS.length * MOST_SHOWN
    this.bake = bake
    this.faction = faction
    this.farFrom = SQUAD.farFrom[quality]
    this.group.name = 'garrison-soldiers'
    this.palette = new Float32Array(bake.bones * 3 * 4 * most)
    this.texture = new THREE.DataTexture(this.palette, bake.bones * 3, most, THREE.RGBAFormat, THREE.FloatType)
    const table = { value: this.texture }
    this.matrices = new Float32Array(most * 16)
    this.shown = new Uint8Array(most)
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
    onBones(depth, table, false)
    this.own.push(depth, this.texture)

    // no two alike: height, skin, hair, how faded the cloth is
    const rng = makeRng(seed * 17 + 3)
    this.tall = Float32Array.from({ length: most }, () => 0.955 + rng() * 0.08)
    this.tones = { skin: new Float32Array(most * 3), hair: new Float32Array(most * 3), cloth: new Float32Array(most * 3), gear: new Float32Array(most * 3) }
    for (let i = 0; i < most; i++) {
      this.tones.skin.set(SKIN_TONES[Math.floor(rng() * SKIN_TONES.length)], i * 3)
      this.tones.hair.set(HAIR_TONES[Math.floor(rng() * HAIR_TONES.length)], i * 3)
      const worn = 0.78 + rng() * 0.34
      this.tones.cloth.set([worn, worn * (0.96 + rng() * 0.06), worn * (0.92 + rng() * 0.1)], i * 3)
      const g = 0.86 + rng() * 0.22
      this.tones.gear.set([g, g, g], i * 3)
    }

    const instanced = (geometry: THREE.BufferGeometry, material: THREE.Material, count: number, name: string): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(geometry, material, count)
      mesh.name = `garrison-${name}`
      mesh.count = 0
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.receiveShadow = true
      mesh.castShadow = true
      mesh.customDepthMaterial = depth
      // (the whole yard: soldiers never leave it)
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.5, 0), 20)
      this.group.add(mesh)
      return mesh
    }
    for (const part of bake.parts) {
      const from = part.source
      const mat = new THREE.MeshStandardMaterial({
        name: `garrison-${from.name}`,
        color: from.color,
        map: from.map,
        normalMap: from.normalMap,
        normalScale: from.normalScale,
        roughness: from.roughness,
        roughnessMap: from.roughnessMap,
        metalness: from.metalness,
        metalnessMap: from.metalnessMap,
        alphaTest: from.alphaTest,
        side: from.side,
      })
      onBones(mat, table, part.under)
      this.own.push(mat)
      // (each mesh its own copy of the shape: which rows it draws hangs on it)
      const mesh = instanced(rowed(part.geometry, most), mat, most, from.name)
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3)
      mesh.castShadow = !/^(hair|eyes)/.test(from.name)
      this.bodies.push({ mesh, part, sort: sortOf(from.name) })
    }
    const arms = surfaces.arms.clone()
    onBones(arms, table, false, faction)
    this.own.push(arms)
    SQUAD_KINDS.forEach((kind, k) => {
      for (const what of ['weapon', 'sidearm', 'helmet'] as const) {
        if (what === 'sidearm' && kind !== 'shield') continue
        this.held.push({ mesh: instanced(rowed(new THREE.BufferGeometry(), MOST_SHOWN), arms, MOST_SHOWN, `${kind}-${what}`), kind: k, what, key: '' })
      }
    })
    SQUAD_KINDS.forEach((_, k) => this.equip(k, 1, 1))
  }

  /** What a kind's soldiers carry and wear from now on. */
  equip(kind: number, weapon: GearTier, armor: GearTier): void {
    const { bake, faction } = this
    this.tiers[kind] = { weapon, armor }
    this.dirty = true
    const id = SQUAD_KINDS[kind]
    for (const h of this.held) {
      if (h.kind !== kind) continue
      const key = `${h.what === 'helmet' ? armor : weapon}`
      if (h.key === key) continue
      h.key = key
      const pole = { bone: bake.bones - EXTRA, at: new THREE.Matrix4() }
      const [shape, hold] = h.what === 'helmet' ? [helmetShape(faction, id, armor), bake.head]
        : h.what === 'sidearm' ? [sidearmShape(faction, weapon), pole]
          : [weaponShape(faction, id, weapon), id === 'shield' ? { bone: bake.bones - 1, at: new THREE.Matrix4() } : pole]
      const old = h.mesh.geometry
      h.mesh.geometry = rowed(tied(shape, hold), MOST_SHOWN)
      old.dispose()
    }
  }

  /** Metres from the yard's middle to whoever looks: far off, the soldiers are drawn with fewer triangles. */
  setDistance(d: number): void {
    const far = d > this.farFrom * (this.far ? 0.92 : 1)
    if (far === this.far) return
    this.far = far
    for (const { mesh, part } of this.bodies) mesh.geometry.setIndex(far ? part.far.index : part.geometry.index)
  }

  /** Put soldier `i` of kind `kind` where and how this pose says; null: not there. */
  pose(kind: number, i: number, p: SoldierPose | null): void {
    const row = kind * MOST_SHOWN + i
    if (this.shown[row] !== (p ? 1 : 0)) {
      this.shown[row] = p ? 1 : 0
      this.dirty = true
    }
    if (!p) return
    const { bake, palette } = this
    const clips = bake.clips[SQUAD_KINDS[kind] === 'shield' ? 'shield' : 'free']
    const n = bake.bones * 12
    lay(palette, row * n, n, clips[p.clip], p.time, 1)
    if (p.blend < 1) lay(palette, row * n, n, clips[p.was], p.wasTime, 1 - p.blend)
    const tall = this.tall[row]
    const s = Math.sin(p.yaw) * tall
    const c = Math.cos(p.yaw) * tall
    this.matrices.set([c, 0, -s, 0, 0, tall, 0, 0, s, 0, c, 0, p.x, p.y + 0.02, p.z, 1], row * 16)
  }

  /** After the last `pose` of a frame. */
  commit(): void {
    this.triangles = 0
    const rows: number[] = []
    for (let r = 0; r < this.shown.length; r++) if (this.shown[r]) rows.push(r)
    for (const { mesh, part, sort } of this.bodies) {
      const here = sort === 'hair' ? rows.filter((r) => !this.helmed(r)) : rows
      this.fill(mesh, here)
      this.triangles += here.length * ((this.far ? part.far : part.geometry).index!.count / 3)
      if (!this.dirty) continue
      const color = mesh.instanceColor!
      here.forEach((r, i) => {
        const g = sort === 'gear' ? GEAR_TONE[this.tiers[Math.floor(r / MOST_SHOWN)].armor - 1] : [1, 1, 1]
        const t = this.tones[sort]
        color.setXYZ(i, t[r * 3] * g[0], t[r * 3 + 1] * g[1], t[r * 3 + 2] * g[2])
      })
      color.needsUpdate = true
    }
    for (const h of this.held) {
      const here = rows.filter((r) => Math.floor(r / MOST_SHOWN) === h.kind && (h.what !== 'helmet' || this.helmed(r)))
      this.fill(h.mesh, here)
      this.triangles += (here.length * h.mesh.geometry.getAttribute('position').count) / 3
    }
    this.texture.needsUpdate = true
    this.dirty = false
  }

  private helmed(row: number): boolean {
    const k = Math.floor(row / MOST_SHOWN)
    return helmed(SQUAD_KINDS[k], this.tiers[k].armor)
  }

  private fill(mesh: THREE.InstancedMesh, rows: readonly number[]): void {
    mesh.count = rows.length
    mesh.visible = rows.length > 0
    if (!rows.length) return
    const to = mesh.instanceMatrix.array as Float32Array
    const row = mesh.geometry.getAttribute('aRow') as THREE.InstancedBufferAttribute
    rows.forEach((r, i) => {
      to.set(this.matrices.subarray(r * 16, r * 16 + 16), i * 16)
      row.array[i] = r
    })
    mesh.instanceMatrix.needsUpdate = true
    row.needsUpdate = true
  }

  info(): { soldiers: number; draws: number; triangles: number; far: boolean; leastElbow: number } {
    return {
      soldiers: this.shown.reduce((n, s) => n + s, 0),
      draws: this.group.children.filter((c) => c.visible).length,
      triangles: this.triangles,
      far: this.far,
      leastElbow: this.bake.leastElbow,
    }
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const { mesh } of [...this.bodies, ...this.held]) {
      // (a body's shape shares its corners with the bake's: only its own rows go here)
      mesh.geometry.dispose()
      mesh.dispose()
    }
    for (const x of this.own) x.dispose()
  }
}

/** The same corners with a list of rows of its own. */
function rowed(g: THREE.BufferGeometry, most: number): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry()
  if (g.index) out.setIndex(g.index)
  for (const [name, a] of Object.entries(g.attributes)) out.setAttribute(name, a)
  out.setAttribute('aRow', new THREE.InstancedBufferAttribute(new Float32Array(most), 1).setUsage(THREE.DynamicDrawUsage))
  return out
}

/** Mix a clip's bones at `t` over what is there, by `w` (1 replaces). */
function lay(out: Float32Array, at: number, n: number, c: BakedClip, t: number, w: number): void {
  let u = (t * c.rate) / c.seconds
  u = c.loop ? u - Math.floor(u) : Math.min(1, Math.max(0, u))
  const x = u * (c.frames - 1)
  const f = Math.min(c.frames - 2, Math.floor(x))
  const k = x - f
  const a = f * n
  const b = a + n
  const src = c.bones
  if (w >= 1) for (let i = 0; i < n; i++) out[at + i] = src[a + i] + (src[b + i] - src[a + i]) * k
  else for (let i = 0; i < n; i++) out[at + i] += (src[a + i] + (src[b + i] - src[a + i]) * k - out[at + i]) * w
}

/** A shape hung on one bone. */
function tied(g: THREE.BufferGeometry, hold: { bone: number; at: THREE.Matrix4 }): THREE.BufferGeometry {
  g.applyMatrix4(hold.at)
  const n = g.getAttribute('position').count
  const bone = new Uint16Array(n * 4)
  const weight = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) {
    bone[i * 4] = hold.bone
    weight[i * 4] = 1
  }
  g.setAttribute('aBone', new THREE.BufferAttribute(bone, 4))
  g.setAttribute('aWeight', new THREE.BufferAttribute(weight, 4))
  g.setAttribute('aUnder', new THREE.BufferAttribute(new Float32Array(n), 1))
  return g
}
