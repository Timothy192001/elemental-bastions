// The ramparts' own gate as something `GateReinforcements` can work on: where its arch and doors are, what the timber and
// iron are made of, and a portcullis that comes down in front of the leaves.
import * as THREE from 'three'
import type { FortressCollider } from '../../city-details/walls-gates-towers/index.ts'
import { RAMPART, type RampartPlan } from '../../city-expansion/wall-defense/index.ts'
import { Shape, type GateBody } from '../../city-expansion/wall-gate-reinforcements/index.ts'
import type { FactionId } from '../../core/index.ts'

/** The arch leaves its piers here, and a parapet stands on the deck: as `rampartVisuals.ts` draws them. */
const SPRING = 3.3
const PARAPET = 1.05

export class RampartGate implements GateBody {
  readonly group = new THREE.Group()
  readonly faction: FactionId
  readonly colliders: FortressCollider[]
  /** the raised iron is inside the masonry: nothing of it is drawn over the arch */
  private readonly iron: THREE.Material
  private readonly grille: THREE.Mesh
  /** what `GateReinforcements` asks whether the doors are shut */
  private readonly leaf = new THREE.Group()
  private readonly up: number
  private readonly pegs: THREE.Mesh[] = []

  constructor(faction: FactionId, plan: RampartPlan, materials: ReadonlyMap<string, THREE.Material>, shadows: boolean) {
    this.faction = faction
    const { minX, maxX, minZ, maxZ } = plan.gate
    const mid = (minZ + maxZ) / 2
    const { clear, thickness } = RAMPART.gate
    this.up = clear - 0.45
    const box = (id: string, kind: 'arch' | 'door', y0: number, y1: number, z0: number, z1: number): FortressCollider => ({
      id, kind, min: { x: minX, y: y0, z: z0 }, max: { x: maxX, y: y1, z: z1 }, solid: true,
    })
    this.colliders = [box('arch', 'arch', SPRING, plan.height + PARAPET, minZ, maxZ), box('doors', 'door', 0, clear, mid - thickness / 2, mid + thickness / 2)]
    this.group.name = 'rampart-gate'
    this.leaf.name = 'war-gate-leaf-left'
    this.group.add(this.leaf)
    // (worn by nothing that is drawn: the reinforcements look the city's own stone, timber and iron up in here)
    for (const m of materials.values()) {
      const peg = new THREE.Mesh(EMPTY, m)
      this.pegs.push(peg)
      this.group.add(peg)
    }

    const half = (maxX - minX) / 2
    const bars = new Shape('iron')
    const n = Math.round((half * 2) / 0.62)
    const at = (i: number): number => -half + 0.12 + ((half * 2 - 0.24) * i) / n
    for (let i = 0; i <= n; i++) {
      bars.box(0.11, clear - 0.32, 0.1, [at(i), 0.32 + (clear - 0.32) / 2, 0])
      bars.add(new THREE.ConeGeometry(0.08, 0.34, 4).rotateX(Math.PI), [at(i), 0.17, 0])
    }
    for (let y = 0.6; y < clear - 0.3; y += 0.76) bars.box(half * 2 - 0.06, 0.11, 0.07, [0, y, 0.045])
    const worn = materials.get('fort-iron')
    if (!worn) throw new Error('rampart gate: the city wears no fort-iron')
    this.iron = worn.clone()
    this.iron.name = 'rampart-portcullis'
    this.iron.onBeforeCompile = (s) => {
      s.vertexShader = `varying float vEbTop;\n${s.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvEbTop = (modelMatrix * vec4(transformed, 1.0)).y;')
      s.fragmentShader = `varying float vEbTop;\n${s.fragmentShader}`.replace('#include <clipping_planes_fragment>', `if (vEbTop > ${(clear + 0.2).toFixed(2)}) discard;\n#include <clipping_planes_fragment>`)
    }
    this.iron.customProgramCacheKey = () => 'eb-rampart-portcullis'
    this.grille = new THREE.Mesh(bars.done(), this.iron)
    this.grille.name = 'rampart-portcullis'
    this.grille.position.set((minX + maxX) / 2, this.up, maxZ - 0.5)
    this.grille.receiveShadow = shadows
    this.shadows = shadows
    this.group.add(this.grille)
  }

  private readonly shadows: boolean

  /** The reinforcements have found what they wear. */
  settle(): void {
    for (const p of this.pegs) p.removeFromParent()
    this.pegs.length = 0
  }

  /** 0 raised .. 1 on the sill. */
  setPortcullis(share: number): void {
    this.grille.position.y = this.up * (1 - share)
    // (raised, it would throw a shadow from inside the deck)
    this.grille.castShadow = this.shadows && share > 0.8
  }

  /** How far the ramparts' doors stand open. */
  setDoors(open: number): void {
    this.leaf.rotation.y = open
  }

  dispose(): void {
    this.group.removeFromParent()
    this.grille.geometry.dispose()
    this.iron.dispose()
  }
}

const EMPTY = new THREE.BufferGeometry()
