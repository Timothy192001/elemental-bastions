// Many modules drawn as a few meshes. Everything with the same material is merged, and every triangle remembers which
// part of the fortress it belongs to, so a part can be taken out of the picture without a draw call of its own.
import * as THREE from 'three'

/** What stands whatever happens. */
export const FIXED = ''

interface Piece {
  part: string
  position: Float32Array
  normal: Int8Array
  uv: Float32Array
  color: Uint8Array
  index: Uint32Array
}

interface Bucket {
  material: THREE.Material
  name: string
  shadow: boolean
  pieces: Piece[]
  mesh: THREE.Mesh | null
  /** All triangles, and where each part's lie in it. */
  all: Uint32Array
  ranges: { part: string; from: number; count: number }[]
}

interface Fire {
  part: string
  at: THREE.Matrix4
}

const V = new THREE.Vector3()
const C = new THREE.Color()
const M = new THREE.Matrix4()
const SWAY = new THREE.Matrix4()
const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0)

export class Batch {
  private readonly buckets = new Map<string, Bucket>()
  private readonly fires: Fire[] = []
  private fireShape: { geometry: THREE.BufferGeometry; material: THREE.Material } | null = null
  private flames: THREE.InstancedMesh | null = null
  private readonly hidden = new Set<string>()
  triangles = 0

  /** Takes in every mesh under `root` (which has no parent), moved by `at`. Meshes under an object in `skip` are left alone. */
  addTree(root: THREE.Object3D, at: THREE.Matrix4, part: string, chunk: string, o: { skip?: readonly THREE.Object3D[]; fires?: boolean } = {}): void {
    root.updateMatrixWorld(true)
    const visit = (obj: THREE.Object3D): void => {
      if (o.skip?.includes(obj)) return
      const mesh = obj as THREE.Mesh
      if (mesh.isMesh) this.addMesh(mesh, new THREE.Matrix4().multiplyMatrices(at, mesh.matrixWorld), part, chunk, o.fires ?? true)
      for (const c of obj.children) visit(c)
    }
    visit(root)
  }

  private addMesh(mesh: THREE.Mesh, at: THREE.Matrix4, part: string, chunk: string, fires: boolean): void {
    const material = mesh.material as THREE.Material
    const many = mesh as THREE.InstancedMesh
    if (!many.isInstancedMesh) {
      this.add(mesh.geometry, material, at, part, chunk, mesh.castShadow)
      return
    }
    const flame = material.name === 'fort-flame'
    if (flame && !this.fireShape) this.fireShape = { geometry: mesh.geometry.clone(), material }
    for (let i = 0; i < many.count; i++) {
      many.getMatrixAt(i, M)
      const place = new THREE.Matrix4().multiplyMatrices(at, M)
      if (flame) {
        if (fires) this.fires.push({ part, at: place })
        continue
      }
      if (many.instanceColor) many.getColorAt(i, C)
      else C.set(0xffffff)
      this.add(mesh.geometry, material, place, part, chunk, mesh.castShadow, C)
    }
  }

  add(g: THREE.BufferGeometry, material: THREE.Material, at: THREE.Matrix4, part: string, chunk: string, shadow = true, tint?: THREE.Color): void {
    const key = `${material.uuid}|${chunk}|${shadow}`
    let b = this.buckets.get(key)
    if (!b) this.buckets.set(key, (b = { material, name: `${material.name}:${chunk}`, shadow, pieces: [], mesh: null, all: new Uint32Array(0), ranges: [] }))
    const { position: p, normal: n, uv, color } = g.attributes
    const count = p.count
    const piece: Piece = {
      part, position: new Float32Array(count * 3), normal: new Int8Array(count * 4), uv: new Float32Array(count * 2),
      color: new Uint8Array(count * 4), index: new Uint32Array(g.index ? g.index.count : count),
    }
    const turn = new THREE.Matrix3().getNormalMatrix(at)
    const [r, gr, bl] = tint ? [tint.r, tint.g, tint.b] : [1, 1, 1]
    for (let i = 0; i < count; i++) {
      V.fromBufferAttribute(p, i).applyMatrix4(at).toArray(piece.position, i * 3)
      V.set(n.getX(i), n.getY(i), n.getZ(i)).applyMatrix3(turn).normalize()
      piece.normal[i * 4] = Math.round(V.x * 127)
      piece.normal[i * 4 + 1] = Math.round(V.y * 127)
      piece.normal[i * 4 + 2] = Math.round(V.z * 127)
      piece.uv[i * 2] = uv ? uv.getX(i) : 0
      piece.uv[i * 2 + 1] = uv ? uv.getY(i) : 0
      piece.color[i * 4] = Math.min(255, (color ? color.getX(i) : 1) * r * 255)
      piece.color[i * 4 + 1] = Math.min(255, (color ? color.getY(i) : 1) * gr * 255)
      piece.color[i * 4 + 2] = Math.min(255, (color ? color.getZ(i) : 1) * bl * 255)
      piece.color[i * 4 + 3] = 255
    }
    for (let i = 0; i < piece.index.length; i++) piece.index[i] = g.index ? g.index.getX(i) : i
    b.pieces.push(piece)
  }

  /** Makes the meshes. `hide`: parts not shown to begin with. */
  finish(group: THREE.Group, hide: Iterable<string>): void {
    for (const part of hide) this.hidden.add(part)
    for (const b of this.buckets.values()) {
      const vertices = b.pieces.reduce((n, p) => n + p.uv.length / 2, 0)
      const position = new Float32Array(vertices * 3)
      const normal = new Int8Array(vertices * 4)
      const uv = new Float32Array(vertices * 2)
      const color = new Uint8Array(vertices * 4)
      b.all = new Uint32Array(b.pieces.reduce((n, p) => n + p.index.length, 0))
      // one part's triangles lie together
      b.pieces.sort((x, y) => (x.part < y.part ? -1 : x.part > y.part ? 1 : 0))
      let v = 0
      let at = 0
      for (const p of b.pieces) {
        position.set(p.position, v * 3)
        normal.set(p.normal, v * 4)
        uv.set(p.uv, v * 2)
        color.set(p.color, v * 4)
        for (let i = 0; i < p.index.length; i++) b.all[at + i] = p.index[i] + v
        const last = b.ranges.at(-1)
        if (last?.part === p.part) last.count += p.index.length
        else b.ranges.push({ part: p.part, from: at, count: p.index.length })
        v += p.uv.length / 2
        at += p.index.length
      }
      b.pieces.length = 0
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(position, 3))
      g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(normal, 4), 3, 0, true))
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
      g.setAttribute('color', new THREE.BufferAttribute(color, 4, true))
      g.setIndex(new THREE.BufferAttribute(new Uint32Array(b.all.length), 1))
      g.computeBoundingSphere()
      const mesh = new THREE.Mesh(g, b.material)
      mesh.name = b.name
      mesh.castShadow = b.shadow
      mesh.receiveShadow = true
      b.mesh = mesh
      group.add(mesh)
      this.fill(b)
    }
    if (this.fireShape && this.fires.length) {
      this.flames = new THREE.InstancedMesh(this.fireShape.geometry, this.fireShape.material, this.fires.length)
      this.flames.name = 'flames'
      this.flames.frustumCulled = false
      group.add(this.flames)
      this.sway(0)
    }
    this.count()
  }

  get drawCalls(): number {
    return this.buckets.size + (this.flames ? 1 : 0)
  }

  /** Shows some parts and hides others. */
  swap(show: string, hide: string): void {
    this.hidden.delete(show)
    this.hidden.add(hide)
    for (const b of this.buckets.values()) if (b.ranges.some((r) => r.part === show || r.part === hide)) this.fill(b)
    this.count()
  }

  private fill(b: Bucket): void {
    const g = b.mesh!.geometry
    const index = g.index!
    const to = index.array as Uint32Array
    let n = 0
    for (const r of b.ranges) {
      if (this.hidden.has(r.part)) continue
      to.set(b.all.subarray(r.from, r.from + r.count), n)
      n += r.count
    }
    index.needsUpdate = true
    g.setDrawRange(0, n)
  }

  private count(): void {
    let n = 0
    for (const b of this.buckets.values()) n += b.mesh!.geometry.drawRange.count / 3
    this.triangles = n + (this.fireShape && this.flames ? (this.flames.count * (this.fireShape.geometry.index?.count ?? 0)) / 3 : 0)
  }

  /** Fires leap and lean, each at its own pace. */
  sway(time: number): void {
    const f = this.flames
    if (!f) return
    for (let i = 0; i < this.fires.length; i++) {
      if (this.hidden.has(this.fires[i].part)) {
        f.setMatrixAt(i, NOWHERE)
        continue
      }
      const t = time + i * 7.31
      const up = 1 + 0.13 * Math.sin(t * 9.1) + 0.09 * Math.sin(t * 15.7 + 1)
      const wide = 1 - (up - 1) * 0.5
      SWAY.set(wide, 0.09 * Math.sin(t * 4.3), 0, 0, 0, up, 0, 0, 0, 0.07 * Math.cos(t * 3.7), wide, 0, 0, 0, 0, 1)
      f.setMatrixAt(i, SWAY.premultiply(this.fires[i].at))
    }
    f.instanceMatrix.needsUpdate = true
  }

  /** One more fire, `size` metres wide. Only once a module with a fire has been added. */
  fire(x: number, y: number, z: number, size: number, part: string): void {
    this.fires.push({ part, at: new THREE.Matrix4().makeScale(size, size, size).setPosition(x, y, z) })
  }

  dispose(): void {
    for (const b of this.buckets.values()) b.mesh?.geometry.dispose()
    this.fireShape?.geometry.dispose()
    this.flames?.dispose()
    this.buckets.clear()
  }
}
