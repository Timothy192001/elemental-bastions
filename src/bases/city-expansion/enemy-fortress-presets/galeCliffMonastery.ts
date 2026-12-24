// Gale Cliff Monastery: a hillside in three terraces with no straight way up. The stairs change sides at every level,
// under arches cut to sing in the wind, and end in a cloister below the high spire.
import { octagon } from '../../layout/index.ts'
import { assembleFortress, boxAt, rect, zoneBox } from './assemble.ts'
import { backTowers, cornerTowers, frontTowers, sideTowers } from './ring.ts'
import type { BlockSpec, EnemyFortress, FortressSpec } from './types.ts'

const WARD = -18.5
/** Where the first and the last flights climb, either side of the middle. */
const LOWER = 20
const UPPER = 17

const piers = (id: string, x: number, z: number, half: number, height: number): BlockSpec[] =>
  ([['a', -1], ['b', 1]] as const).map(([end, s]) => ({ id: `${id}-${end}`, look: 'arch-pier', area: boxAt(x + s * half, z, 1.3, 1.3), height }))

export const GALE_CLIFF_MONASTERY_SPEC: FortressSpec = {
  id: 'gale-cliff-monastery',
  faction: 'gale',
  name: 'Gale Cliff Monastery',
  blurb: 'Pale terraces up a cliff, stairs that never run straight, and a cloister under a high spire.',
  theme: { wall: 0xe0d9c6, dressed: 0xcfc6b0, cap: 0x9a6a48, timber: 0x9c6b42, roof: 0x8c5434, cloth: 0xf0e6cc },
  outer: {
    height: 7,
    hp: 1900,
    towers: [
      ...frontTowers(1, { radius: 2.3, height: 12, crown: 'lookout' }),
      ...frontTowers(2, { radius: 2.3, height: 9.5, crown: 'open' }),
      ...cornerTowers({ radius: 3, height: 10.5, crown: 'open' }, { radius: 3, height: 17, crown: 'lookout' }),
      ...sideTowers(4, { radius: 2.3, height: 12, crown: 'open' }),
      ...sideTowers(2, { radius: 2.3, height: 15, crown: 'lookout' }),
      ...backTowers(1, { radius: 2.3, height: 17, crown: 'lookout' }),
    ],
  },
  terraces: [
    {
      id: 'lower-terrace',
      area: rect(-37, 37, -40, 24),
      y: 1.8,
      stairs: [
        { side: 'front', at: -LOWER, width: 7 },
        { side: 'front', at: LOWER, width: 7 },
      ],
    },
    { id: 'middle-terrace', area: rect(-37, 37, -40, 9.5), y: 3.9, stairs: [{ side: 'front', at: 0, width: 9 }] },
    {
      id: 'high-terrace',
      area: rect(-37, 37, -40, -11.5),
      y: 6.3,
      stairs: [
        { side: 'front', at: -UPPER, width: 6 },
        { side: 'front', at: UPPER, width: 6 },
      ],
    },
  ],
  inner: {
    height: 5,
    thickness: 2,
    hp: 800,
    gate: { z: WARD, width: 6 },
    runs: [
      { id: 'inner-left', from: { x: -37, z: WARD }, to: { x: -3, z: WARD }, parts: 3, out: { x: 0, z: 1 } },
      { id: 'inner-right', from: { x: 3, z: WARD }, to: { x: 37, z: WARD }, parts: 3, out: { x: 0, z: 1 } },
    ],
    towers: [
      { id: 'inner-turret-left', x: -14.33, z: WARD, radius: 2.1, height: 7, crown: 'open' },
      { id: 'inner-turret-right', x: 14.33, z: WARD, radius: 2.1, height: 7, crown: 'open' },
      { id: 'inner-tower-left', x: -25.67, z: WARD, radius: 2.1, height: 10, crown: 'lookout' },
      { id: 'inner-tower-right', x: 25.67, z: WARD, radius: 2.1, height: 10, crown: 'lookout' },
    ],
  },
  towerHp: 600,
  blocks: [
    { id: 'keep', look: 'keep', area: boxAt(0, -34.5, 9, 9), height: 22 },
    { id: 'spire-1', look: 'spire', area: boxAt(-12, -36, 3.6, 3.6), height: 13 },
    { id: 'spire-2', look: 'spire', area: boxAt(12, -36, 3.6, 3.6), height: 13 },
    { id: 'spire-3', look: 'spire', area: boxAt(-13, -26.5, 3.6, 3.6), height: 9.5 },
    { id: 'spire-4', look: 'spire', area: boxAt(13, -26.5, 3.6, 3.6), height: 9.5 },
    ...piers('arch-middle', 0, 8.6, 5.4, 6.5),
    ...piers('arch-high-left', -UPPER, -12.4, 3.8, 6),
    ...piers('arch-high-right', UPPER, -12.4, 3.8, 6),
    { id: 'shrine-left', look: 'shrine', area: boxAt(-31, 16.8, 10, 10), height: 9, yaw: Math.PI / 2 },
    { id: 'shrine-right', look: 'shrine', area: boxAt(31, 16.8, 10, 10), height: 9, yaw: -Math.PI / 2 },
    { id: 'barracks', look: 'barracks', area: boxAt(-31.4, 0.5, 8.6, 13.6), height: 9, yaw: Math.PI / 2 },
    { id: 'workshop', look: 'workshop', area: boxAt(31, 0.5, 11.6, 12.8), height: 8, yaw: -Math.PI / 2 },
  ],
  zones: {
    'gate-court': zoneBox(rect(-10, 10, 28, 39)),
    plaza: octagon(0, 0.8, 7.2),
    barracks: zoneBox(rect(-26.5, -12, -5.5, 8)),
    forge: zoneBox(rect(12, 25, -5.5, 8)),
    citadel: zoneBox(rect(-9, 9, -29.5, -20.5)),
  },
  streets: [
    { from: 'war-gate', to: 'war-gate', start: { x: -33, z: 32 }, end: { x: 33, z: 32 }, width: 7 },
    { from: 'war-gate', to: 'war-gate', start: { x: -LOWER, z: 32 }, end: { x: -LOWER, z: 17 }, width: 6 },
    { from: 'war-gate', to: 'war-gate', start: { x: LOWER, z: 32 }, end: { x: LOWER, z: 17 }, width: 6 },
    { from: 'war-gate', to: 'war-gate', start: { x: -LOWER, z: 17 }, end: { x: LOWER, z: 17 }, width: 5 },
    { from: 'war-gate', to: 'war-gate', start: { x: 0, z: 17 }, end: { x: 0, z: 0.8 }, width: 7 },
    { from: 'spawn-plaza', to: 'training-ground', start: { x: 0, z: 0.5 }, end: { x: -17, z: 0.5 }, width: 4 },
    { from: 'spawn-plaza', to: 'workshop', start: { x: 0, z: 0.5 }, end: { x: 17, z: 0.5 }, width: 4 },
    { from: 'spawn-plaza', to: 'citadel', start: { x: -UPPER, z: 0 }, end: { x: -UPPER, z: -13.5 }, width: 5 },
    { from: 'spawn-plaza', to: 'citadel', start: { x: UPPER, z: 0 }, end: { x: UPPER, z: -13.5 }, width: 5 },
    { from: 'spawn-plaza', to: 'citadel', start: { x: -UPPER, z: -13.6 }, end: { x: UPPER, z: -13.6 }, width: 3 },
    { from: 'spawn-plaza', to: 'citadel', start: { x: 0, z: -13.6 }, end: { x: 0, z: -26 }, width: 5 },
  ],
  garrison: { 'gate-court': 2, plaza: 3, barracks: 1, forge: 1, citadel: 3 },
  relief: 3,
  turret: { range: 1.1, hp: 0.9 },
}

export const galeCliffMonastery: EnemyFortress = assembleFortress(GALE_CLIFF_MONASTERY_SPEC)
