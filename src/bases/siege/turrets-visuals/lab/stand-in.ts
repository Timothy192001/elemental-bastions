// Dev and tests only: turrets that fire on their own at fixed spots, in the shapes the turret simulation hands over.
// It decides nothing about damage; the real one is `src/bases/siege/turrets/`.
import type { FactionId } from '../../../core/index.ts'
import { pullOn, type ShotView, type TurretFxEvent, type TurretView } from '../rules.ts'

const TIMES: Readonly<Record<FactionId, readonly [windup: number, reload: number, speed: number]>> = {
  flame: [0.5, 1.5, 13], stone: [0.9, 2.67, 12], gale: [0.15, 0.52, 380], tide: [0.6, 1.9, 16],
}

type Live<T> = { -readonly [K in keyof T]: T[K] }
export type StandInTurret = Live<TurretView> & { tx: number; ty: number; tz: number }

export class StandIn {
  turrets: StandInTurret[] = []
  shots: (Live<ShotView> & { left: number; blast: number })[] = []
  events: TurretFxEvent[] = []
  private next = 1

  add(kind: FactionId, x: number, y: number, z: number, tx: number, ty: number, tz: number, wait = 0): StandInTurret {
    const t: StandInTurret = { id: `t${this.turrets.length}`, kind, x, y, z, yaw: Math.atan2(tx - x, tz - z), phase: 'reload', timer: wait + 0.01, tx, ty, tz }
    this.turrets.push(t)
    return t
  }

  shoot(t: StandInTurret, tx = t.tx, ty = t.ty, tz = t.tz): void {
    const time = Math.max(0.05, Math.hypot(tx - t.x, tz - t.z) / TIMES[t.kind][2])
    const pull = pullOn(t.kind)
    const id = this.next++
    this.shots.push({
      id, kind: t.kind, turret: t.id, x: t.x, y: t.y, z: t.z,
      vx: (tx - t.x) / time, vy: (ty - t.y) / time + (pull * time) / 2, vz: (tz - t.z) / time, left: time,
      blast: { flame: 3.5, stone: 1.8, tide: 2.4, gale: 0 }[t.kind],
    })
    this.events.push({ type: 'fired', turret: t.id, kind: t.kind, shot: id })
  }

  step(dt: number): void {
    this.events = []
    for (const s of this.shots) {
      const time = Math.min(dt, s.left), pull = pullOn(s.kind)
      s.x += s.vx * time
      s.z += s.vz * time
      s.y += s.vy * time - (pull * time * time) / 2
      s.vy -= pull * time
      s.left -= time
      if (s.left <= 1e-9) this.events.push({ type: 'impact', kind: s.kind, shot: s.id, x: s.x, y: s.y, z: s.z, radius: s.blast })
    }
    this.shots = this.shots.filter((s) => s.left > 1e-9)
    for (const t of this.turrets) {
      if (t.phase === 'destroyed') continue
      t.timer -= dt
      if (t.timer > 0) continue
      if (t.phase === 'windup') {
        this.shoot(t)
        t.phase = 'reload'
        t.timer = TIMES[t.kind][1]
      } else {
        t.phase = 'windup'
        t.timer = TIMES[t.kind][0]
      }
    }
  }
}
