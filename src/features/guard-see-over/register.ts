// You see your opponent over your own raised guard. Its wall stood head-high between the camera and whoever you face, so
// they vanished behind it just when their blow has to be read. Yours now rises as high as you can see over. Looks only: what
// a guard stops is guard.ts's. Other fighters' guards are as they were. No buttons, nothing on the page. README.md.
import type { InstancedMesh, Mesh } from 'three'
import { tall, wide } from '../../game/construct-look.ts'
import { EarthDebris } from '../../game/earth-debris.ts'
import { FxBus } from '../../game/fx.ts'
import { GUARD_LOOK, slabSpot } from '../../game/guard-look.ts'
import { GuardWalls, type GuardView } from '../../game/guard-wall.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { SEE, seeOver } from './rules.ts'

/** What is read of a match's guard walls (private there). */
interface Walls {
  slots: { id: number; mesh: Mesh; u: { uLevel: { value: number } } }[]
  state: Map<number, { level: number }>
  rocks: InstancedMesh
}
interface Effects {
  rising(v: GuardView): void
  foot(v: GuardView, feet: number): void
}

/** Where each slab stands on the arc (radians). */
const SLABS = Array.from({ length: GUARD_LOOK.slabs }, (_, i) => slabSpot(i).yaw)

export function createGuardSeeOver(): FeaturePlugin {
  let broken = false
  /** the player's guard this frame, and how fast they carry it over the ground */
  let own: GuardView | null = null
  let id = -1
  let x = 0
  let z = 0
  let vx = 0
  let vz = 0
  /** the camera in their frame */
  let side = 0
  let ahead = 0
  let up = 0
  /** flames are being lit, or dust thrown up, for that guard; and the share of its usual height that it has */
  let lit = false
  let share = 1
  /** the curtain that was shortened (the next guard may be somebody else's) */
  let low: Mesh | null = null

  const find = (ctx: FeatureContext, dt: number, list: readonly GuardView[]): void => {
    own = null
    if (!list.length) return
    const p = ctx.player()
    if (!p) return
    for (const v of list) {
      if (Math.abs(v.x - p.x) > 0.01 || Math.abs(v.z - p.z) > 0.01) continue
      own = v
      break
    }
    if (!own) return
    const dx = own.x - x
    const dz = own.z - z
    // (a fighter who was put elsewhere did not walk there)
    const most = SEE.carry * dt
    const moved = own.id === id && dt > 0 && dx * dx + dz * dz < most * most
    vx = moved ? dx / dt : 0
    vz = moved ? dz / dt : 0
    id = own.id
    x = own.x
    z = own.z
    const at = ctx.camera.position
    const s = Math.sin(own.yaw)
    const c = Math.cos(own.yaw)
    side = (at.x - x) * c - (at.z - z) * s
    ahead = (at.x - x) * s + (at.z - z) * c
    up = at.y - own.g - own.y
    const { height, reach } = GUARD_LOOK
    share = 1 - SEE.trim[own.el] * (1 - seeOver(height, side, ahead, up, reach, 0, SEE.curtain) / height)
  }

  const lower = (walls: Walls, list: readonly GuardView[]): void => {
    if (!own || !walls.state.has(own.id)) return
    if (own.el !== 'earth') {
      for (const s of walls.slots) {
        if (s.id !== own.id) continue
        if (own.el !== 'fire') s.u.uLevel.value *= share
        else {
          // (a lower level alone leaves the tongues as long: the curtain itself is shortened)
          s.u.uLevel.value *= 1 - SEE.calm * (1 - share)
          s.mesh.scale.y = share
          low = s.mesh
        }
      }
      return
    }
    // the slabs are laid in the order of the list
    let first = 0
    let curtains = 0
    for (const v of list) {
      if (v === own) break
      if (!walls.state.has(v.id)) continue
      if (v.el !== 'earth') curtains++
      else if (curtains < walls.slots.length) first += GUARD_LOOK.slabs
    }
    const { rocks } = walls
    if (curtains >= walls.slots.length || first + SLABS.length > rocks.count) return
    const geo = rocks.geometry
    if (!geo.boundingBox) geo.computeBoundingBox()
    const peak = geo.boundingBox!.max.y
    const at = rocks.instanceMatrix.array
    const feet = own.g + own.y
    const reach = GUARD_LOOK.reach * wide('guard')
    for (let i = 0; i < SLABS.length; i++) {
      const h = GUARD_LOOK.height * tall('guard') * (i === 1 ? 1 : 0.85)
      const o = (first + i) * 16
      const top = at[o + 13] + h * 0.5 * peak - feet
      const may = seeOver(h * (0.48 + 0.5 * peak), side, ahead, up, reach, SLABS[i], SEE.slab)
      // (it stands deeper in the ground: the same rock, not a flatter one)
      if (top > may) at[o + 13] -= top - may
    }
  }

  const full = (): void => {
    if (low) low.scale.y = 1
    low = null
  }

  return {
    id: 'guard-see-over',
    label: 'See over your own guard',

    mount(ctx) {
      let on = true
      const proto = GuardWalls.prototype
      const fx = proto as unknown as Effects
      const { update } = proto
      const { rising, foot } = fx
      const { flame } = FxBus.prototype
      const { dust } = EarthDebris.prototype
      const stop = (e: unknown): void => {
        broken = true
        own = null
        lit = false
        full()
        console.error('guard-see-over is switched off', e)
      }
      const updated = (proto.update = function (this: GuardWalls, dt: number, list: readonly GuardView[]): void {
        if (!on || broken) return update.call(this, dt, list)
        full()
        try {
          find(ctx, dt, list)
        } catch (e) {
          stop(e)
        }
        update.call(this, dt, list)
        if (!own) return
        try {
          lower(this as unknown as Walls, list)
        } catch (e) {
          stop(e)
        }
      })
      const rose = (fx.rising = function (this: Effects, v: GuardView): void {
        lit = on && v === own && share < 1
        rising.call(this, v)
        lit = false
      })
      const footed = (fx.foot = function (this: Effects, v: GuardView, feet: number): void {
        lit = on && v === own && share < 1
        foot.call(this, v, feet)
        lit = false
      })
      // the flames at the foot of the wall: no higher than it, and carried along with it (they stayed where they were lit,
      // so whoever walked forward behind their guard walked into them)
      const burnt = (FxBus.prototype.flame = function (this: FxBus, x, y, z, fx, fy, fz, life, size, start = 0): void {
        if (lit) flame.call(this, x, y, z, fx + vx, fy * share * share, fz + vz, life * share, size * share, start)
        else flame.call(this, x, y, z, fx, fy, fz, life, size, start)
      })
      // the dust of the slabs hung for three seconds in front of everything: it stays low and settles
      const settled = (EarthDebris.prototype.dust = function (this: EarthDebris, x, y, z, dx, dy, dz, life, size, hex, floor): void {
        if (lit) dust.call(this, x, y, z, dx + vx, dy * SEE.dust, dz + vz, life * SEE.dust, size * share, hex, floor)
        else dust.call(this, x, y, z, dx, dy, dz, life, size, hex, floor)
      })
      return () => {
        on = false
        own = null
        full()
        // (somebody may have wrapped them again after us: theirs stays, and ours only passes on)
        if (proto.update === updated) proto.update = update
        if (fx.rising === rose) fx.rising = rising
        if (fx.foot === footed) fx.foot = foot
        if (FxBus.prototype.flame === burnt) FxBus.prototype.flame = flame
        if (EarthDebris.prototype.dust === settled) EarthDebris.prototype.dust = dust
      }
    },
  }
}

export default createGuardSeeOver()
