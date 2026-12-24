// Small pure glue shared by the controller and the tests.
import type { RampartPlan } from './rampartWalkway.ts'
import type { BaseLayout } from '../../layout/index.ts'
import type { BaseCollider } from '../../walker/index.ts'

/** The buildings of a base layout as things to walk round. */
export const layoutColliders = (layout: BaseLayout): BaseCollider[] =>
  layout.solids.map((s) => ({ kind: 'poly', points: s.area.map((p) => [p.x, p.z] as const), height: s.height }))

/** Somebody on the ground where the gate's leaves swing (inwards, each half the gateway long): it never shuts on them. */
export function inGateSweep(gate: RampartPlan['gate'], p: { x: number; z: number }): boolean {
  const mid = (gate.minZ + gate.maxZ) / 2
  return Math.abs(p.x) < gate.maxX && p.z > mid - gate.maxX - 0.4 && p.z < mid + 0.8
}
