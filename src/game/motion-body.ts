/**
 * The three.js end of the 100-clip motion library: measures a body by its skeleton, hands its clips over as plain
 * numbers, and writes each finished pose onto its bones. All thinking (which clip, how blended, where the feet stand)
 * is in motion-graph.ts; all game knowledge in motion-drive.ts.
 */
import * as THREE from 'three'
import { captainClips, captainRig, type Captain } from './captain.ts'
import { BONE, BONES, BONE_COUNT, CLOTH_START, FINGER_START, NEEDED, canonBone, rigFrom, type RigNode, type RigRest } from './motion-rig.ts'
import { easeArms } from './arm-bend.ts'
import { ROOT_TURN, type Pose } from './motion-pose.ts'
import { fromThree } from './motion-clip.ts'
import { MotionDrive } from './motion-drive.ts'
import { footPath, type FootPath } from './motion-legs.ts'
import { makeGraph } from './motion-graph.ts'
import { buildLibrary, type FullLibrary, type LibrarySource, type SourceClip } from './motion-library.ts'
import type { Manifest, MotionEvent, MotionGraph, MotionInput, MotionLibrary, MotionPlace } from './motion-types.ts'

// ---------------------------------------------------------------------------------------------- measuring a body

/** The skeleton that has most of the shared rig's bones (a captain's parts share theirs; props may bring their own). */
function skeletonOf(root: THREE.Object3D): THREE.Skeleton | null {
  let best: THREE.Skeleton | null = null
  let most = 0
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh || m.skeleton === best) return
    const known = m.skeleton.bones.reduce((n, b) => n + (canonBone(b.name) ? 1 : 0), 0)
    if (known > most) {
      most = known
      best = m.skeleton
    }
  })
  return best
}

/** The first node for each of the shared rig's bones, by index (null: this body has no such bone). */
function bonesOf(root: THREE.Object3D): (THREE.Object3D | null)[] {
  const skin = skeletonOf(root)
  const by = new Map<string, THREE.Object3D>()
  const add = (o: THREE.Object3D) => {
    const n = canonBone(o.name)
    if (n && !by.has(n)) by.set(n, o)
  }
  if (skin) skin.bones.forEach(add)
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) add(o)
  })
  // (a file with nothing but movements has a skeleton of plain nodes)
  if (by.size === 0) root.traverse(add)
  return BONES.map((n) => by.get(n) ?? null)
}

/** What the nodes between a body and its `root` bone do to a metre: the armature's scale (exporters leave it there). */
function armatureScale(root: THREE.Object3D, pelvis: THREE.Object3D): number {
  root.updateWorldMatrix(true, false)
  pelvis.updateWorldMatrix(true, false)
  const m = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply((pelvis.parent ?? pelvis).matrixWorld)
  return Math.cbrt(Math.abs(m.determinant())) || 1
}

/**
 * A body at rest, measured where its meshes were bound to it (not as it happens to stand now, half way through a move).
 * Null when a bone the game needs is missing.
 */
export function bodyRest(root: THREE.Object3D): RigRest | null {
  return measureBody(root)?.rest ?? null
}

/** As `bodyRest`, with the scale its pelvis positions are written in. */
export function measureBody(root: THREE.Object3D): { rest: RigRest; scale: number } | null {
  const bones = bonesOf(root)
  const pelvis = bones[BONE.pelvis]
  const skin = skeletonOf(root)
  if (!pelvis) return null
  const scale = armatureScale(root, pelvis)
  // where each joint stood when the meshes were bound: a scale or shift inside those matrices drops out of the locals
  const bound = new Map<THREE.Object3D, THREE.Matrix4>()
  skin?.bones.forEach((b, i) => bound.set(b, new THREE.Matrix4().copy(skin.boneInverses[i]).invert()))
  const nodes: RigNode[] = []
  const p = new THREE.Vector3()
  const q = new THREE.Quaternion()
  const s = new THREE.Vector3()
  const m = new THREE.Matrix4()
  bones.forEach((b, i) => {
    if (!b) return
    const at = bound.get(b)
    const up = b.parent && bound.get(b.parent)
    if (at && up) m.copy(up).invert().multiply(at).decompose(p, q, s)
    else {
      p.copy(b.position)
      q.copy(b.quaternion)
    }
    // the figure stands upright on `root`, however the file's own armature lies
    if (i === BONE.root) {
      p.set(0, 0, 0)
      q.fromArray(ROOT_TURN)
    }
    nodes.push({ name: BONES[i], parent: '', position: p.toArray(), quaternion: q.toArray() })
  })
  const { rest } = rigFrom(nodes, scale)
  return rest ? { rest, scale } : null
}

// ---------------------------------------------------------------------------------------------- handing clips over

const FINGER = /^(thumb|index|middle|ring|pinky)_/
// the same clip is only ever turned into numbers once, however many bodies play it (the library knows it by its object)
const WHOLE = new WeakMap<THREE.AnimationClip, SourceClip>()
const NO_FINGERS = new WeakMap<THREE.AnimationClip, SourceClip>()

/**
 * three.js's clips as a library takes them, with the measurements of the body they were made on. The game's older clips
 * hold the mannequin's clenched fingers, which sit wrong on the captains' hands: those tracks are left behind and the
 * hands are shaped by HandRig as ever.
 */
export function librarySource(clips: readonly THREE.AnimationClip[], rest: RigRest, scale: number, from: LibrarySource['from']): LibrarySource {
  return {
    from,
    rest,
    scale,
    clips: clips.map((c) => {
      const bare = from === 'game' && !/^Bend/.test(c.name)
      const known = bare ? NO_FINGERS : WHOLE
      let t = known.get(c)
      if (!t) {
        t = fromThree(c)
        if (bare) t.tracks = t.tracks.filter((k) => !FINGER.test(k.bone))
        known.set(c, t)
      }
      return t
    }),
  }
}

/** Two bodies that can share a library: every joint within 2 mm, the same turns at rest. */
function sameBody(a: RigRest, b: RigRest): boolean {
  if (a === b) return true
  for (let i = 0; i < a.offset.length; i++) if (Math.abs(a.offset[i] - b.offset[i]) > 0.002) return false
  for (let i = 0; i < a.turn.length; i++) if (Math.abs(a.turn[i] - b.turn[i]) > 0.002) return false
  return true
}

/** What one character plays besides the game's own clips: what character-forge exported for it (`forgeSources(id)` and
 *  `forgeManifest(id)` in motion-loader.ts), the ones that count first in front. */
export interface Wardrobe {
  /** null = the game's own captains */
  id: string | null
  sources: readonly LibrarySource[]
  manifest: Manifest | null
}

/**
 * The libraries of everyone who fights with the same clips: one for each build of body and each character's own clips,
 * so a whole field of fighters shares a handful. What arrives late goes into the ones that are there (`fill`), and every
 * body notices by itself.
 */
export class LibraryShelf {
  private made: { id: string | null; has: Set<LibrarySource>; lib: FullLibrary }[] = []
  private readonly game: LibrarySource[] = []

  /** The measurements of the body the game's own clips were made on: its captains are all built like it. */
  get rest(): RigRest | null {
    return this.game[0]?.rest ?? null
  }

  /** The game's own clips, for every body. */
  add(source: LibrarySource): void {
    this.game.push(source)
    for (const m of this.made) m.lib.add(source)
  }

  /** The library for a body, with what its character brings. */
  for(rest: RigRest, more: Wardrobe | null = null): FullLibrary {
    const id = more?.id ?? null
    if (more) this.fill(more)
    const had = this.made.find((m) => m.id === id && sameBody(m.lib.rest, rest))
    if (had) return had.lib
    const lib = buildLibrary(rest, [...(more?.sources ?? []), ...this.game], more?.manifest)
    this.made.push({ id, has: new Set(more?.sources), lib })
    return lib
  }

  /** What a character brings has changed: new packs join its libraries; when some were taken away, they are made afresh
   *  (put its bodies on again with `wearMotion`). */
  fill(more: Wardrobe): void {
    this.made = this.made.filter((m) => {
      if (m.id !== more.id) return true
      for (const s of m.has) if (!more.sources.includes(s)) return false
      // (the last one to join counts first)
      for (let i = more.sources.length - 1; i >= 0; i--) {
        const s = more.sources[i]
        if (m.has.has(s)) continue
        m.has.add(s)
        m.lib.add(s, more.manifest)
      }
      return true
    })
  }

  /** The same for everyone at once, when anything has come in (`onForge`): `what` says what a character brings now. */
  refill(what: (id: string | null) => Wardrobe): void {
    for (const id of new Set(this.made.map((m) => m.id))) this.fill(what(id))
  }

  /** Get clips ready for about `budgetMs` (while a loading screen is up); true once every library has all of them. */
  warm(budgetMs: number): boolean {
    const until = performance.now() + budgetMs
    return this.made.every((m) => m.lib.warm(Math.max(0, until - performance.now())))
  }
}

// ---------------------------------------------------------------------------------------------- one body

const Q = new THREE.Quaternion()
let bodies = 0

export class MotionBody {
  /** Once per solved pose, before arm easing or any later combat layer can write it again. */
  static strideLayer?: (body: MotionBody, input: MotionInput, path: FootPath) => void
  private jogPath?: FootPath
  private sprintPath?: FootPath

  readonly graph: MotionGraph
  /** the bones by index, null where this body has none */
  private readonly bones: (THREE.Object3D | null)[]
  private readonly scale: number
  private seen: number
  /** the pose as it goes onto the bones, with living arms (arm-bend.ts) */
  private readonly shown = new Float32Array(BONE_COUNT * 4)

  /** `root` is the body as it hangs in the figure (feet at its origin, facing +Z). */
  constructor(
    readonly root: THREE.Object3D,
    readonly rest: RigRest,
    readonly lib: MotionLibrary,
    // (no two breathe in step)
    graph: MotionGraph = makeGraph(lib, { seed: ++bodies }),
  ) {
    this.graph = graph
    this.bones = bonesOf(root)
    const pelvis = this.bones[BONE.pelvis]
    this.scale = pelvis ? armatureScale(root, pelvis) : 1
    this.seen = lib.version
    this.settle()
  }

  /** Put what no pose writes back to rest: the body's own place in the figure, and the `root` bone upright on it. */
  settle(): void {
    this.root.position.set(0, 0, 0)
    this.root.quaternion.identity()
    const base = this.bones[BONE.root]
    if (base?.parent) {
      this.root.updateWorldMatrix(true, false)
      base.parent.updateWorldMatrix(true, false)
      // its parent's turn inside the body, undone, then the turn every pose is written under
      const up = new THREE.Matrix4().copy(this.root.matrixWorld).invert().multiply(base.parent.matrixWorld)
      up.decompose(new THREE.Vector3(), Q, new THREE.Vector3())
      base.quaternion.copy(Q.invert()).multiply(new THREE.Quaternion().fromArray(ROOT_TURN))
    }
  }

  event(e: MotionEvent): void {
    this.graph.event(e)
  }

  update(dt: number, input: MotionInput, place: MotionPlace): void {
    if (this.lib.version !== this.seen) {
      this.seen = this.lib.version
      this.graph.refresh()
      this.jogPath = this.sprintPath = undefined
    }
    this.graph.update(dt, input, place)
    const layer = MotionBody.strideLayer
    if (layer && this.graph.state === 'loco') {
      // Reuse the graph's measured paths. Even a cache hit inside footPath allocates on Node 22.
      const shown = this.graph.shown.clip
      if (shown?.role === 'jog.f') layer(this, input, this.jogPath ??= footPath(shown.clip, this.rest, true))
      else if (shown?.role === 'sprint') layer(this, input, this.sprintPath ??= footPath(shown.clip, this.rest, true))
    }
    this.write(this.graph.pose, this.graph.loose)
    this.root.position.set(0, this.graph.lift, 0)
  }

  /** The pose on the bones, fingers apart (`writeFingers`). */
  write(pose: Pose, loose = 0): void {
    // (a copy: the graph blends on from its own pose, not from what the arms were given here)
    const r = this.shown
    r.set(pose.rot)
    easeArms(r, this.rest, loose)
    for (let i = 1; i < FINGER_START; i++) this.bones[i]?.quaternion.set(r[i * 4], r[i * 4 + 1], r[i * 4 + 2], r[i * 4 + 3])
    // loose cloth is posed from where it rests on this body
    const c = this.rest.cloth
    for (let i = CLOTH_START; i < BONE_COUNT; i++) {
      const at = (i - CLOTH_START) * 4
      this.bones[i]?.quaternion.set(c[at], c[at + 1], c[at + 2], c[at + 3]).multiply(Q.set(r[i * 4], r[i * 4 + 1], r[i * 4 + 2], r[i * 4 + 3]))
    }
    const pelvis = this.bones[BONE.pelvis]
    if (!pelvis) return
    // `root` stands z-up: (left, up, forward) of the figure is (x, z, -y) in it
    const o = this.rest.offset
    const at = BONE.pelvis * 3
    const { leg } = this.rest
    const h = pose.hips
    pelvis.position.set((o[at] + h[0] * leg) / this.scale, (o[at + 1] - h[2] * leg) / this.scale, (o[at + 2] + h[1] * leg) / this.scale)
  }

  /** Lay the pose's own fingers over whatever holds the hands now, by `k` (0..1). */
  writeFingers(k: number): void {
    if (k < 0.002) return
    const r = this.graph.pose.rot
    for (let i = FINGER_START; i < CLOTH_START; i++) {
      const b = this.bones[i]
      if (b) b.quaternion.slerp(Q.set(r[i * 4], r[i * 4 + 1], r[i * 4 + 2], r[i * 4 + 3]), Math.min(1, k))
    }
  }
}

/**
 * A shelf with the game's own clips on it, the bending moves too once `loadBendPack` is through. The skeleton in the
 * clips' own file is the samurai's at rest: it gives the measurements, whoever wears the clips.
 */
export async function gameShelf(): Promise<LibraryShelf | null> {
  const [rig, clips] = [await captainRig(), await captainClips()]
  const at = rig && measureBody(rig)
  if (!at) return null
  const shelf = new LibraryShelf()
  shelf.add(librarySource(clips, at.rest, at.scale, 'game'))
  return shelf
}

// what was measured on a body, and what it wears (a pooled captain is put on and taken off again and again)
const WORN = new WeakMap<THREE.Object3D, { rest: RigRest | null; drive: MotionDrive | null }>()

/**
 * Put a captain (or any body with a captain's animator, V68 too) on the motion library: from its next `update` on, its
 * drive poses the whole body. `restartCaptain` takes it off again. Null, and nothing changed, when it lacks a bone.
 */
export function wearMotion(cap: Captain, shelf: LibraryShelf, more: Wardrobe | null = null): MotionDrive | null {
  let had = WORN.get(cap.root)
  if (!had) WORN.set(cap.root, (had = { rest: bodyRest(cap.root), drive: null }))
  if (!had.rest) return null
  const lib = shelf.for(had.rest, more)
  if (had.drive?.body.lib === lib) had.drive.reset()
  else had.drive = new MotionDrive(new MotionBody(cap.root, had.rest, lib), cap.id)
  had.drive.element = cap.id
  had.drive.body.settle()
  cap.animator.motion = had.drive
  return had.drive
}

/** Every bone a body must have (for messages about one that has not). */
export function missingBones(root: THREE.Object3D): string[] {
  const has = bonesOf(root)
  return NEEDED.filter((n) => !has[BONES.indexOf(n)])
}
