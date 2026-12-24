// Sculpted crowns for the War Gate, one design a faction. See README.md.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../core/index.ts'
import { createCrownMaterials, type CrownMaterials, type MaterialOptions } from './archMaterials.ts'
import { Carver } from './carving.ts'
import { DRAWN, drawCrown, PIER } from './gateArchways.ts'

export { createCrownMaterials, CROWN_LOOKS, type CrownLook, type CrownMaterials, type MaterialOptions, type StoneLook } from './archMaterials.ts'
export { PANEL, reliefHeight } from './factionReliefMeshes.ts'

/** The gate a crown is fitted to, in metres. */
export interface GateFrame {
  /** Half the clear opening. */
  half: number
  /** Where the arch leaves its piers, and its highest point. */
  spring: number
  crown: number
  /** The fighting deck over it. */
  deck: number
  /** The gate's middle along x, and the planes of its outer and inner faces. Outside is +z. */
  x: number
  outerZ: number
  innerZ: number
}

export type CrownSide = 'outer' | 'inner'

/** An upright box, as the base walker wants it. */
export interface CrownCollider {
  id: string
  min: { x: number; y: number; z: number }
  max: { x: number; y: number; z: number }
  solid: boolean
}

export interface CrownOptions extends MaterialOptions {
  faction: FactionId
  /** Default: the starter base's gate, its outer face at z = 0. */
  frame?: Pick<GateFrame, 'half' | 'spring' | 'crown' | 'deck'>
  /** The road's side has piers and the whole arch; the yard's only what the doors cannot reach. Default 'outer'. */
  side?: CrownSide
  detail?: 'full' | 'lite'
  shadows?: boolean
  /** A set shared between crowns. It is not disposed with the crown. */
  materials?: CrownMaterials
}

export interface GateCrown {
  group: THREE.Group
  /** Solid pieces in the frame of `group`. */
  colliders: CrownCollider[]
  stats: { triangles: number; drawCalls: number }
  /** Once a frame, with the time in seconds. */
  update(time: number): void
  dispose(): void
}

/** One crown. Its frame: the gate's middle, the yard's ground, z = 0 on the wall's face, +z towards the viewer. */
export function createGateCrown(o: CrownOptions): GateCrown {
  const frame = { ...DRAWN, ...o.frame }
  if (!(frame.half > 0 && frame.spring > 0 && frame.crown > frame.spring && frame.deck > frame.crown)) throw new RangeError(`${o.faction} crown: the gate must rise from its spring to its crown to its deck`)
  const outer = o.side !== 'inner'
  const lite = o.detail === 'lite'
  const seed = o.seed ?? 1
  const materials = o.materials ?? createCrownMaterials(o.faction, { ...o, textureSize: o.textureSize ?? (lite ? 128 : 256) })
  if (materials.faction !== o.faction) throw new Error(`${materials.faction} materials on a ${o.faction} crown`)
  const rnd = makeRng((seed * 7919 + (outer ? 11 : 23)) >>> 0)
  const carver = new Carver(rnd, lite)
  drawCrown(carver, rnd, o.faction, outer)

  // From the gate it was drawn on to this one: across evenly, up in three stretches.
  const sx = frame.half / DRAWN.half
  const lower = frame.spring / DRAWN.spring
  const middle = (frame.crown - frame.spring) / (DRAWN.crown - DRAWN.spring)
  const upper = (frame.deck - frame.crown) / (DRAWN.deck - DRAWN.crown)
  const warp = (p: THREE.Vector3, n: THREE.Vector3): void => {
    const sy = p.y < DRAWN.spring ? lower : p.y < DRAWN.crown ? middle : upper
    p.x *= sx
    p.y = p.y < DRAWN.spring ? p.y * lower : p.y < DRAWN.crown ? frame.spring + (p.y - DRAWN.spring) * middle : frame.crown + (p.y - DRAWN.crown) * upper
    n.x /= sx
    n.y /= sy
  }

  const group = new THREE.Group()
  group.name = `gate-crown-${o.faction}-${outer ? 'outer' : 'inner'}`
  let triangles = 0
  for (const slot of carver.sheets.keys()) {
    const g = carver.geometry(slot, warp)
    const mesh = new THREE.Mesh(g, materials.of(slot))
    mesh.name = `crown-${slot}`
    mesh.castShadow = o.shadows !== false && slot !== 'glow'
    mesh.receiveShadow = slot !== 'glow'
    group.add(mesh)
    triangles += g.index!.count / 3
  }
  const colliders = !outer ? [] : [-1, 1].map((s): CrownCollider => {
    const [a, b] = [s * PIER.inner * sx, s * PIER.outer * sx]
    return { id: s < 0 ? 'pier-left' : 'pier-right', min: { x: Math.min(a, b), y: 0, z: 0 }, max: { x: Math.max(a, b), y: PIER.height * lower, z: PIER.depth }, solid: true }
  })
  return {
    group,
    colliders,
    stats: { triangles, drawCalls: group.children.length },
    update: (time) => materials.update(time),
    dispose() {
      group.removeFromParent()
      for (const m of group.children) (m as THREE.Mesh<THREE.BufferGeometry>).geometry.dispose()
      group.clear()
      if (!o.materials) materials.dispose()
    },
  }
}

/** What `measureGate` reads: the colliders of `createFrontWarGate` or of a whole perimeter. */
export type GateColliders = readonly { id: string; min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }[]

/** Reads a War Gate's size and place off its own solids. The gate must look along +z, as every base's does. */
export function measureGate(colliders: GateColliders): GateFrame {
  const find = (name: string): GateColliders[number] => {
    const c = colliders.find((q) => q.id === name || q.id.endsWith(`gate/${name}`))
    if (!c) throw new Error(`no War Gate here: its '${name}' collider is missing`)
    return c
  }
  const arch = find('arch')
  // the leaves close 0.22 m over the arch, and the arch's box takes in the 1.05 m parapet on the deck
  return {
    half: (arch.max.x - arch.min.x) / 2,
    spring: arch.min.y,
    crown: find('doors').max.y - 0.22,
    deck: arch.max.y - 1.05,
    x: (arch.min.x + arch.max.x) / 2,
    outerZ: arch.max.z,
    innerZ: arch.min.z,
  }
}

export interface DressOptions extends MaterialOptions {
  faction: FactionId
  detail?: 'full' | 'lite'
  shadows?: boolean
  /** Default both. */
  sides?: readonly CrownSide[]
}

/** Crowns a War Gate on both faces. The group goes beside the gate's own, in the same frame. */
export function dressWarGate(gate: GateColliders, o: DressOptions): GateCrown {
  const frame = measureGate(gate)
  const materials = createCrownMaterials(o.faction, { ...o, textureSize: o.textureSize ?? (o.detail === 'lite' ? 128 : 256) })
  const group = new THREE.Group()
  group.name = `war-gate-crowns-${o.faction}`
  const crowns = (o.sides ?? ['outer', 'inner']).map((side) => {
    const crown = createGateCrown({ ...o, side, frame, materials })
    crown.group.position.set(frame.x, 0, side === 'outer' ? frame.outerZ : frame.innerZ)
    if (side === 'inner') crown.group.rotation.y = Math.PI
    group.add(crown.group)
    return crown
  })
  const colliders = crowns.flatMap((c) => c.colliders.map((b): CrownCollider => ({
    ...b,
    id: `gate-crown/${b.id}`,
    min: { x: b.min.x + frame.x, y: b.min.y, z: b.min.z + frame.outerZ },
    max: { x: b.max.x + frame.x, y: b.max.y, z: b.max.z + frame.outerZ },
  })))
  return {
    group,
    colliders,
    stats: { triangles: crowns.reduce((n, c) => n + c.stats.triangles, 0), drawCalls: crowns.reduce((n, c) => n + c.stats.drawCalls, 0) },
    update: (time) => materials.update(time),
    dispose() {
      group.removeFromParent()
      for (const c of crowns) c.dispose()
      materials.dispose()
    },
  }
}
