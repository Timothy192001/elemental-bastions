import * as THREE from 'three'
import { FACTION_COLORS, makeRng } from '../../bases/core/index.ts'
import type { SiegeMatch, Stage3Host } from '../../bases/integration/stage3/index.ts'
import type { Circle } from '../../bases/integration/stage3/ground.ts'
import { BANK, BOARD, nearest, relief, type TrenchSegment } from './plan.ts'
import { excavate } from './ground.ts'
import { archer, uniforms } from './archers.ts'

/** Linen weave and fibres running along the long axis of a timber. */
function grain(wood: boolean): THREE.DataTexture {
  const rng = makeRng(891)
  const size = 128, data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (x + size * y) * 4
    const line = y + 1.3 * Math.sin(0.098 * x + y * 0.13) + 0.35 * Math.sin(0.294 * x)
    const v = wood ? 179 + 28 * Math.sin(line * 1.473) + 18 * Math.cos(line * 4.27)
      : 205 + 13 * ((x & 1) + (y & 1)) - (Math.abs(y - 64) <= 2 ? 59 : 0)
    data[i] = data[i + 1] = data[i + 2] = v + rng() * 30
    data[i + 3] = 255
  }
  const map = new THREE.DataTexture(data, size, size)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  return map
}

/** Flattened sacks with gathered ends, a folded seam and a sag at the waist. */
function sack(): THREE.BufferGeometry {
  const p: number[] = [], uv: number[] = [], ix: number[] = [], colors: number[] = []
  for (let j = 0; j <= 4; j++) {
    const x = j / 4 - 0.5
    const end = j === 0 || j === 4
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4
      const y = Math.sin(a) * (end ? 0.18 : 0.54) - (j === 2 ? 0.055 : 0)
      const z = Math.cos(a) * (end ? 0.32 : 0.54)
      p.push(x, y, z)
      uv.push(x + 0.5, y * 0.88 + 0.5)
      const c = (end ? 0.66 : 1) * (0.8 + y * 0.4)
      colors.push(c, c, c)
      const b = j * 8 + k, n = j * 8 + (k + 1) % 8
      if (j) ix.push(b - 8, b, n, b - 8, n, n - 8)
      if (k >= 1 && k < 7 && end) {
        if (j) ix.push(32, n, b)
        else ix.push(0, b, n)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(ix)
  g.computeVertexNormals()
  return g
}

type Tier = ReturnType<Stage3Host['tier']>
type Piece = { matrix: THREE.Matrix4; color: THREE.Color }
class Parts extends Array<Piece> {
  put(x: number, y: number, z: number, yaw: number, w: number, h: number, d: number, color: number, tone: number, roll = 0): void {
    const matrix = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, yaw, roll, 'YXZ'))
    matrix.scale(new THREE.Vector3(w, h, d)).setPosition(x, y, z)
    this.push({ matrix, color: new THREE.Color(color).multiplyScalar(tone) })
  }
}

/** Repack from immutable transforms only when the camera moves several metres.
 * Near and distant archers partition the same list, including on a tier change. */
class Batch {
  readonly mesh: THREE.InstancedMesh
  private readonly poses: Float32Array
  private readonly dyes: Float32Array
  constructor(name: string, pieces: Parts, g: THREE.BufferGeometry, m: THREE.Material) {
    const mesh = this.mesh = new THREE.InstancedMesh(g, m, pieces.length)
    mesh.name = name
    mesh.receiveShadow = true
    for (let i = 0; i < pieces.length; i++) {
      mesh.setMatrixAt(i, pieces[i].matrix)
      mesh.setColorAt(i, pieces[i].color)
    }
    mesh.computeBoundingSphere()
    this.poses = mesh.instanceMatrix.array.slice() as Float32Array
    this.dyes = mesh.instanceColor!.array.slice() as Float32Array
  }
  show(x: number, z: number, min: number, max: number): void {
    const mesh = this.mesh
    const mat = mesh.instanceMatrix.array, dye = mesh.instanceColor!.array
    let n = 0
    for (let i = 0; i < this.poses.length; i += 16) {
      const dx = this.poses[i + 12] - x, dz = this.poses[i + 14] - z
      const d = dx * dx + dz * dz
      if (d < min * min || d >= max * max) continue
      for (let j = 0; j < 16; j++) mat[n * 16 + j] = this.poses[i + j]
      for (let j = 0; j < 3; j++) dye[n * 3 + j] = this.dyes[(i >> 4) * 3 + j]
      n++
    }
    mesh.count = n
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true
  }
}

export class Trenches {
  readonly root = new THREE.Group()
  readonly solid: Circle[] = []
  readonly clock = { value: 0 }
  private readonly restore: () => void
  private readonly wood: Batch
  private readonly soil: Batch
  private readonly near: Batch
  private readonly far: Batch
  private x = Infinity
  private z = Infinity
  private tier: Tier | null = null
  private time = 0

  constructor(m: SiegeMatch, h: Pick<Stage3Host, 'scene' | 'surfaceAt' | 'tier'>, readonly cuts: readonly TrenchSegment[]) {
    const wood = new Parts(), bags = new Parts(), soil = new Parts(), crew = new Parts()
    const rng = makeRng(m.o.seed + 165)
    const at = h.surfaceAt
    this.root.name = 'siege-bf-trench-lines'
    const stack = (a: number, b: number, yaw: number, dir: number, width: number, low: boolean) => {
      const y = at(a, b), sin = Math.sin(yaw), cos = Math.cos(yaw)
      this.solid.push({ x: a, z: b, r: 0.44 })
      // Earth packed against the lower course, with loose clods further out.
      for (let j = 0; j < 3; j++) {
        const d = dir * (0.33 + j * 0.38 + rng() * 0.23)
        const scale = 1 - j * 0.37
        soil.put(a + d * sin, y + 0.016, b + d * cos, yaw + rng() * 0.66, 0.83 * scale, (0.35 + rng() * 0.2) * scale,
          0.71 * scale, 0x734324, 0.68 + rng() * 0.54)
      }
      for (let j = 0; j < 3; j++) {
        if (j === 2 && (low || rng() < 0.17)) break
        const along = j === 1 ? 0.28 : 0
        const d = dir * (rng() * 0.065 - j * 0.062)
        bags.put(a + along * cos + d * sin, y + 0.223 + j * 0.207, b - along * sin + d * cos, yaw + rng() * 0.18 - 0.09,
          width * 1.13, 0.265, 0.59, 0xd6b67c, 0.76 + 0.28 * rng(), rng() * 0.1 - 0.05)
      }
    }
    for (let k = 0; k < cuts.length; k++) {
      const s = cuts[k], prev = cuts[k - 1]
      const dir = s.side === 'attacker' ? 1 : -1
      const yaw = -Math.atan2(s.uz, s.ux)
      const x = (t: number, d: number) => s.ax + t * s.ux - d * s.uz
      const z = (t: number, d: number) => s.az + t * s.uz + d * s.ux
      const pieces = Math.ceil(s.length / 0.35)
      const step = s.length / pieces
      for (let i = 0; i < pieces; i++) {
        const t = (i + 0.5) * step
        const a = x(t, 0), b = z(t, 0)
        wood.put(a, at(a, b) + BOARD - 0.06, b, yaw + 1.57 + rng() * 0.034, 1.19 + rng() * 0.08, 0.12,
          step - 0.024, 0x946339, 0.55 + 0.44 * rng())
      }
      const panels = Math.ceil(s.length / 1.48), span = s.length / panels
      for (let i = 0; i < panels; i++) for (const side of [-1, 1]) {
        const t = (i + 0.5) * span
        const a = x(t, side * 0.88), b = z(t, side * 0.88)
        // Do not board across a junction.
        if (nearest(a, b, cuts) < 0.67) continue
        const y = at(a, b)
        for (let j = 0; j < 3; j++) {
          wood.put(a, y - 0.56 + j * 0.27, b, yaw, span + 0.02, 0.255, 0.104, 0x89532c, 0.54 + j * 0.19 + rng() * 0.18)
        }
        wood.put(x(t, side * 0.78), y - 0.23, z(t, side * 0.78), yaw, 1.04 + rng() * 0.14, 0.135, 0.143, 0x59381f, 1, Math.PI / 2)
      }
      // An outside turn opens a wedge between the offset edges. Cap it
      // with a mitred panel and carry the sandbags around the same arc.
      if (prev && prev.bx === s.ax && prev.bz === s.az && prev.kind === s.kind) {
        const angle = Math.atan2(prev.ux * s.uz - prev.uz * s.ux, prev.ux * s.ux + prev.uz * s.uz)
        const outside = -Math.sign(angle)
        const middle = yaw + angle * 0.5
        const a = s.ax + Math.sin(middle) * 0.88 * outside
        const b = s.az + Math.cos(middle) * 0.88 * outside
        const span = 1.76 * Math.sin(Math.abs(angle) * 0.5)
        for (let j = 0; j < 3; j++) {
          wood.put(a, at(a, b) - 0.56 + j * 0.27, b, middle, span + 0.16, 0.255, 0.18, 0x795330, 0.58 + j * 0.16)
        }
        if (s.kind === 'bay' && dir === outside) {
          const length = BANK * Math.abs(angle)
          const n = Math.ceil(length / 0.8)
          for (let j = 0; j < n; j++) {
            const turn = yaw + (j + 0.5) * angle / n
            stack(s.ax + Math.sin(turn) * BANK * dir, s.az + Math.cos(turn) * BANK * dir, turn, dir, length / n, false)
          }
        }
      }
      if (s.kind === 'link') continue
      const count = Math.ceil(s.length / 0.8), width = s.length / count
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) * width
        const a = x(t, dir * BANK), b = z(t, dir * BANK)
        if (nearest(a, b, cuts) < 1.08) continue
        stack(a, b, yaw, dir, width, i % 5 === 2)
      }
      const men = Math.max(1, Math.round(s.length / 2.75))
      for (let i = 0; i < men; i++) {
        const t = (i + 0.43 + 0.14 * rng()) * s.length / men
        const a = x(t, dir * 0.19), b = z(t, dir * 0.19)
        const size = 0.96 + rng() * 0.065
        crew.put(a, at(a, b) + BOARD, b, (dir > 0 ? 0 : Math.PI) + yaw * 0.42 + rng() * 0.2 - 0.1,
          size, size, size, FACTION_COLORS[m.o[s.side]].main, 0.85 + rng() * 0.45)
      }
    }
    const soldiers = uniforms(this.clock)
    this.near = new Batch('Trench archers', crew, archer(false), soldiers)
    this.far = new Batch('Distant archers', crew, archer(true), soldiers)
    this.soil = new Batch('Spoil heaps', soil, new THREE.DodecahedronGeometry(1), new THREE.MeshLambertMaterial({ flatShading: true }))
    this.wood = new Batch('Boards and posts', wood, new THREE.BoxGeometry(), new THREE.MeshLambertMaterial({ map: grain(true) }))
    const sacks = new Batch('Parapets', bags, sack(), new THREE.MeshLambertMaterial({ map: grain(false), vertexColors: true }))
    this.root.add(this.wood.mesh, sacks.mesh, this.soil.mesh, this.near.mesh, this.far.mesh)
    try {
      this.restore = excavate(h.scene, cuts, h.tier() === 'low')
      h.scene.add(this.root)
    } catch (e) {
      this.release()
      throw e
    }
  }

  /** Draw bodies in the cut without changing navigation, movement speed or reach. */
  offset(x: number, z: number): number {
    return Math.max(BOARD, relief(nearest(x, z, this.cuts)))
  }

  frame(dt: number, x: number, z: number, tier: Tier, still: boolean): void {
    if (!still) this.time = (this.time + dt) % 400
    this.clock.value = still ? -1 : Math.round(this.time * 1000)
    const dx = x - this.x, dz = z - this.z
    if (tier === this.tier && dx * dx + dz * dz < 9) return
    this.x = x
    this.z = z
    this.tier = tier
    const reach = tier === 'low' ? 22 : tier === 'medium' ? 36 : 52
    this.near.show(x, z, 0, reach)
    this.far.show(x, z, reach, 155)
    this.wood.show(x, z, 0, reach + 24)
    this.soil.show(x, z, 0, reach + 38)
  }

  private release(): void {
    this.root.removeFromParent()
    for (const mesh of this.root.children as THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>[]) {
      mesh.geometry.dispose()
      if (mesh !== this.far.mesh) {
        mesh.material.map?.dispose()
        mesh.material.dispose()
      }
      mesh.dispose()
    }
  }

  dispose(): void {
    this.restore()
    this.release()
  }
}
