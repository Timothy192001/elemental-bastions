// The War Table's land and pieces: a carved model of the city as it stands now, set out again whenever the city changes.
// Every kind of piece is one instanced mesh however many there are, so a big city costs no more draw calls.
import * as THREE from 'three'
import { FACTION_IDS, clamp, makeRng, type FactionId } from '../../core/index.ts'
import { groundAt, landHeight, type TacticalCity, type TacticalPiece } from './city.ts'
import { COURT } from './layout.ts'
import { picture, type WarRoomMaterials } from './materials.ts'
import { armyReport, defenseReport, newStatus, type WarRoomStatus } from './rules.ts'
import { block, tone, turned } from './shapes.ts'
import { WAR_ROOM_THEMES } from './theme.ts'

type Part = 'block' | 'roof' | 'cone' | 'drum' | 'pawn' | 'tree'
const PARTS: readonly Part[] = ['block', 'roof', 'cone', 'drum', 'pawn', 'tree']

export const MODEL = {
  /** Half the land's side on the table (m). */
  half: COURT.table - 0.14,
  /** Heights are carved this much taller than true, or walls would hardly show. */
  tall: 1.45,
  /** One soldier piece stands for this many; never more pieces than `most`. */
  soldiersEach: 3,
  most: 40,
  /** Seconds a piece takes to come up, and how much later the outermost starts than the middle. */
  rise: 0.55,
  spread: 0.7,
  most_instances: 4000,
} as const

type V3 = readonly [number, number, number]
interface Piece { m: THREE.Matrix4; color: V3; wait: number }

/** Unit pieces: a metre wide, deep and high, standing on their foot. */
function partGeometry(part: Part, low: boolean): THREE.BufferGeometry {
  const make = (): THREE.BufferGeometry => {
    switch (part) {
      case 'block': return block(1, 1, 1, { bevel: low ? 0 : 0.06 }).translate(0, 0.5, 0)
      case 'roof': {
        // a gable with its ridge along x
        const g = new THREE.CylinderGeometry(1, 1, 1, 3, 1).rotateZ(Math.PI / 2)
        g.computeBoundingBox()
        const b = g.boundingBox!, size = b.getSize(new THREE.Vector3())
        g.translate(0, -b.min.y, -(b.min.z + b.max.z) / 2).scale(1, 1 / size.y, 1 / size.z)
        const flat = g.toNonIndexed()
        flat.computeVertexNormals()
        flat.setIndex(Array.from({ length: flat.getAttribute('position').count }, (_, i) => i))
        return flat
      }
      case 'cone': return turned([[0, 0], [0.5, 0], [0.5, 0.04], [0, 1]], 14)
      case 'drum': return turned([[0.5, 0], [0.47, 0.04], [0.45, 0.8], [0.5, 0.86], [0.5, 1], [0, 1]], 14)
      // a soldier as a gaming piece: foot, cloaked body, head under a helmet's brim
      case 'pawn': return turned([[0, 0], [0.24, 0], [0.24, 0.07], [0.17, 0.1], [0.19, 0.3], [0.15, 0.55], [0.17, 0.62], [0.08, 0.68], [0.11, 0.75], [0.17, 0.79], [0.12, 0.84], [0.1, 0.94], [0, 1]], 10)
      case 'tree': return turned([[0.05, 0], [0.05, 0.16], [0.42, 0.2], [0.24, 0.5], [0.3, 0.5], [0.13, 0.78], [0.17, 0.78], [0, 1.02]], 7)
    }
  }
  const g = make()
  // (a finer grain than the big stones have)
  const uv = g.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.3, uv.getY(i) * 0.3)
  const n = g.getAttribute('position').count
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3))
  g.setAttribute('aLamp', new THREE.BufferAttribute(new Float32Array(n).fill(0.5), 1))
  return g
}

const Y = new THREE.Vector3(0, 1, 0)

export class TacticalTable {
  /** Its origin is the middle of the table's top. */
  readonly group = new THREE.Group()
  readonly faction: FactionId
  readonly seed: number
  private readonly low: boolean
  private readonly materials: WarRoomMaterials
  private readonly geometries = new Map<Part, THREE.BufferGeometry>()
  private readonly meshes = new Map<Part, THREE.InstancedMesh>()
  private readonly pieces = new Map<Part, Piece[]>()
  private readonly land: THREE.Mesh<THREE.BufferGeometry, THREE.Material>
  private paint: THREE.DataTexture | null = null
  private shown: TacticalCity | null = null
  private status: WarRoomStatus = newStatus()
  private age = Infinity

  constructor(faction: FactionId, seed: number, materials: WarRoomMaterials, low = false) {
    this.faction = faction
    this.seed = seed
    this.materials = materials
    this.low = low
    this.group.name = 'tactical-table'
    for (const p of PARTS) this.geometries.set(p, partGeometry(p, low))
    const n = low ? 36 : 60
    const g = new THREE.PlaneGeometry(MODEL.half * 2, MODEL.half * 2, n, n).rotateX(-Math.PI / 2)
    g.setAttribute('aLamp', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(0.5), 1))
    this.land = new THREE.Mesh(g, materials.map)
    this.land.name = 'war-table-land'
    this.land.receiveShadow = true
    this.group.add(this.land)
  }

  get city(): TacticalCity | null { return this.shown }
  get instances(): number { return [...this.pieces.values()].reduce((s, l) => s + l.length, 0) }

  /** Sets the table out for a city and its garrison. `animate`: the pieces come up out of the land. */
  set(city: TacticalCity, status: WarRoomStatus = this.status, animate = true): void {
    const other = city !== this.shown
    this.shown = city
    this.status = status
    if (other) this.model(city)
    this.pieces.clear()
    this.place(city, status)
    this.age = animate && other ? 0 : Infinity
    this.write()
  }

  update(dt: number): void {
    if (this.age === Infinity) return
    this.age += dt
    if (this.age > MODEL.rise + MODEL.spread) this.age = Infinity
    this.write()
  }

  dispose(): void {
    for (const m of this.meshes.values()) m.dispose()
    for (const g of this.geometries.values()) g.dispose()
    this.meshes.clear()
    this.geometries.clear()
    this.land.geometry.dispose()
    this.paint?.dispose()
    this.materials.map.map = null
    this.group.removeFromParent()
    this.group.clear()
  }

  private scaleOf(c: TacticalCity): number { return MODEL.half / Math.max(1, c.half) }

  /** Hills, and the ground painted as a mapmaker would. */
  private model(c: TacticalCity): void {
    const k = this.scaleOf(c), th = WAR_ROOM_THEMES[this.faction]
    const p = this.land.geometry.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) p.setY(i, landHeight(c, this.faction, this.seed, p.getX(i) / k, p.getZ(i) / k) * k)
    p.needsUpdate = true
    this.land.geometry.computeVertexNormals()
    this.land.geometry.computeBoundingSphere()

    const size = this.low ? 128 : 256
    const data = new Uint8Array(size * size * 4)
    const rgb = (hex: number): V3 => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]
    const land = rgb(th.land), hill = rgb(th.hill), road = rgb(th.road), yard = rgb(th.wall)
    const rng = makeRng(this.seed * 7 + FACTION_IDS.indexOf(this.faction))
    for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i += 4) {
      // (the picture's first row is the land's far +z edge)
      const wx = (((x + 0.5) / size) * 2 - 1) * c.half, wz = (1 - ((y + 0.5) / size) * 2) * c.half
      const at = groundAt(c, wx, wz)
      const high = clamp(landHeight(c, this.faction, this.seed, wx, wz) / 6, 0, 1)
      const grain = 0.93 + rng() * 0.14
      // contour lines on the hills, and a surveyor's grid every ten metres
      const step = landHeight(c, this.faction, this.seed, wx, wz) % 1.6
      const line = (high > 0.04 && step < 0.24 ? 0.8 : 1) * (Math.min(Math.abs(wx) % 10, Math.abs(wz) % 10) < c.half / size ? 0.9 : 1)
      for (let j = 0; j < 3; j++) {
        let v = land[j] + (hill[j] - land[j]) * high
        v += (yard[j] * 0.8 - v) * at.yard * 0.55
        v += (road[j] - v) * at.road * 0.9
        data[i + j] = clamp(v * grain * line, 0, 255)
      }
      data[i + 3] = 255
    }
    this.paint?.dispose()
    this.paint = picture(data, size, size, true)
    this.paint.wrapS = this.paint.wrapT = THREE.ClampToEdgeWrapping
    const first = !this.materials.map.map
    this.materials.map.map = this.paint
    if (first) this.materials.map.needsUpdate = true
  }

  private put(part: Part, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number, color: V3): void {
    const c = this.shown!
    const k = this.scaleOf(c)
    const list = this.pieces.get(part) ?? []
    if (!this.pieces.has(part)) this.pieces.set(part, list)
    if (list.length >= MODEL.most_instances) return
    const v = MODEL.tall * k
    list.push({
      m: new THREE.Matrix4().compose(new THREE.Vector3(x * k, y * v, z * k), new THREE.Quaternion().setFromAxisAngle(Y, yaw), new THREE.Vector3(sx * k, sy * v, sz * k)),
      color, wait: clamp(Math.hypot(x, z) / (c.half * 1.42), 0, 1) * MODEL.spread,
    })
  }

  private place(c: TacticalCity, status: WarRoomStatus): void {
    const th = WAR_ROOM_THEMES[this.faction]
    const rng = makeRng(this.seed ^ 0x51f15e)
    const report = defenseReport(status)
    const worn = 1 - report.walls
    const wall = tone(th.wall, 1 - worn * 0.35), trim = tone(th.trim), roof = tone(th.roof, 1.1), wood = tone(th.wood, 1.2)
    const cloth = tone(th.cloth, 1.15), gold = tone(th.metal, 1.3), dark = tone(0x2b2624)
    let turret = 0
    for (const p of c.pieces) {
      const vary = 0.94 + rng() * 0.12
      const at = (part: Part, dx: number, y: number, dz: number, sx: number, sy: number, sz: number, color: V3, spin = 0): void => {
        const cos = Math.cos(p.yaw), sin = Math.sin(p.yaw)
        this.put(part, p.x + dx * cos + dz * sin, y, p.z - dx * sin + dz * cos, sx, sy, sz, p.yaw + spin, [color[0] * vary, color[1] * vary, color[2] * vary])
      }
      this.carve(p, at, { wall, trim, roof, wood, cloth, gold, dark }, worn, rng, p.kind === 'turret' ? turret++ < report.turretsReady : true)
    }
    // the army on the square, eight abreast
    const army = armyReport(status)
    const each = Math.max(MODEL.soldiersEach, army.soldiers / MODEL.most)
    const kinds: V3[] = army.roles.flatMap((r, i) => Array.from({ length: Math.ceil(r.count / each - 1e-9) }, () => [gold, tone(th.glow, 0.8), cloth, trim][i]))
    const { x, z, yaw } = c.muster
    kinds.slice(0, MODEL.most + 3).forEach((color, i) => {
      const across = (i % 8 - 3.5) * 2.1, back = 5 - Math.floor(i / 8) * 2.6
      this.put('pawn', x + across * Math.cos(yaw) + back * Math.sin(yaw), 0, z - across * Math.sin(yaw) + back * Math.cos(yaw), 3.6, 3, 3.6, yaw, color)
    })
    // woods on the hills
    const trees = this.low ? 90 : 170
    const leaf = new THREE.Color(th.hill).lerp(new THREE.Color(0x35502c), this.faction === 'flame' ? 0.15 : 0.55)
    const k = this.scaleOf(c)
    for (let i = 0; i < trees; i++) {
      const tx = (rng() * 2 - 1) * c.half * 0.96, tz = (rng() * 2 - 1) * c.half * 0.96, s = 3.4 + rng() * 2.6, shade = 0.75 + rng() * 0.5
      const h = landHeight(c, this.faction, this.seed, tx, tz)
      if (h < 0.9) continue
      this.put('tree', tx, (h * k) / (MODEL.tall * k) - 0.15, tz, s, s * 0.85, s, rng() * 6, [leaf.r * shade, leaf.g * shade, leaf.b * shade])
    }
  }

  private carve(
    p: TacticalPiece, at: (part: Part, dx: number, y: number, dz: number, sx: number, sy: number, sz: number, color: V3, spin?: number) => void,
    c: Record<'wall' | 'trim' | 'roof' | 'wood' | 'cloth' | 'gold' | 'dark', V3>, worn: number, rng: () => number, ready: boolean,
  ): void {
    const { w, d, h } = p
    const merlons = (y: number, ww: number, dd: number, size: number, gone = 0): void => {
      const along = (n: number, len: number, put: (s: number) => void): void => { for (let i = 0; i < n; i++) if (rng() >= gone) put(-len / 2 + ((i + 0.5) / n) * len) }
      const nx = Math.max(2, Math.round(ww / (size * 2))), nz = Math.max(2, Math.round(dd / (size * 2)))
      for (const s of [-1, 1]) {
        along(nx, ww, (x) => at('block', x, y, s * (dd / 2 - size / 3), size, size, size * 0.66, c.wall))
        if (dd > size * 4) along(nz, dd, (z) => at('block', s * (ww / 2 - size / 3), y, z, size * 0.66, size, size, c.wall))
      }
    }
    switch (p.kind) {
      case 'wall': {
        at('block', 0, 0, 0, w, h * 0.82, d, c.wall)
        // the parapet falls first
        const along = w >= d
        const n = Math.max(2, Math.round((along ? w : d) / 3))
        for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
          if (rng() < worn * 0.9) continue
          const q = -(along ? w : d) / 2 + ((i + 0.5) / n) * (along ? w : d), o = s * ((along ? d : w) / 2 - 0.35)
          at('block', along ? q : o, h * 0.82, along ? o : q, along ? 1.7 : 0.7, h * 0.18, along ? 0.7 : 1.7, c.wall)
        }
        break
      }
      case 'keep':
        at('block', 0, 0, 0, w, h * 0.62, d, c.wall)
        merlons(h * 0.62, w, d, 1.1)
        at('block', 0, h * 0.62, 0, w * 0.56, h * 0.26, d * 0.56, c.wall)
        at('roof', 0, h * 0.88, 0, w * 0.66, h * 0.24, d * 0.68, c.roof)
        for (const x of [-1, 1]) for (const z of [-1, 1]) {
          at('drum', x * w / 2, 0, z * d / 2, 2.8, h * 0.8, 2.8, c.wall)
          at('cone', x * w / 2, h * 0.8, z * d / 2, 3.2, h * 0.26, 3.2, c.roof)
        }
        at('block', 0, 0, d / 2 + 0.05, w * 0.2, h * 0.26, 0.5, c.dark)
        at('block', 0, h * 1.1, 0, 0.3, h * 0.42, 0.3, c.gold)
        at('block', 1.5, h * 1.34, 0, 2.9, h * 0.15, 0.25, c.cloth)
        break
      case 'tower':
        at('block', 0, 0, 0, w, h, d, c.wall)
        at('block', 0, h, 0, w * 1.16, 0.7, d * 1.16, c.trim)
        at('cone', 0, h + 0.7, 0, w * 1.5, h * 0.4, d * 1.5, c.roof)
        break
      case 'turret':
        at('drum', 0, 0, 0, w * 1.5, h, d * 1.5, c.trim)
        if (ready) at('cone', 0, h, 0, w * 1.4, 3, d * 1.4, c.gold)
        else at('block', w * 0.2, h, 0, w * 0.7, 0.6, d * 0.6, c.dark)
        break
      case 'gate':
        for (const s of [-1, 1]) at('block', s * w * 0.42, 0, 0, w * 0.16, h, d * 1.15, c.wall)
        at('block', 0, h * 0.62, 0, w * 0.7, h * 0.38, d * 1.05, c.wall)
        at('block', 0, 0, d * 0.1, w * 0.68, h * 0.62, d * 0.2, c.wood)
        merlons(h, w, d * 1.1, 0.9, worn * 0.9)
        break
      case 'house':
        at('block', 0, 0, 0, w, h * 0.62, d, c.wall)
        if (w >= d) at('roof', 0, h * 0.62, 0, w * 1.12, h * 0.5, d * 1.2, c.roof)
        else {
          // the ridge runs along the longer side
          at('block', 0, h * 0.62, 0, w * 1.12, h * 0.08, d * 1.08, c.trim)
          at('block', 0, h * 0.7, 0, w * 0.72, h * 0.14, d, c.roof)
          at('block', 0, h * 0.84, 0, w * 0.34, h * 0.12, d * 0.9, c.roof)
        }
        at('block', w * 0.28, h * 0.6, -d * 0.2, 0.8, h * 0.62, 0.8, c.trim)
        break
      case 'stall':
        at('block', 0, 0, 0, w, h, d, c.wood)
        for (const s of [-1, 1]) at('block', w * 0.8, 0, s * d * 0.44, 0.2, 2.5, 0.2, c.wood)
        at('roof', 0, 2.3, 0, w * 2.6, 0.9, d * 1.15, c.cloth)
        break
      case 'post':
        at('block', 0, 0, 0, Math.max(0.5, w * 0.6), Math.max(1.2, h), Math.max(0.5, d * 0.6), c.wood)
        break
      case 'ring': {
        const r = Math.min(w, d) / 2, corner = r / Math.cos(Math.PI / 8)
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2, q = a + Math.PI / 8
          at('block', Math.sin(a) * r, h * 0.55, Math.cos(a) * r, 2 * r * Math.tan(Math.PI / 8), h * 0.35, 0.4, c.wood, a)
          at('block', Math.sin(q) * corner, 0, Math.cos(q) * corner, 0.8, h * 1.4, 0.8, c.trim, q)
        }
        break
      }
    }
  }

  private write(): void {
    const moving = this.age !== Infinity
    const m = new THREE.Matrix4(), color = new THREE.Color()
    for (const part of PARTS) {
      const list = this.pieces.get(part) ?? []
      let mesh = this.meshes.get(part)
      if (!mesh || mesh.instanceMatrix.count < list.length) {
        if (mesh) { mesh.removeFromParent(); mesh.dispose() }
        if (!list.length) { this.meshes.delete(part); continue }
        mesh = new THREE.InstancedMesh(this.geometries.get(part)!, this.materials.of.stone, Math.ceil(list.length * 1.25))
        mesh.name = `war-table-${part}`
        mesh.castShadow = !this.low
        mesh.receiveShadow = true
        // (always near its middle; the bounds of pieces still rising would be wrong)
        mesh.frustumCulled = false
        this.meshes.set(part, mesh)
        this.group.add(mesh)
      }
      mesh.count = list.length
      mesh.visible = list.length > 0
      list.forEach((p, i) => {
        m.copy(p.m)
        if (moving) {
          const t = clamp((this.age - p.wait) / MODEL.rise, 0, 1)
          // up a little too far, then settles
          const e = Math.max(0.001, 1 - (1 - t) ** 3 + Math.sin(t * Math.PI) * 0.12)
          for (const j of [1, 5, 9, 13]) m.elements[j] *= e
        }
        mesh.setMatrixAt(i, m)
        mesh.setColorAt(i, color.setRGB(...p.color))
      })
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  }
}

/** Sets a War Room's table (or a table by itself) out for the city as it is now. */
export function updateTacticalTable(target: TacticalTable | { readonly table: TacticalTable }, city: TacticalCity, status?: WarRoomStatus, animate = true): void {
  ;('table' in target ? target.table : target).set(city, status, animate)
}
