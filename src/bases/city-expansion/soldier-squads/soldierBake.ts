// The faction's own hero, in battle armour and under arms, turned into a soldier that can be drawn by the hundred: one mesh
// in four levels of detail, its march and its stand at attention stored frame by frame in textures (no bones at run time),
// and every surface of the body in one texture array, so that a whole army is one material.
import * as THREE from 'three'
import { FACTION_IDS, type FactionId } from '../../core/index.ts'
import { createBaseHero, type BaseHeroOptions } from '../../hero/index.ts'
import { normalizeDesign } from '../../../game/character-design.ts'
import { wearGear } from '../../../game/gear.ts'
import { DRILL } from './formationMarch.ts'
import { GRIP_HEIGHT, SQUAD_LOOKS, WORN, buildGear, paintArt, type GearPiece, type Holder } from './gear.ts'
import { simplifySteps, type Shape } from './simplify.ts'

export type SquadQuality = 'high' | 'low'

export const BAKE = {
  /** Frames of one stride (two steps), and of a slow breath at attention. */
  march: 32, stand: 12,
  /** Vertices per texture row. */
  width: 1024,
  /** Triangles of the body per level. */
  tris: { high: [13000, 5000, 1100, 420], low: [7500, 3200, 900, 320] },
  /** ... and of what is carried. */
  gear: { high: [3400, 1100, 240, 90], low: [2200, 700, 180, 80] },
  /** Pixels per surface in the texture array. */
  surface: { high: 512, low: 256 },
} as const

export interface BakedSoldier {
  readonly faction: FactionId
  readonly quality: SquadQuality
  /** Each level's own geometry; they share their vertices. */
  readonly levels: readonly THREE.BufferGeometry[]
  readonly triangles: readonly number[]
  readonly vertices: number
  readonly positions: THREE.DataTexture
  readonly normals: THREE.DataTexture
  readonly rows: number
  /** rgb colour + alpha; normal tilt xy, roughness, metalness */
  readonly colors: THREE.DataArrayTexture
  readonly details: THREE.DataArrayTexture
  /** Metres covered by one stride of the walk. */
  readonly strideLength: number
  readonly bytes: number
  dispose(): void
}

/** What is left out: too small to be seen under a hood, or bent where they cannot be. */
const LEAVE = /lid_shells|lash|_lid$|nail/i
/** How much a surface is looked at: a face more than a boot sole. */
const WORTH: Readonly<Record<string, number>> = { skin: 1.6, eyes: 6, hair: 1.5, coat: 1.8, gear_metal: 1.2, gear_cloth: 0.7, leather: 0.6, under: 0.6 }

interface Part {
  mesh: THREE.SkinnedMesh
  first: number
  src: Uint32Array
  index: Uint32Array[]
  rest: Float32Array
  nrm: Float32Array
  skin: Uint16Array
  wt: Float32Array
}

const breathe = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

const baked = new Map<string, Promise<BakedSoldier | null>>()

/** The soldier of a faction, made once and shared; null when the fighter's files cannot be had (asking again tries again). */
export function bakeSoldier(faction: FactionId, quality: SquadQuality, options: BaseHeroOptions = {}): Promise<BakedSoldier | null> {
  const key = `${faction}|${quality}`
  let p = baked.get(key)
  if (!p) {
    p = make(faction, quality, options, () => baked.delete(key)).catch((e) => {
      console.warn('soldier squads: the soldier could not be made', faction, e)
      return null
    })
    baked.set(key, p)
    void p.then((b) => {
      if (!b) baked.delete(key)
    })
  }
  return p
}

async function make(faction: FactionId, quality: SquadQuality, options: BaseHeroOptions, forget: () => void): Promise<BakedSoldier | null> {
  if (!FACTION_IDS.includes(faction)) return null
  const hero = await createBaseHero(faction, null, options)
  if (!hero) return null
  const el = hero.look.outfit.element, look = SQUAD_LOOKS[faction]
  const cap = hero.captain
  try {
    wearGear(cap, normalizeDesign({ outfit: 'battlegear', extras: ['pauldrons'] }), el, { plates: true, kit: null })
    hero.update(1 / 60, 0)

    // ---- the parts, at rest ----
    const meshes: THREE.SkinnedMesh[] = []
    hero.root.traverse((o) => {
      const m = o as THREE.SkinnedMesh
      if (m.isSkinnedMesh && m.visible && m.geometry.index && m.geometry.index.count > 0 && !LEAVE.test(m.name) && !LEAVE.test(matOf(m).name)) meshes.push(m)
    })
    if (!meshes.length) return null
    for (const m of meshes) m.skeleton.pose()
    hero.root.updateMatrixWorld(true)
    const rig = new Rig(meshes, hero.root)
    const head = headFrame(meshes, rig)
    const parts = await simplify(meshes, quality, head, look.hood)
    await breathe()
    let vertices = parts.reduce((n, p) => n + p.src.length, 0)
    const pieces = buildGear(look), light = await lighten(pieces, BAKE.gear[quality])
    const gear = pieces.map((piece, n): Carried => {
      const first = vertices
      vertices += piece.position.length / 3
      return { piece, first, index: light[n] }
    })

    // ---- the pictures ----
    const surfaces = [...new Set(meshes.map(matOf))]
    const plain = surfaces.length, coat = Math.max(0, surfaces.findIndex((m) => m.name === 'coat'))
    const { colors, details } = pictures(surfaces, BAKE.surface[quality], faction)
    await breathe()

    // ---- the movement ----
    const frames = BAKE.march + BAKE.stand, rows = Math.ceil(vertices / BAKE.width), height = rows * frames
    const pos = new Uint16Array(BAKE.width * height * 4), nrm = new Uint16Array(BAKE.width * height * 4)
    const film = new Film(parts, gear, rig, head, pos, nrm, rows)
    const strideLength = await march(hero, rig, film)
    rig.reset(meshes)
    for (let f = 0; f < BAKE.stand; f++) {
      const breath = Math.sin((f / BAKE.stand) * Math.PI * 2)
      rig.reset(meshes)
      rig.attention(breath)
      hero.root.updateMatrixWorld(true)
      rig.bearArms(breath * 0.004, 0)
      film.take(BAKE.march + f, 1, f / BAKE.stand)
    }

    // ---- one mesh ----
    const base = join(parts, gear, surfaces, plain, coat, vertices)
    const triangles: number[] = []
    const levels = BAKE.tris[quality].map((_, level) => {
      const list: number[] = []
      for (const p of parts) for (const i of p.index[level]) list.push(p.first + i)
      for (const g of gear) for (const i of g.index[level]) list.push(g.first + i)
      const geo = new THREE.BufferGeometry()
      for (const [name, a] of Object.entries(base)) geo.setAttribute(name, a)
      geo.setIndex(new THREE.BufferAttribute(vertices > 65535 ? new Uint32Array(list) : new Uint16Array(list), 1))
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.2, 0), 1.6)
      triangles.push(list.length / 3)
      return geo
    })
    const vat = (data: Uint16Array<ArrayBuffer>): THREE.DataTexture => {
      const t = new THREE.DataTexture(data, BAKE.width, height, THREE.RGBAFormat, THREE.HalfFloatType)
      t.magFilter = t.minFilter = THREE.NearestFilter
      t.needsUpdate = true
      return t
    }
    const positions = vat(pos), normals = vat(nrm)
    return {
      faction, quality, levels, triangles, vertices, positions, normals, rows, colors, details, strideLength,
      bytes: pos.byteLength * 2 + Math.round(BAKE.surface[quality] ** 2 * 4 * (plain + 2) * 2 * 1.34),
      dispose() {
        forget()
        for (const g of levels) g.dispose()
        for (const t of [positions, normals, colors, details]) t.dispose()
      },
    }
  } finally {
    // (the armour was cut for this body alone; the fighter's own shapes and pictures belong to everybody)
    wearGear(cap, normalizeDesign(null), el, { plates: true, kit: null })
    hero.dispose()
  }
}

const matOf = (m: THREE.Mesh): THREE.MeshStandardMaterial => (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial

// ---- the body's levels ----

/** Runs a long sum a few milliseconds at a time. */
async function gently<T>(steps: Generator<void, T>): Promise<T> {
  let t = performance.now()
  for (;;) {
    const s = steps.next()
    if (s.done) return s.value
    if (performance.now() - t > 9) {
      await breathe()
      t = performance.now()
    }
  }
}

async function simplify(meshes: readonly THREE.SkinnedMesh[], quality: SquadQuality, head: THREE.Matrix4, hooded: boolean): Promise<Part[]> {
  const v = new THREE.Vector3(), toHead = head.clone().invert()
  // the whole body in one go: the triangles go where they are missed most, whatever they are made of
  const total = meshes.reduce((n, m) => n + m.geometry.getAttribute('position').count, 0)
  const positions = new Float32Array(total * 3), uvs = new Float32Array(total * 2), normals = new Float32Array(total * 3), colors = new Float32Array(total * 3).fill(1), piece = new Uint16Array(total), worth = new Float32Array(total), index: number[] = []
  let first = 0
  const starts = meshes.map((mesh, n) => {
    const g = mesh.geometry, count = g.getAttribute('position').count, uv = g.getAttribute('uv'), c = g.getAttribute('color'), nm = g.getAttribute('normal'), name = matOf(mesh).name, start = first
    for (let i = 0; i < count; i++) {
      const o = first + i
      mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld)
      positions.set([v.x, v.y, v.z], o * 3)
      normals.set([nm.getX(i), nm.getY(i), nm.getZ(i)], o * 3)
      if (uv) uvs.set([uv.getX(i), uv.getY(i)], o * 2)
      if (c && /^gear/.test(name)) colors.set([c.getX(i), c.getY(i), c.getZ(i)], o * 3)
      piece[o] = n
      // (and a face most of all)
      worth[o] = (WORTH[name] ?? 1) * (name === 'skin' && positions[o * 3 + 1] > 1.5 && positions[o * 3 + 2] > 0.03 ? 40 : 1)
    }
    const list = g.index!.array
    // the back of the head is under the hood and would only come through it; hair that stands out of a hood is tucked away
    const out = (i: number): boolean => {
      v.fromArray(positions, (first + i) * 3).applyMatrix4(toHead)
      if (!tuck) return v.y > -0.09 && (v.z < -0.045 || (name === 'skin' && v.y > 0.1))
      return v.y > 0.135 - Math.max(0, -v.z) * 0.2 || Math.abs(v.x) > 0.088 || v.z < -0.11 || (v.z < 0.05 && v.y < 0)
    }
    const tuck = hooded && name === 'hair'
    for (let i = 0; i < list.length; i += 3) if ((name !== 'hair' && name !== 'skin') || (!out(list[i]) && !out(list[i + 1]) && !out(list[i + 2]))) index.push(first + list[i], first + list[i + 1], first + list[i + 2])
    first += count
    return start
  })
  const levels = await gently(simplifySteps({ positions, uvs, normals, colors, index, piece, worth }, BAKE.tris[quality], [0, 0.05, 0.16, 0.25]))
  const parts: Part[] = []
  let at = 0
  meshes.forEach((mesh, n) => {
    const from = starts[n], to = n + 1 < starts.length ? starts[n + 1] : total, place = new Map<number, number>(), src: number[] = []
    const lists = levels.map((all) => {
      const list: number[] = []
      for (let i = 0; i < all.length; i++) {
        const o = all[i]
        if (o < from || o >= to) continue
        let k = place.get(o)
        if (k === undefined) {
          place.set(o, (k = src.length))
          src.push(o - from)
        }
        list.push(k)
      }
      return Uint32Array.from(list)
    })
    if (!src.length) return
    const g = mesh.geometry, read = (name: string, size: number): Float32Array => {
      const a = g.getAttribute(name), out = new Float32Array(src.length * size)
      for (let j = 0; j < src.length; j++) for (let k = 0; k < size; k++) out[j * size + k] = a.getComponent(src[j], k)
      return out
    }
    const rest = read('position', 3), nrm = read('normal', 3)
    // a hood's dark lining lies close behind its cloth; with fewer triangles it would come through, so it steps back
    if (/wrap|under/.test(matOf(mesh).name)) for (let j = 0; j < src.length; j++) {
      const o = (from + src[j]) * 3
      v.fromArray(positions, o).applyMatrix4(toHead)
      if (v.y < -0.26 || Math.hypot(v.x, v.z) > 0.24 || v.x * normals[o] + Math.max(0, v.y) * normals[o + 1] + v.z * normals[o + 2] > 0) continue
      const back = 0.016 * Math.min(1, Math.max(0, (0.1 - v.z) / 0.05))
      for (let k = 0; k < 3; k++) rest[j * 3 + k] += nrm[j * 3 + k] * back
    }
    parts.push({ mesh, first: at, src: Uint32Array.from(src), index: lists, rest, nrm, skin: Uint16Array.from(read('skinIndex', 4)), wt: read('skinWeight', 4) })
    at += src.length
  })
  return parts
}

/** What is carried, in as many levels. */
async function lighten(pieces: readonly GearPiece[], targets: readonly number[]): Promise<Uint32Array[][]> {
  const all: Shape & { positions: number[]; uvs: number[]; colors: number[]; index: number[]; piece: number[] } = { positions: [], uvs: [], colors: [], index: [], piece: [] }
  const starts = pieces.map((p, n) => {
    const first = all.positions.length / 3
    for (const x of p.position) all.positions.push(x)
    for (const x of p.uv) all.uvs.push(x)
    for (const x of p.color) all.colors.push(x)
    for (const i of p.index) all.index.push(first + i)
    for (let i = 0; i < p.position.length / 3; i++) all.piece.push(n)
    return first
  })
  const levels = await gently(simplifySteps(all, targets))
  return pieces.map((_, n) => levels.map((l) => Uint32Array.from(l.filter((i) => all.piece[i] === n), (i) => i - starts[n])))
}

/** The middle of the skull as it stands at rest, sized so that a head 0.155 m wide is 1. */
function headFrame(meshes: readonly THREE.SkinnedMesh[], rig: Rig): THREE.Matrix4 {
  const box = new THREE.Box3(), v = new THREE.Vector3(), skin = meshes.find((m) => matOf(m).name === 'skin')
  if (skin) {
    const g = skin.geometry, si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), at = skin.skeleton.bones.findIndex((b) => b.name === 'Head')
    for (let i = 0; i < si.count; i++) {
      let w = 0
      for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === at) w += sw.getComponent(i, k)
      if (w > 0.95) box.expandByPoint(skin.getVertexPosition(i, v).applyMatrix4(skin.matrixWorld))
    }
  }
  if (box.isEmpty()) box.setFromCenterAndSize(rig.at('Head', v).clone().add(new THREE.Vector3(0, 0.09, 0.02)), new THREE.Vector3(0.155, 0.24, 0.2))
  const s = (box.max.x - box.min.x) / 0.155
  return new THREE.Matrix4().compose(new THREE.Vector3((box.max.x + box.min.x) / 2, box.max.y - 0.115 * s, box.max.z - 0.105 * s), new THREE.Quaternion(), new THREE.Vector3(s, s, s))
}

// ---- the arms ----

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3()
const _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _m = new THREE.Matrix4(), _n = new THREE.Matrix4()

/** The skeleton, and how its arms carry a spear and a shield whatever the rest of the body does. */
class Rig {
  readonly holders: Record<Holder, THREE.Matrix4> = { fist: new THREE.Matrix4(), arm: new THREE.Matrix4(), head: new THREE.Matrix4() }
  private readonly bones = new Map<string, THREE.Bone>()
  private readonly local = new Map<string, THREE.Quaternion>()
  private readonly headRest = new THREE.Matrix4()
  /** The hands' bones at rest, per side: wrist to middle knuckle, and little finger to first finger. */
  private readonly root: THREE.Object3D

  constructor(meshes: readonly THREE.SkinnedMesh[], root: THREE.Object3D) {
    this.root = root
    for (const m of meshes) for (const b of m.skeleton.bones) if (!this.bones.has(b.name)) {
      this.bones.set(b.name, b)
      this.local.set(b.name, b.quaternion.clone())
    }
    const head = this.bones.get('Head')
    if (head) this.headRest.copy(head.matrixWorld).invert()
  }

  at(name: string, out: THREE.Vector3): THREE.Vector3 {
    const b = this.bones.get(name)
    return b ? out.setFromMatrixPosition(b.matrixWorld) : out.set(0, 0, 0)
  }

  reset(meshes: readonly THREE.SkinnedMesh[]): void {
    for (const m of meshes) m.skeleton.pose()
    this.root.updateMatrixWorld(true)
  }

  /** Straight and proud: heels nearer together than at rest, chest out, breathing. */
  attention(breath: number): void {
    this.turn('spine_03', new THREE.Vector3(1, 0, 0), -0.05 - breath * 0.012)
    this.turn('neck_01', new THREE.Vector3(1, 0, 0), 0.03 + breath * 0.008)
  }

  /** Turns a bone about an axis of the world, its children with it. */
  private turn(name: string, axis: THREE.Vector3, angle: number): void {
    this.spin(name, _q.setFromAxisAngle(axis, angle))
  }

  private spin(name: string, by: THREE.Quaternion): void {
    const b = this.bones.get(name)
    if (!b?.parent) return
    b.parent.getWorldQuaternion(_r)
    // world' = by * parent * local  =>  local' = parent^-1 * by * parent * local
    b.quaternion.premultiply(_r).premultiply(by).premultiply(_r.invert())
    b.updateMatrixWorld(true)
  }

  /** Points `name` so that `child` lies in the direction `to`. */
  private aim(name: string, child: string, to: THREE.Vector3): void {
    const from = this.at(child, _d).sub(this.at(name, _e)).normalize()
    this.spin(name, new THREE.Quaternion().setFromUnitVectors(from, _e.copy(to).normalize()))
  }

  /**
   * `swing`: how far the spear arm moves with the step (m). `chest`: the shoulders' own height against rest.
   * Then `holders` says where the shaft, the shield and the head are.
   */
  bearArms(chest: number, swing: number): void {
    // shoulders as in the clip; from there down the arms are ours
    for (const s of ['l', 'r'] as const) {
      for (const n of [`upperarm_${s}`, `lowerarm_${s}`, `hand_${s}`, ...['thumb', 'index', 'middle', 'ring', 'pinky'].flatMap((f) => [1, 2, 3].map((k) => `${f}_0${k}_${s}`))]) {
        const b = this.bones.get(n), q = this.local.get(n)
        if (b && q) b.quaternion.copy(q)
      }
      this.bones.get(`clavicle_${s}`)?.updateMatrixWorld(true)
    }
    const grip = new THREE.Vector3(-0.32, GRIP_HEIGHT + chest, 0.24 + swing)
    // the shaft: upright, a little back over the shoulder
    const shaft = new THREE.Vector3(-0.02, 1, -0.045 + swing * 0.25).normalize()
    this.arm('r', grip, new THREE.Vector3(-0.6, -0.55, -0.6), shaft, new THREE.Vector3(0.25, 0, 1))
    this.holders.fist.makeBasis(..._basis(shaft, new THREE.Vector3(0, 0, 1))).setPosition(grip)
    // the shield: forearm level before the left side, face outward and forward
    const wrist = new THREE.Vector3(0.17, 1.14 + chest, 0.33 - swing * 0.3)
    this.arm('l', wrist, new THREE.Vector3(1, -0.7, -0.35), new THREE.Vector3(0.1, 1, 0.1).normalize(), new THREE.Vector3(-0.55, 0, 0.8))
    const elbow = this.at('lowerarm_l', new THREE.Vector3()), hand = this.at('hand_l', new THREE.Vector3())
    const along = hand.clone().sub(elbow), out = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), along).negate().normalize()
    if (out.x < 0) out.negate()
    out.y = 0.06
    out.normalize()
    const up = new THREE.Vector3(0, 1, 0)
    this.holders.arm.makeBasis(..._basis2(out, up)).setPosition(elbow.lerp(hand, 0.8).addScaledVector(out, 0.085).add(_a.set(0, -0.03, 0)))
    const head = this.bones.get('Head')
    if (head) this.holders.head.multiplyMatrices(head.matrixWorld, this.headRest)
  }

  /** Two bones to a fist closed round `axis` at `grip`, knuckles toward `front`, the elbow out toward `pole`. */
  private arm(s: 'l' | 'r', grip: THREE.Vector3, pole: THREE.Vector3, axis: THREE.Vector3, front: THREE.Vector3): void {
    const U = `upperarm_${s}`, L = `lowerarm_${s}`, H = `hand_${s}`
    const shoulder = this.at(U, new THREE.Vector3()), l1 = this.at(L, _a).distanceTo(shoulder), l2 = this.at(H, _b).distanceTo(_a)
    // the wrist stands behind the grip by the palm's length
    const palm = this.at(`middle_01_${s}`, _c).distanceTo(_b) * 0.95
    const z = front.clone().addScaledVector(axis, -front.dot(axis)).normalize()
    const side = new THREE.Vector3().crossVectors(axis, z).multiplyScalar(s === 'r' ? -1 : 1) // away from the palm
    const wrist = grip.clone().addScaledVector(z, -palm).addScaledVector(side, 0.028)
    const to = wrist.clone().sub(shoulder), d = Math.min(to.length(), (l1 + l2) * 0.985)
    to.normalize()
    const cos = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), bend = pole.clone().addScaledVector(to, -pole.dot(to)).normalize()
    const elbow = shoulder.clone().addScaledVector(to, l1 * cos).addScaledVector(bend, l1 * Math.sqrt(Math.max(0, 1 - cos * cos)))
    this.aim(U, L, elbow.clone().sub(shoulder))
    this.aim(L, H, wrist.clone().sub(this.at(L, new THREE.Vector3())))
    // the hand: its knuckle line along the shaft
    const fromAxis = this.at(`index_01_${s}`, new THREE.Vector3()).sub(this.at(`pinky_01_${s}`, _a)).normalize()
    const fromZ = this.at(`middle_01_${s}`, new THREE.Vector3()).sub(this.at(H, _a)).normalize()
    const by = quatOf(axis, z).multiply(quatOf(fromAxis, fromZ).invert())
    // most of the roll is the forearm's
    const fore = this.at(H, new THREE.Vector3()).sub(this.at(L, _a)).normalize()
    const roll = 2 * Math.atan2(by.x * fore.x + by.y * fore.y + by.z * fore.z, by.w), k = Math.atan2(Math.sin(roll), Math.cos(roll)) * 0.7
    this.spin(L, new THREE.Quaternion().setFromAxisAngle(fore, k))
    this.spin(H, by.multiply(new THREE.Quaternion().setFromAxisAngle(fore, -k)))
    // the fingers close
    const across = this.at(`index_01_${s}`, new THREE.Vector3()).sub(this.at(`pinky_01_${s}`, _a)).normalize()
    const sign = s === 'r' ? 1 : -1
    for (const f of ['index', 'middle', 'ring', 'pinky']) for (const [j, deg] of [[1, 68], [2, 82], [3, 52]]) this.turn(`${f}_0${j}_${s}`, across, (sign * deg * Math.PI) / 180)
    // and the thumb lies over them
    const over = this.at(`middle_02_${s}`, new THREE.Vector3()).addScaledVector(across, 0.02)
    for (const j of [1, 2]) this.aim(`thumb_0${j}_${s}`, `thumb_0${j + 1}_${s}`, over.clone().sub(this.at(`thumb_0${j}_${s}`, new THREE.Vector3())))
    this.turn(`thumb_03_${s}`, across, sign * 0.5)
  }
}

/** Axes with y along `y` and z as near to `z` as can be. */
function _basis(y: THREE.Vector3, z: THREE.Vector3): [THREE.Vector3, THREE.Vector3, THREE.Vector3] {
  const zz = z.clone().addScaledVector(y, -z.dot(y)).normalize()
  return [new THREE.Vector3().crossVectors(y, zz), y.clone(), zz]
}
/** Axes with z along `z` and y as near to `y` as can be. */
function _basis2(z: THREE.Vector3, y: THREE.Vector3): [THREE.Vector3, THREE.Vector3, THREE.Vector3] {
  const yy = y.clone().addScaledVector(z, -y.dot(z)).normalize()
  return [new THREE.Vector3().crossVectors(yy, z), yy, z.clone()]
}
const quatOf = (y: THREE.Vector3, z: THREE.Vector3): THREE.Quaternion => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(..._basis(y, z)))

// ---- the film ----

interface Carried {
  piece: GearPiece
  first: number
  index: Uint32Array[]
}

class Film {
  private readonly parts: readonly Part[]
  private readonly gear: readonly Carried[]
  private readonly rig: Rig
  private readonly head: THREE.Matrix4
  private readonly pos: Uint16Array
  private readonly nrm: Uint16Array
  private readonly rows: number
  /** The first frames again as numbers: the end of the stride is blended into its beginning. */
  private readonly matrices: THREE.Matrix4[] = []

  constructor(parts: readonly Part[], gear: readonly Carried[], rig: Rig, head: THREE.Matrix4, pos: Uint16Array, nrm: Uint16Array, rows: number) {
    this.parts = parts
    this.gear = gear
    this.rig = rig
    this.head = head
    this.pos = pos
    this.nrm = nrm
    this.rows = rows
  }

  /** Writes the body as it stands into a frame; `share` below 1 mixes it over what is there. `x`, `z`: where its feet are. */
  take(frame: number, share: number, phase: number, x = 0, z = 0): void {
    const k = this.matrices
    for (const p of this.parts) {
      const { mesh: m, rest, nrm, skin, wt } = p
      m.skeleton.update()
      const bm = m.skeleton.boneMatrices
      for (let b = 0; b < m.skeleton.bones.length; b++) (k[b] ??= new THREE.Matrix4()).multiplyMatrices(m.matrixWorld, m.bindMatrixInverse).multiply(_m.fromArray(bm, b * 16)).multiply(m.bindMatrix)
      for (let j = 0; j < p.src.length; j++) {
        const a = rest[j * 3], b = rest[j * 3 + 1], c = rest[j * 3 + 2], na = nrm[j * 3], nb = nrm[j * 3 + 1], nc = nrm[j * 3 + 2]
        let px = 0, py = 0, pz = 0, qx = 0, qy = 0, qz = 0
        for (let q = 0; q < 4; q++) {
          const w = wt[j * 4 + q]
          if (w === 0) continue
          const e = k[skin[j * 4 + q]].elements
          px += w * (e[0] * a + e[4] * b + e[8] * c + e[12])
          py += w * (e[1] * a + e[5] * b + e[9] * c + e[13])
          pz += w * (e[2] * a + e[6] * b + e[10] * c + e[14])
          qx += w * (e[0] * na + e[4] * nb + e[8] * nc)
          qy += w * (e[1] * na + e[5] * nb + e[9] * nc)
          qz += w * (e[2] * na + e[6] * nb + e[10] * nc)
        }
        this.put(frame, p.first + j, share, px - x, py, pz - z, qx, qy, qz)
      }
    }
    for (const { piece, first } of this.gear) {
      const m = _n.copy(this.rig.holders[piece.holder])
      if (piece.holder === 'head') {
        m.multiply(this.head)
        m.elements[12] -= x
        m.elements[14] -= z
      }
      const e = m.elements, P = piece.position, N = piece.normal, cloth = piece.worn === WORN.bearer && piece.look === 'art'
      for (let j = 0; j < P.length / 3; j++) {
        let a = P[j * 3], c = P[j * 3 + 2], na = N[j * 3], nb = N[j * 3 + 1]
        const b = P[j * 3 + 1], nc = N[j * 3 + 2]
        if (cloth) {
          // the banner stirs: a slow wave down it, more at the foot; both steps of a stride swing it
          const v = piece.uv[j * 2 + 1], t = phase * Math.PI * 2, w = t * 2 - v * 5 + a * 3
          c -= v * (0.05 + 0.07 * Math.sin(w)) + v * 0.02 * Math.sin(a * 14)
          a += v * 0.02 * Math.sin(t)
          nb += -v * 0.35 * Math.cos(w) * nc
          na += v * (0.28 * Math.cos(a * 14) + 0.21 * Math.cos(w)) * nc
        }
        this.put(frame, first + j, share, e[0] * a + e[4] * b + e[8] * c + e[12], e[1] * a + e[5] * b + e[9] * c + e[13], e[2] * a + e[6] * b + e[10] * c + e[14],
          e[0] * na + e[4] * nb + e[8] * nc, e[1] * na + e[5] * nb + e[9] * nc, e[2] * na + e[6] * nb + e[10] * nc)
      }
    }
  }

  private put(frame: number, v: number, share: number, x: number, y: number, z: number, nx: number, ny: number, nz: number): void {
    const { pos, nrm } = this, half = THREE.DataUtils.toHalfFloat, full = THREE.DataUtils.fromHalfFloat
    const at = ((frame * this.rows + Math.floor(v / BAKE.width)) * BAKE.width + (v % BAKE.width)) * 4
    const l = Math.hypot(nx, ny, nz) || 1, k = 1 - share
    nx /= l
    ny /= l
    nz /= l
    if (k > 0) {
      x = x * share + full(pos[at]) * k
      y = y * share + full(pos[at + 1]) * k
      z = z * share + full(pos[at + 2]) * k
      nx = nx * share + full(nrm[at]) * k
      ny = ny * share + full(nrm[at + 1]) * k
      nz = nz * share + full(nrm[at + 2]) * k
    }
    pos[at] = half(x)
    pos[at + 1] = half(y)
    pos[at + 2] = half(z)
    pos[at + 3] = 0x3c00
    nrm[at] = half(nx)
    nrm[at + 1] = half(ny)
    nrm[at + 2] = half(nz)
  }
}

/** Walks the hero until the gait has settled, finds one stride by its left foot, and films it. Gives the stride's length. */
async function march(hero: NonNullable<Awaited<ReturnType<typeof createBaseHero>>>, rig: Rig, film: Film): Promise<number> {
  const v = DRILL.pace, a = new THREE.Vector3(), b = new THREE.Vector3()
  const step = (dt: number): number => {
    hero.state.speed = v
    hero.root.position.z += v * dt
    hero.update(dt, 0)
    hero.root.updateMatrixWorld(true)
    return rig.at('foot_l', a).z - rig.at('foot_r', b).z
  }
  // from left foot forward to left foot forward again
  const DT = 1 / 120, marks: number[] = []
  let t = 0, was = 0
  for (let i = 0; i < 120 * 9 && marks.length < 6; i++) {
    const now = step(DT)
    t += DT
    if (was < 0 && now >= 0 && t > 2) marks.push(t - (DT * now) / Math.max(1e-6, now - was))
    was = now
    if (i % 90 === 0) await breathe()
  }
  const n = marks.length, period = n > 1 ? (marks[n - 1] - marks[0]) / (n - 1) : 1.1
  const blend = 5, N = BAKE.march
  for (let i = 0; i < N + blend; i++) {
    if (i > 0) step(period / N)
    const z = hero.root.position.z, phase = (i % N) / N
    // the arms are set as if the body stood at the origin
    hero.root.position.z = 0
    hero.root.updateMatrixWorld(true)
    const sway = Math.sin(phase * Math.PI * 2), lift = Math.cos(phase * Math.PI * 4)
    rig.bearArms(lift * 0.008, sway * 0.035)
    film.take(i % N, i < N ? 1 : 1 - (i - N + 0.5) / blend, phase)
    hero.root.position.z = z
    if (i % 4 === 3) await breathe()
  }
  hero.root.position.z = 0
  hero.root.updateMatrixWorld(true)
  return period * v
}

// ---- pictures and the mesh ----

function pixels(t: THREE.Texture | null, size: number, ctx: CanvasRenderingContext2D): Uint8ClampedArray | null {
  const img = t?.image as CanvasImageSource | undefined
  if (!img) return null
  ctx.clearRect(0, 0, size, size)
  ctx.drawImage(img, 0, 0, size, size)
  return ctx.getImageData(0, 0, size, size).data
}

/** Every material's colour and its surface as one layer each; then one for what has no picture (worn metal), one painted. */
function pictures(list: readonly THREE.MeshStandardMaterial[], size: number, faction: FactionId): { colors: THREE.DataArrayTexture; details: THREE.DataArrayTexture } {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  const layer = size * size * 4, color = new Uint8Array(layer * (list.length + 2)), detail = new Uint8Array(layer * (list.length + 2))
  const byte = (x: number): number => Math.max(0, Math.min(255, Math.round(x)))
  list.forEach((m, n) => {
    const c = pixels(m.map, size, ctx), at = n * layer
    if (c) {
      let r = 0, g = 0, b = 0, w = 1
      for (let i = 0; i < layer; i += 4) if (c[i + 3] > 200) {
        r += c[i]
        g += c[i + 1]
        b += c[i + 2]
        w++
      }
      // (what cannot be seen takes the middle colour, or strands of hair get black edges)
      for (let i = 0; i < layer; i += 4) {
        const seen = !m.alphaTest || c[i + 3] > 24
        color[at + i] = seen ? c[i] : r / w
        color[at + i + 1] = seen ? c[i + 1] : g / w
        color[at + i + 2] = seen ? c[i + 2] : b / w
        color[at + i + 3] = m.alphaTest ? c[i + 3] : 255
      }
    } else color.fill(255, at, at + layer)
    const nm = pixels(m.normalMap, size, ctx), scale = m.normalScale ?? new THREE.Vector2(1, 1)
    for (let i = 0; i < layer; i += 4) {
      detail[at + i] = nm ? byte((nm[i] - 127.5) * scale.x + 127.5) : 128
      detail[at + i + 1] = nm ? byte((nm[i + 1] - 127.5) * scale.y + 127.5) : 128
    }
    const rm = pixels(m.roughnessMap, size, ctx)
    for (let i = 0; i < layer; i += 4) detail[at + i + 2] = byte((rm ? rm[i + 1] : 255) * m.roughness)
    const mm = m.metalness > 0 ? pixels(m.metalnessMap, size, ctx) : null
    for (let i = 0; i < layer; i += 4) detail[at + i + 3] = byte((mm ? mm[i + 2] : 255) * m.metalness)
  })
  const plain = list.length * layer, art = plain + layer
  worn(color, detail, plain, size)
  paintArt(ctx, size, faction, false)
  const face = ctx.getImageData(0, 0, size, size).data
  paintArt(ctx, size, faction, true)
  const gilt = ctx.getImageData(0, 0, size, size).data
  for (let i = 0; i < layer; i += 4) {
    // painted wood is knocked about in battle; the banner's half is woven cloth
    const cloth = (i / 4) % size >= size / 2, tone = 0.55 + (color[plain + i] / 255) * 0.5, x = (i / 4) % size, y = Math.floor(i / 4 / size), k = (512 / size) * 1.4
    for (let q = 0; q < 3; q++) color[art + i + q] = byte(face[i + q] * tone)
    color[art + i + 3] = 255
    detail[art + i] = byte(cloth ? 128 + Math.sin(x * k) * 26 : 128 + (detail[plain + i] - 128) * 0.5)
    detail[art + i + 1] = byte(cloth ? 128 + Math.sin(y * k) * 26 : 128 + (detail[plain + i + 1] - 128) * 0.5)
    detail[art + i + 2] = byte(cloth ? 235 : gilt[i] > 128 ? detail[plain + i + 2] * 0.5 : 150)
    detail[art + i + 3] = cloth ? 0 : byte(gilt[i] * 0.85)
  }
  const array = (data: Uint8Array<ArrayBuffer>): THREE.DataArrayTexture => {
    const t = new THREE.DataArrayTexture(data, size, size, list.length + 2)
    t.format = THREE.RGBAFormat
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.magFilter = THREE.LinearFilter
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.anisotropy = 4
    t.needsUpdate = true
    return t
  }
  const colors = array(color)
  colors.colorSpace = THREE.SRGBColorSpace
  return { colors, details: array(detail) }
}

/** Hammered, scratched, tarnished: tone in the colour, dents in the tilt. It repeats without a seam. */
function worn(color: Uint8Array, detail: Uint8Array, at: number, size: number): void {
  const grid = (n: number, m: number, seed: number): ((x: number, y: number) => number) => {
    const g = Float32Array.from({ length: n * m }, (_, i) => {
      const s = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453
      return s - Math.floor(s)
    })
    return (x, y) => {
      const u = (x / size) * n, v = (y / size) * m, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j
      const s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), p = (q: number, w: number): number => g[(((w % m) + m) % m) * n + (((q % n) + n) % n)]
      return (p(i, j) * (1 - s) + p(i + 1, j) * s) * (1 - t) + (p(i, j + 1) * (1 - s) + p(i + 1, j + 1) * s) * t
    }
  }
  const dent = grid(14, 14, 1), wide = grid(4, 4, 2), line = grid(5, 90, 3), fine = grid(70, 70, 4)
  const h = (x: number, y: number): number => dent(x, y) * 1.4 + line(x, y) * 0.12 + fine(x, y) * 0.1
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = at + (y * size + x) * 4, tone = 0.8 + wide(x, y) * 0.14 + line(x, y) * 0.06 + fine(x, y) * 0.05
    const lit = Math.round(255 * Math.min(1, tone))
    color[i] = color[i + 1] = color[i + 2] = lit
    color[i + 3] = 255
    const k = (size / 256) * 90
    detail[i] = 128 + Math.max(-90, Math.min(90, (h(x - 1, y) - h(x + 1, y)) * k))
    detail[i + 1] = 128 + Math.max(-90, Math.min(90, (h(x, y - 1) - h(x, y + 1)) * k))
    detail[i + 2] = Math.round(255 * (0.72 + wide(x, y) * 0.2 + line(x, y) * 0.08))
    detail[i + 3] = 255
  }
}

/** What the shader needs to know of a surface: how soldiers differ in it. */
export const TELL = { plain: 0, skin: 1, cloth: 2, hair: 3 } as const

function join(parts: readonly Part[], gear: readonly Carried[], surfaces: readonly THREE.MeshStandardMaterial[], plain: number, coat: number, vertices: number): Record<string, THREE.BufferAttribute> {
  const position = new Float32Array(vertices * 3), normal = new Float32Array(vertices * 3), uv = new Float32Array(vertices * 2), color = new Float32Array(vertices * 3)
  // layer, roughness, metalness, who wears it * 8 + what it tells (+ 4: seen from its front only); and how far it lies under other cloth
  const surf = new Float32Array(vertices * 4), under = new Float32Array(vertices)
  const v2 = new THREE.Vector2()
  let coatTint = [1, 1, 1]
  for (const p of parts) {
    const m = matOf(p.mesh), g = p.mesh.geometry, c = g.getAttribute('color'), t = g.getAttribute('uv'), u = g.getAttribute('aUnder'), mapped = !!(m.map || m.normalMap)
    const tell = m.name === 'skin' ? TELL.skin : m.name === 'hair' ? TELL.hair : /coat|under|wrap|cloth/.test(m.name) ? TELL.cloth : TELL.plain
    const layer = mapped ? surfaces.indexOf(m) : plain
    const tint = m.color.toArray() as number[]
    if (m.name === 'coat') coatTint = tint
    for (let j = 0; j < p.src.length; j++) {
      const i = p.first + j, s = p.src[j]
      for (let k = 0; k < 3; k++) {
        position[i * 3 + k] = p.rest[j * 3 + k]
        normal[i * 3 + k] = p.nrm[j * 3 + k]
        color[i * 3 + k] = tint[k] * (m.vertexColors && c ? c.getComponent(s, k) : 1)
      }
      if (t && mapped) {
        v2.set(t.getX(s), t.getY(s))
        if (m.map?.matrixAutoUpdate) m.map.updateMatrix()
        if (m.map) v2.applyMatrix3(m.map.matrix)
        uv[i * 2] = v2.x
        uv[i * 2 + 1] = v2.y
      } else {
        // a piece without a picture is laid on the worn metal by its place on the body
        uv[i * 2] = (p.rest[j * 3] + p.rest[j * 3 + 2]) * 3
        uv[i * 2 + 1] = p.rest[j * 3 + 1] * 3
      }
      // hands have gaps where their wraps were
      const lined = m.side === THREE.FrontSide && m.name !== 'skin'
      surf.set([layer, mapped ? 1 : m.roughness * 1.15, mapped ? 1 : m.metalness, WORN.all * 8 + tell + (lined ? 4 : 0)], i * 4)
      if (u) under[i] = u.getX(s)
    }
  }
  for (const { piece, first } of gear) for (let j = 0; j < piece.position.length / 3; j++) {
    const i = first + j
    for (let k = 0; k < 3; k++) {
      position[i * 3 + k] = piece.position[j * 3 + k]
      normal[i * 3 + k] = piece.normal[j * 3 + k]
      color[i * 3 + k] = piece.color[j * 3 + k] * (piece.look === 'cloth' ? coatTint[k] : 1)
    }
    const own = piece.look !== 'plain', more = piece.look === 'cloth' ? 2 : 1
    uv[i * 2] = own ? piece.uv[j * 2] * more : (piece.position[j * 3] + piece.position[j * 3 + 2]) * 3
    uv[i * 2 + 1] = own ? piece.uv[j * 2 + 1] * more : piece.position[j * 3 + 1] * 3
    surf.set([piece.look === 'cloth' ? coat : piece.look === 'art' ? plain + 1 : plain, own ? 1 : piece.rough * 1.15, own ? 1 : piece.metal, piece.worn * 8 + (piece.look === 'cloth' ? TELL.cloth : TELL.plain)], i * 4)
  }
  const at = (a: Float32Array, n: number): THREE.BufferAttribute => new THREE.BufferAttribute(a, n)
  // (the texture's place of a vertex is its own number: gl_VertexID counts what is drawn, by index)
  return { position: at(position, 3), normal: at(normal, 3), uv: at(uv, 2), color: at(color, 3), aSurf: at(surf, 4), aUnder: at(under, 1), aVid: at(Float32Array.from({ length: vertices }, (_, i) => i), 1) }
}
