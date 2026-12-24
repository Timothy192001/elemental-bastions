// Where towers can stand on the outer ring without blocking a breach: on the joints between its parts.
import { WALLS } from '../../siege/walls/index.ts'
import type { TowerSpec } from './types.ts'

const X = WALLS.halfWidth + WALLS.thickness / 2
const Z = WALLS.halfDepth + WALLS.thickness / 2
const FRONT = (WALLS.halfWidth - WALLS.gateHalf) / WALLS.parts.front
const SIDE = (WALLS.halfDepth * 2) / WALLS.parts.side
const BACK = (WALLS.halfWidth * 2) / WALLS.parts.back

type Build = Pick<TowerSpec, 'radius' | 'height' | 'crown'>

const pair = (id: string, x: number, z: number, b: Build): TowerSpec[] => [
  { id: `${id}-left`, x: -x, z, ...b },
  { id: `${id}-right`, x, z, ...b },
]

/** The joint `n` (1-2) from the gate, left and right. */
export const frontTowers = (n: 1 | 2, b: Build): TowerSpec[] => pair(`front-tower-${n}`, WALLS.gateHalf + FRONT * n, Z, b)
/** Both side walls, the joint `n` (1-5) from the back. */
export const sideTowers = (n: 1 | 2 | 3 | 4 | 5, b: Build): TowerSpec[] => pair(`side-tower-${n}`, X, -WALLS.halfDepth + SIDE * n, b)
export const backTowers = (n: 1 | 2, b: Build): TowerSpec[] => pair(`back-tower-${n}`, BACK * n, -Z, b)
export const backTower = (b: Build): TowerSpec => ({ id: 'back-tower', x: 0, z: -Z, ...b })
export const cornerTowers = (front: Build, back: Build): TowerSpec[] => [...pair('corner-front', X, Z, front), ...pair('corner-back', X, -Z, back)]
