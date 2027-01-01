// The supporters' great flags: tall ones along the walkway between the lower rows and the upper tier, out of sight behind
// its parapet until a cheer brings them up. The pennants of `arena-crowd-atmosphere` made large: their cloth, their signs and
// their waving, one instanced draw, and none while nobody cheers.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { BOWL, STEP, type Levels } from '../arena-coliseum-v2/plan.ts'
import { Feeling } from '../arena-crowd-atmosphere/feeling.ts'
import { dyePennants, pennant } from '../arena-crowd-atmosphere/pennants.ts'
import { CLOTH, SIDES, type Tier } from '../arena-crowd-atmosphere/rules.ts'

/** Along each side, in steps of a bay from its middle: any first part of the list is spread over all four sides. */
const PLACES = [0, -2, 2, -3.4, 3.4, -1, 1] as const
export const FLAGS: Readonly<Record<Tier, number>> = { low: 12, medium: 20, high: PLACES.length * 4 }
/** how far one goes down behind the parapet (m): longer than it is */
export const DOWN = 6.4
/** those who back neither fighter wave theirs a little lower; the other side's stay down */
const NEUTRAL = 0.7

export interface Flag { readonly fan: number; readonly a: number; readonly x: number; readonly y: number; readonly z: number }

export function flagPlaces(l: Levels): Flag[] {
  const d = BOWL.wall + BOWL.walk * 0.45
  return PLACES.flatMap((k) => SIDES.map((_, fan) => {
    const a = (Math.PI / 2) * (fan + 0.5) + k * STEP
    return { fan, a, x: Math.sin(a) * d, y: l.walk, z: Math.cos(a) * d }
  }))
}

export function raise(shader: { vertexShader: string; fragmentShader: string }): void {
  dyePennants(shader)
  shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `transformed.y -= ${DOWN.toFixed(1)} * (1.0 - smoothstep(0.03, 0.4, eUp));\n#include <project_vertex>`)
}

export class Flags {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  many: number = FLAGS.medium
  private readonly feeling: Feeling
  private readonly mine: number
  /** the other side's place in `SIDES`, once it is known */
  theirs = -1

  constructor(places: readonly Flag[], mine: FactionId, calm: boolean) {
    this.feeling = new Feeling(calm)
    this.mine = SIDES.indexOf(mine)
    const n = places.length
    const g = pennant()
    const hold = new Float32Array(n * 3)
    const main = new Float32Array(n * 3)
    const trim = new Float32Array(n * 3)
    const material = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, side: THREE.DoubleSide })
    this.feeling.into(material, 'arena-cheers-flags', raise)
    this.mesh = new THREE.InstancedMesh(g, material, n)
    this.mesh.name = 'arena-cheers-flags'
    const rnd = makeRng(3307)
    const m = new THREE.Matrix4()
    const c = new THREE.Color()
    places.forEach((p, i) => {
      this.mesh.setMatrixAt(i, m.makeRotationY(p.a + Math.PI + (rnd() - 0.5) * 0.4).setPosition(p.x, p.y, p.z))
      hold.set([rnd(), p.fan, 1], i * 3)
      const f = SIDES[p.fan]
      const { main: field, dark, accent } = CLOTH[f]
      c.set(field).toArray(main, i * 3)
      // (Gale's own colour is as pale as its trim: its sign is dark on light)
      c.set(f === 'gale' ? dark : accent).multiplyScalar(f === 'gale' ? 0.45 : 0.9).toArray(trim, i * 3)
    })
    g.setAttribute('aHold', new THREE.InstancedBufferAttribute(hold, 3))
    g.setAttribute('aMain', new THREE.InstancedBufferAttribute(main, 3))
    g.setAttribute('aTrim', new THREE.InstancedBufferAttribute(trim, 3))
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.mesh.matrixAutoUpdate = false
  }

  /** `level` 0-1: the cheer. `wave`, `at`: the crowd's own wave after a knockout, how high and where. */
  update(dt: number, level: number, wave: number, at: number, gust: number): void {
    this.mesh.count = level > 0 ? Math.min(this.many, this.mesh.instanceMatrix.count) : 0
    const { uCheer, uWave, uNow } = this.feeling.uniforms
    for (let i = 0; i < 4; i++) uCheer.value.setComponent(i, i === this.mine ? level : i === this.theirs ? 0 : level * NEUTRAL)
    uWave.value.x = at
    uWave.value.y = uWave.value.z < 1 ? 0 : wave
    uWave.value.w = gust
    uNow.value += dt
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}
