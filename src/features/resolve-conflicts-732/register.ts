// Give Stone's existing wall a buried base. Guard rules, slab placement and the
// timing of the rise and fall all stay with GuardWalls.
import * as THREE from 'three'
import { wide } from '../../game/construct-look.ts'
import { GUARD_LOOK } from '../../game/guard-look.ts'
import { GuardWalls, type GuardView } from '../../game/guard-wall.ts'
import { getSettings, onSettingsChange, type Settings } from '../../game/settings.ts'
import { heightAt } from '../../game/terrain.ts'
import type { FeaturePlugin } from '../types.ts'
import { footedSlab, heavedGround } from './shape.ts'

// Only follow the pool in the mounted scene. Another scene may also own walls.
function poolOf(walls: GuardWalls): THREE.InstancedMesh {
  return (walls as unknown as { rocks: THREE.InstancedMesh }).rocks
}

const AIR_GAP = 0.12
const START = 0.12
const FULL = 0.5

/** GuardWalls writes three consecutive matrices per standing Stone guard in
 * list order. Keep that association even when two fighters overlap or one jumps. */
function layGround(
  walls: GuardWalls, list: readonly GuardView[], rocks: THREE.InstancedMesh,
  ground: THREE.InstancedMesh, spots: Float64Array,
): void {
  const from = rocks.instanceMatrix.array
  const to = ground.instanceMatrix.array
  const count = Math.min(rocks.count, ground.instanceMatrix.count)
  const k = wide('guard')
  let slab = 0
  let n = 0
  for (let j = 0; j < list.length && slab < count; j++) {
    const v = list[j]
    if (v.el !== 'earth' || !walls.standing(v.id)) continue
    const end = Math.min(count, slab + GUARD_LOOK.slabs)
    for (; slab < end; slab++) {
      if (v.y > AIR_GAP) continue
      const o = slab * 16
      // Invert the centre placement in GuardWalls.update. The upright column
      // gives the half-height even when a side slab leans or the duel scales it.
      const half = Math.sqrt(from[o + 4] * from[o + 4] + from[o + 5] * from[o + 5] + from[o + 6] * from[o + 6])
      if (half === 0) continue
      const rise = (from[o + 13] - v.g - v.y + 0.15 + half) / (1.96 * half)
      let open = (rise - START) / (FULL - START)
      if (open <= 0) continue
      open = open < 1 ? open * (2 - open) : 1

      const x = from[o + 12]
      const z = from[o + 14]
      const q = slab * 3
      if (spots[q] !== x || spots[q + 1] !== z) {
        spots[q] = x
        spots[q + 1] = z
        spots[q + 2] = heightAt(x, z)
      }
      // Follow the slab's turn, keeping the broken paving level. Untouched
      // entries keep their initial identity-matrix values in the pool.
      const flat = Math.sqrt(from[o] * from[o] + from[o + 2] * from[o + 2]) || 1
      const c = (from[o] / flat) * k
      const s = (from[o + 2] / flat) * k
      const p = n++ * 16
      to[p] = c
      to[p + 2] = s
      to[p + 5] = k * open
      to[p + 8] = -s
      to[p + 10] = c
      to[p + 12] = x
      to[p + 13] = spots[q + 2] - 0.12 * (1 - open)
      to[p + 14] = z
    }
  }
  ground.count = n
  if (n) ground.instanceMatrix.needsUpdate = true
}

export function createGuardSlabFooting(): FeaturePlugin {
  return {
    id: 'resolve-conflicts-732',
    label: 'Stone guard footing',
    mount(ctx) {
      // The game builds this pool before mounting features. Finish both shapes
      // before warm-up and share the existing rock shader and depth settings.
      const rocks = ctx.scene.children.find(o => o.userData.construct === 'guard-slabs')
      if (!(rocks instanceof THREE.InstancedMesh)) return
      const original = rocks.geometry
      const foot = footedSlab(original)
      const capacity = rocks.instanceMatrix.count
      const spots = new Float64Array(capacity * 3).fill(NaN)
      const ground = new THREE.InstancedMesh(heavedGround(), rocks.material, capacity)
      ground.name = 'guard-slab-footing'
      ground.count = 0
      ground.frustumCulled = false
      ground.renderOrder = rocks.renderOrder
      ground.receiveShadow = rocks.receiveShadow
      rocks.geometry = foot
      ctx.scene.add(ground)

      // The solid base stays at every setting. Only the extra moving stones
      // are optional, with no new materials when settings change mid-fight.
      const configure = (s: Settings): void => {
        ground.visible = s.quality !== 'low' && !s.reduceMotion
        if (!ground.visible) ground.count = 0
      }
      configure(getSettings())
      const unsubscribe = onSettingsChange(configure)

      // Feature updates run before simulation. Read the final matrices on the
      // same simulation step, including the first and last frames of a guard.
      let live = true
      const proto = GuardWalls.prototype
      const { update, clear } = proto
      const updated = proto.update = function (dt, list) {
        update.call(this, dt, list)
        if (!live || poolOf(this) !== rocks) return
        if (rocks.count && ground.visible) layGround(this, list, rocks, ground, spots)
        else ground.count = 0
      }
      const cleared = proto.clear = function () {
        clear.call(this)
        if (!live || poolOf(this) !== rocks) return
        ground.count = 0
        spots.fill(NaN) // The next match may use a different map.
      }
      return () => {
        live = false
        unsubscribe()
        if (proto.update === updated) proto.update = update
        if (proto.clear === cleared) proto.clear = clear
        if (rocks.geometry === foot) rocks.geometry = original
        ground.removeFromParent()
        ground.geometry.dispose()
        ground.dispose()
        foot.dispose()
      }
    },
  }
}

export default createGuardSlabFooting()
