// A whole caravan as it stands in the city: wagons, wheels, loads and oxen. One of each shape, drawn as many times as it
// is needed; where everything goes comes from `teamAt` (route.ts).
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { cargo, loadOf, samplesOf, type CargoPlace } from './cargo.ts'
import type { CargoKind } from './goods.ts'
import type { CaravanMaterials } from './materials.ts'
import { Ox, oxGeometry } from './ox.ts'
import { WAGON, placed, teamAt, type Pose, type Route, type TeamPose } from './route.ts'
import { MAT_IDS, type Parts } from './shapes.ts'
import { HINGE, chassis, pole, tailgate, wheel } from './wagon.ts'

/** One shape in all its materials, drawn `count` times. */
class Copies {
  readonly meshes: THREE.InstancedMesh[] = []
  constructor(name: string, parts: Parts, materials: CaravanMaterials, count: number, group: THREE.Group) {
    for (const id of MAT_IDS) {
      const g = parts[id]
      if (!g) continue
      const m = new THREE.InstancedMesh(g, materials.of[id], count)
      m.name = `caravan-${name}-${id}`
      m.castShadow = id !== 'glow'
      m.receiveShadow = true
      // (they move every frame: the whole caravan is hidden or shown together instead)
      m.frustumCulled = false
      this.meshes.push(m)
      group.add(m)
    }
  }
  put(i: number, m: THREE.Matrix4): void {
    for (const mesh of this.meshes) mesh.setMatrixAt(i, m)
  }
  done(): void {
    for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true
  }
  dispose(): void {
    for (const mesh of this.meshes) {
      mesh.geometry.dispose()
      mesh.dispose()
      mesh.removeFromParent()
    }
  }
}

const UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0), ONE = new THREE.Vector3(1, 1, 1)

export interface TrainOptions {
  readonly visitor: FactionId
  readonly seed: number
  readonly wagons: number
  readonly low: boolean
  readonly materials: CaravanMaterials
  readonly route: Route
  /** The ground's height, in the caravan's own space. */
  readonly ground: (x: number, z: number) => number
}

type Load = { readonly copies: Copies; readonly places: { wagon: number; at: CargoPlace; sample: boolean }[] }
interface Built { beds: Copies; gates: Copies; wheels: Copies; poles: Copies; loads: Load[]; ox: THREE.BufferGeometry }

/** Builds a caravan bit by bit: run it a few milliseconds a frame (or right through). */
export function* buildTrain(o: TrainOptions): Generator<void, CaravanTrain> {
  const { visitor, seed, wagons, materials } = o
  const group = new THREE.Group()
  group.name = `caravan-${visitor}`
  const made: { dispose(): void }[] = []
  const copies = (name: string, parts: Parts, count: number): Copies => {
    const c = new Copies(name, parts, materials, count, group)
    made.push(c)
    return c
  }
  let whole = false
  try {
    const beds = copies('wagon', chassis(visitor, seed), wagons)
    yield
    const gates = copies('tailgate', tailgate(visitor, seed + 1), wagons)
    const wheels = copies('wheel', wheel(visitor, seed + 2), wagons * 4)
    yield
    const poles = copies('pole', pole(visitor, seed + 3), wagons)
    const places = new Map<CargoKind, Load['places']>()
    const add = (wagon: number, at: CargoPlace, sample: boolean): void => {
      places.set(at.kind, [...(places.get(at.kind) ?? []), { wagon, at, sample }])
    }
    for (let i = 0; i < wagons; i++) for (const c of loadOf(visitor, seed, i)) add(i, c, false)
    for (const c of samplesOf(visitor)) add(0, c, true)
    const loads: Load[] = []
    for (const [kind, list] of places) {
      yield
      loads.push({ places: list, copies: copies(kind, cargo(kind, visitor, seed + 11), list.length) })
    }
    const ox = yield* oxGeometry(visitor, o.low ? 0.046 : 0.032)
    whole = true
    return new CaravanTrain(o, group, { beds, gates, wheels, poles, loads, ox })
  } finally {
    // (given up half way)
    if (!whole) for (const m of made) m.dispose()
  }
}

export class CaravanTrain {
  readonly group: THREE.Group
  readonly oxen: Ox[] = []
  /** Where each wagon and its team are now. */
  readonly teams: TeamPose[] = []
  private readonly o: TrainOptions
  private readonly b: Built
  private readonly all: Copies[]
  /** How far down the tailgates are, 0-1. */
  private gate = 0
  private last = Number.NaN
  private readonly m = Array.from({ length: 4 }, () => new THREE.Matrix4())
  private readonly v = new THREE.Vector3()
  private readonly q = [new THREE.Quaternion(), new THREE.Quaternion()]

  constructor(o: TrainOptions, group: THREE.Group, built: Built) {
    this.o = o
    this.group = group
    this.b = built
    this.all = [built.beds, built.gates, built.wheels, built.poles, ...built.loads.map((l) => l.copies)]
    for (let i = 0; i < o.wagons * 2; i++) {
      const ox = new Ox(built.ox, o.materials.ox, (o.seed + i * 7919) >>> 0)
      this.oxen.push(ox)
      group.add(ox.mesh)
    }
  }

  private stand(m: THREE.Matrix4, p: Pose, y: number, pitch = 0): THREE.Matrix4 {
    this.q[0].setFromAxisAngle(UP, p.yaw).multiply(this.q[1].setFromAxisAngle(RIGHT, pitch))
    return m.compose(this.v.set(p.x, y, p.z), this.q[0], ONE)
  }

  /** The first wagon's rear axle is `s` metres along the route; `open`: the tailgates are to be let down. */
  update(dt: number, s: number, speed: number, open: boolean): void {
    const { route, ground, wagons } = this.o
    const gate = this.gate + Math.sign((open ? 1 : 0) - this.gate) * Math.min(Math.abs((open ? 1 : 0) - this.gate), dt / 1.4)
    if (s !== this.last || gate !== this.gate) {
      this.last = s
      this.gate = gate
      this.lay(s, route, ground, wagons)
    }
    for (const ox of this.oxen) ox.update(dt, speed)
  }

  private lay(s: number, route: Route, ground: (x: number, z: number) => number, wagons: number): void {
    const [bed, front, local, out] = this.m
    const swing = this.gate * this.gate * (3 - 2 * this.gate)
    const beds: THREE.Matrix4[] = []
    this.teams.length = 0
    for (let i = 0; i < wagons; i++) {
      const t = teamAt(route, s, i)
      this.teams.push(t)
      const ry = ground(t.wagon.x, t.wagon.z), fy = ground(t.pole.x, t.pole.z)
      this.stand(bed, t.wagon, ry, Math.atan2(ry - fy, WAGON.base))
      beds.push(bed.clone())
      this.b.beds.put(i, bed)
      // (a touch past level, held by its irons)
      local.makeRotationX(-swing * (Math.PI / 2)).setPosition(0, HINGE.y, HINGE.z)
      this.b.gates.put(i, out.multiplyMatrices(bed, local))
      const yoke = placed(t.pole, 0, WAGON.yoke)
      const oy = ground(yoke.x, yoke.z)
      this.stand(front, t.pole, fy, Math.atan2(fy - oy, WAGON.yoke))
      this.b.poles.put(i, front)
      const rear = s - i * WAGON.spacing
      let n = i * 4
      for (const [frame, w, z] of [[bed, WAGON.rear, 0], [front, WAGON.fore, 0]] as const) for (const side of [1, -1]) {
        const roll = (rear / w.r) * side + side * 0.4
        local.makeRotationY(side > 0 ? 0 : Math.PI)
        out.makeRotationX(roll)
        local.multiply(out).scale(this.v.setScalar(w.r)).setPosition(side * w.x, w.r, z)
        this.b.wheels.put(n++, out.multiplyMatrices(frame, local))
      }
      for (const k of [0, 1]) {
        const p = placed(t.pole, k ? -WAGON.apart : WAGON.apart, WAGON.ox)
        const { mesh } = this.oxen[i * 2 + k]
        mesh.position.set(p.x, ground(p.x, p.z), p.z)
        mesh.rotation.set(Math.atan2(fy - oy, WAGON.yoke), t.pole.yaw, 0, 'YXZ')
      }
    }
    for (const l of this.b.loads) {
      l.places.forEach((p, i) => {
        local.makeRotationY(p.at.yaw)
        if (p.sample) {
          // they stand on the gate's inner face, and are only set out once it is nearly down
          const up = Math.min(1, Math.max(0, (this.gate - 0.85) / 0.15))
          local.scale(this.v.setScalar(Math.max(0.0001, up))).setPosition(p.at.x, HINGE.y, HINGE.z + p.at.z)
        } else local.setPosition(p.at.x, p.at.y, p.at.z)
        l.copies.put(i, out.multiplyMatrices(beds[p.wagon], local))
      })
    }
    for (const c of this.all) c.done()
  }

  dispose(): void {
    for (const c of this.all) c.dispose()
    for (const ox of this.oxen) ox.dispose()
    this.b.ox.dispose()
    this.group.removeFromParent()
  }
}
