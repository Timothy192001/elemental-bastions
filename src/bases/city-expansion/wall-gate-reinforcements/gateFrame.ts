// Where a War Gate stands and how big it is, read off the colliders its builder handed out. Pure.
import type { FortressCollider } from '../../city-details/walls-gates-towers/index.ts'

/** Where the gate's group stands in the world. `yaw` 0: outside is +z. */
export interface GatePlace { x: number; z: number; yaw: number }

/** The gate's own frame: its origin on the ground in the middle of the passage, x along the wall, +z outside. */
export interface GateFrame extends GatePlace {
  /** The origin inside the gate's group, for whatever is hung there. */
  localX: number
  localZ: number
  /** Half the clear opening. */
  half: number
  /** The yard side of the shut doors (negative), and their top. */
  back: number
  doorTop: number
  /** The outer face of the stone over the passage. */
  front: number
  /** The fighting deck over the arch. */
  deck: number
}

/** The arch's collider reaches this far over the deck (its parapet); the doors' iron this far out of theirs. */
const PARAPET = 1.05
const DOOR_IRON = 0.13

export function gateFrame(colliders: readonly FortressCollider[], place: GatePlace = { x: 0, z: 0, yaw: 0 }): GateFrame {
  const arch = colliders.find((c) => c.kind === 'arch')
  const doors = colliders.find((c) => c.kind === 'door' && c.id.endsWith('doors'))
  if (!arch || !doors) throw new Error('gateFrame: these are not the colliders of a War Gate')
  const localX = (arch.min.x + arch.max.x) / 2
  const localZ = (arch.min.z + arch.max.z) / 2
  const s = Math.sin(place.yaw)
  const k = Math.cos(place.yaw)
  return {
    x: place.x + localX * k + localZ * s,
    z: place.z - localX * s + localZ * k,
    yaw: place.yaw,
    localX,
    localZ,
    half: (arch.max.x - arch.min.x) / 2,
    back: doors.min.z - DOOR_IRON - localZ,
    doorTop: doors.max.y,
    front: arch.max.z - localZ,
    deck: arch.max.y - PARAPET,
  }
}

/** A point in the gate's frame, in the world. */
export function gateToWorld(f: GatePlace, x: number, z: number): { x: number; z: number } {
  const s = Math.sin(f.yaw)
  const k = Math.cos(f.yaw)
  return { x: f.x + x * k + z * s, z: f.z - x * s + z * k }
}

/** A point in the world, in the gate's frame. */
export function worldToGate(f: GatePlace, x: number, z: number): { x: number; z: number } {
  const s = Math.sin(f.yaw)
  const k = Math.cos(f.yaw)
  return { x: (x - f.x) * k - (z - f.z) * s, z: (x - f.x) * s + (z - f.z) * k }
}
