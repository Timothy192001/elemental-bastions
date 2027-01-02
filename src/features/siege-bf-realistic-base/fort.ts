import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'
import { LAYOUT } from '../../bases/layout/index.ts'
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import type { Tier } from '../../bases/integration/stage3/siege-world.ts'
import { MeshKit, type Slot } from '../../bases/city-details/modular-buildings/mesh-kit.ts'
import { BUILDING_THEMES } from '../../bases/city-details/modular-buildings/themes.ts'
import { surfaceMaterial } from '../../bases/city-details/modular-buildings/surfaces.ts'
import type { Site } from '../../bases/city-details/modular-buildings/fittings.ts'
import { courses, dressStone, ironwork, weatherMap } from './weather.ts'
import { gatehouse, hardware } from './gate.ts'
import { crown, curtain, drum, passage } from './walls.ts'

interface Plan { KEEP?: { halfZ: number } }
const plans: Record<string, Plan> = import.meta.env ? import.meta.glob(['../siege-citadel/plan.ts'], { eager: true }) : {}

export interface Castle {
  root: THREE.Group
  match: SiegeMatch
  d: { tier: Tier }
  front: Map<string, THREE.Object3D>
  stoneMat: THREE.MeshStandardMaterial
  doorMesh: THREE.Mesh | null
}

const ranges = { low: 31, medium: 52, high: 72 }
interface Layer { root: THREE.Group; x: number; z: number; range: number }

export class Fort {
  private readonly layers: Layer[] = []
  private readonly undo: (() => void)[] = []
  private readonly glow = new THREE.MeshBasicMaterial({ vertexColors: true })
  tier: Tier

  constructor(private readonly world: Castle) {
    this.tier = world.d.tier
  }

  build(): void {
    const { root, match, stoneMat, front, doorMesh } = this.world
    const faction = match.o.defender
    const tracks = weatherMap(match.o.seed + 539, this.tier === 'low' ? 128 : 256)
    this.undo.push(() => tracks.dispose(), dressStone(stoneMat, tracks))
    root.traverse(o => {
      if (o instanceof THREE.Mesh && o.material === stoneMat) this.undo.push(courses(o.geometry))
    })
    const site = (level = 0): Site => ({
      k: new MeshKit(level), t: BUILDING_THEMES[faction], r: makeRng(match.o.seed + 340),
    })

    const field = match.ground.field
    const { halfWidth, halfDepth, wallThickness } = LAYOUT
    const corners = []
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      corners.push({ x: a * (halfWidth + wallThickness / 2), z: b * (halfDepth + wallThickness / 2) })
    }
    for (const corner of [true, false]) {
      const places = corner ? corners : field.turrets
      if (!places.length) continue
      const y = corner ? 13.62 : field.turrets[0].height - 1
      const top = site()
      crown(top, faction, corner, y)
      this.put(top, root, corner ? 'watchtowers' : 'gun-platforms', places)
      const lower = site()
      drum(lower, corner, y)
      this.put(lower, this.layer(root, 0, corner ? 0 : FACE, 1.12), 'loops', places)
    }
    for (const p of match.walls.parts) {
      const parent = front.get(p.id)
      if (!parent) continue
      const mid = (p.box.maxX + p.box.minX) / 2
      if (p.kind === 'gate') {
        const gallery = site(1)
        gallery.k.at(mid, 0, p.box.minZ, Math.PI, () => gatehouse(gallery))
        this.put(gallery, parent, 'gatehouse')
        if (doorMesh) {
          this.undo.push(ironwork(doorMesh))
          const fittings = site()
          fittings.k.at(mid, 0, p.box.minZ, Math.PI, () => hardware(fittings))
          this.put(fittings, this.layer(doorMesh, mid, FACE, 0.68), 'hinges')
        }
      } else if (p.outZ === -1) {
        const wall = site()
        wall.k.at(mid, 0, p.box.minZ, Math.PI, () => curtain(wall, p.box.maxX - p.box.minX, mid, faction))
        this.put(wall, this.layer(parent, mid, p.box.minZ, 1.28), 'battlements')
      }
    }
    const keep = root.getObjectByName('siege-citadel')
    const rear = plans['../siege-citadel/plan.ts']?.KEEP?.halfZ
    if (keep && rear) {
      const z = keep.position.z + rear - 1
      const bridge = site()
      bridge.k.at(keep.position.x, 0, z, 0, () => passage(bridge, halfDepth - z + 0.23))
      this.put(bridge, this.layer(root, keep.position.x, z, 1), 'postern')
    }
  }

  private layer(parent: THREE.Object3D, x: number, z: number, range: number): THREE.Group {
    const root = new THREE.Group()
    this.layers.push({ root, x, z, range })
    parent.add(root)
    this.undo.push(() => root.removeFromParent())
    return root
  }

  private surface(slot: Slot | 'far'): THREE.Material {
    if (slot === 'stone') return this.world.stoneMat
    if (slot === 'glow') return this.glow
    if (slot === 'roof') return surfaceMaterial(BUILDING_THEMES[this.world.match.o.defender].roofTile)
    if (slot === 'far') throw new Error('Expected textured geometry')
    return surfaceMaterial(slot)
  }

  private put(site: Site, parent: THREE.Object3D, label: string, places?: readonly { x: number; z: number }[]): void {
    for (const [slot, geo] of site.k.geometries()) {
      const mat = this.surface(slot)
      const n = geo.getAttribute('normal')
      for (let i = 0; i < n.count; i++) {
        const x = n.getX(i), y = n.getY(i), z = n.getZ(i)
        if (x * x + y * y + z * z < 0.25) n.setXYZ(i, 0, 1, 0)
      }
      const mesh = places ? new THREE.InstancedMesh(geo, mat, places.length) : new THREE.Mesh(geo, mat)
      if (places && mesh instanceof THREE.InstancedMesh) {
        const matrix = new THREE.Matrix4()
        places.forEach((p, i) => mesh.setMatrixAt(i, matrix.makeTranslation(p.x, 0, p.z)))
        mesh.computeBoundingSphere()
      }
      mesh.name = 'siege-fort-' + label
      mesh.castShadow = label === 'gatehouse' || label === 'watchtowers'
      mesh.receiveShadow = true
      parent.add(mesh)
      this.undo.push(() => {
        mesh.removeFromParent()
        if (mesh instanceof THREE.InstancedMesh) mesh.dispose()
        geo.dispose()
      })
    }
  }

  look(eye: THREE.Vector3): void {
    const distance = ranges[this.tier]
    for (let i = 0; i < this.layers.length; i++) {
      const layer = this.layers[i]
      const dx = eye.x - layer.x, dz = eye.z - layer.z
      const limit = distance * layer.range + (layer.root.visible ? 3 : 0)
      layer.root.visible = dx * dx + dz * dz < limit * limit
    }
  }

  dispose(): void {
    for (let i = this.undo.length - 1; i >= 0; i--) this.undo[i]()
    this.undo.length = this.layers.length = 0
    this.glow.dispose()
  }
}
