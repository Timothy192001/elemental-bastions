// Flame Obsidian Keep: a castle inside a castle. A channel of lava runs round the inner citadel on three sides; the
// stairs are its only bridges, one before the crimson-lit gate and one at each flank, by the weakest inner walls.
import { octagon } from '../../layout/index.ts'
import { assembleFortress, boxAt, rect, zoneBox } from './assemble.ts'
import { backTowers, cornerTowers, frontTowers, sideTowers } from './ring.ts'
import type { EnemyFortress, FortressSpec } from './types.ts'

const WARD = -17
const FLANK = 14.5
/** The middle of the inner side walls' second part, where the flank bridges lead. */
const POSTERN = -29

export const FLAME_OBSIDIAN_KEEP_SPEC: FortressSpec = {
  id: 'flame-obsidian-keep',
  faction: 'flame',
  name: 'Flame Obsidian Keep',
  blurb: 'Black basalt, crimson light, and a citadel behind a moat of lava.',
  theme: {
    wall: 0x35302f, joint: 0x120d0d, dressed: 0x4a4342, cap: 0x1f1b1d, timber: 0x38211a, iron: 0x35292a, roof: 0x4e1a18,
    cloth: 0x9a1418, glow: 0xff3a1e, wallRoughness: 0.5, capRoughness: 0.28,
  },
  outer: {
    height: 7.5,
    hp: 2000,
    towers: [
      ...frontTowers(1, { radius: 2.4, height: 10, crown: 'open' }),
      ...frontTowers(2, { radius: 2.3, height: 12.5, crown: 'lookout' }),
      ...cornerTowers({ radius: 3.2, height: 10.5, crown: 'open' }, { radius: 3.2, height: 12, crown: 'lookout' }),
      ...sideTowers(3, { radius: 2.5, height: 12, crown: 'lookout' }),
      ...backTowers(1, { radius: 2.5, height: 12, crown: 'lookout' }),
    ],
  },
  terraces: [
    {
      id: 'citadel-rock',
      area: rect(-17.3, 17.3, -40, -10.5),
      y: 1.8,
      stairs: [
        { side: 'front', at: 0, width: 8 },
        { side: 'left', at: POSTERN, width: 5 },
        { side: 'right', at: POSTERN, width: 5 },
      ],
    },
  ],
  inner: {
    height: 6,
    thickness: 2,
    hp: 850,
    gate: { z: WARD, width: 6 },
    runs: [
      { id: 'inner-left', from: { x: -15.5, z: WARD }, to: { x: -3, z: WARD }, parts: 1, out: { x: 0, z: 1 } },
      { id: 'inner-right', from: { x: 3, z: WARD }, to: { x: 15.5, z: WARD }, parts: 1, out: { x: 0, z: 1 } },
      { id: 'inner-flank-left', from: { x: -FLANK, z: -40 }, to: { x: -FLANK, z: -18 }, parts: 3, out: { x: -1, z: 0 } },
      { id: 'inner-flank-right', from: { x: FLANK, z: -40 }, to: { x: FLANK, z: -18 }, parts: 3, out: { x: 1, z: 0 } },
    ],
    towers: [
      { id: 'inner-turret-left', x: -FLANK, z: WARD, radius: 2.3, height: 8.5, crown: 'open' },
      { id: 'inner-turret-right', x: FLANK, z: WARD, radius: 2.3, height: 8.5, crown: 'open' },
    ],
  },
  towerHp: 650,
  blocks: [
    { id: 'keep', look: 'keep', area: boxAt(0, -34.5, 13, 9), height: 15 },
    { id: 'lava-front-left', look: 'lava-channel', area: rect(-20.8, -4.6, -10.5, -7), height: 0.5 },
    { id: 'lava-front-right', look: 'lava-channel', area: rect(4.6, 20.8, -10.5, -7), height: 0.5 },
    { id: 'lava-left-1', look: 'lava-channel', area: rect(-20.8, -17.3, -25.9, -10.5), height: 0.5 },
    { id: 'lava-left-2', look: 'lava-channel', area: rect(-20.8, -17.3, -40, -32.1), height: 0.5 },
    { id: 'lava-right-1', look: 'lava-channel', area: rect(17.3, 20.8, -25.9, -10.5), height: 0.5 },
    { id: 'lava-right-2', look: 'lava-channel', area: rect(17.3, 20.8, -40, -32.1), height: 0.5 },
    { id: 'forge-tower-1', look: 'forge-tower', area: boxAt(-32, -34, 5, 5), height: 15 },
    { id: 'forge-tower-2', look: 'forge-tower', area: boxAt(32, -34, 5, 5), height: 15 },
    { id: 'forge-tower-3', look: 'forge-tower', area: boxAt(-20, 20, 4.4, 4.4), height: 12 },
    { id: 'forge-tower-4', look: 'forge-tower', area: boxAt(20, 20, 4.4, 4.4), height: 12 },
    { id: 'barracks', look: 'barracks', area: boxAt(-31.4, 3, 8.6, 13.6), height: 9, yaw: Math.PI / 2 },
    { id: 'workshop', look: 'workshop', area: boxAt(31, 3, 11.6, 12.8), height: 8, yaw: -Math.PI / 2 },
  ],
  zones: {
    'gate-court': zoneBox(rect(-10, 10, 26, 39)),
    plaza: octagon(0, 4.5, 8.5),
    barracks: zoneBox(rect(-26.5, -13, -5, 11)),
    forge: zoneBox(rect(13, 25, -5, 11)),
    citadel: zoneBox(rect(-8.5, 8.5, -29.6, -19)),
  },
  streets: [
    { from: 'spawn-plaza', to: 'war-gate', start: { x: 0, z: 4.5 }, end: { x: 0, z: 37 }, width: 8 },
    { from: 'spawn-plaza', to: 'citadel', start: { x: 0, z: 4.5 }, end: { x: 0, z: -26 }, width: 6 },
    { from: 'spawn-plaza', to: 'training-ground', start: { x: 0, z: 3 }, end: { x: -18, z: 3 }, width: 4 },
    { from: 'spawn-plaza', to: 'workshop', start: { x: 0, z: 3 }, end: { x: 18, z: 3 }, width: 4 },
    { from: 'training-ground', to: 'citadel', start: { x: -24, z: 0 }, end: { x: -24, z: POSTERN }, width: 4 },
    { from: 'workshop', to: 'citadel', start: { x: 24, z: 0 }, end: { x: 24, z: POSTERN }, width: 4 },
    { from: 'war-gate', to: 'war-gate', start: { x: -33, z: 33 }, end: { x: 33, z: 33 }, width: 5 },
  ],
  garrison: { 'gate-court': 2, plaza: 3, barracks: 1, forge: 2, citadel: 3 },
  relief: 4,
  turret: { hp: 0.95, damage: 1.05 },
}

export const flameObsidianKeep: EnemyFortress = assembleFortress(FLAME_OBSIDIAN_KEEP_SPEC)
