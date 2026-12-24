// Small set pieces for corners and yards: a few props standing together the way somebody would have left them. Pure.
import type { FactionId } from '../../core/index.ts'
import { MICRO_PROPS } from './catalog.ts'
import type { AreaKind, LocalBox, MicroPropId } from './types.ts'

export interface GroupMember {
  prop: MicroPropId
  x: number
  z: number
  yaw?: number
  scale?: number
}

/** Its back is at -z and its front, which looks into the yard, at +z. */
export interface MicroGroup {
  id: string
  where: readonly AreaKind[]
  members: readonly GroupMember[]
}

export const COURTYARD_GROUPS: Readonly<Record<FactionId, readonly MicroGroup[]>> = {
  tide: [
    {
      id: 'unloaded-skiff',
      where: ['market', 'courtyard'],
      members: [
        { prop: 'wooden-crates', x: -0.55, z: 0 },
        { prop: 'dock-rope', x: 1.4, z: 0.15, yaw: 0.35 },
        { prop: 'cobble-puddle', x: 0.5, z: 1.75, yaw: 0.6, scale: 0.8 },
      ],
    },
    {
      id: 'cistern-court',
      where: ['plaza', 'courtyard'],
      members: [
        { prop: 'ice-cistern', x: 0, z: 0 },
        { prop: 'frost-lantern', x: -1.5, z: -0.3 },
        { prop: 'frost-lantern', x: 1.5, z: -0.3 },
        { prop: 'cobble-puddle', x: 0.3, z: 1.95 },
      ],
    },
    {
      id: 'dyers-corner',
      where: ['market', 'plaza', 'courtyard'],
      members: [
        { prop: 'dyed-banner', x: -0.75, z: -0.1 },
        { prop: 'dyed-banner', x: 0.75, z: -0.1 },
        { prop: 'cobble-puddle', x: 0, z: 1.3, yaw: 2.2, scale: 0.7 },
      ],
    },
  ],
  stone: [
    {
      id: 'masons-corner',
      where: ['market', 'courtyard'],
      members: [
        { prop: 'granite-stack', x: -0.6, z: 0 },
        { prop: 'quarry-barrow', x: 1.05, z: 0.25, yaw: 0.2 },
      ],
    },
    {
      id: 'bell-court',
      where: ['plaza', 'courtyard'],
      members: [
        { prop: 'bronze-bell', x: 0, z: 0 },
        { prop: 'monolith-bollard', x: -1.55, z: 0.1 },
        { prop: 'monolith-bollard', x: 1.55, z: 0.1 },
      ],
    },
    {
      id: 'garden-watch',
      where: ['plaza', 'market', 'courtyard'],
      members: [
        { prop: 'terraced-planter', x: -0.55, z: 0 },
        { prop: 'iron-brazier', x: 1.2, z: 0.05 },
      ],
    },
  ],
  flame: [
    {
      id: 'armourers-yard',
      where: ['market', 'courtyard'],
      members: [
        { prop: 'weapon-rack', x: -0.6, z: 0 },
        { prop: 'ember-cauldron', x: 1.1, z: 0.05 },
        { prop: 'iron-grate', x: 0.9, z: 1.35 },
      ],
    },
    {
      id: 'ember-shrine',
      where: ['plaza', 'courtyard'],
      members: [
        { prop: 'basalt-obelisk', x: 0, z: 0 },
        { prop: 'ember-cauldron', x: -1.3, z: 0.1, scale: 0.8 },
        { prop: 'ember-cauldron', x: 1.3, z: 0.1, scale: 0.8 },
        { prop: 'iron-grate', x: 0, z: 1.3 },
      ],
    },
    {
      id: 'chained-ward',
      where: ['plaza', 'market'],
      members: [
        { prop: 'obsidian-chain', x: 0, z: 0.45 },
        { prop: 'silk-pennant', x: 0, z: -0.35 },
      ],
    },
  ],
  gale: [
    {
      id: 'resting-place',
      where: ['plaza', 'market', 'courtyard'],
      members: [
        { prop: 'sandstone-bench', x: 0, z: 0 },
        { prop: 'brass-lantern', x: -1.7, z: -0.05 },
        { prop: 'ribbon-pole', x: 1.45, z: 0 },
      ],
    },
    {
      id: 'sky-terrace',
      where: ['plaza', 'courtyard'],
      members: [
        { prop: 'limestone-balustrade', x: -1.31, z: 0 },
        { prop: 'limestone-balustrade', x: 1.31, z: 0 },
        { prop: 'sandstone-bench', x: 0, z: 0.75 },
      ],
    },
  ],
}

/** Half sizes of the ground a group's solid parts stand on, with its middle. */
export function groupBox(group: MicroGroup): LocalBox {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, h = 0
  for (const m of group.members) {
    const info = MICRO_PROPS[m.prop]
    const k = m.scale ?? 1
    const c = Math.abs(Math.cos(m.yaw ?? 0)), s = Math.abs(Math.sin(m.yaw ?? 0))
    for (const b of info.solids) {
      // Every prop used in a group has its solid part round its own middle.
      const hw = (b.hw * c + b.hd * s) * k, hd = (b.hw * s + b.hd * c) * k
      minX = Math.min(minX, m.x - hw); maxX = Math.max(maxX, m.x + hw)
      minZ = Math.min(minZ, m.z - hd); maxZ = Math.max(maxZ, m.z + hd)
      h = Math.max(h, b.h * k)
    }
  }
  return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, hw: (maxX - minX) / 2, hd: (maxZ - minZ) / 2, h }
}
