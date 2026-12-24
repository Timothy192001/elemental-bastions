import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { metricUVs, type CityThemeKit, type SurfaceId } from '../../city-details/theme-kits/index.ts'
import type { BaseCollider } from '../../walker/index.ts'
import { clothStack, paint, spiceBasket } from '../../city-details/street-props/goods.ts'
import { Fittings } from './faction-architecture.ts'
import { footprint, type Building } from './construction.ts'
import { propColliders, type PropPlacement, type StreetPropLibrary } from '../../city-details/street-props/index.ts'

const PI = Math.PI
const sides = [-1, 1]

/** Bake each static assembly by material, keeping the kit's metre-scale normal and roughness maps. */
export class Mason {
  readonly detail: Fittings
  private readonly library: StreetPropLibrary

  constructor(library: StreetPropLibrary) {
    this.library = library
    this.detail = new Fittings(library.theme)
  }

  readonly solids: BaseCollider[] = []
  private parts = new Map<SurfaceId, THREE.BufferGeometry[]>()

  add(surface: SurfaceId, shape: THREE.BufferGeometry, x: number, y: number, z: number, yaw = 0, tilt = 0, roll = 0) {
    const g = shape.index ? shape.toNonIndexed() : shape
    metricUVs(g, surface)
    g.rotateZ(roll).rotateX(tilt).rotateY(yaw).translate(x, y, z)
    const list = this.parts.get(surface) ?? []
    list.push(g)
    this.parts.set(surface, list)
  }

  block(surface: SurfaceId, x: number, y: number, z: number, w: number, h: number, d: number, tilt = 0, roll = 0) {
    this.add(surface, new THREE.BoxGeometry(w, h, d), x, y, z, 0, tilt, roll)
  }

  ground(surface: SurfaceId, x: number, z: number, w: number, h: number, d: number) {
    this.block(surface, x, h / 2, z, w, h, d)
    this.solids.push(footprint({ x, z }, w, d, h))
  }

  finish(kit: CityThemeKit, shadows: boolean) {
    const root = new THREE.Group()
    const geometries: THREE.BufferGeometry[] = []
    for (const [s, parts] of this.parts) {
      const g = mergeGeometries(parts)
      geometries.push(g)
      const mesh = new THREE.Mesh(g, kit.material(s))
      mesh.castShadow = shadows
      mesh.receiveShadow = true
      root.add(mesh)
    }
    const fittings = this.detail.geometry()
    if (fittings.attributes.position.count) {
      const mesh = new THREE.Mesh(fittings, this.library.material)
      mesh.name = 'architectural-fittings'
      mesh.customDepthMaterial = this.library.depthMaterial
      mesh.castShadow = shadows
      mesh.receiveShadow = true
      root.add(mesh)
      geometries.push(fittings)
    } else fittings.dispose()
    this.parts.clear()
    return { root, solids: this.solids, dispose() {
      root.removeFromParent()
      for (const g of geometries) g.dispose()
    } }
  }
}

function roof(m: Mason, x: number, z: number, eave: number, w: number, d: number) {
  const angle = 0.53
  const rise = d / 2 * Math.tan(angle)
  const g = m.detail
  const lift = (dx: number) => g.style.lift * Math.pow(Math.abs(dx * 2 / w), 5)
  const sweep = (width: number, height: number, depth: number, tilt = 0) => {
    const panel = new THREE.BoxGeometry(width, height, depth, g.style.lift ? 12 : 1).rotateX(tilt)
    const pos = panel.attributes.position
    for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + lift(pos.getX(i)))
    panel.computeVertexNormals()
    return panel
  }
  for (const s of sides) {
    m.add('roofTile', sweep(w, 0.17, d / (2 * Math.cos(angle)), s * angle), x, eave + rise / 2, z + s * d / 4)
    m.add('timber', sweep(w + 0.1, 0.18, 0.18), x, eave - 0.08, z + s * d / 2)
    m.add('metal', sweep(w + 0.12, 0.05, 0.2), x, eave + 0.01, z + s * d / 2)
    for (let i = 0; i <= 8; i++) {
      const dx = (i / 8 - 0.5) * (w - 0.3)
      m.block('timber', x + dx, eave + rise / 2 - 0.16 + lift(dx), z + s * d / 4, 0.11, 0.15, d * 0.58, s * angle)
    }
    for (const a of sides) g.at(x + a * w / 2, eave + g.style.lift, z + s * d / 2, () => g.finial())
  }
  m.add('metal', sweep(w + 0.25, 0.24, 0.27), x, eave + rise, z)
}

/** A building and its collisions are made together. Roof overhangs never enlarge the footprint. */
export function construct(at: { x: number; z: number }, b: Building, kit: CityThemeKit, library: StreetPropLibrary, shadows = true) {
  const m = new Mason(library)
  const { x, z } = at
  const { kind, level } = b
  const props: PropPlacement[] = []
  const g = m.detail
  const back = z > 0 ? 1 : -1
  const yaw = back > 0 ? PI : 0
  if (kind === 'stall' || kind === 'forge') {
    const scale = 1 + (level - 1) * 0.16
    props.push({ kind: kind === 'stall' ? 'market-stall' : 'coal-hearth', x, z, yaw, scale, variant: level - 1 })
    if (kind === 'stall') {
      if (level >= 2) {
        props.push({ kind: 'pottery', x: x + 2.52, z, yaw })
        g.at(x, 0, z, () => g.stall(scale, level), yaw)
      }
      if (level === 3) {
        props.push({ kind: 'crates', x: x - 2.55, z, yaw: PI / 2, variant: 1 })
        g.at(x, 4.62, z + back * 0.95, () => g.banner(1.3, 1.7), yaw + PI)
      }
    } else if (level >= 2) {
      props.push({ kind: 'anvil', x: x + 2.4, z, yaw })
      // Extend the prop's iron flue through the ridge. The rear posts carry
      // cantilevered rafters so there is no invisible wall across the workbench.
      const top = level === 3 ? 5.8 : 4.35
      m.block('masonry', x, (top + 2.8 * scale) / 2, z, 0.65, top - 2.8 * scale, 0.6)
      m.block('basalt', x, top, z, 0.85, 0.26, 0.8)
      m.block('metal', x, top - 0.4, z, 0.72, 0.11, 0.67)
      if (level === 3) {
        props.push({ kind: 'weapon-rack', x: x - 2.73, z: z - back * 1.13, yaw },
          { kind: 'barrel', x: x + 1.9, z: z + back * 1.03, variant: 1 })
        for (const s of sides) {
          const px = x + s * 2.95
          m.ground('timber', px, z + back * 1.16, 0.24, 3.85, 0.24)
          m.block('timber', px, 3.7, z, 0.24, 0.24, 3.55)
          m.block('timber', px, 3.18, z + back * 0.64, 0.17, 1.55, 0.16, -back * PI / 4)
        }
        m.block('timber', x, 3.68, z - back * 1.54, 6.3, 0.21, 0.24)
        g.at(x + 1.85, 3.68, z - back * 1.68, () => g.tools(), yaw)
        roof(m, x, z, 3.82, 6.9, 3.65)
      }
    }
  } else if (kind === 'standard') {
    for (let i = 0; i < level; i++) {
      const size = 1.5 + 0.5 * (level - i)
      m.block(i % 2 ? 'metal' : 'masonry', x, 0.2 + i * 0.4, z, size, 0.4, size)
    }
    m.solids.push(footprint(at, 1.5 + level * 0.5, 1.5 + level * 0.5, 0.4 * level))
    for (let i = 1 - level; i < level; i += 2) {
      const px = x + i * 0.68
      const h = 4 + level - Math.abs(i) * 0.55
      m.block('timber', px, h / 2, z, 0.13, h, 0.13)
      m.block('metal', px, h, z, 1.45, 0.12, 0.12)
      g.at(px, h, z - back * 0.1, () => g.banner(1.15, 2.6), yaw)
      if (level === 3) g.at(px, h + 0.3, z, () => g.finial())
      m.add('metal', new THREE.OctahedronGeometry(0.21), px, h + 0.2, z)
      m.solids.push(footprint({ x: px, z }, 0.13, 0.13, h))
    }
  } else if (kind === 'cannon') {
    m.ground('masonry', x, z, 3.6, 0.42, 3.6)
    if (level >= 2) m.block('metal', x, 0.34, z, 3.64, 0.09, 3.64)
    if (level === 3) for (const s of sides) {
      g.at(x + s * 1.45, 0.42, z - back * 1.42, () => {
        g.block(0.4, 1.2, 0.4, g.p.stoneDark)
        g.at(0, 1.2, -back * 0.25, () => g.finial())
      })
    }
    m.add('metal', new THREE.CylinderGeometry(1.46, 1.65, 0.36, 20), x, 0.6, z)
    for (const s of sides) m.block('timber', x + s * 1.04, 1.1, z, 0.24, 0.84, 1.6)
    for (let i = 0; i < level; i++) {
      const px = x + (i - (level - 1) / 2) * 0.62
      const tilt = back * 1.27
      m.add('metal', new THREE.CylinderGeometry(0.22, 0.31, 2.9, 16, 1, true), px, 1.6, z + back * 0.36, 0, tilt)
      for (const t of [-1.4, -1, 0.45, 1.38]) {
        m.add('metal', new THREE.TorusGeometry(0.27 - 0.03 * t, 0.055, 6, 16), px, 1.6 + Math.cos(tilt) * t, z + back * 0.36 + Math.sin(tilt) * t, 0, tilt - PI / 2)
      }
      m.add('basalt', new THREE.SphereGeometry(0.3, 12, 8), px, 1.18, z - back)
    }
  } else {
    const tower = kind === 'tower'
    const w = tower ? 3.4 : 6.6
    const d = tower ? 3.4 : 4
    const h = (tower ? 5.4 : 3.1) + (level - 1) * 2.3
    m.solids.push(footprint(at, w + 0.32, d + 0.32, h))
    m.block('masonry', x, h / 2, z, w, h, d)
    m.block('basalt', x, 0.16, z, w + 0.32, 0.32, d + 0.32)
    m.block('masonry', x, 0.45, z, w + 0.18, 0.27, d + 0.18)
    m.block('basalt', x, 0.63, z, w + 0.26, 0.1, d + 0.26)
    const beam = g.style.ornament === 'ivy' ? 0.32 : 0.24
    m.block('timber', x, h, z, w + 0.7, 0.32, d + 0.7)
    for (const s of sides) {
      const face = z + s * d / 2
      for (const a of sides) {
        m.block('timber', x + a * (w / 2 - 0.1), h / 2 + (tower ? 1.3 : 0.3), face, beam, h + (tower ? 2.6 : 0.6), beam)
        if (tower) m.block('timber', x + a * (w / 2 - 0.1), h + 0.6, z, 0.16, 1, d)
      }
      if (tower) m.block('timber', x, h + 0.6, face, w, 1, 0.16)
      m.block('timber', x, 1.1, face, 1.3, 2.2, 0.12)
      for (const a of sides) {
        m.block('timber', x + a * 0.72, 1.15, face, 0.14, 2.35, 0.32)
        m.add('metal', new THREE.TorusGeometry(0.085, 0.021, 6, 12), x + a * 0.17, 1.12, face + s * 0.1)
      }
      for (const y of [0.32, 1.76, 2.24]) m.block('metal', x, y, face + s * 0.1, 1.5, 0.12, 0.13)
      for (let i = 0; i < level; i++) {
        const y = 2.8 + i * 2.3
        if (s === 1) m.block('timber', x, y, z, w + 0.2, 0.2, d + 0.2)
        for (const a of sides) {
          const px = x + a * w * 0.32
          m.block('basalt', px, y - 1.1, face, w * 0.15, 1.14, 0.1)
          for (const k of [-1, 0, 1]) m.block('timber', px + k * w * 0.072, y - 1.1, face + s * 0.08, 0.08, 1.2, 0.12)
          m.block('timber', px, y - 1.76, face, w * 0.19, 0.14, 0.36)
        }
      }
    }
    // Arrow loops in the return walls, framed by stepped quoins and raking braces.
    for (const s of sides) {
      const px = x + s * w / 2
      for (let i = 0; i < level; i++) {
        const y = 1.68 + i * 2.3
        m.block('basalt', px, y, z, 0.12, 1.24, 0.25)
        for (const a of sides) {
          m.block('masonry', px, y + a * 0.66, z, 0.25, 0.15, 0.66)
          m.block('basalt', px, y - 0.6, z + a * (d / 2 - 0.32), 0.22, 0.4, 0.66)
          if (level >= 2) m.block('timber', px, y, z + a * d * 0.29, 0.18, 2.3, 0.15, a * 0.52)
        }
      }
      if (tower) g.at(px + s * 0.19, h - 0.36, z, () => g.banner(0.92, 1.8), s * PI / 2)
    }
    // First tier has a plain timber cap, then a tiled gallery and finally
    // a projecting fighting deck with stone teeth, colours and signal lights.
    if (level === 1) {
      m.block('timber', x, h + (tower ? 2.45 : 0.28), z, w + 0.95, 0.24, d + 0.95)
    } else {
      const eave = h + (tower ? 2.2 : 0)
      roof(m, x, z, eave, w + 1.45, d + 1.4)
      for (const a of sides) {
        // Timber gable ends with a shutter in the loft.
        const px = x + a * w / 2
        for (let i = 0; i < 6; i++) {
          m.block('timber', px, eave + 0.15 + i * 0.2, z, 0.15, 0.2, d + 0.95 - i * 0.69)
        }
        if (tower) {
          for (const s of sides) m.block('timber', px, h + 1.19, z + s * 1.17, 0.18, 2.6, 0.16, s * 0.39)
        } else {
          m.block('basalt', px + a * 0.09, eave + 0.5, z, 0.07, 0.72, 0.72)
          for (const offset of [-0.2, 0, 0.2]) m.block('timber', px + a * 0.15, eave + 0.5, z + offset, 0.09, 0.76, 0.06)
        }
      }
    }
    if (level === 3) {
      const y = tower ? h : h - 2.35
      m.block('basalt', x, y, z, w + 1, 0.26, d + 1)
      for (const s of sides) {
        const edge = z + s * (d / 2 + 0.34)
        m.block('masonry', x, y + 0.29, edge, w + 0.96, 0.36, 0.32)
        m.block('masonry', x + s * (w / 2 + 0.34), y + 0.29, z, 0.32, 0.36, d + 0.36)
        const count = tower ? 4 : 6
        for (let i = 0; i <= count; i++) {
          const px = x + (i / count - 0.5) * (w + 0.36)
          m.block('masonry', px, y + 0.71, edge, 0.49, 0.52, 0.32)
          m.block('metal', px, y + 0.99, edge, 0.54, 0.08, 0.39)
          m.block('timber', px, y - 0.26, edge - s * 0.24, 0.18, 0.72, 0.18, s * 0.72)
        }
        for (let i = -1; i <= 1; i++) m.block('masonry', x + s * (w / 2 + 0.34), y + 0.71, z + i, 0.32, 0.52, 0.5)
        g.at(x + s * (w / 2 - 0.12), 3.15, z - back * (d / 2 + 0.13), () => g.sconce(), yaw)
      }
      g.at(x, y + 0.26, z - back * (d / 2 + 0.58), () => g.banner(1.45, 2.52), yaw)
    }
  }
  const result = m.finish(kit, shadows)
  for (const p of props) {
    const mesh = new THREE.Mesh(library.geometry(p.kind, p.variant), library.material)
    mesh.position.set(p.x, 0, p.z)
    mesh.rotation.y = p.yaw ?? 0
    mesh.scale.setScalar(p.scale ?? 1)
    mesh.castShadow = shadows
    mesh.receiveShadow = true
    mesh.customDepthMaterial = library.depthMaterial
    result.root.add(mesh)
  }
  result.solids.push(...propColliders(props))
  return result
}

/** The upper wards rise behind the playable curtain wall. Vaults carry the rampart between keeps. */
export function highCity(m: Mason) {
  const arch = new THREE.Shape()
  arch.moveTo(-6, 0)
  arch.lineTo(-4.6, 0)
  arch.lineTo(-4.6, 7)
  arch.absarc(0, 7, 4.6, PI, 0, true)
  arch.lineTo(4.6, 0)
  arch.lineTo(6, 0)
  arch.lineTo(6, 13)
  arch.lineTo(-6, 13)
  arch.closePath()
  const vault = new THREE.ExtrudeGeometry(arch, { depth: 4, bevelSize: 0.09, bevelThickness: 0.1, bevelSegments: 1, curveSegments: 8 })
  for (const s of sides) {
    m.block('masonry', s * 68, 6, 0, 6, 12, 124)
    for (let i = -4; i <= 4; i++) {
      m.add('masonry', vault.clone(), s * 51, 0, i * 12, s * PI / 2)
      if (i % 2 === 0) spire(m, s * 53, i * 12, 5, i ? 19 : 24)
    }
    m.block('basalt', s * 53, 13.2, 0, 5.4, 0.85, 108)
    for (let i = -26; i <= 26; i++) m.block('masonry', s * 51, 14, i * 2, 1, 1.2, 1.1)
  }
  for (let i = -4; i <= 4; i++) m.add('masonry', vault.clone(), i * 12, 0, -51)
  m.block('basalt', 0, 13.2, -49, 108, 0.9, 5)
  m.block('masonry', 0, 8, -66, 126, 16, 6)
  for (const s of sides) {
    spire(m, 35 * s, -49, 5, 20)
    spire(m, 20 * s, -58, 5.7, 21)
    spire(m, 10 * s, -54, 4.3, 26)
  }
  // Set the crown back one more terrace so that its finial clears the HUD from the arrival point.
  m.block('masonry', 0, 12, -68, 36, 24, 18)
  for (const y of [16, 23.6]) m.block('basalt', 0, y, -68, 37, 0.9, 19)
  spire(m, 0, -73, 8.8, 32)
}

function spire(m: Mason, x: number, z: number, r: number, h: number) {
  const drum = (s: SurfaceId, base: number, top: number, y: number, d: number) =>
    m.add(s, new THREE.CylinderGeometry(top, base, d, 12, 1, false), x, y + d / 2, z)
  drum('masonry', r, r * 0.87, 0, h)
  drum('basalt', r * 0.96, r * 0.96, h - 10.5, 0.6)
  drum('metal', r * 0.97, r * 0.97, h - 10, 0.14)
  drum('basalt', r * 0.92, r * 1.05, h - 2, 1.5)
  drum('metal', r * 1.07, r * 1.07, h - 0.5, 0.5)
  drum('masonry', r, r, h, 4)
  for (let i = 0; i < 12; i++) {
    const a = (i + 0.5) * PI / 6
    const face = (s: SurfaceId, radius: number, y: number, w: number, d: number) =>
      m.add(s, new THREE.BoxGeometry(w, d, 0.26), x + Math.sin(a) * radius, y, z + Math.cos(a) * radius, a)
    face('basalt', r * 0.97, h + 2.15, r * 0.26, 2.9)
    face('metal', r * 0.99, h + 2.15, 0.16, 3)
    face(i % 3 ? 'masonry' : 'cloth', r * 0.9, h - 6, r * 0.25, 7.7)
    face(i % 3 ? 'basalt' : 'metal', r * 0.93, h - 5.4, r * 0.094, i % 3 ? 3.6 : 0.7)
    face('metal', r * 1.05, h - 1.24, r * 0.1, 1.85)
    if (i % 2 === 0) {
      m.add('metal', new THREE.ConeGeometry(0.27, 2, 6), x + Math.sin(a) * r * 1.15, h + 4.9, z + Math.cos(a) * r * 1.15)
    }
  }
  // The upper wards carry the same eave profile out to the skyline.
  const flare = m.detail.style.lift
  drum('roofTile', r * 1.24, r * 0.91, h + 4, r * (0.3 - flare * 0.23))
  drum('roofTile', r * 0.91, r * 0.45, h + 4 + r * (0.3 - flare * 0.23), r * (0.52 + flare * 0.23))
  drum('metal', r * 1.25, r * 1.24, h + 3.86, 0.18)
  drum('metal', r * 0.56, r * 0.52, h + 4 + r * 0.82, 0.6)
  drum('roofTile', r * 0.6, 0.15, h + 4.6 + r * 0.82, r * 0.83)
  drum('metal', 0.41, 0.03, h + 4.6 + r * 1.65, 3)
  if (m.detail.style.ornament === 'ice') {
    for (const s of sides) m.add('metal', new THREE.OctahedronGeometry(1).scale(0.59, 2.9, 0.59), x + s * r, h + 5, z, 0, 0, -s * 0.21)
  }
}

export function market(m: Mason, stores: number): PropPlacement[] {
  const props: PropPlacement[] = []
  for (const s of sides) {
    // A pair of double-sided rows with a central aisle and an unbroken circuit outside.
    for (const a of sides) {
      props.push({ kind: 'market-stall', x: s * 3.6, z: a * 1.75, scale: 1.35, yaw: a === 1 ? 0 : PI, variant: s + (a === 1 ? 1 : 2) })
    }
    // Keep every item inside the existing end caps, including the off-centre crate stack.
    props.push({ kind: s > 0 ? 'pottery' : 'produce', x: s * 6, z: 2.12, yaw: s * PI / 2, variant: 1 },
      { kind: 'crates', x: s * 6, z: -2.12 + s * 0.33, yaw: s * PI / 2, variant: 1 })
    m.ground('timber', s * 3.6, 0, 2.8, 3.6, 0.32)
  }
  // End tables display the dyer's fabrics and armourer's blades.
  for (const s of sides) {
    const x = s * 5.98
    m.solids.push(footprint({ x, z: 0 }, 0.86, 2.05, 1.1))
    m.block('timber', x, 0.88, 0, 0.86, 0.14, 2.05)
    for (const a of sides) for (const b of sides) m.block('timber', x + a * 0.3, 0.42, b * 0.89, 0.1, 0.84, 0.1)
    const g = m.detail
    if (g.style.ornament === 'ice') {
      for (let i = -3; i <= 3; i++) m.block('timber', x, 0.065, i * 0.29, 0.86, 0.13, 0.28)
    }
    if (s === 1) {
      for (let i = -1; i <= 1; i++) {
        const px = x + i * 0.24
        m.block('metal', px, 0.99, -0.1, 0.085, 0.05, 1.12)
        m.block('metal', px, 1, 0.47, 0.22, 0.08, 0.06)
        m.block('timber', px, 1, 0.66, 0.052, 0.07, 0.35)
      }
    } else {
      for (const a of sides) g.at(x, 0.95, a * 0.62, () => {
        spiceBasket(g, g.p, 0.27, 0.23, g.theme.spices[1 + a])
      })
      g.at(x, 0.95, 0, () => clothStack(g, g.p, 0.64, 0.54))
    }
  }
  // Quartermaster tents along the quieter flank opposite the smithy.
  for (const a of sides) {
    const x = stores * 29
    const z = 8 + a * 5
    m.block('timber', x, 0.115, z, 5.9, 0.23, 4.9)
    m.solids.push(footprint({ x, z }, 6.2, 5, 3.4))
    for (const s of sides) {
      m.block('cloth', x, 2.1, z + s * 1.26, 6.7, 0.07, 3.42, s * 0.74)
      m.block('cloth', x, 0.56, z + s * 2.48, 6.2, 1.1, 0.08)
      for (let k = -2; k <= 2; k++) {
        const px = x + k * 1.5
        m.block('timber', px, 2.16, z + s * 1.26, 0.054, 0.06, 3.47, s * 0.74)
        m.block('timber', px, 0.55, z + s * 2.51, 0.075, 1.1, 0.08)
      }
      m.block('timber', x + s * 3, 1.7, z, 0.15, 3.4, 0.15)
    }
    m.block('timber', x, 3.3, z, 7.1, 0.15, 0.15)
    for (const s of sides) {
      m.block('cloth', x + s * 3.05, 1, z, 0.05, 1.9, 2.9)
      m.block('cloth', x + s * 3.05, 2.27, z, 0.05, 0.74, 1.31)
    }
    for (const [i, kind] of (['crates', 'barrel', 'armor-rack', 'weapon-rack'] as const).entries()) {
      props.push({ kind, x: x - stores * 4.3, z: z - 2.2 + i * 1.43, yaw: -stores * PI / 2, variant: i })
    }
    for (const s of sides) props.push({ kind: 'crates', x: x + s * 1.7, z, y: 0.23 })
  }
  return props
}

export function drillAndForge(m: Mason, yard: { x: number; z: number }, hearth: { x: number; z: number }, props: PropPlacement[]) {
  const g = m.detail
  // Lash the shade to the two outer bench trestles, entirely within their footprints.
  const benches = props.filter((p) => p.kind === 'bench' && p.z < yard.z)
  if (benches.length === 2) {
    const x = (benches[0].x + benches[1].x) / 2
    const z = benches[0].z - 0.25
    for (const s of sides) {
      m.ground('timber', x + s * 2.7, z, 0.18, 3.28, 0.18)
      m.block('metal', x + s * 2.7, 2.57, z, 0.21, 0.11, 0.21)
    }
    g.at(x, 3.22, z, () => g.shadeCanopy())
  }
  for (const rack of props.filter((p) => p.kind === 'weapon-rack' && p.z < 0)) {
    for (const s of sides) {
      const x = rack.x + s * 0.77
      m.add('timber', new THREE.CylinderGeometry(0.035, 0.044, 2.32, 7), x, 1.15, rack.z + 0.09, 0, -0.18)
      m.add('metal', new THREE.CylinderGeometry(0.049, 0.049, 0.18, 7), x, 2.19, rack.z - 0.1, 0, -0.18)
    }
  }
  const side = Math.sign(yard.x)
  for (const k of [-1, 0, 1]) {
    const x = side * 33.8
    const z = yard.z + k * 4
    m.solids.push(footprint({ x, z }, 0.42, 1.5, 2.3))
    m.block('timber', x, 0.09, z, 0.42, 0.18, 1.5)
    for (const s of sides) m.block('timber', x, 0.86, z + s * 0.42, 0.16, 1.65, 0.16)
    g.at(x - side * 0.2, 1.54, z, () => {
      g.board([[0, -0.13], [0.098, 0], [0, 0.13], [-0.098, 0]], 0.04, g.p.glow)
      for (const s of sides) {
        const y = s * 0.29
        g.beam([y, y, 0], [y + 0.09, y + 0.08, 0.54], 0.024, 0.024, g.p.wood)
        g.at(y + 0.09, y + 0.08, 0.5, () => g.box(0.085, 0.022, 0.13, g.p.clothB))
      }
    }, -side * PI / 2)
    for (const [i, surface] of (['timber', 'cloth', 'paver', 'cloth', 'metal'] as const).entries()) {
      m.add(surface, new THREE.CylinderGeometry(0.74 - i * 0.15, 0.74 - i * 0.15, i ? 0.03 : 0.16, 28), x - side * (i ? 0.06 + i * 0.03 : 0), 1.54, z, PI / 2, PI / 2)
    }
  }
  const f = Math.sign(hearth.x)
  const x = hearth.x - f * 1.95
  const z = hearth.z
  for (const s of sides) for (const a of sides) {
    const px = x + s * 3.1
    const pz = z + a * 3.25
    const beam = g.style.ornament === 'ivy' ? 0.35 : 0.25
    m.solids.push(footprint({ x: px, z: pz }, 0.45, 0.45, 3.6))
    m.block('timber', px, 1.8, pz, beam, 3.6, beam)
    m.block('basalt', px, 0.57, pz, 0.43, 0.14, 0.43)
    m.block('metal', px, 0.76, pz, beam + 0.05, 0.09, beam + 0.05)
    m.block('masonry', px, 0.27, pz, 0.45, 0.54, 0.45)
    m.block('timber', px - s * 0.36, 3, pz, 0.15, 1.25, 0.16, 0, s * PI / 4)
  }
  for (const a of sides) m.block('timber', x, 3.54, z + a * 3.25, 6.8, 0.28, 0.3)
  // The existing fire fixture supplies the stone hood, chimney and smoke vent.
  // Add a hot core to its coal bed and a banded collar where it exits the roof.
  const flue = hearth.x + f * 0.32
  for (const y of [5.08, 5.23]) m.block('metal', flue, y, z, 0.92, 0.08, 0.96)
  for (let i = -3; i <= 3; i++) {
    g.at(hearth.x - f * (0.33 + 0.1 * Math.cos(i * 3)), 1.01, z + i * 0.19, () => {
      g.lump(0.13, paint('coal', i % 2 ? 0xff6418 : 0xffb42d, 0, 1), 0.72, 7)
    })
  }
  for (const s of sides) {
    m.block('timber', x + s * 3.1, 3.55, z, 0.24, 0.25, 6.7)
    g.at(x + s * 3.1, 3.47, z - 3.42, () => g.sconce(), PI)
  }
  g.at(x, 3.25, z - 3.3, () => g.tools(), PI)
  for (const s of sides) m.block('metal', x + s * 0.72, 3.37, z - 3.3, 0.05, 0.3, 0.05)
  // Blades on hooks along the outward beam. Leave headroom underneath.
  for (let i = 0; i < 5; i++) {
    const px = x + (i - 2) * 0.57
    const pz = z + 3.41
    m.add('metal', new THREE.TorusGeometry(0.095, 0.018, 5, 10), px, 3.46, pz)
    m.block('timber', px, 3.23, pz, 0.06, 0.32, 0.06)
    m.block('metal', px, 3.07, pz, 0.36, 0.07, 0.08)
    m.add('metal', new THREE.CylinderGeometry(0.09, 0.02, 0.83, 4), px, 2.64, pz)
  }
  roof(m, x, z, 3.19, 7.4, 7.4)
}
