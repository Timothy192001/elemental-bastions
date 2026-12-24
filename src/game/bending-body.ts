// Trial 2: the bodies that bend. Three things:
// - what a fighter's body shows for the move under way (`bendPose`, fed to `CaptainState.bend`) and where its hands,
//   feet and head are for the effects (`bodyPart`);
// - the stand-in clip pack (`loadBendPack`): the animators' two move kits solved on the captains' own proportions
//   (tools/rigging/bend_pack.py), put beside the captains' other clips;
// - the real character, V68.glb (`loadV68`, `v68Body`): the file on the site, or one picked on this device
//   (`pickV68`, `dropV68`). Missing or broken, the captains simply go on wearing the moves (docs/v68-drop-in.md).
//   `buildBody` and `freshBody` make any other character of character-forge the same way (motion-loader.ts).

import * as THREE from 'three'
import { addClothBones } from './cloth-bones.ts'
import { sculptHero } from './hero-face.ts'
import { lightFace } from './hero-skin.ts'
import { addHairBone } from '../character/secondary-motion/hair-bone.ts'
import { keepParts, markParts } from './body-parts.ts'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import { planBook, type BendState, type PlanBook } from './bending.ts'
import { BODY_BONES, boneName, glbProblem, readGlb, rigProblem } from './bending-glb.ts'
import type { BendPart } from './bending-look.ts'
import { fitPictures } from './bending-pictures.ts'
import { readKit, type GearKit } from './forge-gear.ts'
import { BEND_IDLE, BEND_MOVES, BEND_ORDER, FPS, choosePlan, cleanClipName, clipAt, defaultPlan, frameTime, markFrame, type BendMark, type BendMoveId, type BendPlan, type ClipInfo } from './bending-moves.ts'
import { CaptainAnimator, CaptainLod, HandRig, captainClips, dressBody, levelBody, type BendShow, type Captain } from './captain.ts'
import type { ElementId } from './elements.ts'
import { KATA_HIT } from './move-anim.ts'
import { measureBody } from './motion-body.ts'
import { isRole } from './motion-roles.ts'
import { chooseFiles, dropKept, fetchGlb, keepFiles, openPicked, readDrop, type DropFile } from './motion-files.ts'
import type { RigRest } from './motion-rig.ts'
import { unpackMoves, type Moves } from './motion-unpack.ts'

export const PACK_URL = './models/rigged/bending_anims.glb'

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const ALL_MOVES = Object.keys(BEND_MOVES) as BendMoveId[]
const listed = (clips: readonly THREE.AnimationClip[]): ClipInfo[] => clips.map((c) => ({ name: c.name, seconds: c.duration }))

function parse(bytes: ArrayBuffer): Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }> {
  return new Promise((ok, no) => loader.parse(bytes, '', ok, no))
}

// ---- the stand-in clips ----

let pack: Promise<PlanBook> | null = null
/** what the pack brought (V68 borrows the moves it does not have itself) */
let packed: THREE.AnimationClip[] = []

/**
 * The stand-in clips, put into every captain's shared clip list once. Never rejects: without the pack the captains
 * play the game's own katas. Resolves to the plans a captain's body plays.
 */
export function loadBendPack(): Promise<PlanBook> {
  pack ??= (async () => {
    const clips = await captainClips()
    try {
      const bytes = await fetchGlb(PACK_URL)
      if (bytes) {
        const got = (await parse(bytes)).animations
        packed = got
        // (an empty list means the captains' own file is missing: they wear their old static bodies then)
        if (clips.length > 0) for (const c of got) if (!clips.some((k) => k.name === c.name)) clips.push(c)
      }
    } catch {
      // the kata fallback plays
    }
    if (packed.length === 0) pack = null // look again next time
    return planBook(listed(clips))
  })()
  return pack
}

// ---- what the body shows ----

interface Known {
  /** how many clips the body had when `has` was made */
  n: number
  has: Map<string, number>
  show: BendShow
  /** the leap under way (its number in `LEAPS`; -1: none), how much of it is made, and the frame and place last seen */
  leap: number
  far: number
  frame: number
  x: number
  z: number
}
const known = new WeakMap<CaptainAnimator, Known>()

function knownFor(cap: Captain): Known {
  let k = known.get(cap.animator)
  if (!k) known.set(cap.animator, (k = { n: -1, has: new Map(), show: { clip: '', t: 0, serial: 0, lift: 0 }, leap: -1, far: 0, frame: 0, x: 0, z: 0 }))
  if (k.n !== cap.clips.length) {
    // new, or the pack came after this captain was dressed
    k.n = cap.clips.length
    k.has = new Map(cap.clips.map((c) => [c.name, c.duration]))
    // stand in the guard every move starts from and comes back to
    cap.animator.stand(BEND_IDLE)
  }
  return k
}

/** Seconds into the kata that stands in for a move, so that its strike lands on the mark the table gives it. */
function kataTime(p: BendPlan, id: BendMoveId, frame: number, seconds: number): number {
  const { clip, on } = BEND_MOVES[id].kata
  const played = (frame - 1) / (FPS * p.rate)
  if (/_Loop$/.test(clip)) return played % Math.max(0.1, seconds)
  const hit = KATA_HIT[clip]
  const at = markFrame(p, on)
  if (hit === undefined || at <= 1) return seconds * Math.min(1, (frame - 1) / Math.max(1, p.cancel - 1)) // the roll: over the whole move
  return frame <= at ? (hit * (frame - 1)) / (at - 1) : hit + (frame - at) / (FPS * p.rate)
}

// Some moves carry the fighter much further than their clips step (`bending-fight.ts`: a dodge covers 3.7 m, a strike
// closes in). The feet would skate over the floor there, so the body leaves it: from one frame to another, this high at
// the top (m). `fast` is the speed (m/s) that makes the whole leap; hardly carried at all (the foe is right there, a
// wall is in the way), it stays on the ground.
interface Leap {
  from: BendMark | null
  to: BendMark
  /** this many frames on from `to`, or (below 1) this share of the way there */
  more?: number
  share?: number
  high: number
  fast: number
}
const LEAPS: Partial<Record<BendMoveId, readonly Leap[]>> = {
  dodge: [{ from: null, to: 'vulnerable', share: 0.74, high: 0.22, fast: 4 }],
  'rock-gauntlets': [{ from: 'gauntlets', to: 'uppercut', high: 0.1, fast: 1.8 }, { from: 'uppercut', to: 'hammer', high: 0.13, fast: 1.1 }],
  'tidal-rush': [{ from: 'lunge', to: 'surge', more: 9, high: 0.2, fast: 3 }],
}

const LEAP_AT = new THREE.Vector3()

/** How high the body is off the ground in a move that leaps (m). */
function leapHeight(k: Known, s: BendState, p: BendPlan, id: BendMoveId, cap: Captain): number {
  const list = LEAPS[id]
  if (!list) return 0
  const at = cap.root.getWorldPosition(LEAP_AT)
  const went = Math.hypot(at.x - k.x, at.z - k.z)
  const took = (s.frame - k.frame) / (FPS * p.rate)
  k.x = at.x
  k.z = at.z
  k.frame = s.frame
  let on = -1
  let high = 0
  list.forEach((l, i) => {
    const a = l.from ? markFrame(p, l.from) : 1
    const b = a + (markFrame(p, l.to) - a) * (l.share ?? 1) + (l.more ?? 0)
    if (s.frame < a || s.frame >= b) return
    on = i
    const u = (s.frame - a) / (b - a)
    high = l.high * 4 * u * (1 - u)
    // (a pace seen from one picture to the next: a new move, a jump to a new round's mark and a held frame are none)
    if (k.leap === i && took > 1e-4 && took < 0.25) k.far = Math.max(k.far, Math.min(1, went / took / l.fast))
  })
  if (on !== k.leap) k.far = 0
  k.leap = on
  return high * k.far
}

/**
 * What the body shows for the move under way (null: none): which clip, and how many seconds into it. The answer is one
 * object per body, filled anew each call. A body that lacks the move's clip gets the game's own kata.
 */
export function bendPose(s: BendState, cap: Captain): BendShow | null {
  const k = knownFor(cap)
  if (!s.id || !s.plan) return null
  const at = clipAt(s.plan, s.frame, s.mirrored)
  const show = k.show
  show.serial = s.serial
  show.lift = leapHeight(k, s, s.plan, s.id, cap)
  // (a body on the motion library has every clip of its packs and all 100 roles)
  const lib = cap.animator.motion?.body.lib
  if (lib ? isRole(at.clip) || lib.named(at.clip) : k.has.has(at.clip)) {
    show.clip = at.clip
    show.t = frameTime(at.frame)
    return show
  }
  const kata = BEND_MOVES[s.id].kata.clip
  const seconds = k.has.get(kata)
  if (seconds === undefined) return null
  show.clip = kata
  show.t = kataTime(s.plan, s.id, s.frame, seconds)
  return show
}

// ---- where the body's parts are ----

// Each spot lies on the way from one bone to another, this share of it: the palm between the wrist and the knuckles,
// the middle of the head past the bone that carries it.
const SPOTS: Record<BendPart, readonly [string, string, number]> = {
  handL: ['hand_l', 'middle_01_l', 0.7],
  handR: ['hand_r', 'middle_01_r', 0.7],
  elbowL: ['lowerarm_l', 'lowerarm_l', 0],
  elbowR: ['lowerarm_r', 'lowerarm_r', 0],
  chest: ['spine_03', 'neck_01', 0.4],
  head: ['neck_01', 'Head', 2.1],
  hips: ['pelvis', 'pelvis', 0],
  footL: ['foot_l', 'ball_l', 0.6],
  footR: ['foot_r', 'ball_r', 0.6],
}
type Spot = { a: THREE.Object3D; b: THREE.Object3D; k: number }
const spots = new WeakMap<THREE.Object3D, Partial<Record<BendPart, Spot | null>>>()
const FAR_END = new THREE.Vector3()

/** Where a part of the body is as it was last posed, in the world. False (and `out` untouched) without such bones. */
export function bodyPart(cap: Captain, part: BendPart, out: THREE.Vector3): boolean {
  let of = spots.get(cap.root)
  if (!of) spots.set(cap.root, (of = {}))
  let s = of[part]
  if (s === undefined) {
    const [a, b, k] = SPOTS[part]
    const from = cap.root.getObjectByName(a)
    const to = cap.root.getObjectByName(b)
    s = of[part] = from && to ? { a: from, b: to, k } : null
  }
  if (!s) return false
  s.a.updateWorldMatrix(true, false)
  out.setFromMatrixPosition(s.a.matrixWorld)
  if (s.k !== 0) {
    s.b.updateWorldMatrix(true, false)
    out.lerp(FAR_END.setFromMatrixPosition(s.b.matrixWorld), s.k)
  }
  return true
}

// ---- the real character ----

export interface V68Status {
  /** none: no such file; bad: there is one, but it cannot be used (`note` says why) */
  state: 'none' | 'loading' | 'ready' | 'bad'
  /** the site's own file, or one kept on this device */
  from: 'site' | 'device' | null
  /** one plain line for the player */
  note: string
  /** how many clips the file brought, and the moves it has none for (the stand-in's play) */
  clips: number
  missing: BendMoveId[]
  triangles: number
  megabytes: number
  /** what had to be put right, and that it is heavy: a sentence or two for the player, or '' */
  remark: string
  /** the file is there but did not come (no connection): worth another look */
  lost?: boolean
}

/** A dropped-in character, ready to be worn by any number of fighters (`freshBody`). */
export interface DropBody {
  proto: THREE.Group
  clips: THREE.AnimationClip[]
  book: PlanBook
  /** its measurements at rest, and the scale its pelvis positions are written in */
  rest: RigRest
  scale: number
  /** the clips in its own file as they were made, travel and effect frames included (`clips` has only what three.js plays) */
  moves: Moves | null
  /** where it came from (not for one just picked) */
  file?: DropFile
  /** the material that flashes when the body is hit (each body gets its own copy) */
  flash: THREE.MeshStandardMaterial
  /** finger shapes fitted to its hands, once the first body has been made */
  hands: Map<string, ReturnType<HandRig['fitted']>>
}

const nothing = (state: V68Status['state'] = 'none', note = 'Pick your V68.glb here', from: V68Status['from'] = null): V68Status => ({
  state, from, note, clips: 0, missing: [...ALL_MOVES], triangles: 0, megabytes: 0, remark: '',
})
let status = nothing()
let body: DropBody | null = null
let looking: Promise<V68Status> | null = null
/** the plans its manifest and packs ask for (motion-loader.ts), in the place of the ones its clips' names tell */
let told: (() => PlanBook | null) | null = null
/** counts up with each search or drop: only the newest one may change what the game wears */
let turn = 0

export function v68Status(): V68Status {
  return status
}

/** The plans the character's own body plays, or null without one. */
export function v68Book(): PlanBook | null {
  return body && (told?.() ?? body.book)
}

/** The body as it was made (for motion-loader.ts), or null without one. */
export function v68Made(): DropBody | null {
  return body
}

/** The moves' timing from elsewhere: a manifest, or packs of movements (motion-loader.ts). Asked each time: more may have come in. */
export function setV68Book(book: (() => PlanBook | null) | null): void {
  told = book
}

/**
 * Look for the character: the copy kept on this device first, then the site's file (`files`: where, when that is known
 * already). Never rejects.
 */
export function loadV68(files?: readonly DropFile[]): Promise<V68Status> {
  looking ??= find(files)
  return looking
}

async function find(files?: readonly DropFile[]): Promise<V68Status> {
  const mine = ++turn
  body = null
  status = nothing('loading', 'Looking for V68.glb')
  let out = nothing()
  let made: DropBody | null = null
  let lost = false
  for (const f of files ?? (await readDrop()).characters.find((c) => c.id === 'v68')?.files ?? []) {
    let now: V68Status
    const bytes = f.info.problem ? null : await f.read()
    if (bytes) [now, made] = await buildBody(bytes, f.from)
    else if (f.unsure) continue
    else {
      lost ||= !f.info.problem
      now = { ...nothing('bad', f.info.problem ?? `${f.path} could not be loaded. Is there a connection?`, f.from), clips: f.info.clips.length, triangles: f.info.triangles, megabytes: Math.round(f.bytes / 1e5) / 10 }
    }
    // (when none can be used, the first one's trouble is the one to tell: it is the one that was meant)
    if (made || out.state === 'none') out = now
    if (made) {
      made.file = f
      break
    }
  }
  if (mine === turn) {
    status = out
    body = made
    if (lost && !made) {
      looking = null // look again next time
      out.lost = true
    }
  }
  return out
}

/**
 * A file picked or dropped by the player: checked, kept on this device and worn from now on. A file that cannot be used
 * changes nothing; the answer says why.
 */
export async function dropV68(file: Blob, name = (file as File).name ?? 'V68.glb'): Promise<V68Status> {
  const mine = ++turn
  let out: V68Status
  let made: DropBody | null = null
  const [got] = await openPicked([[name, file]])
  if (got.info.kind === 'bad' && !got.bytes.byteLength && file.size > 0) out = nothing('bad', got.info.problem!, 'device')
  else {
    ;[out, made] = await buildBody(got.bytes, 'device')
    if (made && !(await keepFiles([got]))) out.note += ' This browser would not keep the file: pick it again next time.'
  }
  if (mine !== turn) return out
  if (made || !body) {
    status = out
    body = made
    told = null // (motion-loader.ts knows nothing of this one)
    looking = Promise.resolve(out)
  } else status = { ...status, note: `Not used: ${out.note}` } // (the body worn so far stays)
  return out
}

/** Take the device's copy away: back to the site's file, or the stand-in. */
export async function forgetV68(): Promise<V68Status> {
  await dropKept()
  return againV68()
}

/** Look once more: files have come or gone. */
export function againV68(files?: readonly DropFile[]): Promise<V68Status> {
  looking = null
  return loadV68(files)
}

/** Let the player choose a .glb. Null when they close the chooser. Call it straight from a tap or click. */
export async function pickV68(): Promise<V68Status | null> {
  const [file] = await chooseFiles('.glb,model/gltf-binary', false)
  return file ? dropV68(file) : null
}

// ---- from the file to a body ----

/** What a file is and, when it can be used, the body made from it. */
export async function buildBody(bytes: ArrayBuffer, from: 'site' | 'device'): Promise<[V68Status, DropBody | null]> {
  const info = readGlb(bytes)
  const about: V68Status = {
    ...nothing('bad', '', from), clips: info?.clips.length ?? 0, triangles: info?.triangles ?? 0, megabytes: Math.round(bytes.byteLength / 1e5) / 10,
  }
  const why = glbProblem(bytes)
  if (why) return [{ ...about, note: why }, null]
  try {
    await loadBendPack()
    const shared = await captainClips()
    const file = await parse(bytes)
    if (from === 'site') sculptHero(file.scene)
    const { made, missing, extra } = dress(file, shared)
    const askew = rigProblem(made.rest)
    if (askew) return [{ ...about, note: askew }, null]
    await fitPictures(made.proto, matchMedia('(pointer: coarse)').matches)
    if (about.clips) made.moves = await unpackMoves(bytes).catch(() => null)
    const heavy = about.triangles > 150_000 || about.megabytes > 45 ? ' It is heavy: phones may struggle with it.' : ''
    const remark = extra + heavy
    return [{ ...about, state: 'ready', missing, note: readyNote(about, missing) + remark, remark: remark.trim() }, made]
  } catch (e) {
    const said = e instanceof Error ? e.message : ''
    return [{ ...about, note: `The file opened, but no body could be made from it${said ? ` (${said})` : ''}. Export it again.` }, null]
  }
}

function readyNote(s: V68Status, missing: readonly BendMoveId[]): string {
  const names = BEND_ORDER.filter((id) => missing.includes(id)).map((id) => BEND_MOVES[id].name)
  if (missing.includes('break-free')) names.push(BEND_MOVES['break-free'].name)
  const moves = s.clips === 0
    ? 'It has no movements of its own: packs and stand-ins move it.'
    : names.length === 0 ? 'It has every move.' : `The stand-in's movement plays for ${names.join(', ')}.`
  return `Ready. ${moves}`
}

/** character-forge's gauntlets and accessories for one fighter, from their file; null when they cannot be used. */
export async function buildKit(bytes: ArrayBuffer): Promise<GearKit | null> {
  const { scene } = await parse(bytes)
  const kit = readKit(scene)
  if (kit) await fitPictures(scene, matchMedia('(pointer: coarse)').matches)
  for (const p of kit?.pieces ?? []) for (const v of Object.values(p.mat)) if (v instanceof THREE.Texture) v.anisotropy = Math.max(v.anisotropy, 4)
  return kit
}

/** Turn what three.js read into a body the game can wear: names, rest pose, size, clips. Throws when it cannot. */
function dress(file: { scene: THREE.Group; animations: THREE.AnimationClip[] }, shared: readonly THREE.AnimationClip[]): { made: DropBody; missing: BendMoveId[]; extra: string } {
  const scene = file.scene
  const meshes: THREE.SkinnedMesh[] = []
  scene.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh)
  })
  // the skeleton is the one that knows the body's bones (`glbProblem` has made sure there is one)
  const label = (o: THREE.Object3D): string => boneName(typeof o.userData.name === 'string' ? o.userData.name : o.name)
  const skeleton = meshes.map((m) => m.skeleton).find((s) => BODY_BONES.every((b) => s.bones.some((x) => label(x) === b)))
  if (!skeleton) throw new Error('its skeleton is split in parts')
  const names = nameBones(scene, skeleton, label)
  restPose(skeleton)
  tidyScene(scene, skeleton)
  const extra = standUp(scene, skeleton, meshes)
  const under = underCloth(skeleton, meshes)
  for (const m of under) drawBehind(m)
  // (parts of one material are joined below: what is marked in one has to be there in all)
  for (const m of meshes)
    if (under.has(m.material as THREE.Material) && !m.geometry.getAttribute('aUnder'))
      m.geometry.setAttribute('aUnder', new THREE.BufferAttribute(new Float32Array(m.geometry.getAttribute('position').count), 1))
  addClothBones(skeleton, meshes)
  addHairBone(meshes)
  const parts = markParts(meshes)
  levelBody(scene)
  keepParts(scene, parts)

  const proto = new THREE.Group()
  proto.name = 'v68'
  proto.add(scene)
  let flash: THREE.MeshStandardMaterial | null = null
  let most = -1
  const triangles = new Map<THREE.Material, number>()
  proto.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    m.castShadow = true
    m.receiveShadow = true
    m.frustumCulled = false // (skinned bounds do not follow the animation)
    const size = (m.geometry.index ?? m.geometry.getAttribute('position')).count / 3
    for (const mat of [m.material].flat() as THREE.MeshStandardMaterial[]) {
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.anisotropy = Math.max(v.anisotropy, 4)
      if (!mat.isMeshStandardMaterial || Array.isArray(m.material)) continue
      const n = (triangles.get(mat) ?? 0) + size
      triangles.set(mat, n)
      // the biggest part of the body flashes, but never something that glows by itself
      if (n > most && mat.emissive.getHex() === 0 && !mat.emissiveMap) {
        most = n
        flash = mat
      }
    }
  })

  const own = file.animations.map((c) => ownClip(c, names, skeleton)).filter((c) => c.tracks.length > 0)
  const taken = new Set(own.map((c) => c.name))
  const fit = pelvisFit(skeleton)
  const borrowed = shared.filter((c) => !taken.has(c.name)).map((c) => borrowClip(c, fit))
  const mine = listed(own)
  const stand = listed(packed)
  const book = {} as PlanBook
  const missing: BendMoveId[] = []
  for (const id of ALL_MOVES) {
    const p = choosePlan(id, mine)
    const spare = choosePlan(id, stand)
    const full = p && !(p.early && spare && !spare.early)
    if (!full) missing.push(id)
    book[id] = (full ? p : spare) ?? defaultPlan(id)
  }
  const size = measureBody(proto)
  if (!size) throw new Error('its skeleton has no root bone')
  const made: DropBody = { proto, clips: [...own, ...borrowed], book, ...size, moves: null, flash: flash ?? new THREE.MeshStandardMaterial(), hands: new Map() }
  return { made, missing, extra }
}

/** Give the skeleton's bones the game's names (and nothing else those names). Returns the names the clips use for them. */
function nameBones(scene: THREE.Object3D, skeleton: THREE.Skeleton, label: (o: THREE.Object3D) => string): Map<string, string> {
  const names = new Map<string, string>()
  const wanted = new Set<string>()
  for (const b of skeleton.bones) {
    const n = label(b)
    names.set(b.name, n)
    wanted.add(n)
  }
  const bones = new Set<THREE.Object3D>(skeleton.bones)
  scene.traverse((o) => {
    // (a mesh called "Head" would be found in the bone's place)
    if (!bones.has(o) && wanted.has(boneName(o.name))) o.name = `part_${o.name}`
  })
  for (const b of skeleton.bones) b.name = names.get(b.name)!
  return names
}

/** Put the bones where the meshes were bound to them: a file saved half way through a move rests in that pose otherwise. */
function restPose(skeleton: THREE.Skeleton): void {
  const bound = new Map<THREE.Object3D, THREE.Matrix4>()
  skeleton.bones.forEach((b, i) => bound.set(b, skeleton.boneInverses[i].clone().invert()))
  const m = new THREE.Matrix4()
  for (const b of skeleton.bones) {
    const up = b.parent && bound.get(b.parent)
    if (!up) continue
    m.copy(up).invert().multiply(bound.get(b)!)
    m.decompose(b.position, b.quaternion, b.scale)
    if (b.scale.distanceTo(ONE) < 1e-3) b.scale.copy(ONE)
  }
}
const ONE = new THREE.Vector3(1, 1, 1)

/** Lamps and cameras of the artist's scene, its floor and props: everything that is not tied to the body goes. */
function tidyScene(scene: THREE.Object3D, skeleton: THREE.Skeleton): void {
  const bones = new Set<THREE.Object3D>(skeleton.bones)
  const drop: THREE.Object3D[] = []
  scene.traverse((o) => {
    // (another lamp in the scene would make every shader of the game compile again)
    if ((o as THREE.Light).isLight || (o as THREE.Camera).isCamera) drop.push(o)
    else if ((o as THREE.Mesh).isMesh && !(o as THREE.SkinnedMesh).isSkinnedMesh) {
      let held: THREE.Object3D | null = o.parent
      while (held && !bones.has(held)) held = held.parent
      if (!held) drop.push(o)
    }
  })
  for (const o of drop) o.removeFromParent()
}

/** Feet on the ground, facing +z, the size of a person. Says what had to be put right. */
function standUp(scene: THREE.Group, skeleton: THREE.Skeleton, meshes: readonly THREE.SkinnedMesh[]): string {
  const bone = new Map(skeleton.bones.map((b) => [b.name, b]))
  const at = (n: string) => bone.get(n)!.getWorldPosition(new THREE.Vector3())
  let said = ''
  scene.updateMatrixWorld(true)
  // the body's own axes: feet to head, right hip to left hip
  const up = at('Head').sub(at('foot_l').lerp(at('foot_r'), 0.5)).normalize()
  const left = at('thigh_l').sub(at('thigh_r'))
  left.addScaledVector(up, -left.dot(up)).normalize()
  const turned = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(left, up, left.clone().cross(up)))
  if (turned.angleTo(new THREE.Quaternion()) > 0.25) {
    scene.quaternion.premultiply(turned.invert())
    scene.updateMatrixWorld(true)
    said += ' It lay or faced another way, so it was turned.'
  }
  // the skull reaches about an eighth of the height past the bone that carries it
  const tall = (at('Head').y - Math.min(at('ball_l').y, at('ball_r').y)) * 1.13
  if (!(tall > 1e-6)) throw new Error('its skeleton has no height')
  if (tall < 1.6 || tall > 2.1) {
    scene.scale.multiplyScalar(1.9 / tall)
    scene.updateMatrixWorld(true)
    said += ` It was ${tall > 5 ? 'far too big' : tall < 0.5 ? 'far too small' : 'not the size of a person'}, so it was scaled.`
  }
  const low = soleHeight(skeleton, meshes)
  if (Number.isFinite(low)) scene.position.y -= low
  scene.updateMatrixWorld(true)
  return said
}

/** The lowest point of the feet in the world, the body standing as it was bound. */
function soleHeight(skeleton: THREE.Skeleton, meshes: readonly THREE.SkinnedMesh[]): number {
  let low = Infinity
  const p = new THREE.Vector3()
  const m = new THREE.Matrix4()
  for (const mesh of meshes) {
    if (mesh.skeleton !== skeleton) continue
    const feet = new Map<number, THREE.Matrix4>()
    skeleton.bones.forEach((b, i) => {
      if (/^(foot|ball)_[lr]$/.test(b.name)) feet.set(i, m.multiplyMatrices(b.matrixWorld, skeleton.boneInverses[i]).multiply(mesh.bindMatrix).clone())
    })
    const pos = mesh.geometry.getAttribute('position')
    const si = mesh.geometry.getAttribute('skinIndex')
    const sw = mesh.geometry.getAttribute('skinWeight')
    if (!si || !sw) continue
    for (let i = 0; i < pos.count; i++) {
      for (let k = 0; k < 4; k++) {
        const to = feet.get(si.getComponent(i, k))
        if (to && sw.getComponent(i, k) > 0.4) low = Math.min(low, p.fromBufferAttribute(pos, i).applyMatrix4(to).y)
      }
    }
  }
  return low
}

/**
 * A skirt or a robe hangs round the legs, but it is seldom tied to them well enough to keep up with a deep stance: the
 * thighs come through the cloth. Finds what lies under such cloth, marks it (`aUnder`, 0..1) and gives back its
 * materials, to be drawn a little further away than it is (`drawBehind`), so that the cloth before it wins.
 */
function underCloth(skeleton: THREE.Skeleton, meshes: readonly THREE.SkinnedMesh[]): Set<THREE.Material> {
  const found = new Set<THREE.Material>()
  const at = (n: string) => skeleton.bones.find((b) => b.name === n)!.getWorldPosition(new THREE.Vector3())
  const hipL = at('thigh_l'), hipR = at('thigh_r')
  const knee = at('calf_l').y
  const thigh = hipL.y - knee
  const mid = hipL.clone().lerp(hipR, 0.5)
  const apart = Math.abs(hipL.x - hipR.x)
  // every mesh as it stands bound, seen from the middle between the hips
  const shapes = meshes.filter((m) => m.skeleton === skeleton && !Array.isArray(m.material)).map((m) => {
    const to = skeleton.bones[0].matrixWorld.clone().multiply(skeleton.boneInverses[0]).multiply(m.bindMatrix)
    const pos = m.geometry.getAttribute('position')
    const pts = Array.from({ length: pos.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(to).sub(mid))
    return { m, pts }
  })
  // cloth round both legs has a front or a back between them; trousers and legs have not
  const low = knee - mid.y - thigh * 0.25
  const between = (p: THREE.Vector3) => p.y > low && p.y < -thigh * 0.3 && Math.abs(p.x) < apart * 0.2 && Math.abs(p.z) > apart * 0.68
  const cloth = shapes.filter((s) => s.pts.filter(between).length >= 3)
  if (cloth.length === 0) return found
  let hem = 0
  for (const s of cloth) for (const p of s.pts) hem = Math.min(hem, p.y)
  hem = Math.max(hem, low - thigh)
  // how far out the cloth hangs, by height and direction
  const rows = 8, turns = 24
  const out = new Float32Array(rows * turns)
  const slot = (p: THREE.Vector3): number => {
    const row = Math.floor((p.y / hem) * rows)
    if (row < 0 || row >= rows) return -1
    return row * turns + (Math.floor((Math.atan2(p.x, p.z) / (Math.PI * 2) + 1) * turns) % turns)
  }
  for (const s of cloth) for (const p of s.pts) {
    const k = slot(p)
    if (k >= 0) out[k] = Math.max(out[k], Math.hypot(p.x, p.z))
  }
  const legs = new Set(skeleton.bones.flatMap((b, i) => (/^(thigh|calf)_[lr]$/.test(b.name) ? [i] : [])))
  for (const { m, pts } of shapes) {
    if (cloth.some((c) => c.m === m)) continue
    const si = m.geometry.getAttribute('skinIndex')
    const sw = m.geometry.getAttribute('skinWeight')
    if (!si || !sw) continue
    const under = new Float32Array(pts.length)
    let inside = 0, all = 0
    pts.forEach((p, i) => {
      let w = 0
      for (let k = 0; k < 4; k++) if (legs.has(si.getComponent(i, k))) w += sw.getComponent(i, k)
      const k = slot(p)
      if (w < 0.1 || k < 0 || out[k] === 0) return
      all++
      if (Math.hypot(p.x, p.z) < out[k]) inside++
      // (it comes in over the first bit above the hem, where the legs are seen anyway)
      under[i] = Math.min(1, w * 2) * THREE.MathUtils.smoothstep(p.y, hem, hem * 0.8)
    })
    // a pouch or a plate that hangs over the cloth is not under it
    if (all < 12 || inside < all * 0.85) continue
    m.geometry.setAttribute('aUnder', new THREE.BufferAttribute(under, 1))
    found.add(m.material as THREE.Material)
  }
  return found
}

/** Draw what is marked `aUnder` as if it were this much further from the camera (m); its place on the screen stays. */
const UNDER = 0.1
function drawBehind(mat: THREE.Material): void {
  mat.userData.under = true
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aUnder;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        if (aUnder > 0.0) {
          vec4 ebBack = projectionMatrix * vec4(mvPosition.xyz * (1.0 + aUnder * ${UNDER.toFixed(3)} / max(0.2, length(mvPosition.xyz))), 1.0);
          gl_Position.z = ebBack.z / ebBack.w * gl_Position.w;
        }`)
  }
  mat.customProgramCacheKey = () => 'eb-under'
}

/**
 * One of the file's own clips, cut to what the game needs: the turns of the bones and the pelvis's place. The travel of
 * the armature and the root goes (the game moves the fighter), and so do scales. Starts at time 0.
 */
function ownClip(clip: THREE.AnimationClip, names: ReadonlyMap<string, string>, skeleton: THREE.Skeleton): THREE.AnimationClip {
  const carries = new Set<string>()
  for (let o = skeleton.bones.find((b) => b.name === 'pelvis')?.parent ?? null; o; o = o.parent) carries.add(o.name)
  const tracks: THREE.KeyframeTrack[] = []
  let first = Infinity
  for (const t of clip.tracks) {
    const dot = t.name.lastIndexOf('.')
    const bone = names.get(t.name.slice(0, dot))
    const what = t.name.slice(dot + 1)
    if (!bone || carries.has(bone)) continue
    if (what !== 'quaternion' && !(what === 'position' && bone === 'pelvis')) continue
    t.name = `${bone}.${what}`
    first = Math.min(first, t.times[0])
    tracks.push(t)
  }
  if (first > 1e-4 && Number.isFinite(first)) for (const t of tracks) t.shift(-first)
  return new THREE.AnimationClip(cleanClipName(clip.name), -1, tracks)
}

interface PelvisFit {
  from: THREE.Vector3
  to: THREE.Vector3
  k: number
}

const REST_CAPTAIN = {
  // the captains' skeleton at rest (tools/rigging/rig_samurai.py), in its own units: the pelvis, thigh, shin
  pelvis: new THREE.Vector3(0, 0.0501, 0.9167),
  leg: 0.4003 + 0.4295,
}

/** How a captain's pelvis track fits this body: from its rest place, by the length of the legs. */
function pelvisFit(skeleton: THREE.Skeleton): PelvisFit {
  const bone = new Map(skeleton.bones.map((b) => [b.name, b]))
  const leg = bone.get('calf_l')!.position.length() + bone.get('foot_l')!.position.length()
  return { from: REST_CAPTAIN.pelvis, to: bone.get('pelvis')!.position.clone(), k: leg / REST_CAPTAIN.leg }
}

/** A captain's clip for this body: the same turns, the pelvis moved by as much as these legs are longer. */
function borrowClip(clip: THREE.AnimationClip, fit: PelvisFit): THREE.AnimationClip {
  const tracks: THREE.KeyframeTrack[] = []
  for (const t of clip.tracks) {
    if (t.name === 'pelvis.position') {
      const v = Float32Array.from(t.values)
      const from = fit.from.toArray()
      const to = fit.to.toArray()
      for (let i = 0; i < v.length; i++) v[i] = to[i % 3] + (v[i] - from[i % 3]) * fit.k
      tracks.push(new THREE.VectorKeyframeTrack(t.name, Array.from(t.times), Array.from(v)))
    } else if (t.name.endsWith('.quaternion') && t.name !== 'root.quaternion') tracks.push(t)
  }
  return new THREE.AnimationClip(clip.name, clip.duration, tracks)
}

/** A fresh body of the character (each fighter wears their own), or null without one. */
export function v68Body(): Captain | null {
  return body && freshBody(body)
}

/** The same for any dropped-in character; `id`: the captain whose place it takes (its blows and its colour). */
export function freshBody(v: DropBody, id: ElementId = 'earth'): Captain {
  const root = cloneSkinned(v.proto) as THREE.Group
  // each body has materials of its own: it is hit, marked, lit and faded by itself
  const own = new Map<THREE.Material, THREE.MeshStandardMaterial>()
  const mine = (from: THREE.Material): THREE.MeshStandardMaterial => {
    let m = own.get(from)
    if (!m) {
      own.set(from, (m = from.clone() as THREE.MeshStandardMaterial))
      lightFace(m)
      if (from.userData.under) drawBehind(m) // (a copied material leaves its shader patch behind)
    }
    return m
  }
  const material = mine(v.flash)
  material.emissive = new THREE.Color(0x000000)
  // one skeleton for all its meshes (each clone comes with its own: a bone texture apiece)
  const kept: THREE.Skeleton[] = []
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isMesh) return
    if (!Array.isArray(m.material)) m.material = mine(m.material)
    if (!m.isSkinnedMesh) return
    const same = kept.find((s) => s.bones.length === m.skeleton.bones.length && s.bones.every((b, i) => b === m.skeleton.bones[i]) && s.boneInverses.every((b, i) => b.equals(m.skeleton.boneInverses[i])))
    if (same) m.bind(same, m.bindMatrix)
    else kept.push(m.skeleton)
  })
  for (const s of kept) {
    // "back to the bind pose" the way this file means it: three.js forgets the scale of the armature round the bones
    const rest = s.bones.map((b) => ({ p: b.position.clone(), q: b.quaternion.clone(), s: b.scale.clone() }))
    s.pose = () => {
      s.bones.forEach((b, i) => {
        b.position.copy(rest[i].p)
        b.quaternion.copy(rest[i].q)
        b.scale.copy(rest[i].s)
      })
    }
  }
  dressBody(root, own.values())
  root.updateMatrixWorld(true)
  const hands = (['l', 'r'] as const).map((side) => HandRig.build(root, side)).filter((h): h is HandRig => h !== null)
  const animator = new CaptainAnimator(root, v.clips, id)
  animator.hands = hands
  for (const h of hands) {
    h.fit(null, v.hands.get(h.side))
    v.hands.set(h.side, h.fitted())
  }
  animator.stand(BEND_IDLE)
  return { root, animator, material, lod: new CaptainLod(root, material), clips: v.clips, id }
}
