import * as THREE from 'three'
import type { BaseHero } from '../../bases/hero/index.ts'
import type { WallDefense } from '../../bases/city-expansion/wall-defense/index.ts'
import { LOAD_SHED, type BudgetTier } from '../../game/frame-budget.ts'
import { chargeElement, chargeNow, type ChargeElement } from '../../game/hold-charge.ts'
import type { SeismicSlamVisuals } from '../../game/seismic-slam-visuals.ts'
import { Ground } from '../combat-trails-sparks/ground.ts'
import { Batch, CASTERS, SHOTS, WAVES } from './batch.ts'

type Frame = Parameters<SeismicSlamVisuals['sync']>
type Event = Parameters<SeismicSlamVisuals['event']>[0]
const life = .29

class Wave {
  age = life
  el: ChargeElement = 'stone'
  x = 0
  y = 0
  z = 0
  floor = 0
  radius = 0
}

class Cast {
  by = -1
  el: ChargeElement = 'stone'
  left = 0
  yaw = 0
}

export class Effects {
  readonly batch = new Batch()
  private readonly ground = new Ground()
  private readonly at = new Float32Array(3)
  private readonly waves = Array.from({ length: WAVES }, () => new Wave())
  private readonly casts = Array.from({ length: CASTERS }, () => new Cast())
  private readonly left = new THREE.Vector3()
  private readonly right = new THREE.Vector3()
  private root: THREE.Object3D | null = null
  private l?: THREE.Object3D
  private r?: THREE.Object3D
  private release = 0
  private blows = chargeNow.wall.blows
  private base = false
  private shots = 0
  tier: BudgetTier = 'medium'
  low = false
  calm = false
  density = 1
  player: THREE.Object3D | null = null

  private get limit(): number {
    return this.low || this.calm || this.tier === 'low' || LOAD_SHED.share < .65 || this.density < .5
      ? 2 : this.tier === 'high' && this.density === 1 ? SHOTS : 3
  }

  private height(x: number, z: number): number {
    const at = this.at
    at[0] = x
    at[1] = 0
    at[2] = z
    this.ground.lift(at)
    return at[1]
  }

  private pool(el: ChargeElement, x: number, y: number, z: number, radius: number, power: number, front = 0): void {
    // The walkable yard and wall decks are level. In a match follow the local tangent.
    const a = this.at
    let dx = 0, dz = 0
    if (!this.base) {
      a[0] = x+1
      a[1] = 0
      a[2] = z
      this.ground.lift(a)
      dx = a[1]
      a[0] = x-1
      a[1] = 0
      this.ground.lift(a)
      dx = (dx-a[1])*.5
      a[0] = x
      a[1] = 0
      a[2] = z+1
      this.ground.lift(a)
      dz = a[1]
      a[1] = 0
      a[2] = z-1
      this.ground.lift(a)
      dz = (dz-a[1])*.5
    }
    this.batch.put(2, el, power, x, y+.068, z, radius, dx, dz, front)
  }

  private hit(el: ChargeElement, x: number, y: number, z: number, floor: number, size: number): void {
    // Contact and breakup can arrive together. A stream can also hit on successive ticks.
    let slot = this.waves[0]
    for (let i = 0; i < WAVES; i++) {
      const w = this.waves[i], dx = w.x-x, dz = w.z-z
      if (w.age < .2 && w.el === el && dx*dx+dz*dz < 1.44) return
      if (w.age > slot.age) slot = w
    }
    if (slot.age < .1) return
    slot.el = el
    slot.x = x
    slot.y = Math.max(y,floor+.3)
    slot.z = z
    slot.floor = floor
    slot.radius = Math.min(3.9, 1.2+size*1.15)
    slot.age = 0
  }

  event(e: Event): void {
    const t = e.type, el = chargeElement(e.el)
    if (t === 'launch' || t === 'swing' || t === 'gather' || t === 'rise') {
      let c = this.casts[0]
      for (let i = 0; i < CASTERS; i++) {
        const other = this.casts[i]
        if (other.by === e.by) { c = other; break }
        if (other.left < c.left) c = other
      }
      c.by = e.by
      c.el = el
      c.left = t === 'gather' ? .34 : .21
      c.yaw = e.yaw
    } else if (t === 'hit' || t === 'slam' || t === 'block' || t === 'splash' || (t === 'break' && e.size > .4)) {
      const floor = this.height(e.x,e.z)
      this.hit(el,e.x,floor+e.y,e.z,floor,e.size)
    }
  }

  private hands(el: ChargeElement, yaw: number, power: number, l: boolean, r: boolean, feet: number): void {
    if (!l && !r) return
    const a = this.left, b = this.right
    const lead = !l || (r && (b.x-a.x)*Math.sin(yaw)+(b.z-a.z)*Math.cos(yaw) >= 0) ? b : a
    const other = lead === a ? b : a
    const k = power*(this.calm ? .36 : 1)
    const radius = .53+.32*power
    this.batch.put(0,el,k,lead.x,lead.y,lead.z,radius,.13)
    if (l && r && this.limit > 2) this.batch.put(0,el,k*.6,other.x,other.y,other.z,radius*.71,.1)
    const floor = this.base ? feet : this.height(lead.x,lead.z)
    this.pool(el,lead.x,floor,lead.z,1.85+power*.59,k*.78/(1+.22*(lead.y-floor)*(lead.y-floor)))
  }

  private held(root: THREE.Object3D, el: ChargeElement, yaw: number, power: number, feet: number): void {
    if (root !== this.root) {
      this.root = root
      this.l = root.getObjectByName('middle_01_l') ?? root.getObjectByName('hand_l')
      this.r = root.getObjectByName('middle_01_r') ?? root.getObjectByName('hand_r')
    }
    this.l?.getWorldPosition(this.left)
    this.r?.getWorldPosition(this.right)
    this.hands(el,yaw,power,!!this.l,!!this.r,feet)
  }

  // The simulation already owns the flight path. Draw only its last short tangent, clipped at birth.
  private fly(el: ChargeElement, x: number, y: number, z: number, floor: number, r: number,
              vx: number, vy: number, vz: number, age: number): void {
    this.shots++
    const w = Math.min(1.35,.56+r)
    const k = this.calm ? .43 : .94
    const dt = Math.min(age,this.calm ? .036 : .13,3.65/Math.sqrt(.01+vx*vx+vy*vy+vz*vz))
    const h = y-floor
    if (h < 7) this.pool(el,x,floor,z,1.65+w,k/(1+.24*h*h))
    if (dt > 0) this.batch.put(1,el,k,x,y,z,.34*w,x-vx*dt,y-vy*dt,z-vz*dt)
    this.batch.put(0,el,k,x,y,z,w,Math.min(.62,r*.85))
  }

  sync(things: Frame[0], bodies: Frame[1], dt: number): void {
    const charge = chargeNow.match
    if (charge.on && this.player) this.held(this.player,charge.el,charge.yaw,.47+.53*charge.level,0)
    for (let i = 0; i < CASTERS; i++) {
      const c = this.casts[i]
      if (c.left <= 0) continue
      this.hands(c.el,c.yaw,Math.min(1,c.left/.15),bodies.part(c.by,'handL',this.left),
        bodies.part(c.by,'handR',this.right),0)
      c.left -= dt
    }
    for (let i = 0; i < things.length && this.shots < this.limit; i++) {
      const t = things[i]
      if (t.phase !== 'live' || t.pt < 0) continue
      const beam = t.kind === 'jet' || t.kind === 'stream'
      if (!beam && t.kind !== 'bolt' && t.kind !== 'slab' && t.kind !== 'shard' && t.kind !== 'tide' &&
          !(t.kind === 'face' && (t.vx || t.vz))) continue
      const dx = beam ? Math.sin(t.yaw)*t.len : 0, dz = beam ? Math.cos(t.yaw)*t.len : 0
      const x = t.x+dx, z = t.z+dz, floor = this.height(x,z)
      this.fly(chargeElement(t.el),x,floor+Math.max(.35,t.y),z,floor,t.r,
        beam ? dx*8 : t.vx,beam ? 0 : t.up ?? 0,beam ? dz*8 : t.vz,beam ? .125 : t.pt)
    }
    this.finish(dt)
  }

  home(hero: BaseHero, walls: WallDefense | null, dt: number): void {
    const scene = hero.root.parent
    if (!scene) return
    if (this.batch.mesh.parent !== scene) scene.add(this.batch.mesh)
    this.base = true
    const charge = chargeNow.wall, p = hero.root.position
    if (hero.state.cast || walls?.caster.casting) this.release = .22
    if (walls) {
      const shots = walls.shots
      for (let i = 0; i < shots.flying.length && this.shots < this.limit; i++) {
        const s = shots.flying[i], a = s.p
        if (s.spec.source !== 'player') continue
        if (s.age <= dt) this.release = .22
        this.fly(s.spec.faction,a.x,a.y,a.z,walls.space.floorAt(a.x,a.z,a.y),s.spec.size,s.v.x,s.v.y,s.v.z,s.age)
      }
      for (let i = 0; i < shots.impacts.length; i++) {
        const h = shots.impacts[i]
        if (h.spec.source === 'player') this.hit(h.spec.faction,h.x,h.y,h.z,walls.space.floorAt(h.x,h.z,h.y),h.spec.radius)
      }
    } else if (this.blows !== charge.blows) {
      // A full training strike lands one arm's reach ahead of the hero.
      const yaw = hero.root.rotation.y
      this.hit(hero.look.faction,p.x+1.4*Math.sin(yaw),p.y+1,p.z+1.4*Math.cos(yaw),p.y,1)
    }
    this.blows = charge.blows
    if (charge.on || this.release > 0) {
      this.held(hero.captain.root,hero.look.faction,charge.on ? charge.yaw : hero.root.rotation.y,
        charge.on ? .47+.53*charge.level : Math.min(1,this.release/.16),p.y)
      this.release = Math.max(0,this.release-dt)
    }
    this.finish(dt)
  }

  private finish(dt: number): void {
    this.shots = 0
    for (let i = 0; i < WAVES; i++) {
      const w = this.waves[i]
      if (w.age >= life) continue
      const fade = 1-w.age/life
      // Match the existing wave's leading edge, with a shorter bright phase.
      const t = 1-w.age/.48
      if (w.y-w.floor < 2.5) this.pool(w.el,w.x,w.floor,w.z,w.radius,fade*(this.calm ? .28 : 1),
        this.calm ? 0 : .86*(1-.86*t*t))
      if (!this.calm && w.age < .13) this.batch.put(0,w.el,1-w.age/.13,w.x,w.y,w.z,w.radius*.66,.28)
      w.age += dt
    }
    this.batch.flush(this.calm ? 0 : dt)
  }

  clear(): void {
    this.batch.clear()
    this.ground.clear()
    this.base = false
    this.player = this.root = null
    this.l = this.r = undefined
    this.release = this.shots = 0
    this.blows = chargeNow.wall.blows
    for (let i = 0; i < CASTERS; i++) this.casts[i].left = 0
    for (let i = 0; i < WAVES; i++) this.waves[i].age = life
  }
}
