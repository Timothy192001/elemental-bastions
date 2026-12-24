// What hangs and flies: garlands of pennants and paper lanterns over the market, and what comes out of the pouch. Two
// instanced meshes and one cloud of points, all made up front; nothing is allocated in a frame.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'
import { toCity } from './place.ts'
import { Pieces, hang } from './shapes.ts'
import { SIGN_Y, TIP, type Mats } from './stall.ts'
import type { FestId } from './stock.ts'

interface Cord { a: THREE.Vector3; b: THREE.Vector3; sag: number; flags: number; lamps: number }

const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z)
const own = (x: number, y: number, z: number): THREE.Vector3 => {
  const [cx, cz] = toCity(x, z)
  return v(cx, y, cz)
}

/** From the sign's pole down to the front posts: in both views of the city. */
const STALL_CORDS: readonly Cord[] = [-1, 1].map((s) => ({ a: own(0, SIGN_Y - 0.5, 0), b: own(s * TIP.x, TIP.y + 0.12, TIP.z + 0.5), sag: 0.14, flags: 6, lamps: 1 }))

/** Over the outpost's market, between the sign boards of its four stalls (`architecture.ts` `market`, scale 1.35), and
 *  across the plaza to ours, so that one sees where the stock of the day is. */
export const BOARD = { y: 4.66, z: 0.78, near: 1.95, far: 5.3 } as const
const MARKET_CORDS: readonly Cord[] = [-1, 1].flatMap((s) => [
  { a: v(-BOARD.near, BOARD.y, s * BOARD.z), b: v(BOARD.near, BOARD.y, s * BOARD.z), sag: 0.45, flags: 9, lamps: 1 },
  { a: v(-BOARD.far, BOARD.y, s * BOARD.z), b: own(-s * TIP.x, TIP.y + 0.12, TIP.z + 0.5), sag: 0.5, flags: 15, lamps: 3 },
])

const CORDS = [...STALL_CORDS, ...MARKET_CORDS]
const FLAGS = CORDS.reduce((n, c) => n + c.flags, 0)
const LAMPS = CORDS.reduce((n, c) => n + c.lamps, 0)
/** how many of each are the stall's own: the rest only hang over the outpost's market */
const FLAGS_OWN = STALL_CORDS.reduce((n, c) => n + c.flags, 0)
const LAMPS_OWN = STALL_CORDS.reduce((n, c) => n + c.lamps, 0)

const RISERS = 6
const BURSTS = 3
const SPARKS = 130

interface Riser { t: number; x: number; y: number; z: number; phase: number }
interface Burst { t: number; x: number; y: number; z: number; top: number; rain: boolean }

/** Seconds: a rocket's climb, its flower, and a lantern's way up. */
const CLIMB = 1.05
const BLOOM = { flower: 2.1, rain: 3.4 } as const
const DRIFT = 20

/** One that is free, or else the one that has been up longest. */
const slotOf = <T extends { t: number }>(list: readonly T[]): T => list.find((x) => x.t < 0) ?? list.reduce((a, b) => (b.t > a.t ? b : a))

export class Festoon {
  readonly group = new THREE.Group()
  private readonly flags: THREE.InstancedMesh
  private readonly lamps: THREE.InstancedMesh
  private readonly cords: THREE.Mesh
  private readonly marketCords: THREE.Mesh
  private readonly sky: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>
  private readonly round: THREE.DataTexture
  private readonly at: { p: THREE.Vector3; yaw: number; phase: number }[] = []
  private readonly lampAt: { p: THREE.Vector3; phase: number }[] = []
  private readonly risers: Riser[] = Array.from({ length: RISERS }, () => ({ t: -1, x: 0, y: 0, z: 0, phase: 0 }))
  private readonly bursts: Burst[] = Array.from({ length: BURSTS }, () => ({ t: -1, x: 0, y: 0, z: 0, top: 0, rain: false }))
  private readonly dirs = new Float32Array(SPARKS * 3)
  private readonly tints: readonly [THREE.Color, THREE.Color, THREE.Color]
  private readonly calm: boolean
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ')
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private time = 0
  private view = ''

  constructor(mats: Mats, dye: number, calm: boolean) {
    this.calm = calm
    this.tints = [new THREE.Color(dye).lerp(new THREE.Color(0xffffff), 0.35), new THREE.Color(0xffe6a8), new THREE.Color(0xffa838)]
    const string = (list: readonly Cord[]): THREE.Mesh => {
      const c = new Pieces(1, 0)
      for (const { a, b, sag } of list) c.cord(a, b, sag, 0x5b4a38)
      const o = new THREE.Mesh(c.finish(), mats.solid)
      this.group.add(o)
      return o
    }
    this.cords = string(STALL_CORDS)
    this.marketCords = string(MARKET_CORDS)

    const pennant = new THREE.BufferGeometry()
    pennant.setAttribute('position', new THREE.Float32BufferAttribute([-0.15, 0, 0, 0, -0.4, 0, 0.15, 0, 0], 3))
    this.flags = new THREE.InstancedMesh(new Pieces(1, 0).add(pennant, 0xffffff).finish(), mats.cloth, FLAGS)
    const lantern = new Pieces(1, 0)
      .lathe([[0.1, 0.02], [0.17, 0.1], [0.18, 0.2], [0.14, 0.32], [0.09, 0.36]], 10, 0xffb65c)
      .lathe([[0.1, 0.35], [0.1, 0.39], [0, 0.41]], 10, 0x5a3a22).lathe([[0, 0], [0.105, 0], [0.105, 0.03], [0, 0.03]], 10, 0x5a3a22)
    this.lamps = new THREE.InstancedMesh(lantern.finish().translate(0, -0.41, 0), mats.glow, LAMPS + RISERS)
    const white = new THREE.Color(0xf2e8d2)
    const colour = new THREE.Color(dye)
    const gold = new THREE.Color(0xd9a83c)
    for (const { a, b, sag, flags, lamps } of CORDS) {
      const yaw = Math.atan2(-(b.z - a.z), b.x - a.x)
      for (let i = 0; i < flags; i++) {
        this.flags.setColorAt(this.at.length, [colour, white, gold][i % 3])
        this.at.push({ p: hang(a, b, sag, (i + 0.5) / flags, v(0, 0, 0)), yaw, phase: this.at.length * 0.7 })
      }
      for (let i = 0; i < lamps; i++) this.lampAt.push({ p: hang(a, b, sag, (i + 0.5) / lamps, v(0, 0, 0)), phase: this.lampAt.length * 1.9 })
    }
    for (const o of [this.flags, this.lamps]) {
      o.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      // (they hang right across the plaza: worth no test, and the sphere would be wrong once a lantern flies)
      o.frustumCulled = false
      this.group.add(o)
    }

    // sparks, spread evenly over a ball, a little unevenly fast
    const rnd = makeRng(77)
    for (let i = 0; i < SPARKS; i++) {
      const y = 1 - ((i + 0.5) / SPARKS) * 2
      const r = Math.sqrt(1 - y * y)
      const k = 0.78 + rnd() * 0.3
      this.dirs.set([Math.cos(i * 2.39996) * r * k, y * k, Math.sin(i * 2.39996) * r * k], i * 3)
    }
    const g = new THREE.BufferGeometry()
    for (const [name, size] of [['position', 3], ['color', 4]] as const) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(BURSTS * SPARKS * size), size).setUsage(THREE.DynamicDrawUsage))
    const px = new Uint8Array(32 * 32 * 4)
    for (let i = 0; i < 1024; i++) {
      const d = Math.hypot((i % 32) - 15.5, Math.floor(i / 32) - 15.5) / 15.5
      px.fill(Math.round(255 * Math.max(0, 1 - d) ** 1.6), i * 4, i * 4 + 4)
    }
    this.round = new THREE.DataTexture(px, 32, 32)
    this.round.magFilter = this.round.minFilter = THREE.LinearFilter
    this.round.needsUpdate = true
    this.sky = new THREE.Points(g, new THREE.PointsMaterial({ name: 'stall-sky', map: this.round, size: 0.95, vertexColors: true, transparent: true, depthWrite: false, fog: false }))
    this.sky.frustumCulled = false
    this.sky.visible = false
    this.group.add(this.sky)
    this.hangAll()
  }

  /** Which view of the city is seen: the market's garlands only hang over the outpost's. */
  show(view: 'outpost' | 'city'): void {
    if (view === this.view) return
    this.view = view
    const market = view === 'outpost'
    this.marketCords.visible = market
    this.flags.count = market ? FLAGS : FLAGS_OWN
    this.hangAll()
  }

  private hangAll(): void {
    const { time, m, q, e, p, s } = this
    const wind = this.calm ? 0 : 1
    for (let i = 0; i < this.flags.count; i++) {
      const f = this.at[i]
      const w = time * 2.6 + f.phase
      e.set(wind * (0.22 + 0.24 * Math.sin(w) + 0.1 * Math.sin(w * 2.3)), f.yaw, wind * 0.1 * Math.sin(w * 1.4))
      this.flags.setMatrixAt(i, m.compose(f.p, q.setFromEuler(e), s.setScalar(1)))
    }
    this.flags.instanceMatrix.needsUpdate = true
    for (let i = 0; i < LAMPS; i++) {
      const l = this.lampAt[i]
      const w = time * 1.3 + l.phase
      e.set(wind * 0.1 * Math.sin(w), 0, wind * 0.13 * Math.sin(w * 0.8 + 1))
      this.lamps.setMatrixAt(i, m.compose(l.p, q.setFromEuler(e), s.setScalar(i < LAMPS_OWN || this.view === 'outpost' ? 1 : 0)))
    }
    for (let i = 0; i < RISERS; i++) {
      const r = this.risers[i]
      const w = r.t * 0.9 + r.phase
      const k = r.t < 0 ? 0 : Math.min(1, r.t * 2, (DRIFT - r.t) / 3)
      e.set(0.08 * Math.sin(w), w * 0.3, 0.08 * Math.cos(w))
      p.set(r.x + r.t * 0.28 + Math.sin(w * 0.7) * 0.5, r.y + r.t * 0.95, r.z + Math.cos(w * 0.5) * 0.5)
      this.lamps.setMatrixAt(LAMPS + i, m.compose(p, q.setFromEuler(e), s.setScalar(k * 1.5)))
    }
    this.lamps.instanceMatrix.needsUpdate = true
  }

  /** One out of the pouch, `ahead` of somebody at `x, z` who looks along `yaw`. */
  use(id: FestId, x: number, z: number, yaw: number): void {
    const [sx, cz] = [Math.sin(yaw), Math.cos(yaw)]
    if (id === 'sky-lantern') {
      const r = slotOf(this.risers)
      Object.assign(r, { t: 0, x: x + sx * 3.2, y: 1.5, z: z + cz * 3.2, phase: this.time })
      return
    }
    const b = slotOf(this.bursts)
    Object.assign(b, { t: 0, x: x + sx * 26, y: 3, z: z + cz * 26, top: 15, rain: id === 'gold-rain' })
  }

  /** What is in the air now. */
  flying(): { lanterns: number; rockets: number } {
    return { lanterns: this.risers.filter((r) => r.t >= 0).length, rockets: this.bursts.filter((b) => b.t >= 0).length }
  }

  private burn(dt: number): void {
    let any = false
    const { position, color } = this.sky.geometry.attributes
    const pos = position.array as Float32Array
    const col = color.array as Float32Array
    for (let n = 0; n < BURSTS; n++) {
      const b = this.bursts[n]
      const from = n * SPARKS * 3
      if (b.t < 0) continue
      b.t += dt
      const life = b.rain ? BLOOM.rain : BLOOM.flower
      const u = b.t - CLIMB
      if (u > life) {
        b.t = -1
        col.fill(0, n * SPARKS * 4, (n + 1) * SPARKS * 4)
        any = true
        continue
      }
      any = true
      for (let i = 0; i < SPARKS; i++) {
        const o = from + i * 3
        const h = (n * SPARKS + i) * 4
        if (u < 0) {
          // the climb: a short tail behind its head
          const back = Math.max(0, b.t - i * 0.006)
          const k = 1 - (1 - back / CLIMB) ** 2
          const lit = i < 40 ? 1 - i / 40 : 0
          pos[o] = b.x + Math.sin(back * 9) * 0.12
          pos[o + 1] = b.y + (b.top - b.y) * k
          pos[o + 2] = b.z
          col[h] = 1.6
          col[h + 1] = 1.1
          col[h + 2] = 0.6
          col[h + 3] = lit
          continue
        }
        // thrown out, held by the air, and down
        const out = (b.rain ? 5 : 6.4) * (1 - Math.exp(-u * 2.6))
        const fall = b.rain ? 1.1 * u * u : 0.42 * u * u
        pos[o] = b.x + this.dirs[i * 3] * out
        pos[o + 1] = b.top + this.dirs[i * 3 + 1] * out - fall
        pos[o + 2] = b.z + this.dirs[i * 3 + 2] * out
        const fade = Math.max(0, 1 - u / life)
        const twinkle = b.rain && u > 0.7 ? 0.55 + 0.45 * Math.sin(u * 23 + i * 4.1) : 1
        const c = b.rain ? this.tints[2] : this.tints[i % 3 === 0 ? 1 : 0]
        const k = u < 0.12 ? 3 : 1.7
        col[h] = c.r * k
        col[h + 1] = c.g * k
        col[h + 2] = c.b * k
        col[h + 3] = Math.min(1, fade * 1.6) * twinkle
      }
    }
    this.sky.visible = any
    if (any) position.needsUpdate = color.needsUpdate = true
  }

  update(dt: number): void {
    this.time += dt
    let flying = false
    for (const r of this.risers) {
      if (r.t < 0) continue
      flying = true
      r.t += dt
      if (r.t >= DRIFT) r.t = -1
    }
    if (!this.calm || flying) this.hangAll()
    this.burn(dt)
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const o of [this.flags, this.lamps]) {
      o.geometry.dispose()
      o.dispose()
    }
    this.cords.geometry.dispose()
    this.marketCords.geometry.dispose()
    this.sky.geometry.dispose()
    this.sky.material.dispose()
    this.round.dispose()
  }
}
