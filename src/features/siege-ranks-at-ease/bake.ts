// Puts the figures into the texture an element's soldiers are drawn from (crowd.ts), behind the pictures that are there: the
// same meshes, materials and shaders, only more pictures to choose from. A body that is not the soldier's changes nothing.
import * as THREE from 'three'
import type { ClipSpan } from '../../game/army.ts'
import { ARMY } from '../../game/army.ts'
import { GRIPS } from '../../game/crowd.ts'
import type { Baked } from '../ai-soldier-realism-armies/refit.ts'
import { FIGURES, FIGURE_IDS, PICTURES, type FigureId } from './rules.ts'

/** A body that can be put into picture `i` of a figure, its own place the origin. */
export interface Sitter {
  readonly root: THREE.Object3D
  pose(id: FigureId, i: number): void
}

/** A figure as crowd.ts knows a clip: its pictures, and the seconds it would play them in. */
export interface Clip {
  readonly span: ClipSpan
  readonly dur: number
}
export type Clips = Readonly<Record<FigureId, Clip>>

export interface Vat { uVatPos: { value: THREE.DataTexture }; uVatNrm: { value: THREE.DataTexture }; uVatRows: { value: number } }

/** WebGL 2 promises 2048 rows; every device that runs the game has 4096. */
export const TALLEST = 4096

/** The soldier's corners, and for each the bones behind it, found again in the body they were taken from. */
export interface Part { mesh: THREE.SkinnedMesh; first: number; from: Int32Array }

function partOf(geo: THREE.BufferGeometry, mesh: THREE.SkinnedMesh): Part | null {
  const vid = geo.getAttribute('aVid')
  const body = mesh.geometry
  if (!vid || !body.getAttribute('skinIndex') || !body.getAttribute('skinWeight')) return null
  const pairs = (['position', 'normal', 'uv'] as const).flatMap((n) => {
    const a = geo.getAttribute(n)
    const b = body.getAttribute(n)
    return a && b ? [[a, b] as const] : []
  })
  if (pairs.length < 2) return null
  // (crowd.ts copies place, facing and texture spot as they are)
  const word = (side: 0 | 1, i: number): string => {
    let w = ''
    for (const p of pairs) for (let k = 0; k < p[side].itemSize; k++) w += Math.fround(p[side].getComponent(i, k)) + ','
    return w
  }
  // (a few thousand of some forty thousand are wanted: one number tells most of them apart)
  const near = new Set<number>()
  for (let j = 0; j < vid.count; j++) near.add(Math.fround(pairs[0][0].getX(j)))
  const at = new Map<string, number>()
  for (let i = 0; i < pairs[0][1].count; i++) {
    if (!near.has(Math.fround(pairs[0][1].getX(i)))) continue
    const w = word(1, i)
    if (!at.has(w)) at.set(w, i)
  }
  const from = new Int32Array(vid.count)
  for (let j = 0; j < vid.count; j++) {
    const i = at.get(word(0, j))
    if (i === undefined) return null
    from[j] = i
  }
  return { mesh, first: vid.getX(0), from }
}

export function partsOf(b: Baked, root: THREE.Object3D): Part[] | null {
  const by = new Map<string, THREE.SkinnedMesh[]>()
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh || Array.isArray(m.material)) return
    const had = by.get(m.material.name)
    if (had) had.push(m)
    else by.set(m.material.name, [m])
  })
  const parts: Part[] = []
  for (const m of b.bands[0]?.meshes ?? []) {
    let part: Part | null = null
    for (const mesh of by.get((m.material as THREE.Material).name) ?? []) if ((part = partOf(m.geometry, mesh))) break
    if (!part) return null
    parts.push(part)
  }
  return parts.length ? parts : null
}

const BONE = new THREE.Matrix4()
const turns: THREE.Matrix4[] = []

/** The skin as the body stands now, into picture rows that begin at `at`. */
export function takeSkin(parts: readonly Part[], pos: Uint16Array, nrm: Uint16Array, at: number): void {
  const half = THREE.DataUtils.toHalfFloat
  for (const { mesh, first, from } of parts) {
    const { skeleton, geometry } = mesh
    const [P, N, S, W] = ['position', 'normal', 'skinIndex', 'skinWeight'].map((n) => geometry.getAttribute(n))
    skeleton.update()
    skeleton.bones.forEach((_, b) => {
      BONE.fromArray(skeleton.boneMatrices as Float32Array, b * 16)
      ;(turns[b] ??= new THREE.Matrix4()).multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse).multiply(BONE).multiply(mesh.bindMatrix)
    })
    for (let j = 0; j < from.length; j++) {
      const i = from[j]
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i)
      const u = N.getX(i), v = N.getY(i), w = N.getZ(i)
      let px = 0, py = 0, pz = 0, nx = 0, ny = 0, nz = 0
      for (let q = 0; q < 4; q++) {
        const s = W.getComponent(i, q)
        if (s === 0) continue
        const e = turns[S.getComponent(i, q)].elements
        px += s * (e[0] * x + e[4] * y + e[8] * z + e[12])
        py += s * (e[1] * x + e[5] * y + e[9] * z + e[13])
        pz += s * (e[2] * x + e[6] * y + e[10] * z + e[14])
        nx += s * (e[0] * u + e[4] * v + e[8] * w)
        ny += s * (e[1] * u + e[5] * v + e[9] * w)
        nz += s * (e[2] * u + e[6] * v + e[10] * w)
      }
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1
      const o = at + (first + j) * 4
      pos[o] = half(px)
      pos[o + 1] = half(py)
      pos[o + 2] = half(pz)
      pos[o + 3] = half(1)
      nrm[o] = half(nx / l)
      nrm[o + 1] = half(ny / l)
      nrm[o + 2] = half(nz / l)
    }
  }
}

/** Where the fists and the crown of the head are, for whatever is held or worn (crowd.ts `GRIPS`: x, y, z axes and place). */
export function takeGrips(bones: readonly (THREE.Object3D | undefined)[], out: Float32Array, at: number): void {
  const p = bones.map((b) => (b ? new THREE.Vector3().setFromMatrixPosition(b.matrixWorld) : new THREE.Vector3()))
  const put = (k: number, o: THREE.Vector3, up: THREE.Vector3, ahead: THREE.Vector3): void => {
    const y = up.normalize()
    const z = ahead.clone().addScaledVector(y, -ahead.dot(y))
    if (z.lengthSq() < 1e-8) z.set(0, 0, 1).addScaledVector(y, -y.z)
    z.normalize()
    const x = new THREE.Vector3().crossVectors(y, z)
    out.set([x.x, x.y, x.z, 0, y.x, y.y, y.z, 0, z.x, z.y, z.z, 0, o.x, o.y, o.z, 1], at + k * 16)
  }
  for (const k of [0, 1]) {
    const [hand, index, pinky, middle] = p.slice(k * 4, k * 4 + 4)
    const along = middle.clone().sub(hand)
    put(k, index.clone().add(pinky).multiplyScalar(0.5).lerp(hand, 0.3).addScaledVector(along, 0.35), index.clone().sub(pinky), along)
  }
  const up = p[8].clone().sub(p[9]).normalize()
  put(2, p[8].clone().addScaledVector(up, 0.17), up.lerp(new THREE.Vector3(0, 1, 0), 0.6), new THREE.Vector3(0, 0, 1))
}
export const HELD = ['r', 'l'].flatMap((s) => [`hand_${s}`, `index_01_${s}`, `pinky_01_${s}`, `middle_01_${s}`]).concat('Head', 'neck_01')

/**
 * Has `who` stand in every picture and puts them behind those `b` has. `breath` lets the page draw in between. Null, and
 * nothing changed, when the body is not the soldier's or there is no room.
 */
export async function takeFigures(b: Baked, who: Sitter, breath: () => Promise<void> = async () => {}): Promise<Clips | null> {
  const vat = (b.bands[0]?.meshes[0]?.material as THREE.Material | undefined)?.userData.vat as Vat | undefined
  const now = (): THREE.DataTexture[] => [vat!.uVatPos.value, vat!.uVatNrm.value]
  if (!vat || !now().every((t) => t?.image?.data instanceof Uint16Array)) return null
  who.root.updateMatrixWorld(true)
  const parts = partsOf(b, who.root)
  if (!parts) return null
  await breath()

  const { width } = now()[0].image
  const rows = vat.uVatRows.value
  const row = rows * width * 4
  const mine = [new Uint16Array(PICTURES * row), new Uint16Array(PICTURES * row)]
  const held = new Float32Array(PICTURES * GRIPS * 16)
  const bones = HELD.map((n) => who.root.getObjectByName(n))
  let n = 0
  for (const id of FIGURE_IDS) {
    for (let i = 0; i < FIGURES[id].pictures; i++, n++) {
      who.pose(id, i)
      who.root.updateMatrixWorld(true)
      takeSkin(parts, mine[0], mine[1], n * row)
      takeGrips(bones, held, n * GRIPS * 16)
      await breath()
    }
  }

  // all at once, behind whatever is there by now: somebody else may have added pictures of theirs meanwhile
  const old = now()
  const had = old[0].image.height / rows
  if ((had + PICTURES) * rows > TALLEST || vat.uVatRows.value !== rows) return null
  const [pos, nrm] = old.map((t, k) => {
    const d = new Uint16Array((had + PICTURES) * row)
    d.set(t.image.data as unknown as Uint16Array)
    d.set(mine[k], had * row)
    return d
  })
  ;[vat.uVatPos, vat.uVatNrm].forEach((u, k) => {
    const t = new THREE.DataTexture(k ? nrm : pos, width, (had + PICTURES) * rows, THREE.RGBAFormat, THREE.HalfFloatType)
    t.magFilter = t.minFilter = THREE.NearestFilter
    t.generateMipmaps = false
    t.needsUpdate = true
    u.value = t
    old[k].dispose()
  })
  const grips = new Float32Array((had + PICTURES) * GRIPS * 16)
  grips.set(b.grips)
  grips.set(held, had * GRIPS * 16)
  b.grips = grips
  b.vatBytes = pos.byteLength + nrm.byteLength

  let start = had
  return Object.fromEntries(FIGURE_IDS.map((id) => {
    const { pictures: frames, loop } = FIGURES[id]
    const clip: Clip = { span: { start, frames, loop }, dur: (loop ? frames : frames - 1) / ARMY.bakeFps }
    start += frames
    return [id, clip]
  })) as unknown as Clips
}
