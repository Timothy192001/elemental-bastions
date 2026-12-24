// A visitor's walk (pure): in through the War Gate, which is shut behind them, and about the base on the same walker as
// at home. The owner's buildings have no prompts: the only thing a visitor can use is the gate, to go home.
import { LAYOUT, zoneOf, type BaseLayout, type Polygon, type Spot } from '../../layout/index.ts'
import { BaseWalker, type BaseCollider, type InteractionPoint } from '../../walker/index.ts'

export const RETURN_HOME = 'return-home'

/** How far inside the gate a visitor arrives (m): out of reach of its prompt. */
const ARRIVE = 6

const poly = (area: Polygon, height: number): BaseCollider => ({ kind: 'poly', points: area.map((p) => [p.x, p.z] as const), height })

/** Everything a visitor cannot walk through: walls, buildings, and the shut gate. */
export function visitColliders(layout: BaseLayout): BaseCollider[] {
  const { walls } = layout
  return [
    ...walls.segments.map((s) => poly(s.area, walls.height)),
    { kind: 'box', ...walls.gateOpening, height: walls.height },
    ...layout.solids.map((s) => poly(s.area, s.height)),
  ]
}

/** Just inside the gate, looking up the avenue. */
export function visitorSpawn(layout: BaseLayout): Spot {
  const { gateOpening: g } = layout.walls
  return { id: 'visitor', zone: zoneOf(layout, 'war-gate').id, x: (g.minX + g.maxX) / 2, z: g.minZ - ARRIVE, yaw: Math.PI }
}

/** The way home: the gate's own spot. */
export function returnPoint(layout: BaseLayout): InteractionPoint {
  const gate = layout.interactions.find((p) => p.kind === 'gate')
  const { gateOpening: g } = layout.walls
  return { zoneId: RETURN_HOME, label: 'Return home', x: gate?.x ?? (g.minX + g.maxX) / 2, z: gate?.z ?? g.minZ - LAYOUT.bodyRadius * 4 }
}

export function visitorWalker(layout: BaseLayout, onReturn: () => void, onPrompt?: (p: InteractionPoint | null) => void): BaseWalker {
  return new BaseWalker({
    colliders: visitColliders(layout),
    points: [returnPoint(layout)],
    spawn: visitorSpawn(layout),
    onInteract: onReturn,
    onPrompt,
  })
}
