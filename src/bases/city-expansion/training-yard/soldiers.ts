// The yard's soldiers: the game's own scanned fighter of the faction, in battle gear, drawn as one instanced squad.
//
// Once per faction the fighter is thinned out (lod.ts) and every clip the drills use is posed on its real skeleton, with
// the game's living arms (arm-bend.ts: an elbow is never straight) and its own finger shapes; each frame's bone matrices
// are kept. A yard then works out its soldiers' bones each frame by blending those (cheap: a few thousand numbers a
// soldier), hands them to the card in one small texture, and the whole squad is one draw a material. Blades and shields
// are tied to the same bones, so they sit in the hand whatever the arm does.
import * as THREE from 'three'
import { makeRng, toElement, type FactionId } from '../../core/index.ts'
import { runLodJob, type Captain } from '../../../game/captain.ts'
import { SHAPES } from '../../../game/hand-pose.ts'
import { gameShelf, wearMotion } from '../../../game/motion-body.ts'
import { pickCharacter, pickOutfit } from '../../../game/motion-cast.ts'
import { samplePose, sampleRoot } from '../../../game/motion-clip.ts'
import { forgeBody, forgeManifest, forgeReady, forgeSources, forgeStatus, loadForge } from '../../../game/motion-loader.ts'
import { makePose } from '../../../game/motion-pose.ts'
import { CLIPS, CLIP_IDS, clipSource, type ClipId } from './clips.ts'
import { PACE, type Kit as Arms, type SoldierPose, type Travel } from './choreography.ts'
import { practiceBlade, roundShield, SHIELD, mapMetres, placed } from './pieces.ts'
import { TILE, type Surfaces } from './surfaces.ts'

export type Quality = 'low' | 'high'

export const SQUAD = {
  /** Triangles of one soldier close by and far off, and how far off that is (metres from the yard's middle). */
  near: { low: 4200, high: 11000 } as Readonly<Record<Quality, number>>,
  far: { low: 1800, high: 3600 } as Readonly<Record<Quality, number>>,
  farFrom: { low: 17, high: 26 } as Readonly<Record<Quality, number>>,
  /** Frames a second kept of each clip. */
  fps: 30,
} as const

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
  /** Played this much faster than made, so that walking feet keep up with the ground. */
  rate: number
  /** frames x bones x 12: the top three rows of each bone's matrix. */
  bones: Float32Array
  /** frames x 2: forward, left. */
  travel: Float32Array
}

export interface Bake {
  bones: number
  parts: Part[]
  clips: Record<ClipId, BakedClip>
  travel: Travel
  /** The bone a blade or a shield hangs on, and its place at rest in the space the bones start from. */
  grip: { bone: number; at: THREE.Matrix4 }
  arm: { bone: number; at: THREE.Matrix4 }
  triangles: { near: number; far: number }
  bytes: number
}

const bakes = new Map<string, { work: Promise<Bake | null>; users: number }>()

/** The faction's soldier, baked the first time it is asked for. Null when its files could not be had: ask again later. */
export async function takeBake(faction: FactionId, quality: Quality): Promise<{ bake: Bake; release: () => void } | null> {
  const key = `${faction} ${quality}`
  let b = bakes.get(key)
  if (!b) {
    b = { work: makeBake(faction, quality).catch((e) => (console.warn('training yard: no soldiers', e), null)), users: 0 }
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
    return await bakeBody(cap, drive.body, faction, quality)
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

async function bakeBody(cap: Captain, body: Body, faction: FactionId, quality: Quality): Promise<Bake | null> {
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

  const restOf = (name: string, world: THREE.Matrix4): { bone: number; at: THREE.Matrix4 } => {
    const bone = skeleton.bones.findIndex((b) => b.name === name)
    // where it is on the bone, then to where the bone's own matrices start from
    const local = skeleton.bones[bone].matrixWorld.clone().invert().multiply(world)
    return { bone, at: skeleton.boneInverses[bone].clone().invert().multiply(local) }
  }
  const grip = restOf('hand_r', gripFrame(cap))
  const arm = restOf('lowerarm_l', shieldFrame(cap, skeleton))

  const clips = {} as Record<ClipId, BakedClip>
  const n = skeleton.bones.length
  const pose = makePose()
  const step = new Float32Array(4)
  const turn = new THREE.Matrix4()
  const m = new THREE.Matrix4()
  let bytes = 0
  const same = new Map<string, BakedClip>()
  for (const id of CLIP_IDS) {
    const spec = CLIPS[id]
    const source = clipSource(id, faction)
    const key = `${source} ${spec.hold}`
    const had = same.get(key)
    if (had) {
      clips[id] = had
      continue
    }
    const clip = body.lib.named(source)
    if (!clip) throw new Error(`no clip ${source}`)
    const seconds = clip.clip.duration
    const frames = Math.max(2, Math.round(seconds * SQUAD.fps) + 1)
    const bones = new Float32Array(frames * n * 12)
    const travel = new Float32Array(frames * 2)
    for (let f = 0; f < frames; f++) {
      const t = (f / (frames - 1)) * seconds
      // (a loop's last frame is its first again: ask for just before it wraps)
      samplePose(pose, clip.clip, spec.loop ? Math.min(t, seconds - 1e-4) : t)
      body.write(pose)
      for (const h of cap.animator.hands) h.apply(spec.hold === 'grip' ? (h.side === 'r' ? h.grip : SHAPES.loose) : spec.hold === 'fist' ? h.fist : SHAPES[spec.hold])
      sampleRoot(step, clip.clip, spec.loop ? 0 : t)
      travel[f * 2] = step[2]
      travel[f * 2 + 1] = step[0]
      turn.makeRotationY(step[3]).setPosition(0, spec.air ? 0 : step[1], 0)
      root.updateMatrixWorld(true)
      for (let b = 0; b < n; b++) {
        m.multiplyMatrices(skeleton.bones[b].matrixWorld, skeleton.boneInverses[b]).premultiply(turn)
        const e = m.elements
        const at = (f * n + b) * 12
        for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) bones[at + r * 4 + c] = e[c * 4 + r]
      }
    }
    const pace = id === 'jog' ? PACE.jog : id === 'walk' || id === 'walkBack' ? PACE.walk : 0
    const rate = pace && clip.feet.speed > 0.3 ? Math.min(1.6, Math.max(0.6, pace / clip.feet.speed)) : 1
    clips[id] = { frames, seconds, loop: spec.loop, rate, bones, travel }
    same.set(key, clips[id])
    bytes += bones.byteLength
    await pause()
  }

  const travel: Travel = (id, t) => {
    const c = clips[id]
    if (c.loop) return [0, 0]
    const x = Math.min(c.frames - 1, Math.max(0, (t / c.seconds) * (c.frames - 1)))
    const f = Math.min(c.frames - 2, Math.floor(x))
    const u = x - f
    return [c.travel[f * 2] * (1 - u) + c.travel[f * 2 + 2] * u, c.travel[f * 2 + 1] * (1 - u) + c.travel[f * 2 + 3] * u]
  }
  const count = (which: 'geometry' | 'far'): number => parts.reduce((s, p) => s + p[which].index!.count / 3, 0)
  return { bones: n, parts, clips, travel, grip, arm, triangles: { near: count('geometry'), far: count('far') }, bytes }
}

/** Where a blade's grip lies in the closed right hand: y along the blade, out on the thumb's side. */
function gripFrame(cap: Captain): THREE.Matrix4 {
  const h = cap.animator.hands.find((x) => x.side === 'r')
  if (!h) throw new Error('no right hand')
  const q = h.hand.getWorldQuaternion(new THREE.Quaternion())
  const out = h.across.clone().applyQuaternion(q)
  const along = h.along.clone().applyQuaternion(q)
  const palm = h.palm.clone().applyQuaternion(q)
  const at = h.hand.getWorldPosition(new THREE.Vector3()).addScaledVector(along, 0.082).addScaledVector(palm, 0.034)
  // tipped a little forward over the knuckles, as a sword is held
  const y = out.addScaledVector(along, 0.3).normalize()
  const z = along.addScaledVector(y, -along.dot(y)).normalize()
  return new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z).setPosition(at)
}

/** A shield strapped to the left forearm, facing out from the back of it. */
function shieldFrame(cap: Captain, skeleton: THREE.Skeleton): THREE.Matrix4 {
  const h = cap.animator.hands.find((x) => x.side === 'l')
  const elbow = skeleton.bones.find((b) => b.name === 'lowerarm_l')
  if (!h || !elbow) throw new Error('no left arm')
  const from = elbow.getWorldPosition(new THREE.Vector3())
  const to = h.hand.getWorldPosition(new THREE.Vector3())
  const y = to.clone().sub(from).normalize()
  const out = h.palm.clone().applyQuaternion(h.hand.getWorldQuaternion(new THREE.Quaternion())).negate()
  const z = out.addScaledVector(y, -out.dot(y)).normalize()
  return new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z).setPosition(from.lerp(to, 0.62).addScaledVector(z, 0.065))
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
  const normals = pick(face, 3)
  const uvs = pick(tex, 2)
  const second = await runLodJob({ input: { positions, index, normals, uvs, uvGrid: 3, groups: Uint16Array.from(keep, (old) => groups[old]) }, target: Math.max(24, Math.round(tris * far * small)), maxCell: 0.09 })
  const bone = new Uint16Array(keep.length * 4)
  const weight = new Float32Array(keep.length * 4)
  const back = new Float32Array(keep.length)
  keep.forEach((old, i) => {
    for (let k = 0; k < 4; k++) {
      bone[i * 4 + k] = si.getComponent(old, k)
      weight[i * 4 + k] = sw.getComponent(old, k)
    }
    back[i] = under ? under.getX(old) : 0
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

// ---------------------------------------------------------------------------------------------- the squad on the card

const HEAD = /* glsl */ `
uniform highp sampler2D uSquad;
attribute vec4 aBone;
attribute vec4 aWeight;
attribute float aUnder;
mat4 yardBone(float b) {
  int x = int(b + 0.5) * 3;
  vec4 r0 = texelFetch(uSquad, ivec2(x, gl_InstanceID), 0);
  vec4 r1 = texelFetch(uSquad, ivec2(x + 1, gl_InstanceID), 0);
  vec4 r2 = texelFetch(uSquad, ivec2(x + 2, gl_InstanceID), 0);
  return mat4(r0.x, r1.x, r2.x, 0.0, r0.y, r1.y, r2.y, 0.0, r0.z, r1.z, r2.z, 0.0, r0.w, r1.w, r2.w, 1.0);
}
`
const SKIN = /* glsl */ `
  mat4 yardSkin = yardBone(aBone.x) * aWeight.x;
  if (aWeight.y > 0.0) yardSkin += yardBone(aBone.y) * aWeight.y;
  if (aWeight.z > 0.0) yardSkin += yardBone(aBone.z) * aWeight.z;
  if (aWeight.w > 0.0) yardSkin += yardBone(aBone.w) * aWeight.w;
`

/** Put a material on the squad's bones. `under`: what lies beneath a robe is drawn a hand further back, so cloth wins. */
function onBones(mat: THREE.Material, squad: { value: THREE.Texture }, under: boolean): void {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSquad = squad
    sh.vertexShader = HEAD + sh.vertexShader
      .replace('void main() {', `void main() {\n${SKIN}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(mat3(yardSkin) * normal);')
      .replace('#include <begin_vertex>', 'vec3 transformed = (yardSkin * vec4(position, 1.0)).xyz;')
    if (under) sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  if (aUnder > 0.0) {
    vec4 yardBack = projectionMatrix * vec4(mvPosition.xyz * (1.0 + aUnder * 0.1 / max(0.2, length(mvPosition.xyz))), 1.0);
    gl_Position.z = yardBack.z / yardBack.w * gl_Position.w;
  }`)
  }
  mat.customProgramCacheKey = () => (under ? 'training-yard-squad-under' : 'training-yard-squad')
}

/** What sort of thing a material is, for the soldiers' own colours. */
const kindOf = (name: string): 'skin' | 'hair' | 'cloth' | 'gear' =>
  name === 'skin' ? 'skin' : name === 'hair' ? 'hair' : /^(coat|under|wrap)/.test(name) ? 'cloth' : 'gear'

const SKIN_TONES = [[1, 1, 1], [0.93, 0.87, 0.81], [0.8, 0.7, 0.62], [0.62, 0.5, 0.42], [1.03, 0.98, 0.95]] as const
const HAIR_TONES = [[1, 1, 1], [0.55, 0.5, 0.48], [1.3, 1.02, 0.8], [0.8, 0.72, 0.68]] as const

export class Squad {
  readonly group = new THREE.Group()
  readonly most: number
  private readonly bake: Bake
  private readonly palette: Float32Array<ArrayBuffer>
  private readonly texture: THREE.DataTexture
  private readonly meshes: { mesh: THREE.InstancedMesh; part: Part | null }[] = []
  private readonly matrix: THREE.InstancedBufferAttribute
  private readonly blade: THREE.InstancedMesh
  private readonly shield: THREE.InstancedMesh
  private readonly depth: THREE.MeshDepthMaterial
  private readonly own: (THREE.Material | THREE.BufferGeometry)[] = []
  private readonly tall: Float32Array
  /** Which body stands in each place of the draw; its colours go with it. */
  private readonly who: Int16Array
  private readonly looks: { attribute: THREE.InstancedBufferAttribute; colors: readonly number[] }[] = []
  private armed = 0
  private far = false
  private readonly farFrom: number
  count = 0

  constructor(bake: Bake, most: number, surfaces: Surfaces, seed: number, quality: Quality) {
    this.farFrom = SQUAD.farFrom[quality]
    this.bake = bake
    this.most = most
    this.group.name = 'training-yard-squad'
    this.palette = new Float32Array(bake.bones * 3 * 4 * most)
    this.texture = new THREE.DataTexture(this.palette, bake.bones * 3, most, THREE.RGBAFormat, THREE.FloatType)
    const squad = { value: this.texture }
    this.matrix = new THREE.InstancedBufferAttribute(new Float32Array(most * 16), 16).setUsage(THREE.DynamicDrawUsage)
    this.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
    onBones(this.depth, squad, false)
    this.own.push(this.depth)

    this.who = Int16Array.from({ length: most }, (_, i) => i)
    // no two alike: height, skin, hair, how faded the cloth is
    const rng = makeRng(seed * 17 + 3)
    this.tall = Float32Array.from({ length: most }, () => 0.955 + rng() * 0.08)
    const colors = { skin: [] as number[], hair: [] as number[], cloth: [] as number[], gear: [] as number[] }
    for (let i = 0; i < most; i++) {
      colors.skin.push(...SKIN_TONES[Math.floor(rng() * SKIN_TONES.length)])
      colors.hair.push(...HAIR_TONES[Math.floor(rng() * HAIR_TONES.length)])
      const worn = 0.78 + rng() * 0.34
      colors.cloth.push(worn, worn * (0.96 + rng() * 0.06), worn * (0.92 + rng() * 0.1))
      const g = 0.82 + rng() * 0.26
      colors.gear.push(g, g, g)
    }

    const instanced = (geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], name: string): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(geometry, material, most)
      mesh.name = `training-yard-${name}`
      mesh.instanceMatrix = this.matrix
      mesh.count = 0
      mesh.receiveShadow = true
      mesh.customDepthMaterial = this.depth
      // (the whole yard: soldiers never leave it)
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 13)
      this.group.add(mesh)
      return mesh
    }

    for (const part of bake.parts) {
      const from = part.source
      const mat = new THREE.MeshStandardMaterial({
        name: `soldier-${from.name}`,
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
      onBones(mat, squad, part.under)
      this.own.push(mat)
      const mesh = instanced(part.geometry, mat, from.name)
      mesh.instanceColor = new THREE.InstancedBufferAttribute(Float32Array.from(colors[kindOf(from.name)]), 3)
      this.looks.push({ attribute: mesh.instanceColor, colors: colors[kindOf(from.name)] })
      // (hair and eyes are cut-outs or hidden in the head's own shadow)
      mesh.castShadow = !/^(hair|eyes)/.test(from.name)
      this.meshes.push({ mesh, part })
    }

    const wood = surfaces.materials.timber.clone()
    const iron = surfaces.materials.iron.clone()
    for (const m of [wood, iron]) {
      onBones(m, squad, false)
      this.own.push(m)
    }
    const bladeShape = tied([practiceBlade()], [TILE.timber], bake.grip, [[1.15, 1.05, 0.92]])
    const s = roundShield()
    // the arm runs up the shield's back: strap side in
    for (const g of [s.wood, s.iron]) g.applyMatrix4(placed(0, 0, 0.012 - SHIELD.dome * 0.2))
    const shieldShape = tied([s.wood, s.iron], [TILE.timber, TILE.iron], bake.arm, [[1, 0.93, 0.85], [1, 1, 1]])
    this.own.push(bladeShape, shieldShape)
    this.blade = instanced(bladeShape, [wood], 'blade')
    this.shield = instanced(shieldShape, [wood, iron], 'shield')
    this.blade.castShadow = this.shield.castShadow = true
    this.blade.visible = this.shield.visible = false
  }

  /** Metres from the yard's middle to whoever looks: far off, the soldiers are drawn with fewer triangles. */
  setDistance(d: number): void {
    const far = d > this.farFrom * (this.far ? 0.92 : 1)
    if (far === this.far) return
    this.far = far
    for (const { mesh, part } of this.meshes) if (part) mesh.geometry = far ? part.far : part.geometry
  }

  /** What the first `count` soldiers hold; whoever stands after them has empty hands. */
  arm(kit: Arms, count: number): void {
    this.armed = count
    this.blade.visible = kit === 'sword'
    this.shield.visible = kit === 'shield'
  }

  /** Put place `i` of the draw where and how this pose says; `who` is the body that stands there. */
  pose(i: number, p: SoldierPose, who = i): void {
    if (this.who[i] !== who) {
      this.who[i] = who
      for (const { attribute, colors } of this.looks) {
        attribute.setXYZ(i, colors[who * 3], colors[who * 3 + 1], colors[who * 3 + 2])
        attribute.needsUpdate = true
      }
    }
    const tall = this.tall[who]
    const { bake, palette } = this
    const n = bake.bones * 12
    const at = i * n
    lay(palette, at, n, bake.clips[p.clip], p.time, 1)
    if (p.blend < 1) lay(palette, at, n, bake.clips[p.was], p.wasTime, 1 - p.blend)
    const s = Math.sin(p.yaw) * tall
    const c = Math.cos(p.yaw) * tall
    const e = this.matrix.array as Float32Array
    const o = i * 16
    e[o] = c
    e[o + 2] = -s
    e[o + 5] = tall
    e[o + 8] = s
    e[o + 10] = c
    e[o + 12] = p.x
    e[o + 13] = p.y + 0.012
    e[o + 14] = p.z
    e[o + 15] = 1
  }

  /** After the last `pose` of a frame. */
  commit(count: number): void {
    this.count = Math.min(count, this.most)
    for (const { mesh } of this.meshes) mesh.count = this.count
    this.blade.count = this.shield.count = Math.min(this.armed, this.count)
    this.matrix.needsUpdate = true
    this.texture.needsUpdate = true
  }

  /** Where the middle of soldier `i`'s right grip is now, in the yard (for checks and effects). */
  hand(i: number, out: THREE.Vector3): THREE.Vector3 {
    out.setFromMatrixPosition(this.bake.grip.at)
    const a = i * this.bake.bones * 12 + this.bake.grip.bone * 12
    const p = this.palette
    const { x, y, z } = out
    out.set(p[a] * x + p[a + 1] * y + p[a + 2] * z + p[a + 3], p[a + 4] * x + p[a + 5] * y + p[a + 6] * z + p[a + 7], p[a + 8] * x + p[a + 9] * y + p[a + 10] * z + p[a + 11])
    return out.applyMatrix4(new THREE.Matrix4().fromArray(this.matrix.array, i * 16))
  }

  /** Draw calls and triangles now (shadows apart). */
  info(): { soldiers: number; draws: number; triangles: number; far: boolean } {
    const each = this.far ? this.bake.triangles.far : this.bake.triangles.near
    return { soldiers: this.count, draws: this.meshes.length + (this.blade.visible ? 1 : 0) + (this.shield.visible ? 2 : 0), triangles: each * this.count, far: this.far }
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const x of this.own) x.dispose()
    for (const o of this.group.children) (o as THREE.InstancedMesh).dispose()
    this.texture.dispose()
  }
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

/** Shapes hung on one bone, a material group each. */
function tied(shapes: readonly THREE.BufferGeometry[], tiles: readonly number[], hold: Bake['grip'], tints: readonly (readonly number[])[]): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry()
  const data = { position: [] as number[], normal: [] as number[], uv: [] as number[], color: [] as number[] }
  let start = 0
  shapes.forEach((shape, g) => {
    mapMetres(shape, tiles[g])
    shape.applyMatrix4(hold.at)
    const n = shape.getAttribute('position').count
    data.position.push(...shape.getAttribute('position').array)
    data.normal.push(...shape.getAttribute('normal').array)
    data.uv.push(...shape.getAttribute('uv').array)
    for (let i = 0; i < n; i++) data.color.push(...tints[g])
    out.addGroup(start, n, g)
    start += n
    shape.dispose()
  })
  for (const [name, list] of Object.entries(data)) out.setAttribute(name, new THREE.Float32BufferAttribute(list, name === 'uv' ? 2 : 3))
  const bone = new Uint16Array(start * 4)
  const weight = new Float32Array(start * 4)
  for (let i = 0; i < start; i++) {
    bone[i * 4] = hold.bone
    weight[i * 4] = 1
  }
  out.setAttribute('aBone', new THREE.BufferAttribute(bone, 4))
  out.setAttribute('aWeight', new THREE.BufferAttribute(weight, 4))
  out.setAttribute('aUnder', new THREE.BufferAttribute(new Float32Array(start), 1))
  return out
}
