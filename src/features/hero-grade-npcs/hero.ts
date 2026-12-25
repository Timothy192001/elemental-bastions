// The game's own hero, taken apart: the fighter's file as the city has it loaded, one entry per piece of clothing or body.
import type * as THREE from 'three'
import type { Captain } from '../../game/captain.ts'
import { BodyShape } from '../../game/gear-shape.ts'
import type { P3 } from './refit.ts'

/** One piece of the hero in one material, in the file's own pose. */
export interface Piece {
  part: string
  /** the name of the material it has on the hero (skin, eyes, hair, coat, under, leather, trim, wrap, metal, guard) */
  stuff: string
  count: number
  pos: Float32Array
  nor: Float32Array
  uv: Float32Array
  /** how open to the sky, 0..1 */
  open: Float32Array
  bones: (readonly (readonly [string, number])[])[]
  index: Uint32Array
}

export interface HeroPictures {
  skin: THREE.Texture
  skinNormal: THREE.Texture | null
  eyes: THREE.Texture
  hair: THREE.Texture
}

export interface Hero {
  pieces: readonly Piece[]
  pictures: HeroPictures
  shape: BodyShape
  joints: ReadonlyMap<string, P3>
  parents: ReadonlyMap<string, string>
  boneNames: readonly string[]
}

interface Marks { names: readonly string[]; of: ArrayLike<number> }

/** Reads a body the game made. Null when it is not one the gear and the townsfolk's skeleton can be fitted to. */
export function readHero(cap: Captain): Hero | null {
  const parts = cap.lod.parts()
  if (!parts.length) return null
  const shape = new BodyShape(parts)
  if (!shape.fits) return null
  const pieces: Piece[] = []
  const parents = new Map<string, string>()
  const pictures: Partial<HeroPictures> = {}
  let names: string[] = []
  for (const { mesh, geo } of parts) {
    const mat = mesh.material as THREE.MeshStandardMaterial
    if (mat.name === 'skin' && mat.map) {
      pictures.skin = mat.map
      pictures.skinNormal = mat.normalMap
    } else if ((mat.name === 'eyes' || mat.name === 'hair') && mat.map) pictures[mat.name] = mat.map
    const bones = mesh.skeleton.bones
    if (bones.length > names.length) names = bones.map((b) => b.name)
    for (const b of bones) if (b.parent && !parents.has(b.name)) parents.set(b.name, b.parent.name)
    const marks = geo.userData.parts as Marks | undefined
    if (marks) marks.names.forEach((name, i) => {
      const p = take(geo, bones, name, mat.name, (v) => marks.of[v] === i)
      if (p) pieces.push(p)
    })
    else {
      const p = take(geo, bones, mesh.name, mat.name, () => true)
      if (p) pieces.push(p)
    }
  }
  if (!pictures.skin || !pictures.eyes || !pictures.hair) return null
  return { pieces, pictures: { skinNormal: null, ...pictures } as HeroPictures, shape, joints: shape.joints, parents, boneNames: names }
}

function take(geo: THREE.BufferGeometry, bones: readonly THREE.Bone[], part: string, stuff: string, mine: (v: number) => boolean): Piece | null {
  const from = geo.index
  const { position, normal, uv, color, skinIndex, skinWeight } = geo.attributes
  if (!from || !position || !normal || !skinIndex) return null
  const at = new Map<number, number>()
  const index: number[] = []
  for (let i = 0; i < from.count; i += 3) {
    const t = [from.getX(i), from.getX(i + 1), from.getX(i + 2)]
    if (!t.every(mine)) continue
    for (const v of t) {
      let n = at.get(v)
      if (n === undefined) at.set(v, (n = at.size))
      index.push(n)
    }
  }
  if (!index.length) return null
  const count = at.size
  const p: Piece = { part, stuff, count, pos: new Float32Array(count * 3), nor: new Float32Array(count * 3), uv: new Float32Array(count * 2), open: new Float32Array(count).fill(1), bones: new Array(count), index: Uint32Array.from(index) }
  for (const [v, n] of at) {
    p.pos.set([position.getX(v), position.getY(v), position.getZ(v)], n * 3)
    p.nor.set([normal.getX(v), normal.getY(v), normal.getZ(v)], n * 3)
    if (uv) p.uv.set([uv.getX(v), uv.getY(v)], n * 2)
    if (color) p.open[n] = Math.min(1, (color.getX(v) + color.getY(v) + color.getZ(v)) / 3)
    const list: [string, number][] = []
    for (let k = 0; k < 4; k++) {
      const w = skinWeight.getComponent(v, k)
      if (w > 0.004) list.push([bones[skinIndex.getComponent(v, k)].name, w])
    }
    p.bones[n] = list
  }
  return p
}
