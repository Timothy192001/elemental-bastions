// The way a guarded shot flies on (pure), by the game's own glancing rules (src/game/deflect.ts).
import { DEFLECT, glanceDir, glanceLife, glanceSpeed } from '../../../game/deflect.ts'

export interface Deflection {
  /** its new velocity (m/s) */
  vx: number
  vy: number
  vz: number
  /** seconds until it has died away; `glanceScale(t, life)` of src/game/deflect.ts is its size on the way */
  life: number
}

/** (vx, vz): its velocity coming in; (nx, nz): from the defender toward it; `side` picks the way for a dead-straight one. */
export function deflectOf(vx: number, vz: number, nx: number, nz: number, side: number, parried: boolean): Deflection {
  const d = glanceDir(vx, vz, nx, nz, side)
  const v = glanceSpeed(Math.hypot(vx, vz), 0, parried)
  return { vx: d.dx * v, vy: DEFLECT.lift, vz: d.dz * v, life: glanceLife(parried) }
}
