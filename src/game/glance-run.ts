// Deflected shots in flight (deflect.ts has the rules). Any element shot that a guard blocks or parries is handed
// here with its own look: it slides off the guard, slows, sinks, tumbles and shrinks away while trailing its
// element, then its owner gets the look back (`done`) to free or pool it. A shot with no look of its own (the
// instanced ice daggers) glances as its trail alone.

import * as THREE from 'three'
import type { ElementId } from './elements.ts'
import type { FxBus } from './fx.ts'
import type { FireVisuals } from './fire-visuals.ts'
import { DEFLECT, glanceDir, glanceLife, glanceScale, glanceSpeed } from './deflect.ts'

export interface GlanceIn {
  obj: THREE.Object3D | null
  el: ElementId
  x: number
  y: number
  z: number
  /** its velocity coming in (m/s) */
  vx: number
  vz: number
  /** the blocker's middle: the guard's normal is from here to where the shot struck */
  bx: number
  bz: number
  parried: boolean
  /** hands the look back when the glance is over */
  done?: (obj: THREE.Object3D) => void
}

interface Glance {
  obj: THREE.Object3D | null
  el: ElementId
  x: number
  y: number
  z: number
  dx: number
  dz: number
  vy: number
  v: number
  t: number
  life: number
  parried: boolean
  scale: THREE.Vector3
  quat: THREE.Quaternion
  spinAxis: THREE.Vector3
  carry: { light?: number }
  done?: (obj: THREE.Object3D) => void
  trail: number
}

const ELEMENT_HEX: Record<ElementId, number> = { fire: 0xff8a3a, water: 0x8fd4ff, earth: 0xc9a06a, air: 0xe6f2ff }
const _q = new THREE.Quaternion()

export class Glances {
  private list: Glance[] = []
  made = 0

  constructor(
    private readonly fx: FxBus,
    private readonly fire: FireVisuals,
    private readonly groundAt: (x: number, z: number) => number,
    private readonly far: (x: number, z: number) => boolean,
  ) {}

  add(g: GlanceIn): void {
    const dir = glanceDir(g.vx, g.vz, g.x - g.bx, g.z - g.bz, Math.random() < 0.5 ? 1 : -1)
    const sc = g.obj ? g.obj.scale.clone() : new THREE.Vector3(1, 1, 1)
    this.list.push({
      obj: g.obj, el: g.el, x: g.x, y: g.y, z: g.z, dx: dir.dx, dz: dir.dz,
      vy: DEFLECT.lift * (0.6 + Math.random() * 0.8), v: Math.hypot(g.vx, g.vz), t: 0, life: glanceLife(g.parried), parried: g.parried,
      scale: sc, quat: g.obj ? g.obj.quaternion.clone() : new THREE.Quaternion(), spinAxis: new THREE.Vector3(-dir.dz, 0.3, dir.dx).normalize(), carry: {}, done: g.done, trail: 0,
    })
    this.made++
    if (this.far(g.x, g.z)) return
    // sparks of its element skitter off the guard the way it glances
    this.fx.parry(g.x, g.y, g.z, ELEMENT_HEX[g.el])
    const floor = this.groundAt(g.x, g.z)
    for (let i = 0; i < DEFLECT.sparks; i++) {
      const sp = 3 + Math.random() * 5
      const sx = dir.dx * sp + (Math.random() - 0.5) * 2.5
      const sz = dir.dz * sp + (Math.random() - 0.5) * 2.5
      const sy = 0.5 + Math.random() * 2.5
      if (g.el === 'fire') this.fx.spark(g.x, g.y, g.z, sx, sy, sz, floor)
      else if (g.el === 'water') this.fx.droplet(g.x, g.y, g.z, sx, sy, sz, floor)
      else if (g.el === 'earth') this.fx.grit(g.x, g.y, g.z, sx, sy, sz, floor)
      else this.fx.trail('air', g.x, g.y, g.z, sx, sy * 0.3, sz)
    }
  }

  update(dt: number): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const g = this.list[i]
      g.t += dt
      const sp = glanceSpeed(g.v, g.t, g.parried)
      g.x += g.dx * sp * dt
      g.z += g.dz * sp * dt
      g.vy -= DEFLECT.sink * dt
      g.y += g.vy * dt
      const floor = this.groundAt(g.x, g.z) + 0.15
      if (g.y < floor) {
        // skids along the ground instead of sinking into it
        g.y = floor
        g.vy = Math.max(0, -g.vy * 0.25)
      }
      const k = glanceScale(g.t, g.life)
      if (g.obj) {
        g.obj.position.set(g.x, g.y, g.z)
        g.obj.scale.copy(g.scale).multiplyScalar(k)
        g.obj.quaternion.premultiply(_q.setFromAxisAngle(g.spinAxis, DEFLECT.spin * Math.PI * 2 * dt))
      }
      const near = !this.far(g.x, g.z)
      if (near) {
        if (g.el === 'fire') this.fire.carry(g.carry, g.x, g.y, g.z)
        // its element streams off behind it, thinning as it shrinks
        g.trail += DEFLECT.trailRate * k * dt
        while (g.trail >= 1) {
          g.trail--
          this.fx.trail(g.el, g.x, g.y, g.z, -g.dx * sp * 0.25, 0.2, -g.dz * sp * 0.25)
        }
      }
      if (g.t >= g.life) {
        if (near) this.fx.trail(g.el, g.x, g.y, g.z, g.dx, 0.6, g.dz)
        if (g.obj) {
          g.obj.scale.copy(g.scale)
          g.obj.quaternion.copy(g.quat)
          if (g.done) g.done(g.obj)
          else g.obj.removeFromParent()
        }
        this.list.splice(i, 1)
      }
    }
  }

  live(): number {
    return this.list.length
  }

  clear(): void {
    for (const g of this.list) {
      if (!g.obj) continue
      g.obj.scale.copy(g.scale)
      g.obj.quaternion.copy(g.quat)
      if (g.done) g.done(g.obj)
      else g.obj.removeFromParent()
    }
    this.list.length = 0
  }
}
