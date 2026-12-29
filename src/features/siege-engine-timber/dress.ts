// Puts the engines' oak, iron and cloth in the place of their blocks: the same instanced meshes, so whatever moves, tips or sinks
// them still does. What the blocks had as one piece and is now a part of its own, the wheels and the trunk's ropes, is placed
// here. The surfaces are the building kit's shared ones, which a siege's keep has already loaded; they are never let go of here.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { RAM_SWING, joltAt } from '../../bases/city-expansion/siege-engines-props/rules.ts'
import { surfaceMaterial } from '../../bases/city-details/modular-buildings/surfaces.ts'
import { WRECK, type Engine, type ShotField } from '../siege-ram-catapult/rules.ts'
import { LOST, SLINGS, WHEEL, WHEELS, lostWheel, turned } from './rules.ts'
import { arm, carriage, sling, trestle, trunk, weight, wheel, type Made } from './shapes.ts'

/** What is used of the engines' looks that is private there (the test says so if it goes). */
export interface Looks {
  group: THREE.Group
  faction: FactionId
  rams: readonly THREE.InstancedMesh[]
  trebs: readonly THREE.InstancedMesh[]
  /** where the engine drawn last stands */
  body: THREE.Matrix4
  engine(e: Engine, puffs: number): void
  update(dt: number, engines: readonly Engine[], shots: ShotField): void
  dispose(): void
}

const SURFACE = ['wood', 'metal', 'cloth'] as const

/** The wheels or ropes of one kind of engine: an instance each, counted anew every frame. */
class Loose {
  readonly meshes: THREE.InstancedMesh[]
  constructor(name: string, made: Made, most: number, group: THREE.Group) {
    this.meshes = SURFACE.flatMap((s) => {
      const g = made[s]
      return g ? [new THREE.InstancedMesh(g, surfaceMaterial(s), most)] : []
    })
    const [first] = this.meshes
    this.meshes.forEach((m, i) => {
      m.name = `${name}-${m.material === surfaceMaterial('wood') ? 'wood' : 'metal'}`
      // (one list of places for all of its surfaces)
      if (i) m.instanceMatrix = first.instanceMatrix
      ready(m, !i)
      m.count = 0
    })
    first.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    group.add(...this.meshes)
  }
  begin(): void {
    for (const m of this.meshes) m.count = 0
  }
  put(at: THREE.Matrix4): void {
    const [first] = this.meshes
    if (first.count >= first.instanceMatrix.count) return
    first.setMatrixAt(first.count, at)
    for (const m of this.meshes) m.count++
  }
  end(): void {
    if (this.meshes[0].count) this.meshes[0].instanceMatrix.needsUpdate = true
  }
  dispose(): void {
    for (const m of this.meshes) {
      m.removeFromParent()
      m.geometry.dispose()
      m.dispose()
    }
  }
}

function ready(m: THREE.InstancedMesh, casts: boolean): void {
  // (iron and cloth lie on the wood, whose shadow does for them)
  // (never left out, as the engines' own: its shader is ready before the first of them comes)
  m.frustumCulled = false
  m.castShadow = casts
  m.receiveShadow = true
}

export class Timberwork {
  private readonly clad: THREE.InstancedMesh[] = []
  private readonly wheels: Record<Engine['kind'], Loose>
  private readonly slings: Loose
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler()
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()

  /** `faction`: whose trebuchets; `rams`: whose rams. All shapes are made before the first is put on, so it is all or nothing. */
  constructor(private readonly of: Looks, rams: FactionId, level: number) {
    const { rams: [frame, log], trebs: [stand, mast, box], faction } = of
    const made = [[frame, carriage(rams, level)], [log, trunk(rams, level)], [stand, trestle(faction, level)], [mast, arm(faction, level)], [box, weight(faction, level)]] as const
    const [ramWheel, trebWheel, rope] = [wheel(rams, level), wheel(faction, level), sling(rams, level)]
    for (const [mesh, m] of made) this.put(mesh, m)
    this.wheels = {
      ram: new Loose('ram-wheels', ramWheel, frame.instanceMatrix.count * WHEELS.ram.at.length, of.group),
      trebuchet: new Loose('trebuchet-wheels', trebWheel, stand.instanceMatrix.count * WHEELS.trebuchet.at.length, of.group),
    }
    this.slings = new Loose('ram-slings', { wood: rope }, frame.instanceMatrix.count * SLINGS.at.length, of.group)
  }

  private put(mesh: THREE.InstancedMesh, made: Made): void {
    mesh.geometry.dispose()
    mesh.geometry = made.wood
    // (its own material is still let go of by whoever made it)
    mesh.material = surfaceMaterial('wood')
    for (const s of ['metal', 'cloth'] as const) {
      const g = made[s]
      if (!g) continue
      const m = new THREE.InstancedMesh(g, surfaceMaterial(s), 0)
      m.name = `${mesh.name}-${s}`
      m.instanceMatrix = mesh.instanceMatrix
      // it goes where the wood goes, and there are as many
      Object.defineProperty(m, 'count', { get: () => mesh.count, set: () => {} })
      ready(m, false)
      this.clad.push(m)
      this.of.group.add(m)
    }
  }

  begin(): void {
    this.wheels.ram.begin()
    this.wheels.trebuchet.begin()
    this.slings.begin()
  }

  /** The loose parts of the engine that has just been drawn. Allocates nothing. */
  engine(e: Engine): void {
    const { body } = this.of
    const down = e.state === 'down' ? Math.min(1, e.t / WRECK.fall) : 0
    const { r, at } = WHEELS[e.kind]
    const back = e.kind === 'ram' && e.log.phase === 'rebound' ? joltAt(e.log.t) * RAM_SWING.jolt : 0
    const roll = turned(e, r, back)
    const lost = down ? lostWheel(e) : -1
    for (let i = 0; i < at.length; i++) {
      const { x, y, z } = at[i]
      const side = x < 0 ? -1 : 1
      // one wheel comes off a broken engine and falls flat beside it; the rest lean out
      const off = i === lost ? down : 0
      this.e.set(roll, 0, -side * (off ? off * 1.5 : down * 0.16))
      // (turned about its axle first, then tipped)
      this.q.setFromEuler(this.e.set(this.e.x, 0, this.e.z, 'ZYX'))
      this.p.set(x + side * off * LOST.aside, y - off * (r - 0.42), z)
      this.wheels[e.kind].put(this.m.compose(this.p, this.q, this.s.setScalar(r / WHEEL.r)).premultiply(body))
    }
    if (e.kind !== 'ram') return
    for (let i = 0; i < SLINGS.at.length; i++) {
      this.slings.put(this.m.makeRotationX(-e.log.angle).setPosition(0, SLINGS.y - down * 0.55, SLINGS.at[i]).premultiply(body))
    }
  }

  end(): void {
    this.wheels.ram.end()
    this.wheels.trebuchet.end()
    this.slings.end()
  }

  /** The five meshes of the engines let go of their own shapes themselves. */
  dispose(): void {
    for (const m of this.clad.splice(0)) {
      m.removeFromParent()
      m.geometry.dispose()
      m.dispose()
    }
    this.wheels.ram.dispose()
    this.wheels.trebuchet.dispose()
    this.slings.dispose()
  }
}

/** Dresses every engine from now on, those already on the field with their next frame. `whose`: the rams' side, and how finely all
 *  is drawn. What it returns dresses no more; what is dressed stays so until its fight ends. */
export function over(P: Looks, whose: (l: Looks) => readonly [FactionId, number]): { undo: () => void; of: (l: object) => Timberwork | null | undefined } {
  const { engine, update, dispose } = P
  if ([engine, update, dispose].some((f) => typeof f !== 'function')) throw new Error('siege-engine-timber: the engines are drawn another way')
  const worn = new Map<Looks, Timberwork | null>()
  let on = true
  const mine: Pick<Looks, 'engine' | 'update' | 'dispose'> = {
    update(this: Looks, dt, engines, shots) {
      if (on && !worn.has(this)) {
        worn.set(this, null)
        try {
          worn.set(this, new Timberwork(this, ...whose(this)))
        } catch (e) {
          console.warn('siege-engine-timber: these engines stay as they were.', e)
        }
      }
      const w = worn.get(this)
      w?.begin()
      update.call(this, dt, engines, shots)
      w?.end()
    },
    engine(this: Looks, e, puffs) {
      engine.call(this, e, puffs)
      worn.get(this)?.engine(e)
    },
    dispose(this: Looks) {
      worn.get(this)?.dispose()
      worn.delete(this)
      dispose.call(this)
      if (!on && !worn.size) back()
    },
  }
  const back = (): void => {
    // (only where nobody has laid themselves over it since)
    if (P.engine === mine.engine) P.engine = engine
    if (P.update === mine.update) P.update = update
    if (P.dispose === mine.dispose) P.dispose = dispose
  }
  Object.assign(P, mine)
  return {
    of: (l) => worn.get(l as Looks),
    undo: () => {
      on = false
      if (!worn.size) back()
    },
  }
}
