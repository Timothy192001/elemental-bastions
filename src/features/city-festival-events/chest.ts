// The victory chest: a plinth of the city's stone, a banded chest whose lid swings up, gold in it, a light over it that can
// be seen from the gate, and the coins that leap out when it is opened.
import * as THREE from 'three'
import { clamp, makeRng, type FactionId } from '../../bases/core/index.ts'
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import { CHEST_LOOK as L } from './looks.ts'
import { Pieces } from './parts.ts'
import { SITE } from './site.ts'

/** The chest's own measures (m): half its width and depth, the height of its foot and of the lid's hinge. */
const C = { w: 0.62, d: 0.4, foot: 0.36, hinge: 0.92 } as const
const OPEN = -1.95
const COIN = { life: 1.7, g: 9 } as const

/** Half a barrel lying along x, closed at its ends. */
function vault(r: number, long: number, x: number): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(r, r, long, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).translate(x, 0, 0)
}

export class Chest {
  readonly group = new THREE.Group()
  /** how far the lid is up, 0..1 */
  lift = 0
  private readonly lid: THREE.Mesh
  private readonly beam: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly coins: THREE.InstancedMesh
  private readonly fly: { x: number; y: number; z: number; vx: number; vy: number; vz: number; spin: number }[]
  private readonly calm: boolean
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler()
  private readonly at = new THREE.Vector3()
  private readonly size = new THREE.Vector3()
  private time = 0
  private opened = false
  private burst: number = COIN.life
  private speed = 0

  constructor(o: { faction: FactionId; seed: number; coins: number; shadows: boolean; calm: boolean }) {
    this.calm = o.calm
    const accent = parseInt(FACTION_TOKENS[o.faction].hud.accent.slice(1), 16)
    const stone = L.plinth[o.faction]
    const s = SITE.plinth
    const body = new Pieces()
      .box(s * 2, 0.18, s * 1.6, 0, 0.09, 0, stone)
      .box(s * 1.66, 0.18, s * 1.26, 0, 0.27, 0, stone)
      .box(C.w * 2, C.hinge - C.foot, C.d * 2, 0, (C.hinge + C.foot) / 2, 0, L.wood)
      // the dark inside, and what lies in it
      .box(C.w * 1.88, 0.01, C.d * 1.84, 0, C.hinge + 0.002, 0, L.dark)
    for (const y of [0.52, 0.68, 0.82]) body.box(C.w * 2.01, 0.014, C.d * 2.01, 0, y, 0, L.dark)
    for (const x of [-0.5, 0, 0.5]) body.box(0.1, C.hinge - C.foot + 0.01, C.d * 2.05, x, (C.hinge + C.foot) / 2, 0, L.gold)
    body.box(C.w * 2.05, 0.07, C.d * 2.05, 0, C.foot + 0.035, 0, L.gold).box(C.w * 2.05, 0.05, C.d * 2.05, 0, C.hinge - 0.026, 0, L.gold)
    body.add(new THREE.SphereGeometry(1, 12, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(C.w * 0.88, 0.17, C.d * 0.86).translate(0, C.hinge + 0.006, 0), L.gold)
    const rnd = makeRng(o.seed + 41)
    for (let i = 0; i < 16; i++) {
      const [x, z] = [(rnd() - 0.5) * C.w * 1.4, (rnd() - 0.5) * C.d * 1.4]
      const y = C.hinge + 0.175 * Math.sqrt(Math.max(0, 1 - (x / (C.w * 0.88)) ** 2 - (z / (C.d * 0.86)) ** 2)) + 0.01
      body.add(new THREE.CylinderGeometry(0.075, 0.075, 0.02, 8).rotateX(rnd() - 0.5).rotateZ(rnd() - 0.5).translate(x, y, z), i % 5 === 0 ? accent : 0xffdc83)
    }
    const lid = new Pieces()
    // hinged at the back: its own middle lies `d` before the hinge
    const over = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.scale(1, 0.82, 1).translate(0, 0, C.d)
    lid.add(over(vault(C.d, C.w * 2, 0)), L.wood)
    for (const x of [-0.5, 0, 0.5]) lid.add(over(vault(C.d * 1.04, 0.1, x)), L.gold)
    lid.box(C.w * 2.05, 0.05, 0.03, 0, 0.025, C.d * 2.02, L.gold)
    // the lock, with the faction's stone in it
    lid.add(new THREE.CylinderGeometry(0.115, 0.115, 0.06, 6).rotateX(Math.PI / 2).translate(0, -0.03, C.d * 2.05), L.gold)
    lid.add(new THREE.OctahedronGeometry(0.07).translate(0, -0.03, C.d * 2.05 + 0.04), accent)

    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.28, flatShading: true, name: 'festival-chest' })
    const base = new THREE.Mesh(body.merge(), mat)
    this.lid = new THREE.Mesh(lid.merge(), mat)
    this.lid.position.set(0, C.hinge, -C.d)
    for (const m of [base, this.lid]) {
      m.castShadow = o.shadows
      m.receiveShadow = o.shadows
    }

    // (added to what is behind it, dark at its top: it needs no shader of its own; shells in shells, for a soft edge)
    const c = new THREE.Color(accent).lerp(new THREE.Color(0xffd27a), 0.6)
    const shine = new Pieces()
    const [low, high] = [0.6, 6.4]
    for (const r of [0.66, 0.54, 0.41, 0.27, 0.13]) {
      shine.add(new THREE.CylinderGeometry(r, r * 0.72, high - low, 12, 4, true).translate(0, (high + low) / 2, 0), c.getHex(), (_x, y) => (1 - clamp((y - low) / (high - low), 0, 1)) ** 1.6 * 0.4)
    }
    const ray = shine.merge()
    this.beam = new THREE.Mesh(ray, new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, name: 'festival-beam' }))
    this.beam.renderOrder = 7

    this.coins = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.085, 0.085, 0.022, 9), new THREE.MeshStandardMaterial({ color: 0xffcf62, roughness: 0.3, metalness: 0.45, emissive: 0x6b4200, name: 'festival-coins' }), o.coins)
    this.coins.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.coins.frustumCulled = false
    this.coins.visible = false
    this.fly = Array.from({ length: o.coins }, (_, i) => {
      const a = i * 2.39996
      const v = 0.7 + rnd() * 1.7
      return { x: (rnd() - 0.5) * 0.8, y: C.hinge + 0.15, z: (rnd() - 0.5) * 0.4, vx: Math.sin(a) * v, vy: 3.4 + rnd() * 2.6, vz: Math.cos(a) * v, spin: 5 + rnd() * 9 }
    })
    this.group.name = 'festival-chest'
    this.group.add(base, this.lid, this.beam, this.coins)
  }

  /** `now`: it stands open already. */
  open(now = false): void {
    this.opened = true
    if (now) this.lift = 1
    else this.burst = 0
  }

  shut(): void {
    this.opened = false
    this.lift = this.speed = 0
    this.burst = COIN.life
  }

  update(dt: number): void {
    this.time += dt
    const t = this.time
    if (this.opened && this.lift < 1) {
      this.speed += dt * 7
      this.lift = Math.min(1, this.lift + this.speed * dt)
    }
    // full to bursting: every few seconds the lid jumps a little
    const beat = t % 3.4
    const rattle = this.opened || this.calm || beat > 0.5 ? 0 : Math.abs(Math.sin(beat * 25)) * 0.07 * (1 - beat / 0.5)
    const k = this.lift
    this.lid.rotation.x = OPEN * k * k * (3 - 2 * k) - rattle
    const glow = (this.opened ? 0.06 * (1 - Math.min(1, k)) + 0.03 : 0.085) * (this.calm ? 1 : 0.85 + 0.15 * Math.sin(t * 2.1))
    this.beam.material.opacity = glow
    this.step(dt)
  }

  private step(dt: number): void {
    const { coins, m, q, e, at, size } = this
    if (this.burst >= COIN.life) {
      coins.visible = false
      return
    }
    const t = (this.burst += dt)
    coins.visible = true
    const k = Math.min(1, (COIN.life - t) * 4)
    this.fly.forEach((f, i) => {
      at.set(f.x + f.vx * t, Math.max(0.05, f.y + f.vy * t - (COIN.g / 2) * t * t), f.z + f.vz * t)
      q.setFromEuler(e.set(f.spin * t, i, f.spin * 0.6 * t))
      coins.setMatrixAt(i, m.compose(at, q, size.setScalar(Math.max(0, k))))
    })
    coins.instanceMatrix.needsUpdate = true
  }

  dispose(): void {
    for (const o of this.group.children as THREE.Mesh[]) {
      o.geometry.dispose()
      ;(o.material as THREE.Material).dispose()
    }
    this.coins.dispose()
    this.group.removeFromParent()
  }
}
