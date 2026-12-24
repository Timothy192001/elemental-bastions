// The clothes and armour on the stands: the faction's own fighter, posed at ease, with the person taken out. Every suit is
// posed once on the processor and set down on its stand; all of them together are one mesh a material, so eight or so draw
// calls whatever hangs there. A suit that is being worn is left out of the triangle list.
import * as THREE from 'three'
import type { Captain } from '../../../game/captain.ts'
import { lodsReady } from '../../../game/captain.ts'
import { plainDesign } from '../../../game/character-design.ts'
import { wearGear } from '../../../game/gear.ts'
import { gameShelf, wearMotion } from '../../../game/motion-body.ts'
import { pickCharacter } from '../../../game/motion-cast.ts'
import { samplePose } from '../../../game/motion-clip.ts'
import { forgeBody, forgeManifest, forgeReady, forgeSources, forgeStatus, loadForge } from '../../../game/motion-loader.ts'
import { makePose } from '../../../game/motion-pose.ts'
import { dyeBody } from '../../../shop/looks.ts'
import { toElement, type FactionId } from '../../core/index.ts'
import { STARTER_OUTFITS, leaveOff } from '../../hero/index.ts'
import type { PlacedStand } from './plan.ts'
import { placed } from './pieces.ts'

/** What belongs to the person, not to the clothes. */
const PERSON = /^(Skin|Eyes|Hair|Brows|Lashes|HandWraps)/
/** The top of the stand's foot, where the boots are. */
const FOOT = 0.085

interface Sheet {
  material: THREE.MeshStandardMaterial
  position: number[]
  normal: number[]
  uv: number[]
  color: number[]
  /** Close by and far off: one triangle list a stand, over the same corners. */
  index: readonly [number[][], number[][]]
}

export interface Garments {
  group: THREE.Group
  /** Close by, everything on its stand. */
  triangles: number
  /** How high the hood's middle is over the ground: the stand's head goes there. */
  head: number
  /** `shown[i]`: whether stand `i` (in the order given) has its clothes on. */
  show: (shown: readonly boolean[]) => void
  /** Whether somebody is near enough to see the seams. */
  near: (close: boolean) => void
  dispose: () => void
}

/** Null when the fighter's files could not be had: the stands stay bare, and may ask again. */
export async function hangGarments(faction: FactionId, stands: readonly PlacedStand[], low: boolean): Promise<Garments | null> {
  const element = toElement(faction)
  await loadForge(false)
  const list = forgeStatus().characters
  const id = pickCharacter(list, element, 'foe') ?? pickCharacter(list, element, 'player')
  if (id === null || !(await forgeReady(id))) return null
  const cap = forgeBody(id, element)
  const shelf = await gameShelf()
  if (!cap || !shelf) return null
  try {
    const drive = wearMotion(cap, shelf, { id, sources: forgeSources(id), manifest: forgeManifest(id) })
    const clip = drive?.body.lib.named('Idle_Loop')
    if (!drive || !clip) return null
    await lodsReady(cap.root)
    noteParts(cap)
    const pose = makePose()
    samplePose(pose, clip.clip, 0)
    drive.body.write(pose)
    cap.root.updateMatrixWorld(true)
    return await bake(cap, faction, stands, low ? 2 : 1)
  } finally {
    wearGear(cap, plainDesign(), element)
    const bones = new Set<THREE.Skeleton>()
    cap.root.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) bones.add((o as THREE.SkinnedMesh).skeleton)
    })
    for (const s of bones) s.dispose()
  }
}

async function bake(cap: Captain, faction: FactionId, stands: readonly PlacedStand[], level: number): Promise<Garments> {
  const sheets = new Map<THREE.Material, Sheet>()
  let hood = 0
  for (const [i, at] of stands.entries()) {
    const { stand } = at
    // (undressed first: a dye is worked out from the clothes' own colour)
    wearGear(cap, plainDesign(), toElement(faction))
    if (stand.kind === 'armor') wearGear(cap, { ...plainDesign(), outfit: stand.outfit }, toElement(faction))
    else {
      const off = STARTER_OUTFITS[faction].leaveOff
      if (off.length) cap.lod.through(leaveOff(off))
    }
    dyeBody(cap, [stand.kind === 'robe' && stand.look && 'dye' in stand.look ? stand.look.dye : undefined])
    const place = placed(at.x, FOOT, at.z, 0, at.yaw)
    const corners: Corners = new Map()
    for (const far of [0, 1] as const) {
      cap.lod.set(level + far)
      const meshes: THREE.SkinnedMesh[] = []
      cap.root.traverse((o) => {
        const m = o as THREE.SkinnedMesh
        if (m.isSkinnedMesh && m.visible && m.name !== 'crowd' && m.name !== 'lid_shells') meshes.push(m)
      })
      for (const m of meshes) hood = Math.max(hood, take(m, i, far, stands.length, place, sheets, corners))
    }
    // (a few hundred thousand multiplications each: one a frame)
    await new Promise((r) => setTimeout(r, 0))
  }

  const group = new THREE.Group()
  group.name = 'quarters-garments'
  let triangles = 0
  const built = [...sheets.values()].filter((s) => s.position.length).map((s) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(s.position, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(s.normal, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(s.uv, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(s.color, 3))
    const all = s.index.map((lists) => lists.map((l) => Uint32Array.from(l)))
    const total = Math.max(...all.map((lists) => lists.reduce((n, l) => n + l.length, 0)))
    triangles += total / 3
    const index = new THREE.BufferAttribute(new Uint32Array(total), 1)
    g.setIndex(index)
    g.computeBoundingSphere()
    const mesh = new THREE.Mesh(g, s.material)
    mesh.name = `quarters-garment-${s.material.name}`
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
    return { mesh, index, all }
  })
  let shown: readonly boolean[] = stands.map(() => true)
  let far: 0 | 1 = 1
  const fill = (): void => {
    for (const { mesh, index, all } of built) {
      let n = 0
      all[far].forEach((l, i) => {
        if (!shown[i]) return
        ;(index.array as Uint32Array).set(l, n)
        n += l.length
      })
      index.needsUpdate = true
      mesh.geometry.setDrawRange(0, n)
      mesh.visible = n > 0
    }
  }
  fill()
  return {
    group, triangles, head: hood - 0.13,
    show(which) {
      shown = which
      fill()
    },
    near(close) {
      if (close === (far === 0)) return
      far = close ? 0 : 1
      fill()
    },
    dispose() {
      group.removeFromParent()
      for (const { mesh } of built) {
        mesh.geometry.dispose()
        // (its pictures belong to the fighter)
        ;(mesh.material as THREE.Material).dispose()
      }
    },
  }
}

/** Where a mesh's corners went, by its full shape's positions: both levels of a suit share them. */
type Corners = Map<unknown, Map<number, number>>

const V = new THREE.Vector3()
const N = new THREE.Vector3()

/** One mesh of the posed fighter, without the person, into its material's sheet. Gives back how high it reaches. */
function take(m: THREE.SkinnedMesh, stand: number, far: 0 | 1, stands: number, place: THREE.Matrix4, sheets: Map<THREE.Material, Sheet>, corners: Corners): number {
  const from = m.material as THREE.MeshStandardMaterial
  const g = m.geometry
  if (PERSON.test(from.name) || /^(skin|eyes|hair)/i.test(from.name) || !g.index) return 0
  let sheet = sheets.get(from)
  if (!sheet) {
    const lists = (): number[][] => Array.from({ length: stands }, () => [])
    const material = from.clone()
    material.name = from.name
    material.color.setRGB(1, 1, 1)
    material.vertexColors = true
    // (an empty sleeve and an empty hood show their inside)
    material.side = THREE.DoubleSide
    material.transparent = false
    sheets.set(from, (sheet = { material, position: [], normal: [], uv: [], color: [], index: [lists(), lists()] }))
  }
  const parts = (g.userData.parts ?? partsOf(m)) as { names: readonly string[]; of: ArrayLike<number> } | undefined
  const gone = parts?.names.map((n) => PERSON.test(n))
  const [pos, nor, uv, col] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('uv'), from.vertexColors ? g.getAttribute('color') : undefined]
  const [bone, weight] = [g.getAttribute('skinIndex'), g.getAttribute('skinWeight')]
  const mats = m.skeleton.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, m.skeleton.boneInverses[i]).multiply(m.bindMatrix).elements)
  const to = corners.get(pos) ?? new Map<number, number>()
  corners.set(pos, to)
  const e = new THREE.Matrix4()
  const turn = new THREE.Matrix3().setFromMatrix4(place)
  const { r, g: gr, b } = from.color
  const index = g.index.array
  let top = 0
  for (let i = 0; i < index.length; i += 3) {
    if (gone && parts && (gone[parts.of[index[i]]] || gone[parts.of[index[i + 1]]] || gone[parts.of[index[i + 2]]])) continue
    for (let k = 0; k < 3; k++) {
      const old = index[i + k]
      let at = to.get(old)
      if (at === undefined) {
        to.set(old, (at = sheet.position.length / 3))
        e.elements.fill(0)
        for (let j = 0; j < 4; j++) {
          const w = weight.getComponent(old, j)
          const src = w ? mats[bone.getComponent(old, j)] : undefined
          if (src) for (let q = 0; q < 16; q++) e.elements[q] += src[q] * w
        }
        V.fromBufferAttribute(pos, old).applyMatrix4(e)
        top = Math.max(top, V.y)
        V.applyMatrix4(place)
        N.fromBufferAttribute(nor, old).transformDirection(e).applyMatrix3(turn)
        sheet.position.push(V.x, V.y, V.z)
        sheet.normal.push(N.x, N.y, N.z)
        sheet.uv.push(uv ? uv.getX(old) : 0, uv ? uv.getY(old) : 0)
        sheet.color.push(r * (col ? col.getX(old) : 1), gr * (col ? col.getY(old) : 1), b * (col ? col.getZ(old) : 1))
      }
      sheet.index[far][stand].push(at)
    }
  }
  return top + FOOT
}

/** The names of a level's parts are kept on the full shape, whose corners it shares. */
const marks = new WeakMap<THREE.BufferAttribute | THREE.InterleavedBufferAttribute, unknown>()
function partsOf(m: THREE.SkinnedMesh): unknown {
  return marks.get(m.geometry.getAttribute('position') as THREE.BufferAttribute)
}
function noteParts(cap: Captain): void {
  for (const { geo } of cap.lod.parts()) if (geo.userData.parts) marks.set(geo.getAttribute('position') as THREE.BufferAttribute, geo.userData.parts)
}
