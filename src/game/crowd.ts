// The crowd (MASTER_PLAN 8.3): every soldier who is not one of the few full captains near the camera.
//
// Per element, once: a fresh captain is loaded (the same model, materials, colour bakes and element
// shader looks as the full captain), its parts are simplified to about ARMY.crowdTris triangles
// together (lod.ts, the same clustering the captain's own levels use), and five clips (stance, jog,
// first punch, hit flinch, death) are played through it at ARMY.bakeFps. Each frame's skinned vertex
// positions and normals are worked out on the CPU and stored in two half-float textures (a "vertex
// animation texture"). Each part then becomes one InstancedMesh whose vertex shader reads its position
// and normal from those textures (blending two frames), so a hundred soldiers of one element cost one
// draw per part (11 parts) plus their shadows, whatever their number, and no skeletons at all.
//
// Per soldier (instance) the game sends a matrix and two small attributes: the two frames and blend,
// and the armour glow (a hit's pale flash, a burn, frost), added to the material's emissive light.

import { LEGION_FRAG, LEGION_SURF } from './legion-look.ts'
import * as THREE from 'three'
import type { ElementId } from './elements.ts'
import { ORDER } from './elements.ts'
import { ARMY, CROWD_CLIPS, CROWD_LOOPS, bakeFrames, frameAt, type ClipSpan, type CrowdClip } from './army.ts'
import { CUTS, loadCaptain, runLodJob } from './captain.ts'
import { DITHER_GLSL } from './lod.ts'

/** Most soldiers of one element drawn at once. */
const CAPACITY = 320
/** parts left out of the crowd soldier (too small to see past ~30 m; the captain's far level drops them too) */
const SKIP = /hand_nail|hair_strands|_brows|_lid$/
/** texture width (vertices per row); a frame takes ceil(vertices / VAT_W) rows */
const VAT_W = 1024
/** texture squares per side a simplified cluster never crosses: the captain's levels use 8 (which kept 3x the
 * triangles here); with none at all the colours smear across texture seams (dark blotches at 10 m); 3 is between */
const CROWD_UV_GRID = 3

const VAT_HEAD = /* glsl */ `
uniform highp sampler2D uVatPos;
uniform highp sampler2D uVatNrm;
uniform float uVatRows;
attribute float aVid;
attribute vec4 aAnim;
ivec2 ebVat(float frame) {
  int v = int(aVid + 0.5);
  return ivec2(v - (v / ${VAT_W}) * ${VAT_W}, int(frame + 0.5) * int(uVatRows) + v / ${VAT_W});
}
`
const VAT_POS = /* glsl */ `
vec3 transformed = mix(texelFetch(uVatPos, ebVat(aAnim.x), 0).xyz, texelFetch(uVatPos, ebVat(aAnim.y), 0).xyz, aAnim.z);
#ifdef USE_ALPHAHASH
  vPosition = transformed;
#endif
`
const VAT_NRM = /* glsl */ `
vec3 objectNormal = normalize(mix(texelFetch(uVatNrm, ebVat(aAnim.x), 0).xyz, texelFetch(uVatNrm, ebVat(aAnim.y), 0).xyz, aAnim.z));
#ifdef USE_TANGENT
  vec3 objectTangent = vec3(tangent.xyz);
#endif
`

/** One detail level of an element's crowd: a mesh per part sharing the per-soldier attributes. */
interface Band {
  meshes: THREE.InstancedMesh[]
  matrix: THREE.InstancedBufferAttribute
  anim: THREE.InstancedBufferAttribute
  glow: THREE.InstancedBufferAttribute
  /** Step 27.1: the lent captain's share while it cross-fades (this soldier's pixels under it are left out) */
  fade: THREE.InstancedBufferAttribute
  count: number
  tris: number
}

interface Baked {
  spans: Record<CrowdClip, ClipSpan>
  dur: Record<CrowdClip, number>
  /** near (shadows on) and far (past ARMY.farFrom: fewer triangles, no shadow) */
  bands: Band[]
  verts: number
  /** bytes of the two vertex animation textures (Step 29: kept under 4 MB on phones) */
  vatBytes: number
  /** per baked frame, `GRIPS` matrices (16 floats each) in the soldier's own space: see `gripAt` */
  grips: Float32Array
}

/**
 * Held-item frames baked with the clips (Fortress Siege's horde carries swords, bows and hats; horde-visuals.ts):
 * 0 the right fist (y along the grip, out of the thumb side; z where the fingers point), 1 the left fist (same),
 * 2 the head (y up out of the crown, z forward). Origin in the middle of the grip / on top of the head.
 */
export const GRIPS = 3

const _m = new THREE.Matrix4()
const _s = new THREE.Sphere()

export class Crowd {
  private els = new Map<ElementId, Baked>()
  private pending = new Map<ElementId, Promise<boolean>>()
  private frustum = new THREE.Frustum()
  private group = new THREE.Group()
  private eye = new THREE.Vector3()
  /** metres from the camera where a soldier takes the far level (nearer on a touch phone) */
  farFrom: number = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? ARMY.farFromPhone : ARMY.farFrom
  /** soldiers drawn last frame (for checks) */
  drawn = 0
  culled = 0

  constructor(scene: THREE.Scene) {
    this.group.name = 'crowd'
    scene.add(this.group)
  }

  /** Bake an element's crowd soldier (once; later calls wait for the first). False if it cannot. */
  prepare(id: ElementId): Promise<boolean> {
    let p = this.pending.get(id)
    if (!p) {
      p = bake(id)
        .then((b) => {
          if (!b) return false
          this.els.set(id, b)
          for (const band of b.bands) for (const m of band.meshes) this.group.add(m)
          return true
        })
        .catch((e) => {
          console.warn('crowd bake failed', id, e)
          return false
        })
      this.pending.set(id, p)
    }
    return p
  }

  ready(id: ElementId): boolean {
    return this.els.has(id)
  }

  clipLengths(id: ElementId): Record<CrowdClip, number> | null {
    return this.els.get(id)?.dur ?? null
  }

  /** The baked held-item frames of an element (see `GRIPS`), read at offsets from `gripAt`. Null if not baked. */
  grips(id: ElementId): Float32Array | null {
    return this.els.get(id)?.grips ?? null
  }

  /**
   * Where in `grips(id)` the held-item frame `which` (`GRIPS`: 0 right fist, 1 left fist, 2 head top) of a
   * soldier showing `clip` at `t` s starts: 16 floats, column-major, in the soldier's own space (multiply by its
   * matrix from `add`). Nearest baked frame; -1 if not baked. No allocation (hundreds a frame).
   */
  gripAt(id: ElementId, clip: CrowdClip, t: number, which: number): number {
    const b = this.els.get(id)
    if (!b) return -1
    const f = frameAt(b.spans[clip], t)
    return ((f.k < 0.5 ? f.a : f.b) * GRIPS + which) * 16
  }

  /** Start a frame: no soldiers yet; culling against this camera. */
  begin(camera: THREE.Camera): void {
    _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(_m)
    for (const b of this.els.values()) for (const band of b.bands) band.count = 0
    this.eye.setFromMatrixPosition(camera.matrixWorld)
    this.drawn = 0
    this.culled = 0
  }

  /**
   * One soldier: where it stands (feet), its facing and size, the clip and seconds into it, and the
   * armour glow colour (linear, already scaled; 0 = none) and the Hollow Legion's tint (0 = none, 1 = full;
   * legion-look.ts). False if off screen or not baked.
   */
  // `seed` (0..1, stable per soldier; look plan Step 28.2): height ±4% and a ±5% colour shift (0.5 = none)
  add(id: ElementId, x: number, y: number, z: number, yaw: number, scale: number, clip: CrowdClip, t: number, r: number, g: number, bl: number, legion = 0, seed = 0.5, fade = 0): boolean {
    const baked = this.els.get(id)
    if (!baked) return false
    const far = Math.hypot(x - this.eye.x, z - this.eye.z) > this.farFrom
    const b = baked.bands[far ? 1 : 0]
    if (b.count >= CAPACITY) return false
    _s.center.set(x, y + 0.9 * scale, z)
    _s.radius = 1.3 * scale
    if (!this.frustum.intersectsSphere(_s)) {
      this.culled++
      return false
    }
    const i = b.count++
    const c = Math.cos(yaw) * scale, s = Math.sin(yaw) * scale
    // column-major: rotation about y, uniform scale, then the position
    const e = b.matrix.array as Float32Array
    const o = i * 16
    e[o] = c; e[o + 1] = 0; e[o + 2] = -s; e[o + 3] = 0
    e[o + 4] = 0; e[o + 5] = scale * (1 + (seed - 0.5) * CROWD_VARIETY.height * 2); e[o + 6] = 0; e[o + 7] = 0
    e[o + 8] = s; e[o + 9] = 0; e[o + 10] = c; e[o + 11] = 0
    e[o + 12] = x; e[o + 13] = y; e[o + 14] = z; e[o + 15] = 1
    const f = frameAt(baked.spans[clip], t)
    const a = b.anim.array as Float32Array
    a[i * 4] = f.a
    a[i * 4 + 1] = f.b
    a[i * 4 + 2] = f.k
    a[i * 4 + 3] = legion
    const gl = b.glow.array as Float32Array
    gl[i * 3] = r
    gl[i * 3 + 1] = g
    gl[i * 3 + 2] = bl
    ;(b.fade.array as Float32Array)[i] = fade
    this.drawn++
    return true
  }

  /** End a frame: upload what changed and set the draw counts. */
  end(): void {
    for (const b of this.bandList()) {
      for (const m of b.meshes) {
        m.count = b.count
        m.visible = b.count > 0
      }
      if (b.count === 0) continue
      for (const [attr, size] of [[b.matrix, 16], [b.anim, 4], [b.glow, 3], [b.fade, 1]] as const) {
        attr.clearUpdateRanges()
        attr.addUpdateRange(0, b.count * size)
        attr.needsUpdate = true
      }
    }
  }

  private bandList(): Band[] {
    const out: Band[] = []
    for (const b of this.els.values()) out.push(...b.bands)
    return out
  }

  /** Compile every crowd shader now (menu warm-up) instead of when soldiers first appear. */
  async warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    const meshes = this.bandList().flatMap((b) => b.meshes)
    for (const m of meshes) m.visible = true
    try {
      // compileAsync: the GPU driver links the programs in the background (KHR_parallel_shader_compile),
      // so the menu keeps drawing instead of freezing for seconds on a phone
      await renderer.compileAsync(scene, camera)
    } finally {
      // (a match may have started meanwhile: only soldiers in use stay shown)
      for (const m of meshes) m.visible = m.count > 0
    }
  }

  clear(): void {
    for (const b of this.bandList()) {
      b.count = 0
      for (const m of b.meshes) m.visible = false
    }
  }

  info(): { baked: ElementId[]; drawn: number; near: number; far: number; culled: number; parts: number; tris: number; farTris: number; verts: number; vatBytes: number; frames: number } {
    const baked = ORDER.filter((id) => this.els.has(id))
    let parts = 0, tris = 0, farTris = 0, verts = 0, near = 0, far = 0, vatBytes = 0, frames = 0
    for (const b of this.els.values()) {
      vatBytes = Math.max(vatBytes, b.vatBytes)
      frames = Math.max(frames, ...Object.values(b.spans).map((sp) => sp.start + sp.frames))
      parts += b.bands[0].meshes.length
      tris = Math.max(tris, b.bands[0].tris)
      farTris = Math.max(farTris, b.bands[1].tris)
      verts = Math.max(verts, b.verts)
      near += b.bands[0].count
      far += b.bands[1].count
    }
    return { baked, drawn: this.drawn, near, far, culled: this.culled, parts, tris, farTris, verts, vatBytes, frames }
  }
}

// ---- the bake ----

interface Part {
  mesh: THREE.SkinnedMesh
  /** the source vertex of each crowd vertex */
  src: Uint32Array
  index: Uint32Array
  far: Uint32Array // the far level's triangles (the same vertices)
  first: number // first crowd vertex (its place in the texture)
  rest: Float32Array // rest position, normal, 4 bones and weights per kept vertex
  nrm: Float32Array
  skin: Uint16Array
  wt: Float32Array
  k: THREE.Matrix4[] // per bone this frame: world * bindInverse * boneMatrix * bind
}

async function bake(id: ElementId): Promise<Baked | null> {
  const cap = await loadCaptain(id)
  // (its own clips: a forge fighter's are fitted to its legs)
  const clips = cap?.clips ?? []
  if (!cap || clips.length === 0) return null
  const root = cap.root
  cap.animator.mixer.stopAllAction()
  const byName = new Map(clips.map((c) => [c.name, c]))
  const cut = CUTS[id][0]
  const punchSrc = byName.get(cut.clip)
  const source: Record<CrowdClip, THREE.AnimationClip | undefined> = {
    idle: byName.get('Kata_Kamae_Loop') ?? byName.get('Idle_Loop'),
    run: byName.get('Jog_Fwd_Loop'),
    punch: punchSrc ? THREE.AnimationUtils.subclip(punchSrc, 'crowd-punch', Math.round(cut.from * 30), Math.round(cut.to * 30), 30) : undefined,
    hit: byName.get('Hit_Head'),
    death: byName.get('Death01'),
    // look plan Step 29: walk and sprint so the feet match the ground speed, and a stumble for staggers
    walk: byName.get('Walk_Loop'),
    sprint: byName.get('Sprint_Loop'),
    stumble: byName.get('Hit_Chest') ?? byName.get('Hit_Head'),
  }
  for (const c of CROWD_CLIPS) if (!source[c]) return null

  // rest pose: simplify each part and keep only the vertices its triangles use
  const meshes: THREE.SkinnedMesh[] = []
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh || !m.geometry.index || m.name === 'lid_shells') return
    if (SKIP.test((m.material as THREE.Material).name)) return
    meshes.push(m)
    m.skeleton.pose()
  })
  root.updateMatrixWorld(true)
  const total = meshes.reduce((a, m) => a + m.geometry.index!.count / 3, 0)
  const parts: Part[] = []
  let verts = 0
  const v = new THREE.Vector3()
  for (const m of meshes) {
    const g = m.geometry
    const pos = g.getAttribute('position')
    const world = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) {
      m.getVertexPosition(i, v)
      v.applyMatrix4(m.matrixWorld)
      world[i * 3] = v.x
      world[i * 3 + 1] = v.y
      world[i * 3 + 2] = v.z
    }
    const plain = (name: string, size: number) => {
      const a = g.getAttribute(name)
      if (!a) return undefined
      const out = new Float32Array(a.count * size)
      for (let i = 0; i < a.count; i++) for (let k = 0; k < size; k++) out[i * size + k] = a.getComponent(i, k)
      return out
    }
    const si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight')
    const bones = m.skeleton.bones
    const major = bones.map((b, i) => {
      const hand = /^(thumb|index|middle|ring|pinky)_\d+_(l|r)$/.exec(b.name)
      const at = hand ? bones.findIndex((o) => o.name === `hand_${hand[2]}`) : -1
      return at >= 0 ? at : i
    })
    const groups = new Uint16Array(pos.count)
    for (let i = 0; i < pos.count; i++) {
      let best = 0
      for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, best)) best = k
      // fingers count as their hand: at crowd distance a hand is one shape (otherwise each finger's
      // bone keeps its own vertices and the hands alone take a quarter of the triangles)
      groups[i] = major[si.getComponent(i, best)] ?? si.getComponent(i, best)
    }
    const want = Math.max(12, Math.round(((g.index!.count / 3) * ARMY.crowdTris) / total))
    // simplified on the background workers (smoothness pass: ~2 s of a desktop's main thread while the menu was up)
    const r = await runLodJob({ input: { positions: world, index: g.index!.array, normals: plain('normal', 3), uvs: plain('uv', 2), uvGrid: CROWD_UV_GRID, groups }, target: want, maxCell: ARMY.crowdCell })
    if (r.index.length === 0) continue
    const remap = new Map<number, number>()
    const src: number[] = []
    const index = new Uint32Array(r.index.length)
    for (let i = 0; i < r.index.length; i++) {
      const old = r.index[i]
      let n = remap.get(old)
      if (n === undefined) {
        n = src.length
        remap.set(old, n)
        src.push(old)
      }
      index[i] = n
    }
    // the rest data of the kept vertices, read once (getComponent is slow and the attributes are quantized)
    const nrmA = g.getAttribute('normal')
    const rest = new Float32Array(src.length * 3), nrm = new Float32Array(src.length * 3)
    const skin = new Uint16Array(src.length * 4), wt = new Float32Array(src.length * 4)
    for (let j = 0; j < src.length; j++) {
      for (let k = 0; k < 3; k++) {
        rest[j * 3 + k] = pos.getComponent(src[j], k)
        nrm[j * 3 + k] = nrmA.getComponent(src[j], k)
      }
      for (let k = 0; k < 4; k++) {
        skin[j * 4 + k] = si.getComponent(src[j], k)
        wt[j * 4 + k] = sw.getComponent(src[j], k)
      }
    }
    // the far level: the near soldier simplified again (its own vertices, so the baked textures serve both)
    const pick = (a: ArrayLike<number> | undefined, size: number) => {
      if (!a) return undefined
      const out = new Float32Array(src.length * size)
      for (let j = 0; j < src.length; j++) for (let k = 0; k < size; k++) out[j * size + k] = a[src[j] * size + k]
      return out
    }
    const farWant = Math.max(8, Math.round(((g.index!.count / 3) * ARMY.farTris) / total))
    const far = (
      await runLodJob({
        input: { positions: pick(world, 3)!, index, normals: pick(plain('normal', 3), 3), uvs: pick(plain('uv', 2), 2), uvGrid: 2, groups: Uint16Array.from(src, (o) => groups[o]) },
        target: farWant,
        maxCell: ARMY.farCell,
      })
    ).index
    parts.push({ mesh: m, src: Uint32Array.from(src), index, far: far.length > 0 ? far : index, first: verts, rest, nrm, skin, wt, k: [] })
    verts += src.length
  }
  if (parts.length === 0) return null

  // play each clip and store every frame's skinned positions and normals
  const spans = {} as Record<CrowdClip, ClipSpan>
  const dur = {} as Record<CrowdClip, number>
  let frames = 0
  for (const c of CROWD_CLIPS) {
    const clip = source[c]!
    const loop = CROWD_LOOPS.includes(c)
    dur[c] = clip.duration
    spans[c] = { start: frames, frames: bakeFrames(clip.duration, loop), loop }
    frames += spans[c].frames
  }
  const rows = Math.ceil(verts / VAT_W)
  const height = frames * rows
  const posData = new Uint16Array(VAT_W * height * 4)
  const nrmData = new Uint16Array(VAT_W * height * 4)
  const mixer = new THREE.AnimationMixer(root)
  const bone = new THREE.Matrix4()
  const grips = new Float32Array(frames * GRIPS * 16)
  const gripBones: Record<string, THREE.Object3D | undefined> = {}
  for (const n of ['hand_r', 'hand_l', 'index_01_r', 'index_01_l', 'pinky_01_r', 'pinky_01_l', 'middle_01_r', 'middle_01_l', 'Head', 'neck_01']) gripBones[n] = root.getObjectByName(n) ?? undefined
  const toHalf = THREE.DataUtils.toHalfFloat
  for (const c of CROWD_CLIPS) {
    const clip = source[c]!
    const span = spans[c]
    // let the page breathe between clips (the bake runs while the menu is up)
    await new Promise((r) => setTimeout(r, 0))
    const action = mixer.clipAction(clip)
    mixer.stopAllAction()
    action.reset().play()
    action.setLoop(span.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity)
    action.clampWhenFinished = true
    for (let f = 0; f < span.frames; f++) {
      action.time = Math.min(clip.duration, f / ARMY.bakeFps)
      mixer.update(0)
      root.updateMatrixWorld(true)
      bakeGrips(gripBones, grips, (span.start + f) * GRIPS * 16)
      for (const part of parts) {
        const m = part.mesh
        m.skeleton.update()
        // per bone: world * bindInverse * boneMatrix * bind (so a vertex is one blended matrix away)
        const bm = m.skeleton.boneMatrices
        const nb = m.skeleton.bones.length
        const k = part.k
        for (let b = 0; b < nb; b++) {
          if (!k[b]) k[b] = new THREE.Matrix4()
          bone.fromArray(bm, b * 16)
          k[b].multiplyMatrices(m.matrixWorld, m.bindMatrixInverse).multiply(bone).multiply(m.bindMatrix)
        }
        const { rest, nrm, skin, wt } = part
        for (let j = 0; j < part.src.length; j++) {
          const x = rest[j * 3], y = rest[j * 3 + 1], z = rest[j * 3 + 2]
          const nx = nrm[j * 3], ny = nrm[j * 3 + 1], nz = nrm[j * 3 + 2]
          let px = 0, py = 0, pz = 0, qx = 0, qy = 0, qz = 0
          for (let q = 0; q < 4; q++) {
            const w = wt[j * 4 + q]
            if (w === 0) continue
            const e = k[skin[j * 4 + q]].elements
            px += w * (e[0] * x + e[4] * y + e[8] * z + e[12])
            py += w * (e[1] * x + e[5] * y + e[9] * z + e[13])
            pz += w * (e[2] * x + e[6] * y + e[10] * z + e[14])
            qx += w * (e[0] * nx + e[4] * ny + e[8] * nz)
            qy += w * (e[1] * nx + e[5] * ny + e[9] * nz)
            qz += w * (e[2] * nx + e[6] * ny + e[10] * nz)
          }
          const ql = Math.hypot(qx, qy, qz) || 1
          const vid = part.first + j
          const at = ((span.start + f) * rows + Math.floor(vid / VAT_W)) * VAT_W + (vid % VAT_W)
          posData[at * 4] = toHalf(px)
          posData[at * 4 + 1] = toHalf(py)
          posData[at * 4 + 2] = toHalf(pz)
          posData[at * 4 + 3] = toHalf(1)
          nrmData[at * 4] = toHalf(qx / ql)
          nrmData[at * 4 + 1] = toHalf(qy / ql)
          nrmData[at * 4 + 2] = toHalf(qz / ql)
          nrmData[at * 4 + 3] = toHalf(0)
        }
      }
    }
  }
  mixer.stopAllAction()
  mixer.uncacheRoot(root)
  const tex = (data: Uint16Array<ArrayBuffer>) => {
    const t = new THREE.DataTexture(data, VAT_W, height, THREE.RGBAFormat, THREE.HalfFloatType)
    t.magFilter = t.minFilter = THREE.NearestFilter
    t.generateMipmaps = false
    t.needsUpdate = true
    return t
  }
  const uniforms = { uVatPos: { value: tex(posData) }, uVatNrm: { value: tex(nrmData) }, uVatRows: { value: rows } }

  // per part: its vertex data once, then a mesh per level, each level with its own per-soldier attributes
  const bands: Band[] = [0, 1].map(() => {
    const matrix = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 16), 16)
    const anim = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4)
    const glow = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3)
    const fade = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY), 1)
    for (const a of [matrix, anim, glow, fade]) a.setUsage(THREE.DynamicDrawUsage)
    return { meshes: [], matrix, anim, glow, fade, count: 0, tris: 0 }
  })
  for (const part of parts) {
    const g = part.mesh.geometry
    const geo = new THREE.BufferGeometry()
    const copy = (name: string, size: number) => {
      const a = g.getAttribute(name)
      if (!a) return
      const arr = new Float32Array(part.src.length * size)
      for (let j = 0; j < part.src.length; j++) for (let k = 0; k < size; k++) arr[j * size + k] = a.getComponent(part.src[j], k)
      geo.setAttribute(name, new THREE.BufferAttribute(arr, size))
    }
    copy('position', 3)
    copy('normal', 3)
    copy('uv', 2)
    copy('color', g.getAttribute('color')?.itemSize ?? 3)
    const vid = new Float32Array(part.src.length)
    for (let j = 0; j < vid.length; j++) vid[j] = part.first + j
    geo.setAttribute('aVid', new THREE.BufferAttribute(vid, 1))
    const mat = crowdMaterial(part.mesh.material as THREE.MeshStandardMaterial)
    ;(mat as THREE.Material).userData.vat = uniforms
    bands.forEach((band, level) => {
      const lg = new THREE.BufferGeometry()
      for (const [name, attr] of Object.entries(geo.attributes)) lg.setAttribute(name, attr)
      lg.setAttribute('aAnim', band.anim)
      lg.setAttribute('aGlow', band.glow)
      lg.setAttribute('aFade', band.fade)
      const index = level === 0 ? part.index : part.far
      lg.setIndex(new THREE.BufferAttribute(index, 1))
      band.tris += index.length / 3
      // never culled by three.js: the soldiers are culled one by one in `add`
      lg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5)
      const mesh = new THREE.InstancedMesh(lg, mat, CAPACITY)
      mesh.instanceMatrix = band.matrix
      mesh.count = 0
      mesh.frustumCulled = false
      // far soldiers cast no shadow (a few pixels; the shadow map is about the fight near the camera)
      mesh.castShadow = level === 0
      mesh.receiveShadow = true
      if (level === 0) mesh.customDepthMaterial = depthMaterial(uniforms)
      mesh.visible = false
      mesh.name = `crowd-${id}-${level ? 'far' : 'near'}-${(mat as THREE.Material).name}`
      band.meshes.push(mesh)
    })
  }
  return { spans, dur, bands, verts, grips, vatBytes: (posData.byteLength + nrmData.byteLength) }
}

const _ga = new THREE.Vector3(), _gb = new THREE.Vector3(), _gc = new THREE.Vector3(), _gd = new THREE.Vector3()
const _gx = new THREE.Vector3(), _gy = new THREE.Vector3(), _gz = new THREE.Vector3(), _go = new THREE.Vector3()

/** Write one grip frame (x, y, z axes and origin, column-major) into `out` at `at`. */
function putFrame(out: Float32Array, at: number, o: THREE.Vector3, y: THREE.Vector3, zHint: THREE.Vector3): void {
  _gy.copy(y).normalize()
  _gz.copy(zHint).addScaledVector(_gy, -zHint.dot(_gy))
  if (_gz.lengthSq() < 1e-8) _gz.set(0, 0, 1).addScaledVector(_gy, -_gy.z)
  _gz.normalize()
  _gx.crossVectors(_gy, _gz)
  const e = [_gx.x, _gx.y, _gx.z, 0, _gy.x, _gy.y, _gy.z, 0, _gz.x, _gz.y, _gz.z, 0, o.x, o.y, o.z, 1]
  for (let k = 0; k < 16; k++) out[at + k] = e[k]
}

/** The three grip frames of the captain as posed now. */
function bakeGrips(b: Record<string, THREE.Object3D | undefined>, out: Float32Array, at: number): void {
  const pos = (o: THREE.Object3D | undefined, v: THREE.Vector3) => (o ? v.setFromMatrixPosition(o.matrixWorld) : v.set(0, 0, 0))
  for (const [side, k] of [['r', 0], ['l', 1]] as const) {
    const hand = pos(b[`hand_${side}`], _ga)
    const index = pos(b[`index_01_${side}`], _gb)
    const pinky = pos(b[`pinky_01_${side}`], _gc)
    const middle = pos(b[`middle_01_${side}`], _gd)
    // the grip runs pinky -> index (out of the thumb side), through the closed fist just past the knuckles
    const along = _go.copy(middle).sub(hand)
    const y = index.clone().sub(pinky)
    const o = index.clone().add(pinky).multiplyScalar(0.5).lerp(hand, 0.3).addScaledVector(along, 0.35)
    putFrame(out, at + k * 16, o, y, along)
  }
  const head = pos(b.Head, _ga)
  const neck = pos(b.neck_01, _gb)
  const up = _gc.copy(head).sub(neck).normalize()
  const top = head.clone().addScaledVector(up, 0.17)
  // a hat sits nearer level than the head tips (the jog leans the head well forward)
  up.lerp(_gx.set(0, 1, 0), 0.6)
  // forward: the hips' facing is +z in the bake; good enough for a round hat
  putFrame(out, at + 32, top, up, _gd.set(0, 0, 1))
}

/** The captain's material, reading the vertex from the baked textures (its own shader looks kept). */
const CROWD_MARKS = { value: new THREE.Vector4(0, 0, 0, 0) } // Vector4() starts with w = 1 (full frost)
const CROWD_RIM = { value: new THREE.Vector4(0, 0, 0, 0) }
const CROWD_WHOLE = { value: 1 }

function crowdMaterial(src: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const mat = src.clone()
  const prev = src.onBeforeCompile
  const key = src.customProgramCacheKey()
  mat.onBeforeCompile = (sh, r) => {
    prev.call(src, sh, r)
    Object.assign(sh.uniforms, mat.userData.vat)
    // the captain's per-captain layers (Steps 22, 24, 27) read their own uniforms; the crowd keeps fixed ones,
    // never the baked template captain's: no marks, no team rim / flash, whole (it fades through aFade instead)
    if (sh.uniforms.uMarks) sh.uniforms.uMarks = CROWD_MARKS
    if (sh.uniforms.uTeamRim) sh.uniforms.uTeamRim = CROWD_RIM
    if (sh.uniforms.uCapFade) sh.uniforms.uCapFade = CROWD_WHOLE
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VAT_HEAD + 'attribute vec3 aGlow;\nattribute float aFade;\nvarying float vEbFade;\nvarying vec3 vEbGlow;\nvarying float ebLeg;\nvarying float vEbVar;')
      .replace('#include <beginnormal_vertex>', VAT_NRM)
      .replace('#include <begin_vertex>', VAT_POS + 'vEbGlow = aGlow;\nvEbFade = aFade;\nebLeg = aAnim.w;\nvEbVar = instanceMatrix[1][1] / max(1e-4, length(instanceMatrix[0].xyz));')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vEbGlow;\nvarying float vEbFade;\nvarying float ebLeg;\nvarying float vEbVar;\n' + (sh.fragmentShader.includes('float ebDither()') ? '' : DITHER_GLSL))
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vEbFade > 0.0 && ebDither() < vEbFade) discard;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + LEGION_FRAG + VARIETY_FRAG)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + LEGION_SURF)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vEbGlow;')
  }
  mat.customProgramCacheKey = () => key + '|crowd'
  return mat
}

/** Look plan Step 28.2: small differences between crowd soldiers, from a stable seed per soldier. */
export const CROWD_VARIETY = { height: 0.04, colour: 0.05 }
// the soldier's height ratio (1 ± 4%) is its seed: a ±5% colour shift from it, none at exactly 1 (the horde)
const VARIETY_FRAG = `
{
  float ebOn = step(0.0005, abs(vEbVar - 1.0));
  float ebH = fract(sin(vEbVar * 9187.31) * 4373.17);
  vec3 ebShift = vec3(ebH, fract(ebH * 7.31), fract(ebH * 3.17)) - 0.5;
  diffuseColor.rgb *= 1.0 + ebShift * ${(CROWD_VARIETY.colour * 2).toFixed(3)} * ebOn;
}`

function depthMaterial(uniforms: Record<string, THREE.IUniform>): THREE.MeshDepthMaterial {
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VAT_HEAD)
      .replace('#include <begin_vertex>', VAT_POS)
  }
  mat.customProgramCacheKey = () => 'crowd-depth'
  return mat
}
