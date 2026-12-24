// The cannons as they are seen: draws a `CannonBattery` and decides nothing. Call `update` straight after its `step`.
import * as THREE from 'three'
import { BATTERY, type Cannon, type CannonBattery, type Recoil, muzzleOf, recoilOf } from './cannonBattery.ts'
import { cannonMaterial, cannonShapes } from './cannonGeometry.ts'
import { CannonImpactVfx, type VfxTier } from './cannonImpactVfx.ts'
import type { CannonTier } from './cannonTiers.ts'
import { FACTION_AMMO } from './elementalAmmoTypes.ts'
import { Copies, ShellVisuals } from './shellVisuals.ts'

interface Parts {
  slide: Copies
  carriage: Copies
  barrel: Copies
}

const DOTS = 22

export class CannonVisuals {
  readonly root = new THREE.Group()
  readonly vfx: CannonImpactVfx
  private readonly battery: CannonBattery
  private readonly ground: (x: number, z: number) => number
  private readonly solid = cannonMaterial()
  private readonly parts: Partial<Record<CannonTier, Parts>> = {}
  private readonly shells: ShellVisuals
  /** By cannon: smoke due at its mouth. By shell, pool and wave: metres or cards due. */
  private readonly due = new Map<string, number>()
  private readonly preview = new THREE.Group()
  private readonly dots: THREE.InstancedMesh
  private readonly ring: THREE.Mesh
  private time = 0
  private readonly kick: Recoil = { slide: 0, jump: 0, squat: 0 }
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly q2 = new THREE.Quaternion()
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ')
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  private readonly d = new THREE.Vector3()
  private readonly Z = new THREE.Vector3(0, 0, 1)

  constructor(scene: THREE.Object3D, battery: CannonBattery, ground: (x: number, z: number) => number) {
    this.root.name = 'wall-cannons'
    this.battery = battery
    this.ground = ground
    this.shells = new ShellVisuals(this.root, this.solid, FACTION_AMMO[battery.faction])
    this.vfx = new CannonImpactVfx(this.root, this.solid, ground)
    for (const c of battery.cannons) this.partsOf(c.tier)

    const line = new THREE.MeshBasicMaterial({ color: 0xfff1c4, transparent: true, opacity: 0.85, depthWrite: false })
    this.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 8, 6), line, DOTS)
    this.dots.frustumCulled = false
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 56).rotateX(-Math.PI / 2), line)
    this.preview.add(this.dots, this.ring)
    this.preview.visible = false
    this.root.add(this.preview)
    scene.add(this.root)
  }

  setTier(t: VfxTier): void {
    this.vfx.setTier(t)
  }

  /** Builds a tier's shapes, if they are not there: call it before an upgrade is shown, so the frame it lands in is free. */
  prepare(tier: CannonTier): void {
    this.partsOf(tier)
  }

  private partsOf(tier: CannonTier): Parts {
    const have = this.parts[tier]
    if (have) return have
    const g = cannonShapes(this.battery.faction, tier)
    const make = (shape: THREE.BufferGeometry): Copies => new Copies(this.root, shape, this.solid, Math.max(1, this.battery.cannons.length), 'aHeat', true)
    return (this.parts[tier] = { slide: make(g.slide), carriage: make(g.carriage), barrel: make(g.barrel) })
  }

  /** The dotted way of the next shell and the ring it would strike; null hides it. */
  aim(c: Cannon | null): void {
    this.preview.visible = !!c
    if (!c) return
    const way = this.battery.arc(c, DOTS)
    way.forEach((p, i) => this.dots.setMatrixAt(i, this.m.makeScale(0.6 + (i / DOTS) * 1.3, 0.6 + (i / DOTS) * 1.3, 0.6 + (i / DOTS) * 1.3).setPosition(p.x, p.y, p.z)))
    this.dots.instanceMatrix.needsUpdate = true
    const end = way[way.length - 1]
    this.ring.position.set(end.x, end.y + 0.12, end.z)
    this.ring.scale.setScalar(c.spec.radius)
  }

  update(dt: number): void {
    this.time += dt
    const { battery, vfx, due } = this
    vfx.update(dt, this.time)
    for (const e of battery.events) {
      if (e.type === 'impact') vfx.impact(e)
      else if (e.type === 'cut') vfx.cut(e)
      else {
        const back = BATTERY.muzzle[e.tier] + 0.36
        vfx.muzzle(e, { x: e.from.x - e.dir.x * back, y: e.from.y - e.dir.y * back + 0.36, z: e.from.z - e.dir.z * back })
      }
    }
    for (const p of Object.values(this.parts)) for (const c of [p.slide, p.carriage, p.barrel]) c.begin()
    for (const c of battery.cannons) this.drawCannon(c, dt)
    for (const p of Object.values(this.parts)) for (const c of [p.slide, p.carriage, p.barrel]) c.end()

    this.shells.begin(this.time)
    const seen = new Set<string>(battery.cannons.map((c) => c.id))
    for (const s of battery.shells) {
      const key = `s${s.id}`
      seen.add(key)
      const v = Math.hypot(s.v.x, s.v.y, s.v.z)
      due.set(key, vfx.tail(s.spec.id, s.p, s.v, (due.get(key) ?? 0) + v * dt))
      this.d.set(s.v.x, s.v.y, s.v.z).normalize()
      const id = s.spec.id
      if (id === 'razor-volley') {
        // a blade keeps its edge level, and tips a little with the side it was thrown to
        this.e.set(-Math.asin(this.d.y), Math.atan2(this.d.x, this.d.z), ((s.id % 3) - 1) * 0.5)
        this.q.setFromEuler(this.e)
      } else {
        this.q.setFromUnitVectors(this.Z, this.d)
        const spin = { 'frost-lance': 7, 'cyclone-push': 14 }[id as string]
        if (spin) this.q.multiply(this.q2.setFromAxisAngle(this.Z, s.age * spin))
        // everything round goes end over end
        else this.q.premultiply(this.q2.setFromAxisAngle(this.p.set(this.d.z, 0, -this.d.x).normalize(), s.age * (id === 'shatter-boulder' ? 7 : 10)))
      }
      const grow = Math.min(1, 0.55 + s.age * 5)
      this.shells.shell(id, this.m.compose(this.p.set(s.p.x, s.p.y, s.p.z), this.q, this.s.setScalar(s.spec.size * (id === 'cyclone-push' ? 1.7 : 1.25) * grow)), 1, (s.id * 0.37) % 1)
    }
    for (const w of battery.waves) {
      const key = `w${w.id}`, wet = `g${w.id}`
      seen.add(key).add(wet)
      const { run, half, speed } = w.spec.wave!
      const u = 1 - w.left / run
      const high = 2.1 * Math.min(1, 0.35 + u * 5) * Math.min(1, (1 - u) * 3.2)
      const y = this.ground(w.x, w.z)
      this.q.setFromAxisAngle(this.s.set(0, 1, 0), Math.atan2(w.dirX, w.dirZ))
      this.shells.wave(this.m.compose(this.p.set(w.x, y - 0.06, w.z), this.q, this.s.set(half * 1.12, high, 1.35)), Math.min(1, (1 - u) * 5), (w.id * 0.37) % 1)
      due.set(key, vfx.spray(w.x, w.z, w.dirX, w.dirZ, half * Math.min(1, high), high, due.get(key) ?? 0, dt))
      let gone = (due.get(wet) ?? 1.5) + speed * dt
      if (gone >= half) {
        gone = 0
        vfx.wet(w.x - w.dirX * 0.8, w.z - w.dirZ * 0.8, half * 0.95)
      }
      due.set(wet, gone)
    }
    this.shells.end()
    for (const z of battery.pools) {
      const key = `p${z.id}`
      seen.add(key)
      due.set(key, vfx.burning(z, due.get(key) ?? 0, dt))
    }
    for (const key of due.keys()) if (!seen.has(key)) due.delete(key)
  }

  private drawCannon(c: Cannon, dt: number): void {
    const part = this.partsOf(c.tier)
    const k = recoilOf(c, this.kick)
    const yaw = c.out + c.yaw
    const sx = Math.sin(yaw), sz = Math.cos(yaw)
    // its lit parts: spent by a shot, brighter as it loads, breathing when it is ready
    const full = c.load > 0 ? 1 - c.load / c.loadTime : 1
    const heat = c.since < 0.25 ? 2.4 - c.since * 8 : c.load > 0 ? 0.15 + 0.75 * full * full : 1.1 + 0.2 * Math.sin(this.time * 2.6 + c.x)
    this.q.setFromEuler(this.e.set(0, yaw, 0))
    this.s.setScalar(1)
    // the slide itself is shoved a finger's breadth
    const give = 0.05 * k.squat
    part.slide.put(this.m.compose(this.p.set(c.x - sx * give, c.floor, c.z - sz * give), this.q, this.s), heat)
    this.q.setFromEuler(this.e.set(-k.jump * 0.25, yaw, 0))
    const press = 0.02 * k.squat
    part.carriage.put(this.m.compose(this.p.set(c.x - sx * k.slide, c.floor - press, c.z - sz * k.slide), this.q, this.s), heat)
    this.q.setFromEuler(this.e.set(-c.pitch - k.jump, yaw, 0))
    part.barrel.put(this.m.compose(this.p.set(c.x - sx * k.slide, c.y - press, c.z - sz * k.slide), this.q, this.s), heat)

    if (c.since < 2) {
      const { from } = muzzleOf(c)
      from.x -= sx * k.slide
      from.z -= sz * k.slide
      this.due.set(c.id, this.vfx.linger(c.faction, c.since, from, this.due.get(c.id) ?? 0, dt))
    }
  }

  /** The field swept: a new siege. */
  clear(): void {
    this.vfx.clear()
    this.due.clear()
    this.aim(null)
  }

  dispose(): void {
    this.root.removeFromParent()
    for (const p of Object.values(this.parts)) for (const c of [p.slide, p.carriage, p.barrel]) c.dispose()
    this.shells.dispose()
    this.vfx.dispose()
    this.dots.geometry.dispose()
    this.dots.dispose()
    this.ring.geometry.dispose()
    ;(this.ring.material as THREE.Material).dispose()
    this.solid.dispose()
  }
}
