// Who and what stands about in the walkable city, for the hero's eyes. The townsfolk and the strollers are instanced: where
// they are is read from what is drawn, so whoever is seen can be looked at, whichever feature put them there.
import * as THREE from 'three'
import type { Spot } from './gaze.ts'

const PEOPLE = /^citizens-(merchant|smith|guard|recruit|villager)$/
/** seconds until people and doors are looked for anew: other quarters are built, buildings go up */
const AGAIN = 2
/** nobody further off than this matters (m), nor on another floor */
const NEAR = 6.5
const FLOOR = 1.6

export class Surroundings {
  /** those near the hero now */
  readonly spots: Spot[] = []
  private readonly pool: Spot[] = []
  private readonly points: () => readonly (readonly [string, number, number])[]
  private crews: THREE.InstancedMesh[] = []
  private doors: readonly (readonly [string, number, number])[] = []
  private top: THREE.Object3D | null = null
  private since = 0

  /** `doors`: the city's own list ([what it says, x, z]). */
  constructor(points: () => readonly (readonly [string, number, number])[]) {
    this.points = points
  }

  update(dt: number, hero: THREE.Object3D, x: number, y: number, z: number): void {
    let top = hero
    while (top.parent) top = top.parent
    this.since -= dt
    if (top !== this.top || this.since <= 0) {
      this.top = top
      this.since = AGAIN
      this.crews = []
      top.traverse((o) => {
        if (PEOPLE.test(o.name) && (o as THREE.InstancedMesh).isInstancedMesh) this.crews.push(o as THREE.InstancedMesh)
      })
      this.doors = this.points()
    }
    let n = 0
    const add = (sx: number, sz: number, kind: Spot['kind']): void => {
      if (Math.abs(sx - x) > NEAR || Math.abs(sz - z) > NEAR) return
      const s = (this.pool[n] ??= { x: 0, z: 0, kind })
      s.x = sx
      s.z = sz
      s.kind = kind
      this.spots[n++] = s
    }
    for (const c of this.crews) {
      if (!c.visible || !c.parent?.visible) continue
      const e = c.instanceMatrix.array
      for (let i = 0; i < c.count; i++) if (Math.abs(e[i * 16 + 13] - y) < FLOOR) add(e[i * 16 + 12], e[i * 16 + 14], 'person')
    }
    for (const [, dx, dz] of this.doors) add(dx, dz, 'thing')
    this.spots.length = n
  }

  clear(): void {
    this.top = null
    this.crews = []
    this.doors = []
    this.spots.length = this.since = 0
  }
}
