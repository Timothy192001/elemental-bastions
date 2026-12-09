import { CITY } from './base-plan.ts'
export type ElementId = 'earth' | 'fire' | 'air' | 'water'

export interface ElementDef {
  id: ElementId
  name: string
  bastion: string
  blurb: string
  trait: string
  armor: number
  armorDark: number
  accent: number
  ground: [number, number, number]
  groundAlt: [number, number, number]
  playerHp: number
  soldierHp: number
  playerSpeed: number
  soldierSpeed: number
  playerDamage: number
  soldierDamage: number
  attackPeriod: number
  soldierPeriod: number
}

export const ORDER: ElementId[] = ['earth', 'fire', 'air', 'water']

export const ELEMENTS: Record<ElementId, ElementDef> = {
  earth: {
    id: 'earth',
    name: 'Earth',
    bastion: 'Stoneward',
    blurb: 'Thicker armor, and walls that take longer to break.',
    trait: 'Strikes stagger. Your core and walls soak more.',
    armor: 0x3d9a34,
    armorDark: 0x1d5620,
    accent: 0x8dff78,
    ground: [92, 112, 58],
    groundAlt: [124, 108, 74],
    playerHp: 150,
    soldierHp: 108,
    playerSpeed: 6.5,
    soldierSpeed: 4.7,
    playerDamage: 23,
    soldierDamage: 13,
    attackPeriod: 0.66,
    soldierPeriod: 1.15,
  },
  fire: {
    id: 'fire',
    name: 'Fire',
    bastion: 'Ashmark',
    blurb: 'Strikes that keep burning after the blade has passed.',
    trait: 'Your strikes burn. Lava does not touch you.',
    armor: 0xd0272c,
    armorDark: 0x6e1418,
    accent: 0xff7a3c,
    ground: [96, 48, 34],
    groundAlt: [52, 30, 26],
    playerHp: 112,
    soldierHp: 72,
    playerSpeed: 7.5,
    soldierSpeed: 5.5,
    playerDamage: 24,
    soldierDamage: 12,
    attackPeriod: 0.56,
    soldierPeriod: 1.05,
  },
  air: {
    id: 'air',
    name: 'Air',
    bastion: 'Galehorn',
    blurb: 'The quickest march. Hits shove a line backward.',
    trait: 'Fastest feet. Your strikes knock foes back.',
    armor: 0xb7c3cc,
    armorDark: 0x667480,
    accent: 0xf3f7fb,
    ground: [178, 188, 186],
    groundAlt: [148, 158, 166],
    playerHp: 100,
    soldierHp: 64,
    playerSpeed: 8.6,
    soldierSpeed: 6.3,
    playerDamage: 20,
    soldierDamage: 11,
    attackPeriod: 0.48,
    soldierPeriod: 0.95,
  },
  water: {
    id: 'water',
    name: 'Water',
    bastion: 'Tidecrest',
    blurb: 'Cuts that drag an enemy’s steps down to a crawl.',
    trait: 'Your strikes slow. Ice does not slow you.',
    armor: 0x1d78c4,
    armorDark: 0x0c3e72,
    accent: 0x8ee7ff,
    ground: [38, 108, 132],
    groundAlt: [22, 72, 104],
    playerHp: 116,
    soldierHp: 76,
    playerSpeed: 7.3,
    soldierSpeed: 5.3,
    playerDamage: 21,
    soldierDamage: 12,
    attackPeriod: 0.58,
    soldierPeriod: 1.05,
  },
}

/** Clockwise rival. Each captain marches on the next bastion. */
export const RIVAL: Record<ElementId, ElementId> = {
  earth: 'fire',
  fire: 'water',
  water: 'air',
  air: 'earth',
}

// The map doubled in size in December 2026 (it was 90 / 78 / 52).
export const WORLD_HALF = 180
export const FIELD_LIMIT = 156
export const BASE_DIST = 104

// Plain list of the four ids (terrain.ts uses it; ORDER in this file may be declared later).
export const ORDER_IDS = ['earth', 'fire', 'air', 'water'] as const

export const BASE_POS: Record<ElementId, { x: number; z: number }> = {
  earth: { x: -BASE_DIST, z: -BASE_DIST },
  fire: { x: BASE_DIST, z: -BASE_DIST },
  air: { x: -BASE_DIST, z: BASE_DIST },
  water: { x: BASE_DIST, z: BASE_DIST },
}

export interface BaseLayout {
  id: ElementId
  x: number
  z: number
  /** Facing the center of the field. */
  yaw: number
  spawn: { x: number; z: number }
  tower: { x: number; z: number }
  /** the starter towers, one each side of the gate (the first is `tower`) */
  towers: { x: number; z: number }[]
}

const TOWER_OUT = CITY.wallR + 5.5
const TOWER_SIDE = CITY.gateHalf + CITY.gateHouse / 2

export function layoutOf(id: ElementId): BaseLayout {
  const p = BASE_POS[id]
  const yaw = Math.atan2(-p.x, -p.z)
  const fx = Math.sin(yaw)
  const fz = Math.cos(yaw)
  const rx = Math.cos(yaw)
  const rz = -Math.sin(yaw)
  return {
    id,
    x: p.x,
    z: p.z,
    yaw,
    // inside the city, on the avenue between the core plaza and the gate (MASTER_PLAN 8.2)
    spawn: { x: p.x + fx * CITY.spawnR, z: p.z + fz * CITY.spawnR },
    // the two gate towers stand in front of the gatehouses, either side of the way in
    tower: { x: p.x + fx * TOWER_OUT + rx * TOWER_SIDE, z: p.z + fz * TOWER_OUT + rz * TOWER_SIDE },
    towers: [TOWER_SIDE, -TOWER_SIDE].map((side) => ({ x: p.x + fx * TOWER_OUT + rx * side, z: p.z + fz * TOWER_OUT + rz * side })),
  }
}

export const LAYOUTS: Record<ElementId, BaseLayout> = {
  earth: layoutOf('earth'),
  fire: layoutOf('fire'),
  air: layoutOf('air'),
  water: layoutOf('water'),
}

export interface Segment {
  x1: number
  z1: number
  x2: number
  z2: number
}

export function roads(): Segment[] {
  const segs: Segment[] = []
  for (const id of ORDER) {
    const p = BASE_POS[id]
    segs.push({ x1: p.x, z1: p.z, x2: 0, z2: 0 })
  }
  const ring: [ElementId, ElementId][] = [
    ['earth', 'fire'],
    ['fire', 'water'],
    ['water', 'air'],
    ['air', 'earth'],
  ]
  for (const [a, b] of ring) {
    segs.push({
      x1: BASE_POS[a].x,
      z1: BASE_POS[a].z,
      x2: BASE_POS[b].x,
      z2: BASE_POS[b].z,
    })
  }
  return segs
}

export const ROAD_LIST = roads()

export const ART: Record<ElementId, { name: string; button: string; cooldown: number }> = {
  earth: { name: 'Bulwark', button: 'Wall', cooldown: 8 },
  fire: { name: 'Cinder Burst', button: 'Burst', cooldown: 6.5 },
  air: { name: 'Gale', button: 'Gale', cooldown: 5.5 },
  water: { name: 'Undertow', button: 'Tide', cooldown: 6 },
}

export const COST = { wall: 25, tower: 50, summon: 35 }
export const CAP = { wall: 8, tower: 4, soldiers: 5 }

export const STAT = {
  oreStart: 70,
  orePerSec: 1.15,
  orePerKill: 18,
  orePerAllyKill: 6,
  wallHp: 320,
  wallHpEarth: 500,
  towerHp: 250,
  towerHpEarth: 360,
  towerRange: 17.5,
  towerDamage: 13,
  towerPeriod: 1.2,
  shotSpeed: 26,
  coreHp: 1800,
  playerRadius: 0.55,
  soldierRadius: 0.48,
  attackReach: 2.35,
  soldierReach: 2.05,
  respawn: 4.2,
  intro: 4.6,
  buildRadius: 30,
  buildInner: 6.2,
  cleave: 3,
  regenDelay: 6,
  regenPerSec: 6,
}

export const GLB_FILE: Record<ElementId, string> = {
  fire: 'Fire_Male_01_samurai.glb',
  water: 'Water_Male_01_samurai.glb',
  earth: 'Earth_Male_01_samurai.glb',
  air: 'Wind_Male_01_samurai.glb',
}

export function hexCss(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`
}
