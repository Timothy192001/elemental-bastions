import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { makeRng } from '../../bases/core/index.ts'
import { PropMesh } from '../../bases/city-details/street-props/mesh-kit.ts'
import { crate, paints, type Paints } from '../../bases/city-details/street-props/goods.ts'
import { createTheme } from '../../bases/city-details/street-props/theme.ts'
import type { SiegeMatch, Stage3Host } from '../../bases/integration/stage3/index.ts'
import { roadside, roadX, type Outwatch, type Waypost } from './approach.ts'

// Brass finial, lashed crossbar and a split tail. Lay the device and border
// on the same folds as the field of the flag, including in still pictures.
function standard(g: PropMesh, p: Paints): void {
  g.lathe([[0.32, -0.14], [0.28, 0.27], [0.17, 0.39], [0, 0.39]], 8, p.stone, { flat: true })
  g.lathe([[0.085, 0.3], [0.055, 4.85], [0, 4.85]], 8, p.dark)
  g.lathe([[0.11, 4.63], [0.057, 4.84], [0.12, 4.99], [0, 5.32]], 8, p.trim)
  g.beam([-0.89, 4.54, 0.08], [0.89, 4.54, 0.08], 0.08, 0.08, p.wood)
  for (const y of [0.44, 1.6, 4.46]) g.lathe([[0.095, y], [0.095, y + 0.1]], 8, p.rope)
  const cloth = (x: number, y: number, lift: number): [number, number, number] =>
    [x, y, 0.19 + lift + (4.52 - y) * (0.066 + 0.034 * Math.sin(x * 6 + y))]
  const n = g.far ? 6 : 10
  g.sheet(n, 6, (u, v) => cloth((u - 0.5) * 1.48, 4.54 - v * (2.96 - 0.63 * (1 - Math.abs(2 * u - 1))), 0), p.clothA)
  for (const y of [2.48, 4.16]) g.sheet(n, 1, (u, v) => cloth((u - 0.5) * 1.48, y + v * 0.09, 0.026), p.clothB)
  for (const r of [0.45, 0.23]) {
    g.sheet(4, 4, (u, v) => cloth((u - v) * r, 3.36 + (1 - u - v) * r * 1.4, r > 0.3 ? 0.03 : 0.052), r > 0.3 ? p.clothB : p.clothA)
  }
}

function stores(g: PropMesh, p: Paints): void {
  for (const x of [-0.52, 0.52]) g.at(x, 0, 0, () => crate(g, p, 1, 0.81, 1, null))
  g.at(0.15, 0.81, 0, () => crate(g, p, 0.91, 0.52, 0.79, null), 0.12)
  for (const x of [-1, 1]) {
    g.beam([x, -0.05, 0.56], [x, 1.36, 0.77], 0.13, 0.13, p.dark)
    g.beam([x, 1.36, 0.77], [x, 1.65, 0.81], 0.075, 0.075, p.iron)
  }
  for (const y of [0.44, 0.96]) g.beam([-1.28, y, 0.76], [1.28, y, 0.76], 0.17, 0.19, p.wood)
}

function shield(g: PropMesh, p: Paints): void {
  for (const r of [0.51, 0.46]) {
    g.at(0, 0, r < 0.5 ? 0.045 : 0, () => g.board([
      [0, -1.35 * r], [r, -0.67 * r], [r, 0.9 * r], [0, 1.19 * r], [-r, 0.9 * r], [-r, -0.67 * r],
    ], 0.045, r < 0.5 ? p.clothA : p.trim, { bulge: 0.084 }))
  }
  g.at(0, 0, 0.152, () => g.board([[0, -0.39], [0.24, 0], [0, 0.39], [-0.24, 0]], 0.02, p.clothB))
  g.at(0, 0, 0.16, () => g.lathe([[0.15, 0], [0.1, 0.06], [0, 0.09]], 10, p.trim), 0, Math.PI / 2)
  g.fine(() => {
    for (const x of [-0.39, 0.39]) for (const y of [-0.26, 0.35]) g.at(x, y, 0.09, () => g.lump(0.031, p.steel))
  })
}

function quiver(g: PropMesh, p: Paints): void {
  g.at(-0.17, 0.38, 0, () => {
    g.lathe([[0, -0.39], [0.105, -0.37], [0.14, 0.19], [0, 0.19]], 8, p.leather)
    g.lathe([[0.15, 0.12], [0.15, 0.2]], 8, p.trim)
    for (let k = -1; k <= 1; k++) {
      g.beam([0, -0.2, 0], [k * 0.15, 0.64, 0], 0.024, 0.024, p.wood)
      g.beam([k * 0.12, 0.48, 0], [k * 0.15, 0.62, 0], 0.07, 0.035, p.clothB)
    }
  }, 0, 0, -0.46)
}

// Pair of worn wheel ruts. The host's feathered roads draw at order 1.
function tracks(m: SiegeMatch, h: Stage3Host): THREE.Mesh {
  const f = m.ground.field
  const rng = makeRng(m.o.seed + 621)
  const pos: number[] = [], col: number[] = [], indices: number[] = []
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 80; i++) {
      const z = f.camp.maxZ + i
      const x = roadX(f, z) + side * 1.07 + 0.18 * Math.sin(i * 0.27)
      const w = 0.18 + 0.15 * rng()
      const a = Math.min(1, i / 6, (80 - i) / 12) * (0.16 + 0.26 * rng())
      const n = pos.length / 3
      for (let k = -1; k <= 1; k++) {
        const px = x + k * w
        pos.push(px, h.surfaceAt(px, z) + 0.056, z)
        col.push(0.065, 0.036, 0.019, k === 0 ? a : 0)
      }
      if (i) for (let j = n; j < n + 2; j++) indices.push(j - 3, j, j + 1, j - 3, j + 1, j - 2)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
  geo.setIndex(indices)
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, vertexColors: true, depthWrite: false }))
  mesh.renderOrder = 2
  return mesh
}

export class Dressing {
  readonly root = new THREE.Group()
  private readonly h: Stage3Host
  private readonly m: SiegeMatch
  private readonly watch: Outwatch
  private readonly shields: THREE.InstancedMesh
  private readonly shafts: THREE.InstancedMesh
  private readonly mat: THREE.MeshStandardMaterial
  private readonly surface: { dispose(): void }
  private readonly marks: THREE.Mesh
  private readonly ruts: THREE.Mesh

  constructor(h: Stage3Host, m: SiegeMatch, watch: Outwatch) {
    this.h = h
    this.m = m
    this.watch = watch
    const f = m.ground.field
    const seed = m.o.seed
    const low = h.tier() === 'low'
    const { looks } = roadside
    const land = m.o.defender
    const surface = looks?.surface(land)
    this.mat = surface?.material ?? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.83 })
    this.surface = surface ?? this.mat
    const colours = (of: typeof land) => {
      const p = paints(createTheme(of, seed))
      return looks ? looks.paints(p, land) : p
    }
    const own = colours(m.o.attacker)
    const foe = colours(land)
    const posts: Waypost[] = []
    const g = new PropMesh(seed, low)
    const place = (x: number, z: number, side: number, p: Paints, draw = standard) =>
      g.at(x, h.surfaceAt(x, z), z, () => draw(g, p), Math.PI + side * 0.18)
    for (const side of [-1, 1]) {
      const front = f.camp.maxZ + 19
      place(roadX(f, front) + side * 7.3, front + 0.1, side, own)
      place(roadX(f, front) + side * 9.3, front - 1.38, side, own, stores)
      for (const l of Object.values(f.lanes)) {
        const a = l.line[1]
        place(a.x + side * 5.3, a.z + 1, side, foe)
      }
      for (let i = 0; i < 10; i++) {
        const z = f.camp.maxZ + 10 + i * 10
        const x = roadX(f, z) + side * 4.65
        if (looks) {
          posts.push({ x, y: h.surfaceAt(x, z), z, row: i, side, paints: i < 3 ? own : foe })
          continue
        }
        g.at(x, h.surfaceAt(x, z), z, () => {
          g.lathe([[0.21, -0.13], [0.16, 0.51], [0, 0.58]], 7, own.stone, { flat: true })
          g.lathe([[0.18, 0.34], [0.17, 0.45]], 7, i < 3 ? own.clothA : foe.clothA)
        })
      }
    }
    let along = g.geometry()
    if (looks) {
      const parts = [along, looks.posts(posts, seed, low, land)]
      along = mergeGeometries(parts)!
      for (const p of parts) p.dispose()
    }
    this.marks = new THREE.Mesh(along, this.mat)
    this.marks.receiveShadow = true
    this.marks.castShadow = !low
    this.ruts = tracks(m, h)
    const kit = (draw: typeof shield, count: number) => {
      const shape = new PropMesh(seed + 27, low)
      draw(shape, foe)
      const mesh = new THREE.InstancedMesh(shape.geometry(), this.mat, count)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.frustumCulled = false
      return mesh
    }
    this.shields = kit(shield, 6)
    this.shafts = kit(quiver, 4)
    this.root.name = 'siege-outwatch'
    this.root.add(this.marks, this.ruts, this.shields, this.shafts)
    this.update()
    h.scene.add(this.root)
  }

  update(): void {
    const h = this.h
    this.root.visible = this.m.stage === 'outer' || this.m.phase === 'intro_cutscene'
    if (!this.root.visible) return
    this.marks.castShadow = h.tier() !== 'low'
    const calm = h.reduceMotion()
    let shields = 0, shafts = 0
    const posts = this.watch.posts
    for (let i = 0; i < posts.length; i++) {
      const p = posts[i]
      if (p.role === 'vanguard') continue
      const wall = p.role === 'shieldbearer'
      const soldiers = p.band.q.members
      for (let j = 0; j < soldiers.length; j++) {
        const s = soldiers[j]
        if (s.downT >= 0) continue
        const d = wall ? 0.47 : -0.26
        const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw)
        const recoil = calm || s.hitT >= 0.3 ? 0 : 0.14 * (1 - s.hitT / 0.3)
        // The instance pool starts with identity matrices. Only yaw and
        // translation change. Write directly to avoid boxed matrix entries.
        const a = wall ? this.shields.instanceMatrix.array : this.shafts.instanceMatrix.array
        const k = (wall ? shields++ : shafts++) * 16
        a[k] = cos
        a[k + 2] = -sin
        a[k + 8] = sin
        a[k + 10] = cos
        a[k + 12] = s.x + sin * d
        a[k + 13] = h.heightAt(s.x, s.z) + 1.01 - recoil
        a[k + 14] = s.z + cos * d
      }
    }
    this.shields.count = shields
    this.shafts.count = shafts
    if (shields) this.shields.instanceMatrix.needsUpdate = true
    if (shafts) this.shafts.instanceMatrix.needsUpdate = true
  }

  dispose(): void {
    this.root.removeFromParent()
    this.shields.dispose()
    this.shafts.dispose()
    this.shields.geometry.dispose()
    this.shafts.geometry.dispose()
    this.marks.geometry.dispose()
    this.ruts.geometry.dispose()
    ;(this.ruts.material as THREE.Material).dispose()
    this.surface.dispose()
  }
}
