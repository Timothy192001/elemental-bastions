// The people's bodies: the game's own scanned fighters of the faction, in everyday robes (trades and citizens) or battle
// gear (the sergeant and the scout). Once per faction and outfit a fighter is thinned out (collapse.ts) and every act is posed
// on its real skeleton; each frame's bone matrices are kept. crowd.ts blends those and draws everybody at once.
import * as THREE from 'three'
import { toElement, type FactionId } from '../../core/index.ts'
import type { Captain } from '../../../game/captain.ts'
import { SHAPES, type HandCurls } from '../../../game/hand-pose.ts'
import { gameShelf, wearMotion, type LibraryShelf } from '../../../game/motion-body.ts'
import { pickCharacter, pickOutfit } from '../../../game/motion-cast.ts'
import { samplePose, sampleRoot } from '../../../game/motion-clip.ts'
import { forgeBody, forgeManifest, forgeReady, forgeSources, forgeStatus, loadForge } from '../../../game/motion-loader.ts'
import { makePose } from '../../../game/motion-pose.ts'
import { collapse, type Mesh } from './collapse.ts'
import { ACTS, POSED, type HandHold } from './poses.ts'
import { Poser } from './posing.ts'
import type { ActId } from './types.ts'

export type Quality = 'low' | 'high'
export type Wear = 'robes' | 'gear'

export const BODIES = {
  /** Triangles of one person close by and further off. */
  near: { low: 8000, high: 16000 } as Readonly<Record<Quality, number>>,
  far: { low: 1700, high: 4000 } as Readonly<Record<Quality, number>>,
  /** Frames a second kept of an act; what lies between is blended. */
  fps: 20,
} as const

export interface BodyPart {
  name: string
  near: THREE.BufferGeometry
  far: THREE.BufferGeometry
  source: THREE.MeshStandardMaterial
  under: boolean
}

export interface BakedAct {
  frames: number
  seconds: number
  loop: boolean
  /** m/s the walk was made at; 0: stands. */
  speed: number
  /** frames x bones x 12: the top three rows of each bone's matrix. */
  bones: Float32Array
}

/** A place on a bone where something is held, from the space the bone matrices start in. */
export interface Hold {
  bone: number
  at: THREE.Matrix4
}

export interface Body {
  bones: number
  parts: readonly BodyPart[]
  acts: Readonly<Record<ActId, BakedAct>>
  right: Hold
  left: Hold
  /** For heads that turn: the two joints (bone, place at rest) and which bones go along with the second. */
  neck: { bone: number; at: THREE.Vector3 }
  head: { bone: number; at: THREE.Vector3; with: readonly number[] }
  boneNames: readonly string[]
  dispose(): void
}

const made = new Map<string, { work: Promise<Body | null>; users: number }>()

/** The faction's body in this outfit, made the first time it is asked for. Null when its files cannot be had: ask later. */
export async function takeBody(faction: FactionId, wear: Wear, quality: Quality): Promise<{ body: Body; release: () => void } | null> {
  const key = `${faction} ${wear} ${quality}`
  let entry = made.get(key)
  if (!entry) {
    entry = { work: makeBody(faction, wear, quality).catch((e) => (console.warn('city people: no body', e), null)), users: 0 }
    made.set(key, entry)
  }
  const mine = entry
  mine.users++
  const drop = (body: Body | null): void => {
    if (--mine.users > 0) return
    if (made.get(key) === mine) made.delete(key)
    body?.dispose()
  }
  const body = await mine.work
  if (!body) {
    drop(null)
    return null
  }
  let held = true
  return { body, release: () => { if (held) { held = false; drop(body) } } }
}

let shelf: Promise<LibraryShelf | null> | null = null

async function makeBody(faction: FactionId, wear: Wear, quality: Quality): Promise<Body | null> {
  const element = toElement(faction)
  await loadForge(false)
  const list = forgeStatus().characters
  const plain = pickCharacter(list, element, 'foe') ?? pickCharacter(list, element, 'player')
  const id = (wear === 'gear' ? pickOutfit(list, element, 'battlegear', 'trial') : null) ?? plain
  if (id === null || !(await forgeReady(id))) return null
  const cap = forgeBody(id, element)
  shelf ??= gameShelf()
  const clips = await shelf
  if (!clips) shelf = null
  if (!cap || !clips) return null
  try {
    const drive = wearMotion(cap, clips, { id, sources: forgeSources(id), manifest: forgeManifest(id) })
    return drive ? await bake(cap, drive.body, quality) : null
  } finally {
    const skeletons = new Set<THREE.Skeleton>()
    cap.root.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) skeletons.add((o as THREE.SkinnedMesh).skeleton)
    })
    for (const s of skeletons) s.dispose()
  }
}

const pause = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

/** One finger out, the others in. */
const POINT: HandCurls = { fingers: { ...SHAPES.fist.fingers, index: SHAPES.palm.fingers.index }, thumb: SHAPES.loose.thumb }

async function bake(cap: Captain, motion: NonNullable<ReturnType<typeof wearMotion>>['body'], quality: Quality): Promise<Body | null> {
  const { root } = cap
  const meshes: THREE.SkinnedMesh[] = []
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (m.isSkinnedMesh && m.geometry.index && m.name !== 'crowd' && m.name !== 'lid_shells') meshes.push(m)
  })
  // (the parts share one skeleton; anything on another cannot come along)
  const skeleton = [...meshes].sort((a, b) => b.geometry.index!.count - a.geometry.index!.count)[0]?.skeleton
  if (!skeleton) return null
  const worn = meshes.filter((m) => m.skeleton === skeleton)
  root.position.set(0, 0, 0)
  root.quaternion.identity()
  // (the game draws some factions a head taller: crowd.ts has its own say in that)
  root.scale.set(1, 1, 1)
  skeleton.pose()
  root.updateMatrixWorld(true)

  const total = worn.reduce((n, m) => n + m.geometry.index!.count / 3, 0)
  const parts: BodyPart[] = []
  for (const m of worn) {
    const p = await thin(m, Math.min(1, BODIES.near[quality] / total), Math.min(1, BODIES.far[quality] / total))
    if (p) parts.push(p)
  }

  const bones = skeleton.bones
  const boneNames = bones.map((b) => b.name)
  const boneAt = (name: string): number => boneNames.indexOf(name)
  const holdOf = (side: 'l' | 'r'): Hold => {
    const h = cap.animator.hands.find((x) => x.side === side)
    if (!h) throw new Error('no hand')
    const q = h.hand.getWorldQuaternion(new THREE.Quaternion())
    const [across, along, palm] = [h.across, h.along, h.palm].map((v) => v.clone().applyQuaternion(q))
    const at = h.hand.getWorldPosition(new THREE.Vector3()).addScaledVector(along, 0.082).addScaledVector(palm, 0.034)
    // y: out by the thumb; z: along the fingers
    const z = along.addScaledVector(across, -along.dot(across)).normalize()
    const bone = boneAt(`hand_${side}`)
    const world = new THREE.Matrix4().makeBasis(across.clone().cross(z), across, z).setPosition(at)
    return { bone, at: skeleton.boneInverses[bone].clone().invert().multiply(bones[bone].matrixWorld.clone().invert().multiply(world)) }
  }
  const joint = (name: string): { bone: number; at: THREE.Vector3 } => {
    const bone = boneAt(name)
    return { bone, at: new THREE.Vector3().setFromMatrixPosition(skeleton.boneInverses[bone].clone().invert()) }
  }
  const right = holdOf('r')
  const left = holdOf('l')
  const headBone = bones[boneAt('Head')]
  const along: number[] = []
  bones.forEach((b, i) => {
    for (let p: THREE.Object3D | null = b; p; p = p.parent) if (p === headBone) return void along.push(i)
  })

  const poser = new Poser(bones)
  const hands = cap.animator.hands
  const curl = (side: 'l' | 'r', hold: HandHold): void => {
    const h = hands.find((x) => x.side === side)!
    h.apply(hold === 'grip' ? h.grip : hold === 'fist' ? h.fist : hold === 'point' ? POINT : SHAPES[hold])
  }
  const n = bones.length
  const m = new THREE.Matrix4()
  const keep = (out: Float32Array, frame: number, lift: number): void => {
    root.updateMatrixWorld(true)
    for (let b = 0; b < n; b++) {
      m.multiplyMatrices(bones[b].matrixWorld, skeleton.boneInverses[b])
      const e = m.elements
      const at = (frame * n + b) * 12
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[at + r * 4 + c] = e[c * 4 + r]
      out[at + 7] += lift
    }
  }
  const acts = {} as Record<ActId, BakedAct>
  for (const id of POSED) {
    const act = ACTS[id]
    const frames = Math.round(act.seconds * BODIES.fps) + 1
    const out = new Float32Array(frames * n * 12)
    for (let f = 0; f < frames; f++) {
      const t = (f / (frames - 1)) * act.seconds
      const p = act.pose(act.loop && f === frames - 1 ? 0 : t)
      poser.apply(p)
      curl('l', p.l.hold)
      curl('r', p.r.hold)
      keep(out, f, 0)
    }
    acts[id] = { frames, seconds: act.seconds, loop: act.loop, speed: 0, bones: out }
    await pause()
  }

  const clip = motion.lib.named('Walk_Forward')
  if (!clip) return null
  const pose = makePose()
  const step = new Float32Array(4)
  const seconds = clip.clip.duration
  const frames = Math.round(seconds * 30) + 1
  const out = new Float32Array(frames * n * 12)
  poser.apply(ACTS.idle.pose(0))
  for (let f = 0; f < frames; f++) {
    samplePose(pose, clip.clip, Math.min(seconds - 1e-4, (f / (frames - 1)) * seconds))
    sampleRoot(step, clip.clip, 0)
    motion.write(pose)
    root.updateMatrixWorld(true)
    poser.upright(0.03, -0.02)
    curl('l', 'relaxed')
    curl('r', 'loose')
    keep(out, f, step[1])
  }
  acts.walk = { frames, seconds, loop: true, speed: clip.feet.speed, bones: out }

  return {
    bones: n, parts, acts, right, left, boneNames,
    neck: joint('neck_01'),
    head: { ...joint('Head'), with: along },
    dispose() {
      for (const p of parts) {
        p.near.dispose()
        p.far.dispose()
      }
    },
  }
}

let worker: { port: Worker; jobs: Map<number, { done(made: Uint32Array[]): void; fail(): void }>; next: number } | null = null

/** collapse.ts in a worker that goes home when nothing is left to do; on the page where there are none. */
async function thinned(mesh: Mesh, targets: number[]): Promise<Uint32Array[]> {
  try {
    if (!worker) {
      const port = new Worker(new URL('./collapse-worker.ts', import.meta.url), { type: 'module' })
      const mine = (worker = { port, jobs: new Map(), next: 0 })
      port.onmessage = (e: MessageEvent<{ id: number; made: Uint32Array[] }>) => mine.jobs.get(e.data.id)?.done(e.data.made)
      port.onerror = () => mine.jobs.forEach((j) => j.fail())
    }
    const w = worker
    const id = w.next++
    try {
      return await new Promise<Uint32Array[]>((done, fail) => {
        w.jobs.set(id, { done, fail: () => fail(new Error('no worker')) })
        w.port.postMessage({ id, mesh, targets })
      })
    } finally {
      w.jobs.delete(id)
      if (!w.jobs.size) setTimeout(() => {
        if (w.jobs.size) return
        w.port.terminate()
        if (worker === w) worker = null
      }, 2000)
    }
  } catch {
    return collapse(mesh, targets)
  }
}

/** One of the fighter's parts with fewer triangles, on plain attributes; near and far share their corners. */
async function thin(m: THREE.SkinnedMesh, near: number, far: number): Promise<BodyPart | null> {
  const g = m.geometry
  const pos = g.getAttribute('position')
  const nrm = g.getAttribute('normal')
  const uv = g.getAttribute('uv')
  const si = g.getAttribute('skinIndex')
  const sw = g.getAttribute('skinWeight')
  const under = g.getAttribute('aUnder')
  const marks = g.userData.parts as { names: readonly string[]; of: ArrayLike<number> } | undefined
  // a hood's lining lies on the hood itself: thinned, it would come through
  const lining = (i: number): boolean => !!marks && source.name === 'wrap' && /^Hood/.test(marks.names[marks.of[i]] ?? '')
  const source = m.material as THREE.MeshStandardMaterial
  const tris = g.index!.count / 3
  const v = new THREE.Vector3()
  const place = new Float32Array(pos.count * 3)
  const face = new Float32Array(pos.count * 3)
  const tex = new Float32Array(pos.count * 2)
  const groups = new Uint16Array(pos.count)
  const shell = new Uint8Array(pos.count)
  const turn = new THREE.Matrix3().getNormalMatrix(m.bindMatrix)
  const names = m.skeleton.bones.map((b) => b.name)
  // (a finger is one thing to the thinning)
  const owner = names.map((name, i) => {
    const finger = /^(index|middle|ring|pinky)_\d+(_leaf)?_(l|r)$/.exec(name)
    const at = finger ? names.indexOf(`${finger[1]}_01_${finger[3]}`) : -1
    return at < 0 ? i : at
  })
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix).toArray(place, i * 3)
    v.fromBufferAttribute(nrm, i).applyMatrix3(turn).normalize().toArray(face, i * 3)
    tex[i * 2] = uv.getX(i)
    tex[i * 2 + 1] = uv.getY(i)
    let best = 0
    for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, best)) best = k
    groups[i] = owner[si.getComponent(i, best)] ?? 0
    shell[i] = under && under.getX(i) > 0 ? 1 : 0
  }
  // faces are what people look at; small things (eyes, lashes, buckles) are already at their least
  const keepMore = tris < 900 ? 1.8 : source.name === 'skin' ? 1.7 : source.name === 'hair' ? 1.3 : 0.9
  const least = Math.max(40, Math.round(tris * Math.min(1, near * keepMore)))
  const [first, second] = await thinned({ positions: place, normals: face, uvs: tex, index: Uint32Array.from(g.index!.array), shell, bone: groups }, [least, Math.max(24, Math.min(least, Math.round(tris * far)))])
  if (!first.length) return null
  const to = new Map<number, number>()
  const kept: number[] = []
  const index = Uint32Array.from(first, (old) => {
    let at = to.get(old)
    if (at === undefined) {
      to.set(old, (at = kept.length))
      kept.push(old)
    }
    return at
  })
  const pick = (a: Float32Array, size: number): Float32Array<ArrayBuffer> => {
    const out = new Float32Array(kept.length * size)
    kept.forEach((old, i) => { for (let k = 0; k < size; k++) out[i * size + k] = a[old * size + k] })
    return out
  }
  const positions = pick(place, 3)
  const normals = pick(face, 3)
  const uvs = pick(tex, 2)
  const further = Uint32Array.from(second, (old) => to.get(old)!)
  const bone = new Uint16Array(kept.length * 4)
  const weight = new Float32Array(kept.length * 4)
  const back = new Float32Array(kept.length)
  kept.forEach((old, i) => {
    for (let k = 0; k < 4; k++) {
      bone[i * 4 + k] = si.getComponent(old, k)
      weight[i * 4 + k] = sw.getComponent(old, k)
    }
    back[i] = lining(old) ? 0.8 : under ? under.getX(old) : 0
  })
  const attributes: Record<string, THREE.BufferAttribute> = {
    position: new THREE.BufferAttribute(positions, 3),
    normal: new THREE.BufferAttribute(normals, 3),
    uv: new THREE.BufferAttribute(uvs, 2),
    aBone: new THREE.BufferAttribute(bone, 4),
    aWeight: new THREE.BufferAttribute(weight, 4),
    aUnder: new THREE.BufferAttribute(back, 1),
  }
  const make = (tri: Uint32Array): THREE.BufferGeometry => {
    const out = new THREE.BufferGeometry()
    out.setIndex(new THREE.BufferAttribute(tri, 1))
    for (const [name, a] of Object.entries(attributes)) out.setAttribute(name, a)
    return out
  }
  return { name: source.name, near: make(index), far: make(further), source, under: back.some((b) => b > 0) }
}
