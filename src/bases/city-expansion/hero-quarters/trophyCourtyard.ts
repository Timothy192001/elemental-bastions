// The courtyard's honours: the faction's crest monument, one plinth a trophy, the win-streak banners and the lamps. What a
// city's level adds is in rules.ts and plan.ts; `show` puts out what the record has earned. Repeated things are instanced.
import * as THREE from 'three'
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import { bannerCloth, bannerMaterial, crestMaterial } from './crest.ts'
import { Kit, Piece, block, hexStuff, placed, turned, type Stuff } from './pieces.ts'
import { MONUMENT_RADIUS, PLINTH, PLOT, bannerPlaces, gateSign, lampPlaces, plinthPlaces, type Place } from './plan.ts'
import { LEVEL_SPECS, shownTrophies, streakBanners, type BannerTrim, type CityLevel, type TrophyRecord } from './rules.ts'
import type { Surfaces } from './surfaces.ts'
import { BANNER, bannerHem, bannerPole, lampShape, plinthTrim, trophyShape } from './worked.ts'

/** Seconds a monument takes to come up, and a banner to unroll. */
export const RISE = { monument: 2.4, banner: 0.7, stagger: 0.09 } as const

const smooth01 = (t: number): number => {
  const k = Math.min(1, Math.max(0, t))
  return k * k * (3 - 2 * k)
}

export class TrophyCourtyard {
  readonly group = new THREE.Group()
  readonly level: CityLevel
  triangles = 0
  private readonly faction: FactionId
  private readonly surfaces: Surfaces
  private readonly monument = new THREE.Group()
  private readonly own: (() => void)[] = []
  private readonly banners: readonly Place[]
  private readonly plinths: readonly Place[]
  private readonly cellSize: number
  private cloth: { mesh: THREE.InstancedMesh; hem: THREE.InstancedMesh | null; free: () => void } | null = null
  private trophies: THREE.Mesh | null = null
  private spinner: THREE.Object3D | null = null
  private shown = ''
  private trim: BannerTrim = 0
  private hung = 0
  private readonly drop: number[]
  private rising: number
  private time = 0

  constructor(o: { faction: FactionId; level: CityLevel; surfaces: Surfaces; low: boolean; rise: boolean }) {
    this.faction = o.faction
    this.level = o.level
    this.surfaces = o.surfaces
    this.cellSize = o.low ? 128 : 256
    this.rising = o.rise ? 0 : 1
    this.group.name = 'trophy-courtyard'
    this.plinths = plinthPlaces(o.level)
    this.banners = bannerPlaces(o.level)
    this.drop = this.banners.map(() => 0)
    this.buildMonument(o.low ? 256 : 512)
    this.buildPlinths()
    this.repeat('quarters-banner-poles', bannerPole(o.level), o.surfaces.arms, this.banners.map((p) => placed(p.x, 0, p.z, 0, p.yaw)))
    const lamps = lampPlaces(o.level)
    if (lamps.length) this.repeat('quarters-lamps', lampShape(o.faction, o.level), o.surfaces.arms, lamps.map((p) => placed(p.x, 0, p.z)))
    this.lift()
  }

  private repeat(name: string, geometry: THREE.BufferGeometry, material: THREE.Material, at: readonly THREE.Matrix4[], owned = true): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(geometry, material, at.length)
    m.name = name
    at.forEach((a, i) => m.setMatrixAt(i, a))
    m.castShadow = m.receiveShadow = true
    m.computeBoundingSphere()
    this.group.add(m)
    if (owned) {
      this.triangles += (geometry.getAttribute('position').count / 3) * at.length
      this.own.push(() => {
        geometry.dispose()
        m.dispose()
      })
    }
    return m
  }

  private buildPlinths(): void {
    const kit = new Kit()
    const { half: h, height } = PLINTH
    const low = this.level === 1
    kit.add('cut', block(h * 2, low ? 0.16 : 0.2, h * 2, 0.04), [0, 0.09, 0], { foot: 0.2 })
    kit.add('cut', block(h * 1.72, height - 0.2, h * 1.72, low ? 0.07 : 0.035), [0, height / 2, 0], { foot: 0.5 })
    kit.add('cut', block(h * 1.92, 0.12, h * 1.92, 0.04), [0, height - 0.06, 0], { tint: [1.08, 1.08, 1.08] })
    const at = this.plinths.map((p) => placed(p.x, 0, p.z, 0, p.yaw))
    this.repeat('quarters-plinths', kit.build().get('cut')!, this.surfaces.materials.cut, at)
    this.repeat('quarters-plinth-trim', plinthTrim(this.level, this.faction), this.surfaces.arms, at)
  }

  private buildMonument(crest: number): void {
    const { level, faction } = this
    const kit = new Kit()
    const extra = new Piece()
    const r = MONUMENT_RADIUS[level]
    const tip = LEVEL_SPECS[level].height
    const steps = level === 1 ? 1 : level < 4 ? 2 : 3
    const c = FACTION_COLORS[faction]
    const metal: Stuff = level < 3 ? [0.13, 0.13, 0.135, 0.92, 0.5, 0] : level < 5 ? [0.5, 0.31, 0.1, 1, 0.34, 0] : [0.85, 0.53, 0.14, 1, 0.24, 0]
    const light = hexStuff(c.accent, 0.5, 0, 0.3, 0.75)
    const eight = (rr: number, h: number): THREE.BufferGeometry => {
      const k = rr / Math.cos(Math.PI / 8)
      return turned([[0.001, 0], [k, 0], [k, h - 0.035], [k - 0.035, h], [0.001, h]], 8).rotateY(Math.PI / 8).toNonIndexed()
    }
    let y = 0
    for (let i = 0; i < steps; i++) {
      const g = eight(r - i * 0.32, 0.24)
      g.computeVertexNormals()
      kit.add('cut', g, [0, y, 0], { foot: 0.3 })
      y += 0.24
    }
    // the shaft: rough at first, dressed and tapering later
    const w = [0.78, 0.82, 0.92, 1.05, 1.2][level - 1]
    const crown = [0.12, 0.35, 0.65, 1, 1.5][level - 1]
    const shaft = tip - crown - y
    if (level === 1) {
      const g = block(w * 1.35, shaft, w * 0.62, 0.12)
      const pos = g.getAttribute('position')
      for (let i = 0; i < pos.count; i++) {
        const up = pos.getY(i) / shaft + 0.5
        pos.setX(i, pos.getX(i) * (1 - up * 0.22) + up * 0.05)
        pos.setY(i, pos.getY(i) + pos.getX(i) * up * 0.22)
      }
      kit.add('cut', g, [0, y + shaft / 2 - 0.03, 0], { foot: 0.6 })
    } else {
      const base = Math.min(0.55, shaft * 0.18)
      kit.add('cut', block(w * 1.35, base, w * 1.35, 0.06), [0, y + base / 2, 0], { foot: 0.8 })
      const g = block(w, shaft - base, w, 0.06)
      const pos = g.getAttribute('position')
      for (let i = 0; i < pos.count; i++) {
        const k = 1 - (pos.getY(i) / (shaft - base) + 0.5) * 0.22
        pos.setX(i, pos.getX(i) * k)
        pos.setZ(i, pos.getZ(i) * k)
      }
      kit.add(level >= 3 ? 'cut' : 'wall', g, [0, y + base + (shaft - base) / 2, 0])
      kit.add('cut', block(w * 1.06, 0.16, w * 1.06, 0.05), [0, y + shaft - 0.06, 0], { tint: [1.1, 1.1, 1.1] })
      const bands = level - 1
      for (let i = 0; i < bands; i++) {
        const t = (i + 0.35) / bands
        const k = w * (1 - t * 0.22) + 0.035
        extra.add(block(k, 0.055, k, 0.012), metal, placed(0, y + base + 0.05 + t * (shaft - base - 0.2), 0))
      }
      if (level >= 4) for (let i = 0; i < 4; i++) {
        // light in a seam up each corner
        const a = Math.PI / 4 + (i * Math.PI) / 2
        const d = w * 0.5 * Math.SQRT2
        extra.add(block(0.04, shaft - base - 0.5, 0.04, 0.01), light, placed(Math.sin(a) * d * 0.905, y + base + (shaft - base) / 2 - 0.05, Math.cos(a) * d * 0.905, -0.0, a).multiply(new THREE.Matrix4().makeRotationX(-Math.atan((w * 0.11 * Math.SQRT2) / (shaft - base)))))
      }
    }
    this.crown(kit, extra, y + shaft, crown, w, metal, light)
    // from level 3 guard stones at the four corners, and at 5 they carry lights of their own
    if (level >= 3) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const d = r * 0.66
      const h = 0.55 + level * 0.12
      kit.add('cut', turned([[0.17, 0], [0.17, 0.12], [0.12, 0.17], [0.1, h - 0.1], [0.15, h - 0.04], [0.15, h], [0.001, h]], 10), [sx * d, 0.2, sz * d], { foot: 0.3 })
      extra.add(new THREE.OctahedronGeometry(0.1).scale(0.85, 1.6, 0.85), level === 5 ? light : metal, placed(sx * d, 0.34 + h, sz * d))
    }

    // the crest on both faces, in a ring of metal
    const { material, dispose } = crestMaterial(faction, level, crest)
    const cr = [0.36, 0.46, 0.6, 0.78, 0.98][level - 1]
    const cy = Math.min(tip - crown - cr - 0.05, y + shaft * 0.62)
    const depth = level === 1 ? w * 0.31 : (w * (1 - ((cy - y) / shaft) * 0.2)) / 2
    const faces: THREE.Matrix4[] = []
    for (const s of [1, -1]) {
      faces.push(placed(0, cy, s * (depth + 0.09), 0, s > 0 ? 0 : Math.PI))
      extra.add(new THREE.CylinderGeometry(cr * 1.02, cr * 1.05, 0.09, 40).rotateX(Math.PI / 2), metal, placed(0, cy, s * (depth + 0.04)))
      extra.add(new THREE.TorusGeometry(cr * 1.02, 0.035 + cr * 0.02, 8, 48), metal, placed(0, cy, s * (depth + 0.085)))
      if (level >= 3) for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2
        const ray = level >= 4 ? (i % 3 ? 0.16 : 0.34) : 0.09
        extra.add(new THREE.ConeGeometry(0.05 + ray * 0.1, ray + 0.1, 4).translate(0, (ray + 0.1) / 2, 0), metal, placed(Math.sin(a) * cr * 1.03, cy + Math.cos(a) * cr * 1.03, s * (depth + 0.05), 0, 0, -a))
      }
    }
    const plate = new THREE.CircleGeometry(cr, 48)
    const medal = new THREE.InstancedMesh(plate, material, 2)
    faces.forEach((m, i) => medal.setMatrixAt(i, m))
    medal.name = 'quarters-crest'
    medal.receiveShadow = true
    medal.computeBoundingSphere()
    this.monument.add(medal)
    // and a small one over the way in
    const over = gateSign(level)
    const sign = new THREE.Mesh(plate, material)
    sign.name = 'quarters-gate-crest'
    sign.position.set(0, over.y, over.z + 0.04)
    sign.scale.setScalar(0.33 / cr)
    sign.receiveShadow = true
    this.group.add(sign)

    this.monument.name = 'crest-monument'
    this.monument.position.set(PLOT.monument.x, 0, PLOT.monument.z)
    const put = (g: THREE.BufferGeometry, m: THREE.Material): void => {
      const mesh = new THREE.Mesh(g, m)
      mesh.castShadow = mesh.receiveShadow = true
      this.monument.add(mesh)
      this.triangles += g.getAttribute('position').count / 3
    }
    for (const [id, g] of kit.build()) put(g, id === 'glow' ? this.surfaces.glow : this.surfaces.materials[id])
    if (!extra.empty) put(extra.build(), this.surfaces.arms)
    this.group.add(this.monument)
    this.own.push(() => {
      dispose()
      medal.dispose()
      this.monument.traverse((o) => (o as THREE.Mesh).geometry?.dispose())
    })
  }

  /** What the monument ends in: standing slate, a spire of ice, a bowl of coals, turning vanes. */
  private crown(kit: Kit, extra: Piece, y: number, h: number, w: number, metal: Stuff, light: Stuff): void {
    const { faction, level } = this
    if (level === 1) return
    if (faction === 'stone') {
      const n = level + 1
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + 0.4
        const tall = i === 0 ? h : h * (0.45 + 0.12 * (i % 3))
        const d = i === 0 ? 0 : w * 0.24
        const at = placed(Math.sin(a) * d, y, Math.cos(a) * d, Math.cos(a) * (i ? 0.14 : 0), a, -Math.sin(a) * (i ? 0.14 : 0))
        kit.add('cut', new THREE.CylinderGeometry(0.02 + h * 0.035, 0.08 + h * 0.11, tall, 5).translate(0, tall / 2 - 0.03, 0), at, { tint: i % 2 ? [0.75, 0.88, 0.62] : [1, 1, 1] })
      }
      if (level >= 4) extra.add(new THREE.TorusGeometry(w * 0.42, 0.035, 8, 36).rotateX(Math.PI / 2), metal, placed(0, y + 0.06, 0))
    } else if (faction === 'tide') {
      const n = level + 2
      for (let i = 0; i < n; i++) {
        const a = (i / (n - 1)) * Math.PI * 2
        const tall = i === 0 ? h : h * (0.36 + 0.1 * (i % 3))
        const d = i === 0 ? 0 : w * 0.27
        extra.add(new THREE.CylinderGeometry(0.001, 0.05 + h * 0.1, tall, 6).translate(0, tall / 2 - 0.02, 0), [0.32, 0.56, 0.68, 0.1, 0.12, level >= 4 ? 0.12 : 0.04], placed(Math.sin(a) * d, y, Math.cos(a) * d, Math.cos(a) * (i ? 0.24 : 0), a, -Math.sin(a) * (i ? 0.24 : 0)))
      }
      extra.add(new THREE.TorusGeometry(w * 0.4, 0.035, 8, 36).rotateX(Math.PI / 2), metal, placed(0, y + 0.05, 0))
    } else if (faction === 'flame') {
      const b = 0.18 + h * 0.34
      extra.add(turned([[0.08, 0], [0.12, 0.06], [0.06, 0.14], [b * 0.7, h * 0.3], [b, h * 0.52], [b * 1.05, h * 0.55], [b * 0.92, h * 0.53], [b * 0.5, h * 0.42], [0.001, h * 0.4]], 24), metal, placed(0, y, 0))
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4
        const d = b * 0.62 * Math.sqrt(i / 9)
        const tall = h * (0.5 - d * 0.42)
        extra.add(turned([[0.001, 0], [b * 0.2, tall * 0.2], [b * 0.15, tall * 0.5], [0.001, tall]], 7), hexStuff(i % 3 ? 0xff7a2c : 0xffc05a, 0.75, 0, 0.5, 0.6), placed(Math.sin(a) * d, y + h * 0.44, Math.cos(a) * d, Math.cos(a) * 0.12, a, -Math.sin(a) * 0.12))
      }
    } else {
      // vanes on a mast; they turn (see update)
      extra.add(turned([[0.05, 0], [0.03, h * 0.6], [0.02, h * 0.96], [0.001, h]], 10), metal, placed(0, y, 0))
      const p = new Piece()
      const n = level + 1
      const reach = 0.22 + h * 0.36
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2
        const vane = new THREE.Shape()
        vane.moveTo(0.04, -0.02)
        vane.quadraticCurveTo(reach * 0.5, -reach * 0.22, reach, -reach * 0.04)
        vane.quadraticCurveTo(reach * 0.62, reach * 0.3, 0.04, reach * 0.12)
        p.add(new THREE.ExtrudeGeometry(vane, { depth: 0.014, bevelEnabled: false, curveSegments: 8 }), i % 2 ? metal : [0.62, 0.68, 0.72, 0.3, 0.4, 0], placed(0, 0, 0, 0.5, a).premultiply(new THREE.Matrix4()))
      }
      p.add(new THREE.SphereGeometry(0.075, 14, 10), level >= 4 ? light : metal)
      const g = p.build()
      const mesh = new THREE.Mesh(g, this.surfaces.arms)
      mesh.name = 'crest-vanes'
      mesh.castShadow = true
      mesh.position.y = y + h * 0.68
      this.triangles += g.getAttribute('position').count / 3
      this.spinner = mesh
      this.monument.add(mesh)
    }
  }

  /** Put out what the record has earned. Does nothing when that is what stands here. */
  show(record: TrophyRecord): void {
    const trophies = shownTrophies(record, this.level)
    const key = JSON.stringify([trophies.map((t) => [t.trophy.id, t.grade]), record.beaten])
    if (key !== this.shown) {
      this.shown = key
      this.clearTrophies()
      const p = new Piece()
      trophies.forEach(({ trophy, grade }, i) => {
        if (!grade) return
        const at = this.plinths[i]
        p.join(trophyShape(trophy.id, grade, record.beaten), placed(at.x, PLINTH.height, at.z, 0, at.yaw).scale(new THREE.Vector3(1.15, 1.15, 1.15)))
      })
      if (!p.empty) {
        this.trophies = new THREE.Mesh(p.build(), this.surfaces.arms)
        this.trophies.name = 'quarters-trophies'
        this.trophies.castShadow = this.trophies.receiveShadow = true
        this.group.add(this.trophies)
      }
    }
    const { hung, trim } = streakBanners(record, this.level)
    if (!this.cloth || trim !== this.trim) this.sew(trim)
    this.trim = trim
    this.hung = hung
  }

  private clearTrophies(): void {
    this.trophies?.removeFromParent()
    this.trophies?.geometry.dispose()
    this.trophies = null
  }

  private sew(trim: BannerTrim): void {
    this.cloth?.free()
    const { material, dispose } = bannerMaterial(this.faction, trim, this.cellSize)
    const n = this.banners.length
    const none = Array.from({ length: n }, () => new THREE.Matrix4().makeScale(0, 0, 0))
    const mesh = this.repeat('quarters-banners', bannerCloth(BANNER.width, BANNER.drop), material, none, false)
    const rod = bannerHem(trim)
    const hem = rod ? this.repeat('quarters-banner-hems', rod, this.surfaces.arms, none, false) : null
    // (they are sized by their poles, not by where the cloth is while it is rolled up)
    const sphere = new THREE.Sphere(new THREE.Vector3(0, 2, 4), 14)
    for (const m of [mesh, hem]) if (m) m.boundingSphere = sphere
    this.cloth = {
      mesh, hem,
      free: () => {
        dispose()
        for (const m of [mesh, hem]) {
          m?.removeFromParent()
          m?.geometry.dispose()
          m?.dispose()
        }
      },
    }
    this.placeBanners()
  }

  private placeBanners(): void {
    if (!this.cloth) return
    const m = new THREE.Matrix4()
    this.banners.forEach((p, i) => {
      const k = smooth01(this.drop[i])
      const bar = placed(p.x, BANNER.bar, p.z, 0, p.yaw).multiply(m.makeTranslation(0, 0, BANNER.out))
      const size = k <= 0.001 ? 0 : 1
      this.cloth!.mesh.setMatrixAt(i, bar.clone().multiply(new THREE.Matrix4().makeScale(size, Math.max(k, 0.001), size)))
      this.cloth!.hem?.setMatrixAt(i, bar.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.004, 0)).multiply(new THREE.Matrix4().makeScale(size, size, size)))
    })
    this.cloth.mesh.instanceMatrix.needsUpdate = true
    if (this.cloth.hem) this.cloth.hem.instanceMatrix.needsUpdate = true
  }

  /** The monument comes up out of the ground in a finished city level. */
  private lift(): void {
    const k = smooth01(this.rising)
    this.monument.position.y = (k - 1) * (LEVEL_SPECS[this.level].height + 0.3)
    this.monument.visible = k > 0
  }

  update(dt: number): void {
    this.time += dt
    if (this.rising < 1) {
      this.rising = Math.min(1, this.rising + dt / RISE.monument)
      this.lift()
    }
    if (this.spinner) this.spinner.rotation.y = this.time * 0.7
    let moved = false
    this.drop.forEach((k, i) => {
      const to = i < this.hung ? 1 : 0
      if (k === to) return
      // (one after the other, down the yard)
      if (to && i > 0 && this.drop[i - 1] < RISE.stagger / RISE.banner) return
      this.drop[i] = to ? Math.min(1, k + dt / RISE.banner) : Math.max(0, k - dt / RISE.banner)
      moved = true
    })
    if (moved) this.placeBanners()
  }

  info(): { trophies: number; hung: number; risen: number } {
    return { trophies: this.shown ? (JSON.parse(this.shown)[0] as [string, number][]).filter(([, g]) => g > 0).length : 0, hung: this.drop.filter((k) => k > 0.5).length, risen: this.rising }
  }

  dispose(): void {
    this.group.removeFromParent()
    this.clearTrophies()
    this.cloth?.free()
    for (const free of this.own) free()
  }
}
