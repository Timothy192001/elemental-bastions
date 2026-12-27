import * as THREE from 'three'
import { LOAD_SHED, type BudgetTier } from '../../game/frame-budget.ts'
import { chargeElement, chargeNow, type ChargeElement } from '../../game/hold-charge.ts'
import type { SeismicSlamVisuals } from '../../game/seismic-slam-visuals.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { Batch, tint } from './batch.ts'

type Frame = Parameters<SeismicSlamVisuals['sync']>
type Bodies = Frame[1]
type Shot = Frame[0][number]
type Event = Parameters<SeismicSlamVisuals['event']>[0]

class Spill {
  readonly light = new THREE.PointLight(0xffffff, 0, 5, 2)
  target = 0

  offer(el: ChargeElement, x: number, y: number, z: number, power: number): void {
    if (power <= this.target) return
    this.target = power
    this.light.color.copy(tint[el])
    this.light.position.set(x, y, z)
  }

  step(dt: number, scale: number): void {
    const l = this.light, goal = this.target * scale
    l.intensity += (goal - l.intensity) * (1 - Math.exp(-dt * (goal > l.intensity ? 30 : 14)))
    if (l.intensity < .004) l.intensity = 0
    this.target = 0
  }
}

const samples = 10
class Trail {
  id = -1
  el: ChargeElement = 'stone'
  size = 0
  count = 0
  // Newest sample first. Store ages in seconds so the wake lasts as long at 30 Hz as at 60.
  readonly path = new Float32Array(samples * 4)

  follow(t: Shot, x: number, y: number, z: number, size: number): void {
    const p = this.path
    if (t.id !== this.id) {
      this.id = t.id
      this.el = chargeElement(t.el)
      this.count = 1
    } else if (this.count === 1 || p[7] >= .034) {
      this.count = Math.min(samples, this.count + 1)
      p.copyWithin(4, 0, this.count * 4 - 4)
    }
    this.size = size
    p[0] = x
    p[1] = y
    p[2] = z
    p[3] = 0
  }

  draw(batch: Batch, life: number): void {
    const p = this.path
    if (p[3] >= life) {
      this.id = -1
      return
    }
    for (let i = 4; i < this.count * 4; i += 4) {
      batch.trail(this.el, this.size * .49, p, i, this.count, life)
      if (p[i+3] >= life) break
    }
    if (!p[3]) batch.core(this.el, 1, p[0], p[1], p[2], this.size, this.size * .41)
  }
}

class Wave {
  age = 1
  el: ChargeElement = 'stone'
  x = 0
  y = 0
  z = 0
  height = 0
  dx = 0
  dz = 0
  size = 0
}

class Hands {
  id = -1
  el: ChargeElement = 'stone'
  yaw = 0
  power = 0
  left = 0
}

export class CastEffects {
  readonly batch = new Batch()
  readonly palm = new Spill()
  readonly flight = new Spill()
  private readonly trails = Array.from({ length: 8 }, () => new Trail())
  private readonly waves = Array.from({ length: 6 }, () => new Wave())
  private readonly hands = [new Hands(), new Hands()]
  private readonly left = new THREE.Vector3()
  private readonly right = new THREE.Vector3()
  private readonly elbow = new THREE.Vector3()
  tier: BudgetTier = 'medium'
  calm = false
  player = -1
  private thrown = chargeNow.match.throws

  constructor(scene: THREE.Scene) {
    // Stay in the light list from warm-up through every round and quality change.
    scene.add(this.palm.light, this.flight.light, this.batch.mesh)
  }

  private cast(id: number, el: ChargeElement, yaw: number, power: number, release: boolean): void {
    const h = this.hands[id === this.player ? 0 : 1]
    h.id = id
    h.el = el
    h.yaw = yaw
    h.power = power
    h.left = release ? .21 : .38
  }

  event(e: Event): void {
    const type = e.type, el = chargeElement(e.el)
    if (type === 'launch' || type === 'swing' || type === 'gather' || type === 'rise') {
      const release = type === 'launch' || type === 'swing'
      this.cast(e.by, el, e.yaw, release ? 1 : .58, release)
    }
    if (type !== 'slam' && type !== 'hit' && type !== 'block' && type !== 'splash' &&
        !(type === 'break' && e.size > .4)) return
    // A single contact can be reported as both a hit and a break, or on every beat of a stream.
    let w = this.waves[0]
    for (let i = 0; i < this.waves.length; i++) {
      const other = this.waves[i]
      const dx = e.x - other.x, dz = e.z - other.z
      if (other.age < .24 && other.el === el && dx*dx + dz*dz < 1.44) return
      if (other.age > w.age) w = other
    }
    if (w.age < .1) return
    w.el = el
    w.x = e.x
    w.y = surfaceAt(e.x, e.z) + .085
    w.z = e.z
    w.height = e.y
    w.age = 0
    w.size = Math.min(3.9, 1.2 + e.size * 1.15)
    w.dx = (surfaceAt(e.x+1, e.z) - surfaceAt(e.x-1, e.z)) * .5
    w.dz = (surfaceAt(e.x, e.z+1) - surfaceAt(e.x, e.z-1)) * .5
  }

  private arm(bodies: Bodies, h: Hands, hand: THREE.Vector3, lead: boolean, strength: number): void {
    const end = this.elbow
    if (!bodies.part(h.id, hand === this.right ? 'elbowR' : 'elbowL', end)) return
    // Continue the forearm a little past the knuckles. Keep the sleeve visible through the thin inner streak.
    const x = hand.x + (hand.x-end.x)*.27, y = hand.y + (hand.y-end.y)*.27, z = hand.z + (hand.z-end.z)*.27
    const size = (lead ? .42 : .31) + h.power * .21
    this.batch.strip(h.el, strength*.56, end.x, end.y, end.z, .115, x, y, z)
    this.batch.core(h.el, strength, x, y, z, size, .105)
    if (lead) this.palm.offer(h.el, x, y, z, strength * (2 + h.power*3))
  }

  private drawHands(h: Hands, bodies: Bodies, dt: number): void {
    const l = bodies.part(h.id, 'handL', this.left), r = bodies.part(h.id, 'handR', this.right)
    const right = !l || (r && (this.right.x-this.left.x)*Math.sin(h.yaw) + (this.right.z-this.left.z)*Math.cos(h.yaw) > 0)
    const a = Math.min(1, h.left/.16) * (this.calm ? .56 : .92)
    if (r) this.arm(bodies, h, this.right, right, right ? a : a*.52)
    if (l) this.arm(bodies, h, this.left, !right, right ? a*.52 : a)
    h.left -= dt
  }

  private shot(t: Shot, limit: number): void {
    if (t.phase !== 'live') return
    const beam = t.kind === 'jet' || t.kind === 'stream'
    if (!beam && t.kind !== 'bolt' && t.kind !== 'slab' && t.kind !== 'shard' && t.kind !== 'tide' &&
        !(t.kind === 'face' && (t.vx || t.vz))) return
    const x = beam ? t.x + Math.sin(t.yaw)*t.len : t.x
    const z = beam ? t.z + Math.cos(t.yaw)*t.len : t.z
    const y = surfaceAt(x,z) + Math.max(t.y, .32)
    const el = chargeElement(t.el)
    const size = Math.min(1.65, .64 + t.r) * (t.kind === 'shard' ? .56 : 1)
    if (beam) {
      this.batch.strip(el, .64, t.x, surfaceAt(t.x,t.z)+t.y, t.z, size*.33, x, y, z, .45)
      this.batch.core(el, .88, x, y, z, size, .13)
    } else {
      let slot: Trail | null = null
      for (let i = 0; i < limit; i++) {
        const v = this.trails[i]
        if (v.id === t.id) {
          slot = v
          break
        }
        if (!slot || (slot.id >= 0 && (v.id < 0 || v.path[3] > slot.path[3]))) slot = v
      }
      if (!slot || (slot.id >= 0 && slot.id !== t.id && !slot.path[3])) return
      slot.follow(t, x, y, z, size)
    }
    this.flight.offer(el, x, y, z, size * 7)
  }

  private impact(w: Wave, dt: number): void {
    const u = w.age/.48, fade = 1-u
    const radius = w.size * (this.calm ? .57 + .12*u : 1-.86*fade*fade)
    if (w.height < 2.5) this.batch.ring(w.el, fade * (this.calm ? .5 : 1), w.x, w.y, w.z, radius, w.dx, w.dz)
    const y = w.y + Math.max(w.height,.26)
    if (!this.calm && u < .44) this.batch.core(w.el, 1-u/.44, w.x, y, w.z, w.size*.53, .15)
    this.flight.offer(w.el, w.x, Math.max(y,w.y+.7), w.z, 14*fade*fade)
    w.age += dt
  }

  sync(things: Frame[0], bodies: Bodies, dt: number): void {
    const charge = chargeNow.match
    if (this.player >= 0) {
      if (charge.on) this.cast(this.player, charge.el, charge.yaw, charge.level, false)
      else if (charge.throws !== this.thrown) this.cast(this.player, charge.thrownEl, charge.yaw, 1, true)
      this.thrown = charge.throws
    }
    const low = this.tier === 'low' || LOAD_SHED.share < .65
    const limit = low ? 3 : this.tier === 'high' ? 8 : 5
    for (let i = 0; i < this.hands.length; i++) {
      const h = this.hands[i]
      if (h.left > 0) this.drawHands(h, bodies, dt)
    }
    for (let i = 0; i < this.trails.length; i++) {
      const v = this.trails[i]
      if (i >= limit) v.id = -1
      if (v.id >= 0) for (let k = 3; k < v.count*4; k += 4) v.path[k] += dt
    }
    for (let i = 0; i < things.length; i++) this.shot(things[i], limit)
    for (let i = 0; i < limit; i++) {
      const v = this.trails[i]
      if (v.id >= 0) v.draw(this.batch, this.calm ? .065 : low ? .12 : .18)
    }
    for (let i = 0; i < this.waves.length; i++) {
      const w = this.waves[i]
      if (w.age < .48) this.impact(w, dt)
    }
    const scale = this.calm ? .34 : low ? .66 : 1
    this.palm.step(dt, scale)
    this.flight.step(dt, scale)
    this.batch.flush(this.calm ? 0 : dt)
  }

  clear(): void {
    this.thrown = chargeNow.match.throws
    for (let i = 0; i < this.hands.length; i++) this.hands[i].left = 0
    for (let i = 0; i < this.waves.length; i++) this.waves[i].age = 1
    for (let i = 0; i < this.trails.length; i++) this.trails[i].id = -1
    this.palm.light.intensity = this.flight.light.intensity = this.palm.target = this.flight.target = 0
    this.batch.flush(0)
  }

  dispose(): void {
    this.clear()
    this.batch.dispose()
    this.palm.light.removeFromParent()
    this.flight.light.removeFromParent()
    this.palm.light.dispose()
    this.flight.light.dispose()
  }
}
