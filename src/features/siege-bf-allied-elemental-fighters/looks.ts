import * as THREE from 'three'
import { FACTION_COLORS, toElement, type FactionId } from '../../bases/core/index.ts'
import type { Figure, Stage3, Stage3Host } from '../../bases/integration/stage3/index.ts'
import { gaitClip, gaitCycles } from '../../game/army.ts'
import { GRIPS, type Crowd } from '../../game/crowd.ts'
import { WIND, BURST, type Company, type Fighter } from './company.ts'

interface March {
  begin(dt: number): void
  draw(c: Crowd, el: ReturnType<typeof toElement>, f: Figure, ground: Stage3Host['heightAt'], flash: ArrayLike<number>): boolean
}
const siblings: Record<string, { March?: new () => March }> = import.meta.env
  ? import.meta.glob('../ai-soldier-realism-armies/march.ts', { eager: true }) : {}
const Stride = siblings['../ai-soldier-realism-armies/march.ts']?.March
type Attribute = { array: ArrayLike<number> }
interface Band { count: number; anim: Attribute; matrix: Attribute }
interface Baked { bands: Band[]; grips: Float32Array }
const flash = [1, 1, 1]
const light = { flame: 0xff5314, tide: 0x18caff, gale: 0xa3fff2, stone: 0x7ee53b }
const core = { flame: 0xffeb83, tide: 0xd9ffff, gale: 0xffffff, stone: 0xeaffa7 }

// Fluted cloth panels run from a narrow collar down to a split, weighted
// hem, close enough to the body that the arms stay visible beside it.
// The front opens from the waist to leave room for the advancing knee.
function robe(el: FactionId) {
  const dye = FACTION_COLORS[el]
  const gold = 0xffca61, linen = 0xffedc2
  const rows = [
    // y, width, depth, forward offset, half arc, colour to next seam
    [1.53, .12, .13, -.02, 3.13, gold],
    [1.5, .15, .15, -.02, 3.13, dye.dark],
    [1.44, .23, .17, 0, 3.13, dye.main],
    [1.36, .25, .185, 0, 3.13, dye.main],
    [1.32, .245, .185, 0, 3.13, dye.main],
    [1.26, .225, .175, 0, 3.13, dye.main],
    [1.07, .2, .165, 0, 3.13, gold],
    [1.04, .2, .168, 0, 3.13, dye.dark],
    [.97, .205, .172, 0, 3.13, gold],
    [.95, .207, .174, 0, 3.13, dye.main],
    [.76, .24, .2, -.05, 2.46, dye.main],
    [.47, .29, .245, -.09, 1.96, dye.dark],
    [.41, .3, .25, -.1, 1.9, gold],
    [.375, .305, .255, -.105, 1.87, dye.dark],
    [.32, .31, .26, -.11, 1.83, dye.dark],
  ]
  const vertices: number[] = [], colors: number[] = [], index: number[] = []
  const color = new THREE.Color()
  const n = 32
  for (let j = 0; j + 1 < rows.length; j++) for (let k = 0; k < n; k++) {
    const start = vertices.length / 3
    for (let l = 0; l < 4; l++) {
      const r = rows[j + (l >> 1)]
      const u = (k + (l & 1)) / n * 2 - 1
      const a = u * r[4]
      const fold = Math.cos(u * Math.PI * 8)
      const w = 1 + fold * (j > 8 ? .07 : .024)
      vertices.push(r[1] * Math.sin(a) * w, r[0] + (j > 9 ? .085 * u * u : 0), r[3] - r[2] * Math.cos(a) * w)
      const edge = k === 0 || k === n - 1
      const brocade = j >= 9 && (k === 14 || k === 17)
      color.setHex(edge || brocade ? gold : j >= 9 && (k === 15 || k === 16) ? linen : rows[j][5])
      color.multiplyScalar(.95 + .13 * fold)
      colors.push(color.r, color.g, color.b)
    }
    index.push(start, start + 1, start + 2, start + 2, start + 1, start + 3)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

function pool(g: THREE.BufferGeometry, mat: THREE.Material, n: number) {
  const mesh = new THREE.InstancedMesh(g, mat, n)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.count = 0
  return mesh
}

export class Looks {
  readonly group = new THREE.Group()
  private readonly march = Stride ? new Stride() : null
  private readonly team: Company
  private readonly host: Stage3Host
  private readonly el: FactionId
  private readonly cloth = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  private readonly shine = new THREE.MeshBasicMaterial({ toneMapped: false })
  private readonly robes: THREE.InstancedMesh
  private readonly sparks: THREE.InstancedMesh
  private readonly dye: THREE.Color
  private readonly hot: THREE.Color
  private readonly cycle = new Float32Array(4)
  private readonly hand = new Float64Array(6)
  private still = false
  private detail = 0
  drawn = 0

  constructor(team: Company, host: Stage3Host) {
    this.team = team
    this.host = host
    this.el = team.match.o.attacker
    this.dye = new THREE.Color(light[this.el])
    this.hot = new THREE.Color(core[this.el])
    this.robes = pool(robe(this.el), this.cloth, 4)
    this.sparks = pool(this.el === 'stone' ? new THREE.DodecahedronGeometry(1) : new THREE.IcosahedronGeometry(1), this.shine, 256)
    this.sparks.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(256 * 3), 3).setUsage(THREE.DynamicDrawUsage)
    this.sparks.renderOrder = 2
    this.group.name = 'Allied elemental fighters'
    this.group.add(this.robes, this.sparks)
    host.scene.add(this.group)
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const m of [this.robes, this.sparks]) {
      m.geometry.dispose()
      m.dispose()
    }
    this.cloth.dispose()
    this.shine.dispose()
  }

  private spark(x: number, y: number, z: number, radius: number, lift: number, bright: boolean): void {
    const m = this.sparks
    const a = m.instanceMatrix.array
    const i = m.count++
    const j = i * 16
    a[j] = a[j + 10] = radius
    a[j + 5] = lift
    a[j + 12] = x
    a[j + 13] = y
    a[j + 14] = z
    m.setColorAt(i, bright ? this.hot : this.dye)
  }

  private dress(f: Fighter, b: Baked, band: Band, fine: boolean): void {
    const i = band.count - 1
    const m = band.matrix.array
    const j = i * 16
    const a = band.anim.array
    const p = a[i * 4] * GRIPS * 16, q = a[i * 4 + 1] * GRIPS * 16
    const mix = a[i * 4 + 2]
    const g = b.grips
    const t = this.still ? 0 : this.team.time * 5 + f.key
    const r = this.robes.instanceMatrix.array
    const k = this.robes.count++ * 16
    const sway = this.still ? 0 : Math.sin(t) * (0.016 + f.pace * 0.006)
    const pull = this.still ? 0 : f.pace * 0.022
    const bob = (g[p + 45] + (g[q + 45] - g[p + 45]) * mix - 1.8) * 0.38
    for (let c = 0; c < 3; c++) {
      const lean = m[j + c] * sway + m[j + 8 + c] * pull
      r[k + c] = m[j + c]
      r[k + 4 + c] = m[j + 4 + c] + lean
      r[k + 8 + c] = m[j + 8 + c]
      r[k + 12 + c] = m[j + 12 + c] + m[j + 4 + c] * bob - lean * 1.4
    }
    if (!fine) return
    for (let h = 0; h < 2; h++) {
      for (let c = 0; c < 3; c++) {
        const off = h * 16 + 12 + c
        this.hand[c] = g[p + off] + (g[q + off] - g[p + off]) * mix
      }
      for (let c = 0; c < 3; c++) {
        this.hand[3 + c] = m[j + 12 + c] + m[j + c] * this.hand[0] + m[j + 4 + c] * this.hand[1] + m[j + 8 + c] * this.hand[2]
      }
      const charging = f.age >= 0 && f.age < WIND
      const size = charging ? .13 + .3 * f.age : f.link > 0 ? .165 : .108
      const x = this.hand[3], y = this.hand[4], z = this.hand[5]
      this.spark(x, y, z, size, size * (this.el === 'flame' ? 1.6 : 1), false)
      this.spark(x, y + size * .75, z, size * .74, size, true)
      if (!this.still) for (let v = 0; v < this.detail; v++) {
        const angle = t + v * 2.4
        const u = (t * .35 + v * .38) % 1
        const w = size * (1.2 + u)
        this.spark(x + w * Math.sin(angle), y + (this.el === 'flame' ? u * .35 : Math.sin(angle * 2) * .1),
          z + w * Math.cos(angle), .026, .055, v % 2 === 0)
      }
    }
  }

  private effects(f: Fighter): void {
    const ground = this.host.heightAt
    if (f.ward > 0 && f.saved?.alive) {
      const s = f.saved
      const y = ground(s.x, s.z) + 0.85
      const count = this.still ? 5 : 9
      for (let i = 0; i < count; i++) {
        const a = 3 * (i / (count - 1) - .5)
        this.spark(s.x + .63 * Math.sin(a), y, s.z + .63 * Math.cos(a), .07, f.ward * .92, i % 2 === 0)
      }
    }
    if (f.age < WIND) return
    const u = (f.age - WIND) / f.flight
    const y = ground(f.tx, f.tz) + f.height
    if (u < 1) {
      const start = ground(f.ox, f.oz) + 1.31
      const n = this.still ? 3 : 6 + this.detail * 3
      const stone = this.el === 'stone'
      const arc = stone ? 9 : this.el === 'tide' ? 3 : 5
      for (let i = 0; i < n; i++) {
        const t = u - i * .012
        if (t < 0) break
        const w = 1 - i / n
        const r = (stone ? .32 : .225) * w
        const a = t * 32
        const curl = this.still || stone ? 0 : (1 - w) * (this.el === 'gale' ? .62 : .24)
        this.spark(f.ox + (f.tx - f.ox) * t + curl * Math.cos(a), start + (y - start) * t + arc * t * (1 - t) + curl * Math.sin(a),
          f.oz + (f.tz - f.oz) * t, r, r * (this.el === 'flame' ? 1.45 : 1), i === 0 || i % 4 === 3)
      }
    } else {
      const t = (f.age - WIND - f.flight) / BURST
      const n = this.still ? 1 : 5 + this.detail * 3
      for (let i = 0; i < n; i++) {
        const a = i * 2.4
        const w = this.still ? 0 : t * (1 + (i % 3) * .34)
        const r = (1 - t) * .19
        this.spark(f.tx + w * Math.sin(a), y + w * (1.4 - t - i % 2), f.tz + w * Math.cos(a), r, r * 1.8, i % 2 === 0)
      }
    }
  }

  draw(dt: number, camera: THREE.Camera, shadow: Parameters<Stage3['draw']>[3]): void {
    const h = this.host, team = this.team
    this.group.visible = team.match.stage === 'outer' && !team.match.result
    if (!this.group.visible) return
    this.drawn = this.robes.count = this.sparks.count = 0
    this.still = h.reduceMotion()
    const tier = h.tier()
    this.detail = tier === 'low' ? 1 : tier === 'medium' ? 3 : 5
    const crowd = h.crowd
    const el = toElement(this.el)
    const b = (crowd as unknown as { els?: Map<string, Baked> }).els?.get(el)
    const dur = crowd.clipLengths(el)
    if (!b || !dur) return
    this.march?.begin(dt)
    for (let i = 0; i < team.team.length; i++) {
      const f = team.team[i]
      const dx = f.x - camera.position.x, dz = f.z - camera.position.z
      const d = dx * dx + dz * dz
      const near = b.bands[0].count, far = b.bands[1].count
      if (!this.march?.draw(crowd, el, f, h.heightAt, flash)) {
        const clip = f.swing >= 0 ? 'punch' : f.pace > .45 ? gaitClip(f.pace) : 'idle'
        this.cycle[i] += gaitCycles(f.pace, dt, dur)
        const t = clip === 'idle' ? team.time + i : clip === 'punch' ? f.swing / .6 * dur.punch : this.cycle[i] % 1 * dur[clip]
        crowd.add(el, f.x, h.heightAt(f.x, f.z), f.z, f.yaw, 1, clip, t, 0, 0, 0)
      }
      const band = b.bands[0].count > near ? b.bands[0] : b.bands[1].count > far ? b.bands[1] : null
      if (band) {
        this.drawn++
        shadow(f.x, f.z, 1, 0)
        if (d < (tier === 'low' ? 2304 : 4900)) this.dress(f, b, band, d < (tier === 'low' ? 576 : 1600))
      }
      if (d < 4900) this.effects(f)
    }
    this.robes.instanceMatrix.needsUpdate = true
    this.sparks.instanceMatrix.needsUpdate = true
    this.sparks.instanceColor!.needsUpdate = true
  }
}
