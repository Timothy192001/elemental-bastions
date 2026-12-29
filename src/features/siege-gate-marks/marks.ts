// The cracks, fire and frost of one siege's gate, on its doors and the span over them. They come from the siege's own breach
// looks (src/bases/siege/breach-visuals), which know the gate as a block as thick as the wall: that block's skin is left out
// here and drawn again piece by piece, with its own shader, so a mark goes up with the doors.
import * as THREE from 'three'
import type { BreachVisuals } from '../../bases/siege/breach-visuals/index.ts'
import { plumes } from '../../game/plumes.ts'
import { GATE, MARKS, iceLeft, piecesOf, type Piece } from './rules.ts'

/** What is read of the breach looks (private there; the test says so if it changes). */
interface Look {
  part: { id: string; kind: string; outX: number; outZ: number; box: { minX: number; maxX: number; minZ: number; maxZ: number } }
  index: number; x: number; z: number; half: number; thick: number; seatU: number; seed: number
  crack: number; char: number; heat: number; frost: number; fell: number
}
interface Pool { used: number; mode: ArrayLike<number>; part: ArrayLike<number>; at: Float32Array; wait: Float32Array; scale: Float32Array; dirty: boolean; clinging(part: number): boolean }
export interface Breaches {
  group: THREE.Group
  height: number
  looks: Look[]
  skin: { geo: THREE.InstancedBufferGeometry; mat: THREE.ShaderMaterial; look: THREE.InstancedBufferAttribute; mesh: THREE.Mesh }
  ice: { pool: Pool; draw(): void }
  rnd(): number
  grow(l: Look): void
  burn(l: Look, heat: number): void
  chill(l: Look): void
}

/** `CLING` in breach-visuals/debris.ts: ice that has grown on a part. */
export const CLING = 5

const VERTEX: readonly (readonly [string, string])[] = [
  ['attribute vec3 aFace;', 'attribute vec3 aFace;\n  attribute vec4 iCut; // from, to (m up the gate), then how much is left of a height and how far it is up'],
  ['vec3 p = position * vec3(iSize.x, iSize.y, iSize.z) +', 'vec3 p = vec3(position.x * iSize.x, mix(iCut.x, iCut.y, position.y), position.z * iSize.z) +'],
  ['p.x * c + p.z * s, p.y,', 'p.x * c + p.z * s, p.y * iCut.z + iCut.w,'],
]
// (a standing gate has no gap: that number carries the grain)
const FRAGMENT: readonly (readonly [string, string])[] = [
  ['if (abs(vP.x) < vSize.w) discard;', ''],
  ['vec2 q = (p - at) / r;', 'vec2 q = (p - at) * vec2(vSize.w, 1.0) / r;'],
]

function rewrite(code: string, by: typeof VERTEX): string {
  for (const [old, now] of by) {
    if (!code.includes(old)) throw new Error(`the breach skin's shader has changed: ${old}`)
    code = code.replace(old, now)
  }
  return code
}

export class GateMarks {
  readonly mesh: THREE.Mesh
  readonly pieces: Piece[]
  /** How far the doors are drawn up, 0-1. */
  open = 0
  private readonly geo = new THREE.InstancedBufferGeometry()
  private readonly look: THREE.InstancedBufferAttribute
  private readonly cut: THREE.InstancedBufferAttribute
  private readonly gate: Look
  private readonly undo: (() => void)[] = []

  /** `door`: the doors' own mesh, which the siege squashes up under the span (its `scale.y` and `position.y`). */
  constructor(private readonly b: Breaches, private readonly door: THREE.Object3D) {
    const gate = b.looks.find((l) => l.part.kind === 'gate')
    if (!gate) throw new Error('a siege without a gate')
    this.gate = gate
    const { skin } = b
    const mat = new THREE.ShaderMaterial().copy(skin.mat) as THREE.ShaderMaterial
    // (the same uniforms, not copies: time and light are set there)
    mat.uniforms = skin.mat.uniforms
    mat.vertexShader = rewrite(skin.mat.vertexShader, VERTEX)
    mat.fragmentShader = rewrite(skin.mat.fragmentShader, FRAGMENT)
    mat.customProgramCacheKey = () => 'eb-gate-marks'

    this.pieces = piecesOf(b.height, gate.thick)
    const n = this.pieces.length
    const attr = (size: number, name: string): THREE.InstancedBufferAttribute => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size)
      this.geo.setAttribute(name, a)
      return a
    }
    for (const name of ['position', 'aFace']) this.geo.setAttribute(name, skin.geo.getAttribute(name).clone())
    const at = attr(4, 'iAt')
    const size = attr(4, 'iSize')
    const seat = attr(2, 'iSeat')
    this.look = attr(4, 'iLook').setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute
    this.cut = attr(4, 'iCut').setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute
    const { outX, outZ } = gate.part
    this.pieces.forEach((p, i) => {
      at.setXYZW(i, gate.x + outX * p.out, 0, gate.z + outZ * p.out, Math.atan2(outX, outZ))
      size.setXYZW(i, gate.half, b.height, p.deep, p.grain)
      seat.setXY(i, gate.seatU, gate.seed)
      this.cut.setXYZW(i, p.from, p.to, 1, 0)
    })
    this.geo.instanceCount = n
    // (visible from the start: made ready behind the loading screen; an untouched piece draws nothing)
    this.mesh = new THREE.Mesh(this.geo, mat)
    this.mesh.name = 'siege-gate-marks'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = skin.mesh.renderOrder
    this.mesh.userData.noAO = true
    b.group.add(this.mesh)

    this.take('grow', (own) => (l) => {
      const { pool } = b.ice
      const fresh = l === gate && !pool.clinging(l.index)
      own.call(b, l)
      if (fresh) this.nearer(pool)
    })
    this.take('burn', (own) => (l, heat) => (l === gate && l.fell < 0 ? this.burn(heat) : own.call(b, l, heat)))
    // (cold air has nothing to run down while the doors are up)
    this.take('chill', (own) => (l) => {
      if (l !== gate || this.open < MARKS.iceGone) own.call(b, l)
    })
  }

  private take<K extends 'grow' | 'burn' | 'chill'>(name: K, make: (own: Breaches[K]) => Breaches[K]): void {
    const { b } = this
    const mine = (b[name] = make(b[name]))
    // (they are the class's own functions: without ours on the object they are back)
    this.undo.push(() => {
      if (b[name] === mine) delete (b as Partial<Breaches>)[name]
    })
  }

  /** The ice that has just grown, from the wall's face to the doors'. */
  private nearer(pool: Pool): void {
    const { index, part } = this.gate
    for (let i = 0; i < pool.used; i++) {
      if (pool.mode[i] !== CLING || pool.part[i] !== index) continue
      pool.at[i * 3] -= part.outX * MARKS.ice
      pool.at[i * 3 + 2] -= part.outZ * MARKS.ice
    }
    pool.dirty = true
  }

  /** After the breach looks' own step, each frame. Allocates nothing. */
  follow(): void {
    const { b, gate, door } = this
    // a fallen gate is theirs again: the pieces, the heap, the embers
    if (gate.fell >= 0) {
      this.geo.instanceCount = 0
      return
    }
    const left = door.scale.y
    const up = door.position.y
    // (0.8 is how much of the doors the siege draws up)
    this.open = Math.min(1, Math.max(0, (1 - left) / 0.8))
    // (straight into the buffers: broken numbers handed to a function are garbage, ten times a frame)
    const theirs = b.skin.look.array
    const look = this.look.array
    const cut = this.cut.array
    for (let k = 0; k < 4; k++) theirs[gate.index * 4 + k] = 0
    for (let i = 0; i < this.pieces.length; i++) {
      const o = i * 4
      look[o] = gate.crack
      look[o + 1] = gate.char
      look[o + 2] = gate.heat
      look[o + 3] = gate.frost
      if (!this.pieces[i].hung) continue
      cut[o + 2] = left
      cut[o + 3] = up
    }
    this.look.needsUpdate = this.cut.needsUpdate = true
    if (gate.frost > 0) this.melt(b.ice.pool)
  }

  /** Ice breaks off doors that go up, and grows again on doors that are shut. */
  private melt(pool: Pool): void {
    const { b, gate } = this
    const k = iceLeft(this.open)
    let news = false
    for (let i = 0; i < pool.used; i++) {
      if (pool.mode[i] !== CLING || pool.part[i] !== gate.index) continue
      const to = Math.max(0, Math.min(1, gate.frost * 1.6 - pool.wait[i])) * k
      if (Math.abs(to - pool.scale[i]) < 1e-4) continue
      pool.scale[i] = to
      news = true
    }
    if (!news) return
    pool.dirty = true
    b.ice.draw()
  }

  /** As the breach looks burn a wall, but out of the doors where they are, on both sides, and over the span. */
  private burn(heat: number): void {
    const p = plumes()
    if (!p) return
    const { b, gate: l, door } = this
    const { outX, outZ } = l.part
    const r = b.rnd()
    const reach = Math.min(1, 0.2 + l.char)
    const u = Math.max(-1, Math.min(1, l.seatU / l.half + (b.rnd() * 2 - 1) * reach)) * l.half
    const top = l.char > 0.6 && r < 0.45
    const side = b.rnd() < MARKS.yard ? -1 : 1
    const out = top ? (b.rnd() - 0.5) * l.thick : GATE.boards.out + side * (GATE.boards.deep + 0.2)
    const y = top ? b.height + GATE.span.over : b.rnd() * (b.height - GATE.span.under) * 0.8 * reach * door.scale.y + door.position.y
    const x = l.x + u * outZ + out * outX
    const z = l.z - u * outX + out * outZ
    if (r > 0.82) p.smoke(x, b.height + 0.8, z, 0, 2.4, 0, 2.6, 3, 0, 0x3d3733, 0.42 * heat, 1.2)
    else p.flame(x, y, z, outX * 0.5 * side, 2.6, outZ * 0.5 * side, 0.7, 1.4 + b.rnd() * 0.8, 0, 2, 2.4, heat)
  }

  dispose(): void {
    for (const f of this.undo) f()
    this.mesh.removeFromParent()
    this.geo.dispose()
    ;(this.mesh.material as THREE.Material).dispose()
  }
}

/** `siege-wall-damage` lays flat pictures of cracks before the wall's face, over the gateway too, where there is no face:
 *  those are left out, for the doors have marks of their own. Allocates nothing. */
export function clearDecals(mesh: THREE.InstancedMesh, box: Look['part']['box']): number {
  const m = mesh.instanceMatrix.array
  let n = 0
  for (let i = 0; i < mesh.count; i++) {
    const o = i * 16
    const x = m[o + 12]
    if (x < box.minX || x > box.maxX || Math.abs(m[o + 14] - box.minZ) > 0.2) continue
    for (let k = 0; k < 11; k++) m[o + k] = 0
    n++
  }
  return n
}

/** (types only: that these are the breach looks) */
export const breachesOf = (v: BreachVisuals): Breaches => v as unknown as Breaches
