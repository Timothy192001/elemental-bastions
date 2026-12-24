// A made-up siege for the lab and the tests: the siege field's own roads (EB 3.3), four squads a side.
import type { HudSide, LaneView, SiegeView, SquadView } from '../rules.ts'

const LANES: readonly LaneView[] = [
  { id: 'left', name: 'High Road', line: [{ x: 28, z: -58 }, { x: 40, z: -30 }, { x: 42, z: 0 }, { x: 36, z: 26 }, { x: 34, z: 46 }], section: 'weak-left', wall: 0.72, trapRoom: 1 },
  { id: 'center', name: 'Gate Road', line: [{ x: 0, z: -58 }, { x: -5, z: -30 }, { x: 5, z: 0 }, { x: 0, z: 26 }, { x: 0, z: 46 }], section: 'gate', wall: 0.28, trapRoom: 2 },
  { id: 'right', name: 'Low Gully', line: [{ x: -28, z: -58 }, { x: -38, z: -30 }, { x: -44, z: 0 }, { x: -38, z: 26 }, { x: -34, z: 46 }], section: 'weak-right', wall: 1, trapRoom: 0 },
]

const squad = (o: Partial<SquadView> & Pick<SquadView, 'id' | 'name' | 'faction' | 'lane'>): SquadView =>
  ({ soldiers: 6, size: 6, health: 1, x: 0, z: 0, ...o })

export function sampleSiege(side: HudSide): SiegeView {
  const attack = side === 'attack'
  return {
    side,
    stage: 'outer',
    timeLeft: 222,
    troops: { left: 17, total: 24 },
    squads: attack
      ? [
          squad({ id: 'a', name: 'First', faction: 'flame', lane: 'left', soldiers: 5, health: 0.8, x: 41, z: -12, task: 'Shields up', shield: true }),
          squad({ id: 'b', name: 'Second', faction: 'tide', lane: 'center', soldiers: 3, health: 0.4, x: 3, z: 18, task: 'Wavering', shaken: true }),
          squad({ id: 'c', name: 'Third', faction: 'stone', lane: 'right', soldiers: 6, x: -40, z: -20 }),
          squad({ id: 'd', name: 'Fourth', faction: 'gale', lane: 'center', soldiers: 0, health: 0, x: 0, z: 5 }),
        ]
      : [
          squad({ id: 'a', name: 'First', faction: 'stone', lane: 'center', soldiers: 5, health: 0.7, x: 0, z: 40 }),
          squad({ id: 'b', name: 'Second', faction: 'stone', lane: 'left', soldiers: 6, x: 34, z: 40 }),
          squad({ id: 'c', name: 'Third', faction: 'tide', lane: null, x: 6, z: 56 }),
          squad({ id: 'd', name: 'Fourth', faction: 'gale', lane: null, x: -6, z: 56 }),
        ],
    foes: attack
      ? [{ x: 2, z: 38, soldiers: 6 }, { x: 35, z: 40, soldiers: 4 }]
      : [{ x: 41, z: -8, soldiers: 6 }, { x: 4, z: 8, soldiers: 5 }, { x: -40, z: -24, soldiers: 6 }],
    lanes: LANES.map((l) => ({ ...l })),
    turrets: [-48, -24, -9, 9, 24, 48].map((x, i) => ({
      id: `t${i}`, lane: x < -20 ? 'right' : x > 20 ? 'left' : 'center', x, z: 52, up: x !== 9,
    })),
    traps: attack ? [] : [{ x: 39, z: 14 }, { x: 3, z: -14 }],
    hero: { x: attack ? 8 : 2, z: attack ? 6 : 34, yaw: attack ? 0 : Math.PI, up: true },
    bounds: { minX: -60, maxX: 60, minZ: -62, maxZ: 58 },
    captured: 0,
    timer: attack ? { label: 'Shields hold', left: 9 } : { label: 'Reserves in', left: 25 },
    trapStock: { sinkpit: 2, 'bramble-snare': 1, 'cinder-cache': 0 },
    stance: 'lockdown',
  }
}
