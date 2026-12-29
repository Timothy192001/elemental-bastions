// The Citadel in the scene: three models of the keep by distance, its lights, and the great banners that go up and down.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { partMaterial, setGlow } from '../../bases/city-details/modular-buildings/building.ts'
import { clothClock, glowMaterial, surfaceMaterial } from '../../bases/city-details/modular-buildings/surfaces.ts'
import { BUILDING_THEMES, type BuildingTheme } from '../../bases/city-details/modular-buildings/themes.ts'
import { architectureTheme } from '../../bases/integration/city-details/faction-architecture.ts'
import { drawBanner, drawKeep } from './keep.ts'
import { COLOURS, KEEP, hoist, modelAt, type Hoist } from './plan.ts'

/** The base's own stone and roofs (`TONES` in stage3/siege-world.ts), a shade lighter: the kit's textures darken them. */
const OWN: Readonly<Record<FactionId, Partial<BuildingTheme>>> = {
  stone: { masonry: 'ashlar', stone: 0xa09a85, stoneDark: 0x717568, cloth: 0x3f7d40, clothAlt: 0xe8dcaa, roof: 0x4a6c59, ridge: 0x66706a, timber: 0x6b5138 },
  tide: { cloth: 0x1f6f9c, stone: 0xdfe9ee, stoneDark: 0xa6c6d6, roof: 0x2d5f8c, ridge: 0x9fc4d8 },
  flame: { stone: 0x857875, stoneDark: 0x54474a, roof: 0x5a2424, ridge: 0xb5623a },
  gale: { cloth: 0xd39a34, clothAlt: 0xfff4d6, stone: 0xebe5d6, stoneDark: 0xc2b498, roof: 0x6a8296, ridge: 0xd9a23a },
}

export const themeOf = (f: FactionId): BuildingTheme => ({ ...BUILDING_THEMES[f], ...architectureTheme(f, 1).houses, ...OWN[f] })

export class Citadel {
  readonly root = new THREE.Group()
  readonly models: THREE.Group[] = []
  readonly triangles: number[] = []
  readonly own: THREE.Mesh[] = []
  readonly foe: THREE.Mesh[] = []
  readonly state: Hoist = { own: 1, foe: 0 }
  private readonly glow = glowMaterial()
  private readonly geometries = new Set<THREE.BufferGeometry>()
  private level = 2
  private night = -1

  /** `y`: the ground at its door. */
  constructor(defender: FactionId, attacker: FactionId, y: number) {
    this.root.name = 'siege-citadel'
    this.root.position.set(KEEP.x, y, KEEP.z)
    // (its front looks at the War Gate)
    this.root.rotation.y = Math.PI
    const theme = themeOf(defender)
    for (const level of [0, 1, 2] as const) {
      const { parts, triangles } = drawKeep(defender, theme, level)
      const g = new THREE.Group()
      g.name = `siege-citadel-${level}`
      for (const [part, geo] of parts) {
        const m = this.mesh(geo, partMaterial(part, theme, this.glow), part !== 'glow' && level < 2)
        m.name = part
        g.add(m)
      }
      g.visible = level === this.level
      this.models.push(g)
      this.triangles.push(triangles)
      this.root.add(g)
    }
    const cloth = surfaceMaterial('cloth')
    const mine = drawBanner(defender, theme)
    const theirs = drawBanner(attacker, themeOf(attacker))
    for (const geo of theirs.bar.values()) geo.dispose()
    const { mast } = KEEP
    // two beside the gate, and the standard on its mast
    for (const [x, y, z, size] of [[-COLOURS.x, COLOURS.y, KEEP.halfZ + 0.02, 1], [COLOURS.x, COLOURS.y, KEEP.halfZ + 0.02, 1], [0, mast.top - 0.4, mast.z, COLOURS.standard]]) {
      const hang = (geo: THREE.BufferGeometry, mat: THREE.Material, casts: boolean): THREE.Mesh => {
        const m = this.mesh(geo, mat, casts)
        m.position.set(x, y, z)
        m.scale.setScalar(size)
        m.userData.size = size
        this.root.add(m)
        return m
      }
      for (const [part, geo] of mine.bar) hang(geo, partMaterial(part, theme, this.glow), false)
      this.own.push(hang(mine.cloth, cloth, true))
      this.foe.push(hang(theirs.cloth, cloth, true))
    }
    this.hung()
  }

  private mesh(geo: THREE.BufferGeometry, mat: THREE.Material, casts: boolean): THREE.Mesh {
    this.geometries.add(geo)
    const m = new THREE.Mesh(geo, mat)
    m.castShadow = casts
    m.receiveShadow = true
    return m
  }

  /** The nearer model for a nearer eye. */
  look(eye: { x: number; z: number }, tier: 'low' | 'medium' | 'high'): void {
    const dx = eye.x - KEEP.x
    const dz = eye.z - KEEP.z
    const level = modelAt(Math.sqrt(dx * dx + dz * dz), this.level, KEEP.ranges[tier])
    if (level === this.level) return
    this.models[this.level].visible = false
    this.models[(this.level = level)].visible = true
  }

  /** 0 by day to 1 at night. */
  lights(night: number): void {
    if (night === this.night) return
    this.night = night
    setGlow(this.glow, Math.max(KEEP.lit, night))
  }

  /** One frame: how far the Citadel is taken, and whether it has fallen. Allocates nothing. */
  step(progress: number, fallen: boolean, dt: number, wind: number): void {
    clothClock.value += dt * wind
    const { own, foe } = this.state
    hoist(this.state, progress, fallen, dt)
    if (own !== this.state.own || foe !== this.state.foe) this.hung()
  }

  /** Every picture it is painted with, to be handed to the graphics card before the siege begins. */
  pictures(): Set<THREE.Texture> {
    const out = new Set<THREE.Texture>()
    this.root.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
      for (const t of m ? [m.map, m.normalMap, m.roughnessMap, m.aoMap, m.emissiveMap] : []) if (t) out.add(t)
    })
    return out
  }

  private hung(): void {
    for (let i = 0; i < this.own.length; i++) {
      const size = this.own[i].userData.size as number
      this.own[i].scale.y = size * Math.max(0.01, this.state.own)
      this.own[i].visible = this.state.own > COLOURS.rolled
      this.foe[i].scale.y = size * Math.max(0.01, this.state.foe)
      this.foe[i].visible = this.state.foe > 0
    }
  }

  dispose(): void {
    this.root.removeFromParent()
    for (const g of this.geometries) g.dispose()
    this.geometries.clear()
    this.glow.dispose()
  }
}
