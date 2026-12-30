// Stone's guard stands in the ground. Its slabs were boulders that came to a point just above the paving, so the wall seemed to
// hover on its tips. Now each goes straight on down, and the ground is broken open where it came through. Looks only: what a guard
// stops is guard.ts's. No buttons, nothing on the page. README.md.
import * as THREE from 'three'
import { wide } from '../../game/construct-look.ts'
import { GUARD_LOOK } from '../../game/guard-look.ts'
import { GuardWalls, type GuardView } from '../../game/guard-wall.ts'
import { heightAt } from '../../game/terrain.ts'
import type { FeaturePlugin } from '../types.ts'
import { footedSlab, heavedGround } from './shape.ts'

/** What is read of the guard walls (private there). */
interface Walls {
  rocks: THREE.InstancedMesh
}
interface Fitted {
  rocks: THREE.InstancedMesh
  was: THREE.BufferGeometry
  foot: THREE.BufferGeometry
  ground: THREE.InstancedMesh
  /** where each piece lay last (x, z) and the height of the ground there: a guard mostly stands still */
  spots: Float64Array
}

/** Feet higher than this over the ground (m): a guard in the air breaks nothing open. */
const OFF = 0.12
/** The ground opens while a slab comes out from the first to the second share of its height. */
const OPENS = [0.12, 0.5] as const

export function createGuardSlabFooting(): FeaturePlugin {
  const fitted: Fitted[] = []
  let broken = false

  const fit = (rocks: THREE.InstancedMesh): Fitted => {
    for (const f of fitted) if (f.rocks === rocks) return f
    const was = rocks.geometry
    const foot = footedSlab(was)
    const most = GUARD_LOOK.most * GUARD_LOOK.slabs
    // (the slabs' own material: one shader for both, made with theirs)
    const ground = new THREE.InstancedMesh(heavedGround(), rocks.material, most)
    ground.count = 0
    ground.name = 'guard-slab-footing'
    ground.frustumCulled = false
    ground.receiveShadow = rocks.receiveShadow
    rocks.geometry = foot
    rocks.parent?.add(ground)
    const f = { rocks, was, foot, ground, spots: new Float64Array(most * 3).fill(NaN) }
    fitted.push(f)
    return f
  }

  /** The broken ground goes under every slab that is out, wherever others have moved the slab since. */
  const lay = (f: Fitted, list: readonly GuardView[]): void => {
    const from = f.rocks.instanceMatrix.array
    const to = f.ground.instanceMatrix.array
    const { spots } = f
    const k = wide('guard')
    const reach = GUARD_LOOK.reach * k
    let n = 0
    for (let i = 0; i < f.rocks.count; i++) {
      const o = i * 16
      const x = from[o + 12]
      const z = from[o + 14]
      // whose it is: the one it stands an arm's length from
      let v: GuardView | null = null
      let best = 0.05
      for (let j = 0; j < list.length; j++) {
        const w = list[j]
        if (w.el !== 'earth') continue
        const dx = x - w.x
        const dz = z - w.z
        const miss = Math.abs(Math.sqrt(dx * dx + dz * dz) - reach)
        if (miss < best) {
          best = miss
          v = w
        }
      }
      if (!v || v.y > OFF) continue
      // how far the slab is out (guard-wall.ts lays its middle; its half-height is the length of its upright)
      const half = Math.sqrt(from[o + 4] * from[o + 4] + from[o + 5] * from[o + 5] + from[o + 6] * from[o + 6])
      const out = (from[o + 13] - v.g - v.y + 0.15 + half) / (1.96 * half)
      let open = (out - OPENS[0]) / (OPENS[1] - OPENS[0])
      if (open <= 0) continue
      open = open < 1 ? open * (2 - open) : 1
      const flat = Math.sqrt(from[o] * from[o] + from[o + 2] * from[o + 2]) || 1
      const c = (from[o] / flat) * k
      const s = (from[o + 2] / flat) * k
      const q = n * 3
      if (spots[q] !== x || spots[q + 1] !== z) {
        spots[q] = x
        spots[q + 1] = z
        spots[q + 2] = heightAt(x, z)
      }
      const p = n++ * 16
      to[p] = c
      to[p + 1] = 0
      to[p + 2] = s
      to[p + 3] = 0
      to[p + 4] = 0
      to[p + 5] = k * open
      to[p + 6] = 0
      to[p + 7] = 0
      to[p + 8] = -s
      to[p + 9] = 0
      to[p + 10] = c
      to[p + 11] = 0
      to[p + 12] = x
      to[p + 13] = spots[q + 2] - 0.12 * (1 - open)
      to[p + 14] = z
      to[p + 15] = 1
    }
    f.ground.count = n
    if (n) f.ground.instanceMatrix.needsUpdate = true
  }

  const undo = (): void => {
    for (const f of fitted) {
      if (f.rocks.geometry === f.foot) f.rocks.geometry = f.was
      f.ground.removeFromParent()
      f.ground.geometry.dispose()
      f.ground.dispose()
      f.foot.dispose()
    }
    fitted.length = 0
  }

  return {
    id: 'guard-slab-footing',
    label: 'Stone’s guard stands in the ground',

    mount(ctx) {
      let on = true
      // (now, behind the loading screen, and not at the first guard of a fight)
      ctx.scene.traverse((o) => {
        if (o.userData.construct === 'guard-slabs') fit(o as THREE.InstancedMesh)
      })
      const proto = GuardWalls.prototype
      const { update, clear } = proto
      const updated = (proto.update = function (this: GuardWalls, dt: number, list: readonly GuardView[]): void {
        update.call(this, dt, list)
        if (!on || broken) return
        try {
          lay(fit((this as unknown as Walls).rocks), list)
        } catch (e) {
          broken = true
          undo()
          console.error('guard-slab-footing is switched off', e)
        }
      })
      const cleared = (proto.clear = function (this: GuardWalls): void {
        clear.call(this)
        for (const f of fitted) {
          f.ground.count = 0
          f.spots.fill(NaN) // (the next match may be on other ground)
        }
      })
      return () => {
        on = false
        undo()
        // (somebody may have wrapped them again after us: theirs stays, and ours only passes on)
        if (proto.update === updated) proto.update = update
        if (proto.clear === cleared) proto.clear = clear
      }
    },
  }
}

export default createGuardSlabFooting()
