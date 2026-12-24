// Tide Glacier Citadel: a harbour that froze. Two ice-locked basins split the lower court, watchtowers climb in tiers
// toward the back, and the frozen keep stands on a shelf of ice behind its own wall.
import { octagon } from '../../layout/index.ts'
import { assembleFortress, boxAt, rect, zoneBox } from './assemble.ts'
import { backTower, cornerTowers, frontTowers, sideTowers } from './ring.ts'
import type { EnemyFortress, FortressSpec } from './types.ts'

const WARD = -18.5

export const TIDE_GLACIER_CITADEL_SPEC: FortressSpec = {
  id: 'tide-glacier-citadel',
  faction: 'tide',
  name: 'Tide Glacier Citadel',
  blurb: 'Frosted harbour walls round two frozen basins, and a keep of ice above them.',
  theme: { wall: 0xb4c8d2, joint: 0x7fa6b8, dressed: 0xd9e8ee, cap: 0xbfe6f4, roof: 0x3d7ea6, wallRoughness: 0.42 },
  outer: {
    height: 7.5,
    hp: 2100,
    towers: [
      ...frontTowers(1, { radius: 2.3, height: 13, crown: 'lookout' }),
      ...frontTowers(2, { radius: 2.4, height: 10, crown: 'open' }),
      ...cornerTowers({ radius: 3.1, height: 10, crown: 'open' }, { radius: 3.1, height: 15, crown: 'lookout' }),
      ...sideTowers(4, { radius: 2.4, height: 12, crown: 'lookout' }),
      ...sideTowers(2, { radius: 2.4, height: 14.5, crown: 'lookout' }),
      backTower({ radius: 2.6, height: 17, crown: 'lookout' }),
    ],
  },
  terraces: [
    {
      id: 'ice-shelf',
      area: rect(-37, 37, -40, -11.5),
      y: 2.4,
      stairs: [
        { side: 'front', at: 0, width: 8 },
        { side: 'front', at: -26, width: 5 },
        { side: 'front', at: 26, width: 5 },
      ],
    },
  ],
  inner: {
    height: 5,
    thickness: 2,
    hp: 900,
    gate: { z: WARD, width: 6 },
    runs: [
      { id: 'inner-left', from: { x: -37, z: WARD }, to: { x: -3, z: WARD }, parts: 3, out: { x: 0, z: 1 } },
      { id: 'inner-right', from: { x: 3, z: WARD }, to: { x: 37, z: WARD }, parts: 3, out: { x: 0, z: 1 } },
    ],
    towers: [
      { id: 'inner-tower-left', x: -14.33, z: WARD, radius: 2.1, height: 11.5, crown: 'lookout' },
      { id: 'inner-tower-right', x: 14.33, z: WARD, radius: 2.1, height: 11.5, crown: 'lookout' },
      { id: 'inner-turret-left', x: -25.67, z: WARD, radius: 2.1, height: 7.5, crown: 'open' },
      { id: 'inner-turret-right', x: 25.67, z: WARD, radius: 2.1, height: 7.5, crown: 'open' },
    ],
  },
  towerHp: 700,
  blocks: [
    { id: 'keep', look: 'keep', area: boxAt(0, -34, 16, 10), height: 13 },
    { id: 'basin-left', look: 'harbor-basin', area: rect(-32.5, -11.5, 12, 30), height: 0.5 },
    { id: 'basin-right', look: 'harbor-basin', area: rect(11.5, 32.5, 12, 30), height: 0.5 },
    { id: 'barracks', look: 'barracks', area: boxAt(-31, 1.5, 8.6, 13.6), height: 9, yaw: Math.PI / 2 },
    { id: 'workshop', look: 'workshop', area: boxAt(31, 1.5, 11.6, 12.8), height: 8, yaw: -Math.PI / 2 },
    { id: 'frost-pylon-left', look: 'frost-pylon', area: boxAt(-13, -31, 2.4, 2.4), height: 8 },
    { id: 'frost-pylon-right', look: 'frost-pylon', area: boxAt(13, -31, 2.4, 2.4), height: 8 },
  ],
  zones: {
    'gate-court': zoneBox(rect(-10, 10, 26, 39)),
    plaza: octagon(0, 3, 8.5),
    barracks: zoneBox(rect(-26, -14, -5.5, 9)),
    forge: zoneBox(rect(14, 25, -5.5, 9)),
    citadel: zoneBox(rect(-9, 9, -28.8, -20.5)),
  },
  streets: [
    { from: 'spawn-plaza', to: 'war-gate', start: { x: 0, z: 3 }, end: { x: 0, z: 37 }, width: 8 },
    { from: 'spawn-plaza', to: 'citadel', start: { x: 0, z: 3 }, end: { x: 0, z: -26 }, width: 6 },
    { from: 'spawn-plaza', to: 'training-ground', start: { x: 0, z: 1.5 }, end: { x: -18, z: 1.5 }, width: 4 },
    { from: 'spawn-plaza', to: 'workshop', start: { x: 0, z: 1.5 }, end: { x: 18, z: 1.5 }, width: 4 },
    { from: 'war-gate', to: 'war-gate', start: { x: -34, z: 35 }, end: { x: 34, z: 35 }, width: 5 },
  ],
  garrison: { 'gate-court': 2, plaza: 3, barracks: 1, forge: 1, citadel: 3 },
  relief: 4,
  turret: {},
}

export const tideGlacierCitadel: EnemyFortress = assembleFortress(TIDE_GLACIER_CITADEL_SPEC)
