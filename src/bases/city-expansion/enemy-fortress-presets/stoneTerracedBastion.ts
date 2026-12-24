// Stone Terraced Bastion: ground made into a wall. The ramparts step up with two terraces, banks of earth break every
// straight charge, and behind the heavy bastion gate a ring of monoliths stands round the great stone.
import { octagon } from '../../layout/index.ts'
import { assembleFortress, boxAt, rect, zoneBox } from './assemble.ts'
import { backTowers, cornerTowers, frontTowers, sideTowers } from './ring.ts'
import type { BlockSpec, EnemyFortress, FortressSpec } from './types.ts'

const WARD = -17.5
const SANCTUM = { x: 0, z: -29.7, ring: 9 }

/** Six stones round the sanctum: two like a doorway toward the gate, none behind the great stone. */
const monoliths: BlockSpec[] = [1, 3, 5, -1, -3, -5].map((i, n) => {
  const yaw = (i * Math.PI) / 8
  return {
    id: `monolith-${n + 1}`, look: 'monolith', height: Math.abs(i) === 3 ? 8 : 6.5, yaw,
    area: boxAt(SANCTUM.x + Math.sin(yaw) * SANCTUM.ring, SANCTUM.z + Math.cos(yaw) * SANCTUM.ring, 1.6, 1.6),
  }
})

export const STONE_TERRACED_BASTION_SPEC: FortressSpec = {
  id: 'stone-terraced-bastion',
  faction: 'stone',
  name: 'Stone Terraced Bastion',
  blurb: 'Granite ramparts in steps, earthworks between them, and a ring of monoliths at the top.',
  theme: { wall: 0x8a8880, dressed: 0xa8a499, joint: 0x4a4f3c },
  outer: {
    height: 7,
    hp: 2500,
    towers: [
      ...frontTowers(1, { radius: 2.5, height: 9, crown: 'open' }),
      ...cornerTowers({ radius: 3.6, height: 9.5, crown: 'open' }, { radius: 3.4, height: 11.5, crown: 'open' }),
      ...sideTowers(4, { radius: 2.7, height: 9.5, crown: 'open' }),
      ...sideTowers(2, { radius: 2.7, height: 12, crown: 'lookout' }),
      ...backTowers(1, { radius: 2.7, height: 12.5, crown: 'lookout' }),
    ],
  },
  terraces: [
    {
      id: 'first-step',
      area: rect(-37, 37, -40, 16),
      y: 1.4,
      stairs: [
        { side: 'front', at: 0, width: 10 },
        { side: 'front', at: -27, width: 6 },
        { side: 'front', at: 27, width: 6 },
      ],
    },
    {
      id: 'second-step',
      area: rect(-37, 37, -40, -10),
      y: 3.4,
      stairs: [
        { side: 'front', at: 0, width: 8 },
        { side: 'front', at: -28, width: 5 },
        { side: 'front', at: 28, width: 5 },
      ],
    },
  ],
  inner: {
    height: 5.5,
    thickness: 2.4,
    hp: 1150,
    gate: { z: WARD, width: 6 },
    runs: [
      { id: 'inner-left', from: { x: -37, z: WARD }, to: { x: -3, z: WARD }, parts: 3, out: { x: 0, z: 1 } },
      { id: 'inner-right', from: { x: 3, z: WARD }, to: { x: 37, z: WARD }, parts: 3, out: { x: 0, z: 1 } },
    ],
    towers: [
      { id: 'inner-turret-left', x: -14.33, z: WARD, radius: 2.3, height: 7.5, crown: 'open' },
      { id: 'inner-turret-right', x: 14.33, z: WARD, radius: 2.3, height: 7.5, crown: 'open' },
    ],
  },
  towerHp: 900,
  blocks: [
    { id: 'keep', look: 'keep', area: boxAt(0, -33, 6, 6), height: 20 },
    ...monoliths,
    { id: 'bank-court-left', look: 'earth-bank', area: rect(-27, -12, 24, 29), height: 2.2 },
    { id: 'bank-court-right', look: 'earth-bank', area: rect(12, 27, 24, 29), height: 2.2 },
    { id: 'bank-yard-left', look: 'earth-bank', area: rect(-15, -11, 7, 14), height: 1.8 },
    { id: 'bank-yard-right', look: 'earth-bank', area: rect(11, 15, 7, 14), height: 1.8 },
    { id: 'barracks', look: 'barracks', area: boxAt(-31.4, 2, 8.6, 13.6), height: 9, yaw: Math.PI / 2 },
    { id: 'workshop', look: 'workshop', area: boxAt(31, 2, 11.6, 12.8), height: 8, yaw: -Math.PI / 2 },
  ],
  zones: {
    'gate-court': zoneBox(rect(-10, 10, 26, 39)),
    plaza: octagon(0, 3.5, 8.5),
    barracks: zoneBox(rect(-26.5, -14, -5, 6.5)),
    forge: zoneBox(rect(14, 25, -5, 6.5)),
    citadel: octagon(SANCTUM.x, -26, 6.4),
  },
  streets: [
    { from: 'spawn-plaza', to: 'war-gate', start: { x: 0, z: 3.5 }, end: { x: 0, z: 37 }, width: 8 },
    { from: 'spawn-plaza', to: 'citadel', start: { x: 0, z: 3.5 }, end: { x: 0, z: -26 }, width: 6 },
    { from: 'spawn-plaza', to: 'training-ground', start: { x: 0, z: 2 }, end: { x: -18.5, z: 2 }, width: 4 },
    { from: 'spawn-plaza', to: 'workshop', start: { x: 0, z: 2 }, end: { x: 18.5, z: 2 }, width: 4 },
    { from: 'war-gate', to: 'war-gate', start: { x: -33, z: 34 }, end: { x: 33, z: 34 }, width: 5 },
  ],
  garrison: { 'gate-court': 2, plaza: 3, barracks: 1, forge: 1, citadel: 3 },
  relief: 3,
  turret: { hp: 1.1, fireRate: 0.95 },
}

export const stoneTerracedBastion: EnemyFortress = assembleFortress(STONE_TERRACED_BASTION_SPEC)
