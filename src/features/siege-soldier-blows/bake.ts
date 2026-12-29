// Takes an element's five blows down into the texture the crowd's soldiers are drawn from (crowd.ts), after what is there:
// the same meshes, materials and shaders, only more pictures to choose from. A body that is not the soldier's changes nothing.
import * as THREE from 'three'
import type { ClipSpan } from '../../game/army.ts'
import { ARMY } from '../../game/army.ts'
import { GRIPS } from '../../game/crowd.ts'
import type { ElementId } from '../../game/elements.ts'
import type { Baked } from '../ai-soldier-realism-armies/refit.ts'
import { BLOW, CHAIN, lasts, picturesOf } from './rules.ts'

/** A fighter who strikes on the spot, its place the origin. `step` -1: stands in the guard. */
export interface Striker {
  readonly root: THREE.Object3D
  pose(step: number, t: number, dt: number): void
}

/** One blow in the texture, in crowd.ts's own words: its pictures, and the seconds they are played in. */
export interface Blow {
  readonly span: ClipSpan
  readonly dur: number
}

interface Vat { uVatPos: { value: THREE.DataTexture }; uVatNrm: { value: THREE.DataTexture }; uVatRows: { value: number } }

interface Part {
  mesh: THREE.SkinnedMesh
  first: number
  rest: Float32Array
  nrm: Float32Array
  skin: Uint16Array
  weight: Float32Array
}

/** No phone takes a taller texture for granted (WebGL 2 promises 2048; every one that runs the game has 4096). */
const TALLEST = 4096
const TICK = 1 / 60

/** What crowd.ts copied of a vertex as it was, as one word. */
const wordOf = (g: THREE.BufferGeometry, i: number): string => {
  const p = g.getAttribute('position')
  const n = g.getAttribute('normal')
  const uv = g.getAttribute('uv')
  const r = Math.fround
  return `${r(p.getX(i))},${r(p.getY(i))},${r(p.getZ(i))},${r(n.getX(i))},${r(n.getY(i))},${r(n.getZ(i))}${uv ? `,${r(uv.getX(i))},${r(uv.getY(i))}` : ''}`
}

/** The bones behind each of the soldier's vertices, found again in the body they were taken from. */
function partOf(geo: THREE.BufferGeometry, mesh: THREE.SkinnedMesh): Part | null {
  const vid = geo.getAttribute('aVid')
  const from = mesh.geometry
  const index = from.getAttribute('skinIndex')
  const share = from.getAttribute('skinWeight')
  if (!vid || !index || !share || !from.getAttribute('normal') || !geo.getAttribute('uv') !== !from.getAttribute('uv')) return null
  const n = vid.count
  // (a few thousand of some forty thousand are wanted: one number tells most of them apart)
  const near = new Set<number>()
  const place = geo.getAttribute('position')
  for (let j = 0; j < n; j++) near.add(Math.fround(place.getX(j)))
  const at = new Map<string, number>()
  const all = from.getAttribute('position')
  for (let i = 0; i < all.count; i++) {
    if (!near.has(Math.fround(all.getX(i)))) continue
    const w = wordOf(from, i)
    if (!at.has(w)) at.set(w, i)
  }
  const out: Part = { mesh, first: vid.getX(0), rest: new Float32Array(n * 3), nrm: new Float32Array(n * 3), skin: new Uint16Array(n * 4), weight: new Float32Array(n * 4) }
  const normal = from.getAttribute('normal')
  for (let j = 0; j < n; j++) {
    const i = at.get(wordOf(geo, j))
    if (i === undefined) return null
    for (let k = 0; k < 3; k++) {
      out.rest[j * 3 + k] = all.getComponent(i, k)
      out.nrm[j * 3 + k] = normal.getComponent(i, k)
    }
    for (let k = 0; k < 4; k++) {
      out.skin[j * 4 + k] = index.getComponent(i, k)
      out.weight[j * 4 + k] = share.getComponent(i, k)
    }
  }
  return out
}

function partsOf(b: Baked, root: THREE.Object3D): Part[] | null {
  const bodies: THREE.SkinnedMesh[] = []
  root.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh && !Array.isArray((o as THREE.SkinnedMesh).material)) bodies.push(o as THREE.SkinnedMesh)
  })
  const parts: Part[] = []
  for (const m of b.bands[0].meshes) {
    const { name } = m.material as THREE.Material
    let part: Part | null = null
    for (const mesh of bodies) if ((mesh.material as THREE.Material).name === name && (part = partOf(m.geometry, mesh))) break
    if (!part) return null
    parts.push(part)
  }
  return parts.length ? parts : null
}

const BONE = new THREE.Matrix4()
const turns: THREE.Matrix4[] = []

/** The skin as the body stands now, into picture rows that begin at `at` (numbers, four a vertex). */
function takeSkin(parts: readonly Part[], pos: Uint16Array, nrm: Uint16Array, at: number): void {
  const half = THREE.DataUtils.toHalfFloat
  for (const p of parts) {
    const { mesh, rest, skin, weight } = p
    const { skeleton } = mesh
    skeleton.update()
    for (let b = 0; b < skeleton.bones.length; b++) {
      BONE.fromArray(skeleton.boneMatrices as Float32Array, b * 16)
      ;(turns[b] ??= new THREE.Matrix4()).multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse).multiply(BONE).multiply(mesh.bindMatrix)
    }
    for (let j = 0; j < rest.length / 3; j++) {
      const x = rest[j * 3], y = rest[j * 3 + 1], z = rest[j * 3 + 2]
      const u = p.nrm[j * 3], v = p.nrm[j * 3 + 1], w = p.nrm[j * 3 + 2]
      let px = 0, py = 0, pz = 0, nx = 0, ny = 0, nz = 0
      for (let q = 0; q < 4; q++) {
        const s = weight[j * 4 + q]
        if (s === 0) continue
        const e = turns[skin[j * 4 + q]].elements
        px += s * (e[0] * x + e[4] * y + e[8] * z + e[12])
        py += s * (e[1] * x + e[5] * y + e[9] * z + e[13])
        pz += s * (e[2] * x + e[6] * y + e[10] * z + e[14])
        nx += s * (e[0] * u + e[4] * v + e[8] * w)
        ny += s * (e[1] * u + e[5] * v + e[9] * w)
        nz += s * (e[2] * u + e[6] * v + e[10] * w)
      }
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1
      const o = at + (p.first + j) * 4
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

/** Where the fists and the head are, as crowd.ts keeps them for whatever is held (`GRIPS`: three frames of 16 numbers). */
class Hold {
  private readonly bones: (THREE.Object3D | undefined)[]
  private readonly p = Array.from({ length: 10 }, () => new THREE.Vector3())
  constructor(root: THREE.Object3D) {
    const n = (s: string): string[] => [`hand_${s}`, `index_01_${s}`, `pinky_01_${s}`, `middle_01_${s}`]
    this.bones = [...n('r'), ...n('l'), 'Head', 'neck_01'].map((b) => root.getObjectByName(b))
  }

  take(out: Float32Array, at: number): void {
    const { p } = this
    this.bones.forEach((b, i) => (b ? p[i].setFromMatrixPosition(b.matrixWorld) : p[i].set(0, 0, 0)))
    for (let k = 0; k < 2; k++) {
      const [hand, index, pinky, middle] = p.slice(k * 4, k * 4 + 4)
      const along = middle.clone().sub(hand)
      const o = index.clone().add(pinky).multiplyScalar(0.5).lerp(hand, 0.3).addScaledVector(along, 0.35)
      this.put(out, at + k * 16, o, index.clone().sub(pinky), along)
    }
    const up = p[8].clone().sub(p[9]).normalize()
    const top = p[8].clone().addScaledVector(up, 0.17)
    this.put(out, at + 32, top, up.lerp(new THREE.Vector3(0, 1, 0), 0.6), new THREE.Vector3(0, 0, 1))
  }

  private put(out: Float32Array, at: number, o: THREE.Vector3, up: THREE.Vector3, ahead: THREE.Vector3): void {
    const y = up.normalize()
    const z = ahead.clone().addScaledVector(y, -ahead.dot(y))
    if (z.lengthSq() < 1e-8) z.set(0, 0, 1).addScaledVector(y, -y.z)
    z.normalize()
    const x = new THREE.Vector3().crossVectors(y, z)
    out.set([x.x, x.y, x.z, 0, y.x, y.y, y.z, 0, z.x, z.y, z.z, 0, o.x, o.y, o.z, 1], at)
  }
}

/**
 * Lets `who` strike the five blows of `el` and puts them behind the pictures `b` has. `breath` lets the page draw in between.
 * Null, and nothing changed, when the body is not the soldier's or there is no room.
 */
export async function takeBlows(b: Baked, el: ElementId, who: Striker, breath: () => Promise<void> = async () => {}): Promise<readonly Blow[] | null> {
  const vat = (b.bands[0]?.meshes[0]?.material as THREE.Material | undefined)?.userData.vat as Vat | undefined
  const old = vat && [vat.uVatPos.value, vat.uVatNrm.value]
  if (!vat || !old?.every((t) => t?.image?.data instanceof Uint16Array)) return null
  who.root.updateMatrixWorld(true)
  const parts = partsOf(b, who.root)
  if (!parts) return null
  await breath()

  const { width, height } = old[0].image
  const rows = vat.uVatRows.value
  const row = rows * width * 4
  const had = height / rows
  const blows: Blow[] = []
  let total = had
  for (let s = 0; s < CHAIN; s++) {
    const frames = picturesOf(el, s)
    blows.push({ span: { start: total, frames, loop: false }, dur: (frames - 1) / ARMY.bakeFps })
    total += frames
  }
  if (total * rows > TALLEST) return null
  const [pos, nrm] = old.map((t) => {
    const d = new Uint16Array(total * row)
    d.set(t.image.data as unknown as Uint16Array)
    return d
  })
  const grips = new Float32Array(total * GRIPS * 16)
  grips.set(b.grips)

  const hold = new Hold(who.root)
  for (let s = 0; s < CHAIN; s++) {
    for (let t = 0; t < BLOW.settle; t += TICK) who.pose(-1, 0, TICK)
    await breath()
    const { start, frames } = blows[s].span
    const step = lasts(el, s) / (frames - 1)
    const parted = Math.ceil(step / TICK - 1e-6)
    for (let f = 0; f < frames; f++) {
      // (the first picture is the guard the blow comes out of)
      for (let q = 1; f && q <= parted; q++) who.pose(s, (f - 1 + q / parted) * step, step / parted)
      who.root.updateMatrixWorld(true)
      takeSkin(parts, pos, nrm, (start + f) * row)
      hold.take(grips, (start + f) * GRIPS * 16)
      await breath()
    }
  }

  // all at once: from the next picture on (somebody else may have put another texture there meanwhile: then theirs stays)
  if (vat.uVatPos.value !== old[0] || vat.uVatNrm.value !== old[1]) return null
  ;[vat.uVatPos, vat.uVatNrm].forEach((u, i) => {
    const t = new THREE.DataTexture(i ? nrm : pos, width, total * rows, THREE.RGBAFormat, THREE.HalfFloatType)
    t.magFilter = t.minFilter = THREE.NearestFilter
    t.generateMipmaps = false
    t.needsUpdate = true
    u.value = t
    old[i].dispose()
  })
  b.grips = grips
  b.vatBytes = pos.byteLength + nrm.byteLength
  return blows
}
