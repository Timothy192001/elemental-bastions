// What an order looks like out there: the rally banner that beats where the army gathers, with a ring over the ground, and
// the city's element out of every cannon's mouth. Two small meshes, there from the raid's start so that nothing is
// compiled in a fight; the bursts come from the game's own pool of cards.
import * as THREE from 'three'
import { FACTION_COLORS, type FactionId } from '../../bases/core/index.ts'
import type { Plumes } from '../../game/plume-visuals.ts'
import type { Shot, Spot } from './army.ts'

export const PULSE = { time: 1.5, ring: 9, swell: 0.55 } as const

/** 0 at rest: how far the banner swells and where its ring is, `t` seconds after an order. Two beats. Written into `out`. */
export function pulseAt(t: number, out = { swell: 0, ring: 1, light: 0 }): { swell: number; ring: number; light: number } {
  out.swell = out.light = 0
  out.ring = 1
  if (t >= PULSE.time) return out
  const half = PULSE.time / 2
  const u = (t % half) / half
  const fade = 1 - t / PULSE.time
  out.swell = Math.sin(u * Math.PI) * fade * PULSE.swell
  out.ring = 1 - (1 - u) ** 2
  out.light = (1 - u) * (t < half ? 1 : 0.7)
  return out
}

type Cards = Pick<Plumes, 'flame' | 'smoke' | 'wisp' | 'coil' | 'glow' | 'count'>

/** One shell leaves: flame, water and frost, stone dust and grit, or a twist of wind, along the barrel. */
export function muzzleBlast(cards: Cards, faction: FactionId, shot: Shot, floor: number): void {
  const { from: p, dir: d } = shot
  const c = FACTION_COLORS[faction]
  // (the player's eye is four metres behind their own barrel: they have to see past it)
  const k = shot.mine ? 0.6 : 1
  const n = (v: number): number => Math.max(3, cards.count(v * k))
  const any = (w: number): number => (Math.random() - 0.5) * w
  if (!shot.mine) cards.glow(p.x, p.y, p.z, 0.14, 2.4, c.accent, 1)
  const cone = (count: number, speed: number, wide: number, put: (vx: number, vy: number, vz: number, at: Spot) => void): void => {
    for (let i = n(count); i > 0; i--) {
      const v = speed * (0.45 + Math.random() * 0.75)
      const a = Math.random() * 0.8
      put(d.x * v + any(wide), d.y * v + any(wide), d.z * v + any(wide), { x: p.x + d.x * a, y: p.y + d.y * a, z: p.z + d.z * a })
    }
  }
  if (faction === 'flame') {
    cone(12, 13, 3, (x, y, z, a) => cards.flame(a.x, a.y, a.z, x, y, z, 0.28 + Math.random() * 0.2, 0.95 * k, floor))
    cone(5, 5, 2.4, (x, y, z, a) => cards.smoke(a.x, a.y, a.z, x, y, z, 1 + Math.random() * 0.5, 1.3 * k, floor))
  } else if (faction === 'tide') {
    cone(10, 15, 3, (x, y, z, a) => cards.wisp(a.x, a.y, a.z, x, y, z, 0.35 + Math.random() * 0.2, 0.6 * k, floor, 4, 0x9fe4f7, 0.8))
    cone(8, 6, 3, (x, y, z, a) => cards.smoke(a.x, a.y, a.z, x, y, z, 0.8 + Math.random() * 0.4, 1.2 * k, floor, 0xd8f2fa, 0.5, 0.1))
  } else if (faction === 'stone') {
    cone(12, 8, 3.6, (x, y, z, a) => cards.smoke(a.x, a.y, a.z, x, y, z, 0.9 + Math.random() * 0.5, 1.3 * k, floor, 0xb79a6c, 0.62, 0.2))
    cone(6, 16, 5, (x, y, z, a) => cards.wisp(a.x, a.y, a.z, x, y, z, 0.3, 0.35 * k, floor, 3, 0x8a7350, 0.8))
  } else {
    for (let i = n(8); i > 0; i--) {
      const a = Math.random() * 3
      cards.coil(p.x + d.x * a, p.y + d.y * a, p.z + d.z * a, 0.4 + a * 0.35, 9, 1, 0.35 + Math.random() * 0.25, 0.7 * k, floor, 2.4, 0xeaf4f6, 0.7)
    }
    cone(8, 18, 3, (x, y, z, a) => cards.wisp(a.x, a.y, a.z, x, y, z, 0.35, 0.8 * k, floor, 6, 0xeaf4f6, 0.65))
  }
}

export class RallyBanner {
  readonly group = new THREE.Group()
  private readonly pole: THREE.Mesh
  private readonly flag: THREE.Mesh
  private readonly ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>
  private readonly calm: () => boolean
  private readonly cloth: Float32Array
  private t: number = PULSE.time
  private time = 0
  private placed = false
  private readonly pulse = { swell: 0, ring: 1, light: 0 }
  /** the picture has had it in it once, so its three programs are there */
  private seen = false

  constructor(faction: FactionId, calm: () => boolean) {
    const c = FACTION_COLORS[faction]
    this.calm = calm
    this.group.name = 'army-rally-banner'
    const wood = new THREE.CylinderGeometry(0.05, 0.07, 4.6, 6).translate(0, 2.3, 0)
    this.pole = new THREE.Mesh(wood, new THREE.MeshBasicMaterial({ color: c.dark }))
    // a swallow-tailed flag on the side the wind blows to
    const cloth = new THREE.PlaneGeometry(1.7, 1.15, 8, 2).translate(0.88, 3.9, 0)
    const at = cloth.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < at.count; i++) if (Math.abs(at.getY(i) - 3.9) < 0.01 && at.getX(i) > 1.6) at.setX(i, 1.3)
    at.setUsage(THREE.DynamicDrawUsage)
    this.cloth = Float32Array.from(at.array)
    this.flag = new THREE.Mesh(cloth, new THREE.MeshBasicMaterial({ color: c.main, side: THREE.DoubleSide }))
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: c.accent, transparent: true, opacity: 0, depthWrite: false }),
    )
    this.flag.frustumCulled = this.pole.frustumCulled = this.ring.frustumCulled = false
    this.ring.onAfterRender = () => void (this.seen = true)
    this.group.add(this.pole, this.flag, this.ring)
    this.group.scale.setScalar(1e-3)
  }

  beat(): void {
    this.t = 0
    this.placed = false
  }

  /** `at`: null while no order of these two stands. */
  update(dt: number, at: Spot | null): void {
    this.time += dt
    this.t += dt
    const { group, ring } = this
    if (!at) {
      group.scale.setScalar(1e-3)
      ring.material.opacity = 0
      // (three draw calls less while there is nothing to see)
      group.visible = !this.seen
      return
    }
    // (it is carried, not thrown: only a new order sets it down elsewhere at once)
    group.visible = true
    const k = this.placed ? 1 - Math.exp(-6 * dt) : 1
    this.placed = true
    group.position.x += (at.x - group.position.x) * k
    group.position.y += (at.y - group.position.y) * k
    group.position.z += (at.z - group.position.z) * k
    const p = pulseAt(this.t, this.pulse)
    const s = this.calm() ? 1 : 1 + p.swell
    group.scale.setScalar(s)
    ring.position.y = 0.12 / s
    ring.scale.setScalar((this.calm() ? PULSE.ring * 0.4 : 1 + (PULSE.ring - 1) * p.ring) / s)
    ring.material.opacity = p.light * 0.8
    const pos = this.flag.geometry.getAttribute('position') as THREE.BufferAttribute
    const wild = this.calm() ? 0.05 : 0.14 + p.swell * 0.25
    for (let i = 0; i < pos.count; i++) {
      const x = this.cloth[i * 3]
      pos.setZ(i, Math.sin(this.time * 5 - x * 3.2) * wild * x)
    }
    pos.needsUpdate = true
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const m of [this.pole, this.flag, this.ring]) {
      m.geometry.dispose()
      ;(m.material as THREE.Material).dispose()
    }
  }
}
