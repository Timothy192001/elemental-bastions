// Many copies of one thing in a few draw calls: one InstancedMesh for each part of each level, holding only the copies
// in view. Matrices go to the card only when who is drawn, or where, has changed.
import { DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Sphere, Vector3, type BufferGeometry } from 'three'
import type { LodLevel } from './config.ts'
import { trianglesOf, type CityShapes } from './levels.ts'

interface Bin {
  meshes: InstancedMesh[]
  matrix: InstancedBufferAttribute
  color: InstancedBufferAttribute | null
  /** Which copy sits in each place. */
  slots: Int32Array
  used: number
  /** Places filled last time: those past it are written anew. */
  held: number
  dirty: boolean
}

export interface BatchOptions {
  shapes: CityShapes
  /** Sixteen numbers a copy, as `Matrix4.toArray` gives them. */
  matrices: Float32Array
  /** Three numbers a copy, multiplied into the material's colour. */
  colors?: Float32Array | null
  cast: readonly [boolean, boolean, boolean]
  receive: boolean
  name: string
}

export class InstanceBatcher {
  readonly group = new Group()
  readonly count: number
  /** x, y, z and radius of each copy. */
  readonly bounds: Float32Array
  /** All of them together. */
  readonly bound = new Sphere()
  readonly triangles: readonly [number, number, number]
  /** Levels that cast; two levels drawn by one mesh cast alike. */
  readonly casts: readonly [boolean, boolean, boolean]
  private readonly bins: Bin[] = []
  /** The bin each level is drawn from. */
  private readonly binOf: (Bin | null)[] = []
  private readonly matrices: Float32Array
  private readonly colors: Float32Array | null
  private readonly moved: Uint8Array
  private readonly shape = new Sphere()
  private anyMoved = false
  private stale = false
  private readonly m = new Matrix4()
  private readonly v = new Vector3()

  constructor(options: BatchOptions) {
    const { shapes, matrices } = options
    if (matrices.length % 16 !== 0) throw new Error(`${options.name}: matrices need 16 numbers a copy`)
    this.count = matrices.length / 16
    this.matrices = matrices.slice()
    this.colors = options.colors ? options.colors.slice(0, this.count * 3) : null
    if (this.colors && this.colors.length < this.count * 3) throw new Error(`${options.name}: colours need 3 numbers a copy`)
    this.moved = new Uint8Array(this.count)
    this.bounds = new Float32Array(this.count * 4)
    this.group.name = options.name
    shapes[0].forEach((p, i) => {
      const s = sphereOf(p.geometry)
      if (i === 0) this.shape.copy(s)
      else this.shape.union(s)
    })

    // Levels that draw the same parts share a mesh.
    const casts: [boolean, boolean, boolean] = [options.cast[0], options.cast[1], options.cast[2]]
    shapes.forEach((parts, l) => {
      if (!parts?.length) {
        casts[l] = false
        this.binOf.push(null)
        return
      }
      const same = shapes.findIndex((s) => s === parts)
      if (same < l) {
        casts[l] = casts[same]
        this.binOf.push(this.binOf[same])
        return
      }
      const matrix = new InstancedBufferAttribute(new Float32Array(this.count * 16), 16).setUsage(DynamicDrawUsage) as InstancedBufferAttribute
      const color = this.colors ? (new InstancedBufferAttribute(new Float32Array(this.count * 3), 3).setUsage(DynamicDrawUsage) as InstancedBufferAttribute) : null
      const meshes = parts.map((p, i) => {
        const mesh = new InstancedMesh(p.geometry, p.material, 0)
        mesh.instanceMatrix = matrix
        mesh.instanceColor = color
        mesh.name = `${options.name}-${l}-${i}`
        if (p.depth) mesh.customDepthMaterial = p.depth
        mesh.castShadow = casts[l]
        mesh.receiveShadow = options.receive
        // The copies are chosen one by one here; the mesh as a whole is all over the city.
        mesh.frustumCulled = false
        mesh.matrixAutoUpdate = false
        mesh.visible = false
        this.group.add(mesh)
        return mesh
      })
      const bin: Bin = { meshes, matrix, color, slots: new Int32Array(this.count), used: 0, held: 0, dirty: false }
      this.bins.push(bin)
      this.binOf.push(bin)
    })
    this.casts = casts
    this.triangles = shapes.map((parts) => (parts ?? []).reduce((n, p) => n + trianglesOf(p.geometry), 0)) as [number, number, number]
    for (let i = 0; i < this.count; i++) this.measure(i)
    this.measureAll()
  }

  private measure(i: number): void {
    this.m.fromArray(this.matrices, i * 16)
    this.v.copy(this.shape.center).applyMatrix4(this.m)
    this.bounds[i * 4] = this.v.x
    this.bounds[i * 4 + 1] = this.v.y
    this.bounds[i * 4 + 2] = this.v.z
    this.bounds[i * 4 + 3] = this.shape.radius * this.m.getMaxScaleOnAxis()
  }

  private measureAll(): void {
    const b = this.bounds
    const lo = new Vector3(Infinity, Infinity, Infinity)
    const hi = new Vector3(-Infinity, -Infinity, -Infinity)
    for (let i = 0; i < b.length; i += 4) {
      lo.min(this.v.set(b[i], b[i + 1], b[i + 2]).subScalar(b[i + 3]))
      hi.max(this.v.set(b[i], b[i + 1], b[i + 2]).addScalar(b[i + 3]))
    }
    if (this.count === 0) this.bound.set(this.v.set(0, 0, 0), -1)
    else this.bound.set(lo.clone().add(hi).multiplyScalar(0.5), lo.distanceTo(hi) / 2)
  }

  /** Draw calls a frame if every level has a copy in view. */
  mostCalls(shadows: boolean): number {
    return this.bins.reduce((n, b) => n + b.meshes.reduce((k, m) => k + (shadows && m.castShadow ? 2 : 1) * callsOf(m), 0), 0)
  }

  /** Move a copy. */
  setMatrixAt(i: number, matrix: Matrix4): void {
    if (i < 0 || i >= this.count) throw new RangeError(`${this.group.name}: no copy ${i}`)
    matrix.toArray(this.matrices, i * 16)
    this.moved[i] = 1
    this.anyMoved = this.stale = true
    this.measure(i)
  }

  /** Bring `bound` up to date with copies that moved: before anything is culled by it. */
  follow(): void {
    if (this.stale) this.measureAll()
    this.stale = false
  }

  begin(): void {
    for (const b of this.bins) {
      b.used = 0
      b.dirty = false
    }
  }

  put(i: number, level: LodLevel): void {
    const b = this.binOf[level]
    if (!b) return
    const at = b.used++
    if (at < b.held && b.slots[at] === i && !this.moved[i]) return
    b.slots[at] = i
    b.dirty = true
    // Plain loops: `subarray` would leave an object behind for every copy.
    const to = b.matrix.array
    for (let k = 0, s = i * 16, d = at * 16; k < 16; k++) to[d + k] = this.matrices[s + k]
    if (b.color && this.colors) for (let k = 0; k < 3; k++) b.color.array[at * 3 + k] = this.colors[i * 3 + k]
  }

  /** Adds the draw calls made and the bytes sent to the card to `out`. */
  end(out: { calls: number; shadowCalls: number; uploaded: number }): void {
    for (const b of this.bins) {
      b.held = b.used
      if (b.dirty) {
        for (const a of [b.matrix, b.color]) {
          if (!a) continue
          a.clearUpdateRanges()
          a.addUpdateRange(0, b.used * a.itemSize)
          a.needsUpdate = true
          out.uploaded += b.used * a.itemSize * 4
        }
      }
      for (const mesh of b.meshes) {
        mesh.count = b.used
        mesh.visible = b.used > 0
        if (!mesh.visible) continue
        const calls = callsOf(mesh)
        out.calls += calls
        if (mesh.castShadow) out.shadowCalls += calls
      }
    }
    if (this.anyMoved) {
      this.moved.fill(0)
      this.anyMoved = false
    }
  }

  /** Lets go of the meshes; geometries and materials belong to whoever brought them. */
  dispose(): void {
    this.group.removeFromParent()
    for (const b of this.bins) for (const mesh of b.meshes) mesh.dispose()
    this.bins.length = 0
    this.binOf.length = 0
    this.group.clear()
  }
}

function sphereOf(g: BufferGeometry): Sphere {
  if (!g.boundingSphere) g.computeBoundingSphere()
  return g.boundingSphere ?? new Sphere()
}

const callsOf = (mesh: InstancedMesh): number => (Array.isArray(mesh.material) ? Math.max(1, mesh.geometry.groups.length) : 1)
