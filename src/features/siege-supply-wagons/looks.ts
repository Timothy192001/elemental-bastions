// The wagons as they are seen: a timber bed with a canvas cover on hoops, four spoked wheels that turn as it rolls, a short
// health bar over it, the crate it drops, and a word over the place. Seven instanced meshes for however many there are, four
// materials, no light; made once a fight, nothing in a frame.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'
import { plumes } from '../../game/plumes.ts'
import { hewn } from '../siege-hewn-works/seam.ts'
import { NOTE, WAGON, WRECK, stands, type Convoy, type Drop, type Note, type Wagon } from './rules.ts'

/** Most drawn at once. */
export const MOST = 6
const WOOD = 0x6b4c2e
const DARK = 0x3a2b1f
const IRON = 0x53575c
const CANVAS = 0xd8caa8
const ROPE = 0x9a835a
const GOLD = 0xffcf5a
const BAR = { width: 1.7, height: 0.17, up: 3.75 } as const
/** where the wheels turn, m from the wagon's middle */
const WHEELS = [[-1.02, 1.05], [1.02, 1.05], [-1.02, -1.05], [1.02, -1.05]] as const

export interface Eye { from: { x: number; y: number; z: number }; dir: { x: number; y: number; z: number } }
type Ground = (x: number, z: number) => number

// ---- shapes ----

function paint(g: THREE.BufferGeometry, hex: number, shade = 1): THREE.BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g
  if (flat !== g) g.dispose()
  flat.deleteAttribute('uv')
  const c = new THREE.Color(hex).multiplyScalar(shade)
  const n = flat.getAttribute('position').count
  const rgb = new Float32Array(n * 3)
  // (each face its own tone: planks, not plastic)
  for (let i = 0; i < n; i++) {
    const k = 0.9 + 0.2 * ((Math.floor(i / 6) * 0.618) % 1)
    rgb[i * 3] = c.r * k
    rgb[i * 3 + 1] = c.g * k
    rgb[i * 3 + 2] = c.b * k
  }
  flat.setAttribute('color', new THREE.BufferAttribute(rgb, 3))
  return flat
}

function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const all = mergeGeometries(parts)!
  for (const g of parts) g.dispose()
  return all
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex = WOOD, shade = 1): THREE.BufferGeometry => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex, shade)

/** Looks along +z, 3 m long, its bed 0.95 m up; shafts for the drovers before it. */
function bed(): THREE.BufferGeometry {
  const parts = [box(1.5, 0.12, 3, 0, 0.9, 0), box(0.2, 0.16, 3.1, 0, 0.76, 0, DARK)]
  for (const s of [-1, 1]) {
    // side boards, two and a rail, on posts
    parts.push(box(0.07, 0.24, 3, s * 0.78, 1.08, 0), box(0.07, 0.22, 3, s * 0.8, 1.34, 0, WOOD, 0.88), box(0.12, 0.08, 3.1, s * 0.82, 1.49, 0, DARK))
    for (const z of [-1.35, 0, 1.35]) parts.push(box(0.1, 0.62, 0.1, s * 0.86, 1.2, z, DARK, 1.1))
    parts.push(paint(new THREE.BoxGeometry(0.09, 0.09, 2.3).rotateX(0.1).translate(s * 0.42, 0.9, 2.6), WOOD, 0.85))
    parts.push(paint(new THREE.CylinderGeometry(0.06, 0.06, 2.1, 6).rotateZ(Math.PI / 2).translate(0, WAGON.wheel, s * 1.05), IRON))
  }
  parts.push(box(1.5, 0.5, 0.07, 0, 1.2, 1.5), box(1.5, 0.5, 0.07, 0, 1.2, -1.5), box(1.5, 0.08, 0.08, 0, 0.78, 3.6, DARK))
  // what it carries, seen under the cover's open ends
  for (const [x, z, r] of [[-0.35, -1.12, 0.3], [0.33, -1.1, 0.32], [0.02, 1.12, 0.33]]) parts.push(paint(new THREE.IcosahedronGeometry(r, 1).scale(1, 1.15, 0.9).translate(x, 1.42, z), ROPE, 0.95))
  parts.push(paint(new THREE.CylinderGeometry(0.24, 0.24, 0.6, 9).translate(0.5, 1.3, 1.15), DARK, 1.4))
  return merged(parts)
}

/** The canvas over its hoops: sagging between them, the owner's colour in a band along each side. */
function cover(cloth: number): THREE.BufferGeometry {
  const across = 14
  const along = 18
  const pos: number[] = []
  const rgb: number[] = []
  const index: number[] = []
  const plain = new THREE.Color(CANVAS)
  const band = new THREE.Color(cloth).lerp(plain, 0.25)
  for (let j = 0; j <= along; j++) {
    const v = j / along
    // (four hoops: full at each, a little less between them; wider at both ends, as a bonnet is)
    const hoop = 1 - 0.05 * Math.sin(v * 3 * Math.PI) ** 2
    const end = 1 + 0.07 * (2 * v - 1) ** 4
    for (let i = 0; i <= across; i++) {
      const a = (i / across) * Math.PI
      pos.push(-Math.cos(a) * 0.93 * hoop * end, 1.46 + Math.sin(a) ** 0.8 * 1.42 * hoop * end, (v - 0.5) * 3.3)
      const side = Math.min(i, across - i)
      const c = side === 2 || side === 3 ? band : plain
      const k = 0.82 + 0.18 * hoop - (side === 0 ? 0.12 : 0) - (j % 6 === 0 ? 0.1 : 0)
      rgb.push(c.r * k, c.g * k, c.b * k)
      if (i < across && j < along) {
        const p = j * (across + 1) + i
        index.push(p, p + across + 1, p + 1, p + 1, p + across + 1, p + across + 2)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

/** About the x axis: an iron tyre on a wooden rim, eight spokes, a hub. */
function wheel(): THREE.BufferGeometry {
  const r = WAGON.wheel
  const parts = [
    paint(new THREE.TorusGeometry(r - 0.05, 0.055, 6, 18).rotateY(Math.PI / 2), WOOD, 0.95),
    paint(new THREE.CylinderGeometry(r, r, 0.09, 18, 1, true).rotateZ(Math.PI / 2), IRON),
    paint(new THREE.CylinderGeometry(0.12, 0.12, 0.24, 8).rotateZ(Math.PI / 2), DARK, 1.2),
  ]
  for (let i = 0; i < 4; i++) parts.push(paint(new THREE.BoxGeometry(0.055, (r - 0.06) * 2, 0.075).rotateX((i * Math.PI) / 4), WOOD, i % 2 ? 1.1 : 0.95))
  return merged(parts)
}

/** An iron-bound crate with a sack against it, gold showing under the lid. */
function crate(): THREE.BufferGeometry {
  const parts = [box(0.8, 0.5, 0.6, 0, 0.27, 0, WOOD, 1.15), box(0.74, 0.08, 0.54, 0, 0.54, 0, GOLD)]
  for (const x of [-0.27, 0.27]) parts.push(box(0.08, 0.54, 0.64, x, 0.27, 0, IRON))
  parts.push(paint(new THREE.BoxGeometry(0.86, 0.07, 0.66).translate(0, 0, 0.33).rotateX(-0.6).translate(0, 0.56, -0.33), WOOD, 1.05))
  parts.push(paint(new THREE.IcosahedronGeometry(0.24, 1).scale(1, 1.2, 0.9).translate(0.58, 0.24, 0.12), ROPE, 1.1))
  return merged(parts)
}

// ---- words ----

const WORD = { width: 512, height: 96 } as const

/** Two lines of writing on one canvas: `slowed` above, what was taken below. Null where there is no page. */
function board(): { map: THREE.CanvasTexture; write: (loot: string) => void } | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = WORD.width
  canvas.height = WORD.height * 2
  const g = canvas.getContext?.('2d')
  if (!g) return null
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.generateMipmaps = false
  map.minFilter = THREE.LinearFilter
  const line = (text: string, y: number, color: string): void => {
    g.font = '700 50px system-ui, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.lineJoin = 'round'
    g.lineWidth = 10
    g.strokeStyle = 'rgba(12,10,8,.85)'
    g.fillStyle = color
    g.strokeText(text, WORD.width / 2, y, WORD.width - 20)
    g.fillText(text, WORD.width / 2, y, WORD.width - 20)
  }
  const write = (loot: string): void => {
    g.clearRect(0, 0, canvas.width, canvas.height)
    line('Next push slowed', WORD.height / 2, '#bfe6ff')
    line(loot, WORD.height * 1.5, '#ffd873')
    map.needsUpdate = true
  }
  write('')
  return { map, write }
}

/** One of the board's two lines, 1 m high. */
function plate(row: 0 | 1): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(WORD.width / WORD.height, 1)
  const uv = g.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) / 2 + (row === 0 ? 0.5 : 0))
  return g
}

// ---- the lot ----

export class WagonLooks {
  readonly group = new THREE.Group()
  private readonly meshes: THREE.InstancedMesh[] = []
  private readonly mats: THREE.Material[]
  private readonly bed: THREE.InstancedMesh
  private readonly cover: THREE.InstancedMesh
  private readonly wheel: THREE.InstancedMesh
  private readonly crate: THREE.InstancedMesh
  private readonly bar: THREE.InstancedMesh
  private readonly words: readonly [THREE.InstancedMesh, THREE.InstancedMesh]
  private readonly board: ReturnType<typeof board>
  private readonly ground: Ground
  private readonly m = new THREE.Matrix4()
  private readonly body = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly face = new THREE.Quaternion()
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ')
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3(1, 1, 1)
  private readonly c = new THREE.Color()
  private written = ''
  private owed = 0
  private time = 0

  constructor(faction: FactionId, ground: Ground) {
    this.ground = ground
    this.group.name = 'supply-wagons'
    const wood = new THREE.MeshStandardMaterial({ name: 'supply-timber', vertexColors: true, roughness: 0.86, flatShading: true })
    const cloth = new THREE.MeshStandardMaterial({ name: 'supply-canvas', vertexColors: true, roughness: 0.95, side: THREE.DoubleSide })
    const flat = new THREE.MeshBasicMaterial({ name: 'supply-bar', fog: false, toneMapped: false })
    this.board = board()
    const word = new THREE.MeshBasicMaterial({ name: 'supply-word', map: this.board?.map ?? null, transparent: true, depthWrite: false, depthTest: false, fog: false, toneMapped: false })
    this.mats = [wood, cloth, flat, word]
    const make = (name: string, g: THREE.BufferGeometry, mat: THREE.Material, n: number): THREE.InstancedMesh => {
      const o = new THREE.InstancedMesh(g, mat, n)
      o.name = name
      // (never left out, so that its shader is ready before the first wagon comes; with none of them it draws nothing)
      o.count = 0
      o.frustumCulled = false
      o.castShadow = o.receiveShadow = mat === wood || mat === cloth
      o.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      this.group.add(o)
      this.meshes.push(o)
      return o
    }
    this.bed = make('supply-bed', bed(), wood, MOST)
    this.cover = make('supply-cover', cover(FACTION_COLORS[faction].main), cloth, MOST)
    this.wheel = make('supply-wheels', wheel(), wood, MOST * 4)
    this.crate = make('supply-crates', crate(), wood, MOST)
    this.bar = make('supply-bars', new THREE.PlaneGeometry(1, 1), flat, MOST * 2)
    this.bar.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 6), 3).setUsage(THREE.DynamicDrawUsage)
    this.words = [make('supply-word-slowed', plate(0), word, MOST), make('supply-word-loot', plate(1), word, MOST)]
    for (const o of this.words) o.renderOrder = 20
    hewn.dress?.(this.group)
  }

  update(dt: number, convoy: Convoy, eye: Eye | null): void {
    this.time += dt
    this.owed = Math.min(2, this.owed + dt * 16)
    const puffs = Math.floor(this.owed)
    this.owed -= puffs
    if (convoy.loot !== this.written) this.board?.write((this.written = convoy.loot))
    // (`dir` may be of any length)
    if (eye) this.face.setFromEuler(this.e.set(Math.atan2(eye.dir.y, Math.hypot(eye.dir.x, eye.dir.z)), Math.atan2(-eye.dir.x, -eye.dir.z), 0))
    for (const o of this.meshes) o.count = 0
    for (const w of convoy.wagons) if (w.state !== 'gone') this.wagon(w, eye, puffs)
    for (const d of convoy.drops) if (d.on) this.drop(d, puffs)
    if (eye) for (const n of convoy.notes) if (n.t < NOTE) this.word(n, eye)
    for (const o of this.meshes) if (o.count) o.instanceMatrix.needsUpdate = true
    if (this.bar.count) this.bar.instanceColor!.needsUpdate = true
  }

  private put(o: THREE.InstancedMesh, m: THREE.Matrix4): void {
    if (o.count >= o.instanceMatrix.count) return
    o.setMatrixAt(o.count, m)
    o.count++
  }

  private wagon(w: Wagon, eye: Eye | null, puffs: number): void {
    const g = this.ground
    const down = w.state === 'down' ? Math.min(1, w.t / WRECK.fall) : 0
    const sink = w.state === 'down' ? Math.max(0, w.t - WRECK.lie) * 1.6 : 0
    const lean = w.index % 2 ? 1 : -1
    const sin = Math.sin(w.yaw)
    const cos = Math.cos(w.yaw)
    const y = g(w.x, w.z)
    const slope = Math.atan2(g(w.x - sin * 1.1, w.z - cos * 1.1) - g(w.x + sin * 1.1, w.z + cos * 1.1), 2.2)
    // (it sways over the ruts as it rolls)
    const sway = w.state === 'rolling' ? Math.sin(w.rolled * 2.3) * 0.022 + Math.sin(w.rolled * 5.7) * 0.008 : 0
    this.s.setScalar(1)
    this.e.set(slope + down * 0.1, w.yaw, sway + down * 0.3 * lean)
    this.body.compose(this.p.set(w.x, y - down * 0.42 - sink, w.z), this.q.setFromEuler(this.e), this.s)
    this.put(this.bed, this.body)
    this.put(this.cover, down ? this.m.makeScale(1 + down * 0.12, 1 - down * 0.32, 1).premultiply(this.body) : this.body)
    // the wheels stand on the ground whatever the bed does over them; broken, they fall outward
    this.e.set(slope, w.yaw, 0)
    this.body.compose(this.p.set(w.x, y - sink, w.z), this.q.setFromEuler(this.e), this.s)
    const turn = w.rolled / WAGON.wheel
    for (let i = 0; i < 4; i++) {
      const [x, z] = WHEELS[i]
      const fall = down * (i % 3 ? 0.35 : 1.42) * Math.sign(x)
      this.e.set(turn, 0, -fall)
      this.q.setFromEuler(this.e)
      this.p.set(x + down * 0.35 * Math.sign(x), WAGON.wheel * Math.max(0.12, Math.cos(fall)), z)
      this.put(this.wheel, this.m.compose(this.p, this.q, this.s).premultiply(this.body))
    }
    if (eye && stands(w)) this.health(w, y, eye)
    const cards = puffs ? plumes() : null
    if (!cards) return
    if (w.state === 'down' && w.t < 0.5) for (let i = 0; i < 3; i++) cards.smoke(w.x + (Math.random() - 0.5) * 2.4, y + 0.4 + Math.random(), w.z + (Math.random() - 0.5) * 2.4, (Math.random() - 0.5) * 2, 1 + Math.random(), (Math.random() - 0.5) * 2, 1.3, 1.5, y, 0x9c8a72, 0.5)
    else if (w.state === 'rolling' && Math.random() < 0.4) cards.smoke(w.x - sin * 1.6, y + 0.15, w.z - cos * 1.6, -sin * 0.4, 0.4, -cos * 0.4, 1.1, 0.9, y, 0xa9977a, 0.28)
  }

  private far(x: number, y: number, z: number, eye: Eye): number {
    return Math.sqrt((x - eye.from.x) ** 2 + (y - eye.from.y) ** 2 + (z - eye.from.z) ** 2)
  }

  /** Green to red over a dark back. Further off a little larger, so that it can still be read. */
  private health(w: Wagon, ground: number, eye: Eye): void {
    const y = ground + BAR.up
    const k = Math.min(2, Math.max(1, this.far(w.x, y, w.z, eye) / 24))
    const share = Math.max(0.02, w.hp / w.maxHp)
    const width = BAR.width * k
    const height = BAR.height * k
    this.part(w.x, y, w.z, width + 0.08 * k, height + 0.08 * k, 0, 0, 0x14110e)
    this.part(w.x, y, w.z, width * share, height, (-width * (1 - share)) / 2, 0.03 * k, share > 0.5 ? 0xe2a13a : 0xd8432e)
  }

  /** A flat piece that looks at the camera: `aside` along the picture, `near` toward it. */
  private part(x: number, y: number, z: number, w: number, h: number, aside: number, near: number, hex: number): void {
    this.p.set(aside, 0, near).applyQuaternion(this.face)
    this.p.set(this.p.x + x, this.p.y + y, this.p.z + z)
    const i = this.bar.count
    this.put(this.bar, this.m.compose(this.p, this.face, this.s.set(w, h, 1)))
    if (this.bar.count > i) this.bar.setColorAt(i, this.c.setHex(hex))
  }

  private drop(d: Drop, puffs: number): void {
    const y = this.ground(d.x, d.z)
    // (it is thrown up out of the wreck, then turns slowly over the ground)
    const up = Math.min(1, d.t / 0.7)
    const lift = 0.35 + 0.12 * Math.sin(this.time * 2.6) + Math.sin(up * Math.PI) * 1.6
    this.e.set(0, this.time * 1.3, 0)
    this.put(this.crate, this.m.compose(this.p.set(d.x, y + lift, d.z), this.q.setFromEuler(this.e), this.s.setScalar(0.6 + 0.7 * up)))
    if (puffs) plumes()?.glow(d.x, y + 0.9, d.z, 0.35, 2.6, GOLD, 0.4)
  }

  private word(n: Note, eye: Eye): void {
    const y = this.ground(n.x, n.z) + (n.what === 'loot' ? 2 : 3.3) + Math.min(1, n.t / 0.4) * 0.5 + n.t * 0.12
    const near = Math.min(1, n.t / 0.15) * Math.min(1, (NOTE - n.t) / 0.35)
    // (nearly the same size on the screen, near or far)
    const size = near * Math.min(3.2, Math.max(0.6, this.far(n.x, y, n.z, eye) / 20))
    if (size > 0.01) this.put(this.words[n.what === 'slowed' ? 0 : 1], this.m.compose(this.p.set(n.x, y, n.z), this.face, this.s.setScalar(size)))
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const o of this.meshes) {
      o.geometry.dispose()
      o.dispose()
    }
    for (const m of this.mats) m.dispose()
    this.board?.map.dispose()
  }
}
