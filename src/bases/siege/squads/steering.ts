// Steering: how a soldier who wants to be somewhere gets going, brakes and keeps clear of the others. One small interface with
// two drivers: Yuka (yuka.ts), and this one, which needs no library. Both use the same numbers and behave alike.
import { SQUADS } from './config.ts'

/** What a driver reads. */
export interface Mover {
  x: number
  z: number
  vx: number
  vz: number
  /** m/s, at most */
  speed: number
  /** `seek`: go through the target at full speed. `arrive`: come to rest on it. */
  mode: 'seek' | 'arrive'
  tx: number
  tz: number
  /** whoever is within `SQUADS.steer.room` */
  near: Mover[]
}

export interface Steering {
  readonly name: 'simple' | 'yuka'
  /** The push for this step (m/s2). */
  steer(m: Mover, dt: number, out: { x: number; z: number }): void
}

export function simpleSteering(): Steering {
  const S = SQUADS.steer
  return {
    name: 'simple',
    steer(m, _dt, out) {
      // keeping clear comes first
      let fx = 0
      let fz = 0
      for (let i = 0; i < m.near.length; i++) {
        const dx = m.x - m.near[i].x
        const dz = m.z - m.near[i].z
        const dd = Math.max(1e-4, dx * dx + dz * dz)
        fx += (dx / dd) * S.separation
        fz += (dz / dd) * S.separation
      }
      const aside = Math.hypot(fx, fz)
      if (aside > S.force) {
        out.x = (fx / aside) * S.force
        out.z = (fz / aside) * S.force
        return
      }
      // ... and what is left of the strength goes into the walk
      const dx = m.tx - m.x
      const dz = m.tz - m.z
      const d = Math.hypot(dx, dz)
      let v = 0
      if (d > 1e-6) v = m.mode === 'seek' ? m.speed : d > S.still ? Math.min(m.speed, d / S.brake) : 0
      const wx = ((v ? (dx / d) * v : 0) - m.vx) / S.answer
      const wz = ((v ? (dz / d) * v : 0) - m.vz) / S.answer
      const w = Math.hypot(wx, wz)
      const k = w > S.force - aside ? (S.force - aside) / w : 1
      out.x = fx + wx * k
      out.z = fz + wz * k
    },
  }
}
