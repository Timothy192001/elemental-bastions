// The Yuka driver (https://github.com/Mugen87/yuka, MIT): its Seek, Arrive and Separation behaviours on one Vehicle a soldier.
//
// The library is handed in, not imported: it is not a dependency of the game yet, and an import that cannot be found would
// break the build. Yuka only decides the push; where everybody is stays with the squads, so hits, walls and the push apart
// work the same with either driver.
//
// Its OffsetPursuitBehavior (formation follow) is not used: it brakes over a fixed 1.5 s, which leaves a soldier several
// metres behind a moving slot. The squads aim Arrive a little ahead of the slot instead, and that has no lag.
import { SQUADS } from './config.ts'
import type { Mover, Steering } from './steering.ts'

interface Vec {
  x: number
  y: number
  z: number
  set(x: number, y: number, z: number): unknown
}
interface Behavior {
  active: boolean
  weight: number
}
interface Targeted extends Behavior {
  target: Vec
}
interface YukaVehicle {
  position: Vec
  velocity: Vec
  maxSpeed: number
  maxForce: number
  neighbors: unknown[]
  // (methods, so that a library typed more narrowly than this still fits)
  steering: { add(b: never): unknown; calculate(dt: number, out: never): unknown }
}

/** The part of `import * as YUKA from 'yuka'` that is used. */
export interface YukaLib {
  Vector3: new () => Vec
  Vehicle: new () => unknown
  SeekBehavior: new () => unknown
  ArriveBehavior: new () => unknown
  SeparationBehavior: new () => unknown
}

interface Rig {
  vehicle: YukaVehicle
  seek: Targeted
  arrive: Targeted
}

export function yukaSteering(lib: YukaLib): Steering {
  const S = SQUADS.steer
  const rigs = new WeakMap<Mover, Rig>()
  const push = new lib.Vector3()

  const rigOf = (m: Mover): Rig => {
    let r = rigs.get(m)
    if (r) return r
    const vehicle = new lib.Vehicle() as YukaVehicle
    vehicle.maxForce = S.force
    const separation = new lib.SeparationBehavior() as Behavior
    separation.weight = S.separation
    const seek = new lib.SeekBehavior() as Targeted
    const arrive = new lib.ArriveBehavior() as Targeted & { deceleration: number; tolerance: number }
    seek.weight = arrive.weight = 1 / S.answer
    arrive.deceleration = S.brake
    arrive.tolerance = S.still
    // Yuka spends the strength in this order: keeping clear first
    for (const b of [separation, seek, arrive]) vehicle.steering.add(b as never)
    r = { vehicle, seek, arrive }
    rigs.set(m, r)
    return r
  }

  return {
    name: 'yuka',
    steer(m, dt, out) {
      const { vehicle: v, seek, arrive } = rigOf(m)
      v.position.set(m.x, 0, m.z)
      v.velocity.set(m.vx, 0, m.vz)
      v.maxSpeed = m.speed
      seek.active = m.mode === 'seek'
      arrive.active = !seek.active
      ;(seek.active ? seek : arrive).target.set(m.tx, 0, m.tz)
      for (let i = 0; i < m.near.length; i++) {
        const n = m.near[i]
        const other = rigOf(n).vehicle
        other.position.set(n.x, 0, n.z)
        v.neighbors[i] = other
      }
      v.neighbors.length = m.near.length
      v.steering.calculate(dt, push as never)
      out.x = push.x
      out.z = push.z
    },
  }
}
