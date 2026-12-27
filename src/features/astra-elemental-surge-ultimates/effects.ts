import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'
import { noiseUniform, OVER_AND_GLOW } from '../../game/element-glsl.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { kindOf, type Body } from '../charged-techniques/seam.ts'
import type { Finisher, Kit } from '../elemental-surge-ult/finisher.ts'
import { FINISHER } from '../elemental-surge-ult/rules.ts'
import { Asked } from '../night-lighting-polish/last-word.ts'
import { flow, particles, rocks } from './shaders.ts'

const TINT = { stone: 0xffad41, flame: 0xff7614, tide: 0x34caff, gale: 0x72ffdf }
const TAIL = 1.25

// A light can be idle in the fire pool or belong to a hidden core on Low.
// Borrow only for the draw, after the game has placed its lights. Never change
// the visible light count or displace a lit slot.
class CastLight {
  private readonly slots: THREE.PointLight[]
  private readonly home = new THREE.Vector3()
  private readonly color = new THREE.Color()
  private far = 0
  private slot: THREE.PointLight | null = null
  readonly at = new THREE.Vector3()
  power = 0

  constructor(scene: THREE.Scene) {
    this.slots = scene.children.filter((o): o is THREE.PointLight => o instanceof THREE.PointLight && !o.castShadow)
  }

  borrow(tint: THREE.Color): void {
    if (this.slot || this.power <= 0) return
    for (let i = 0; i < this.slots.length; i++) {
      const l = this.slots[i]
      if (!l.visible || l.intensity !== 0 || !l.parent) continue
      this.slot = l
      this.home.copy(l.position)
      this.color.copy(l.color)
      this.far = l.distance
      l.position.copy(this.at)
      l.color.copy(tint)
      l.intensity = this.power
      l.distance = 10
      l.updateMatrixWorld()
      return
    }
  }

  restore(): void {
    const l = this.slot
    if (!l) return
    l.position.copy(this.home)
    l.color.copy(this.color)
    l.distance = this.far
    l.intensity = 0
    l.updateMatrixWorld()
    this.slot = null
  }
}

export class SurgeEffects {
  private readonly light: CastLight
  private readonly root: Asked
  private readonly u = {
    uNoise: noiseUniform(), uTint: { value: new THREE.Color() }, uKind: { value: 0 },
    uSlope: { value: new THREE.Vector2() }, uReach: { value: 0 }, uFront: { value: 0 },
    uAge: { value: 0 }, uGather: { value: 0 }, uMotion: { value: 1 },
  }
  private readonly batches: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] = []
  private kit: Kit | null = null
  private age = 0
  private hero: Body | null = null
  private floor = 0
  calm = false

  constructor(scene: THREE.Scene) {
    this.light = new CastLight(scene)
    this.root = new Asked('astra-elemental-surge-ultimates', () => {
      if (this.root.visible) this.light.borrow(this.u.uTint.value)
    })
    const random = makeRng(82041)
    const batch = (name: string, geo: THREE.BufferGeometry, program: typeof flow, count: number) => {
      const mat = new THREE.ShaderMaterial({
        ...program, uniforms: this.u,
        ...(program === rocks ? {} : { side: THREE.DoubleSide, forceSinglePass: true, ...OVER_AND_GLOW }),
      })
      const mesh = new THREE.InstancedMesh(geo, mat, count)
      mesh.name = name
      mesh.frustumCulled = false
      mesh.renderOrder = 6 + this.batches.length
      // Static seeds occupy the first column. The GPU evaluates the whole
      // trajectory from simulation time, so no instance data needs uploading again.
      const data = mesh.instanceMatrix.array
      for (let i = 0; i < count; i++) {
        const j = i * 16
        data[j] = random()
        data[j + 1] = random()
        data[j + 2] = random()
        data[j + 3] = random()
      }
      this.batches.push(mesh)
      this.root.add(mesh)
      return mesh
    }
    batch('surge-front', new THREE.PlaneGeometry(2, 2, 64, 9), flow, 9)
    batch('surge-debris', new THREE.IcosahedronGeometry(1), rocks, 32)
    const spray = batch('surge-spray', new THREE.PlaneGeometry(2, 2), particles, 112)
    spray.onAfterRender = () => this.light.restore()
    this.root.visible = false
    scene.add(this.root)
  }

  get active(): boolean { return this.kit !== null }

  cast(f: Finisher, me: Body, kit: Kit): void {
    this.clear()
    this.kit = kit
    this.hero = me
    this.age = -FINISHER.gather
    this.u.uTint.value.setHex(TINT[f.el])
    this.u.uKind.value = kindOf(f.el)
    this.u.uReach.value = kit.ULTIMATES[f.blast.faction].reach
    this.batches[0].count = f.el === 'stone' ? 9 : f.el === 'tide' ? 2 : 4
  }

  update(f: Finisher, dt: number): void {
    const kit = this.kit
    const hero = this.hero
    if (!kit || !hero) return
    const b = f.blast
    const move = kit.ULTIMATES[b.faction]
    // Only the fading debris uses real time. A cancelled gather has no impact.
    const end = move.delay + move.run
    if (!f.on && f.age < end) return this.clear()
    const age = f.on ? f.age : Math.max(f.age, this.age + dt)
    const past = age - move.delay
    if (past >= TAIL) return this.clear()

    const p = this.root.position
    const u = this.u
    if (!this.root.visible || (this.age < 0 && age >= 0)) {
      p.y = surfaceAt(b.x, b.z)
      this.floor = f.el === 'tide' ? surfaceAt(hero.x, hero.z) : p.y
      u.uSlope.value.set(
        (surfaceAt(b.x + 4, b.z) - surfaceAt(b.x - 4, b.z)) / 8,
        (surfaceAt(b.x, b.z + 4) - surfaceAt(b.x, b.z - 4)) / 8,
      )
    }
    p.x = b.x
    p.z = b.z
    this.root.visible = true
    this.age = age
    u.uAge.value = past
    u.uGather.value = Math.min(1, 1 + age / FINISHER.gather)
    u.uMotion.value = this.calm ? 0.35 : 1
    u.uFront.value = kit.blastFront(b.faction, age, move.reach)
    this.batches[1].visible = past >= 0
    this.batches[1].count = this.calm ? 12 : 32
    this.batches[2].count = this.calm ? 40 : 112

    const l = this.light
    if (age < 0) {
      l.at.set(hero.x - 1.2 * Math.sin(b.yaw), this.floor + hero.y + 1.65, hero.z - 1.2 * Math.cos(b.yaw))
      l.power = 7 + 16 * u.uGather.value
    } else {
      l.at.set(p.x, p.y + 1.5, p.z)
      const fade = Math.max(0, 1 - past / 0.65)
      l.power = past < 0 ? 15 : 52 * fade * fade
    }
    if (this.calm) l.power *= 0.45
  }

  clear(): void {
    this.light.restore()
    this.root.visible = false
    this.hero = null
    this.kit = null
  }

  dispose(): void {
    this.clear()
    this.root.removeFromParent()
    for (const mesh of this.batches) {
      mesh.geometry.dispose()
      mesh.material.dispose()
      mesh.dispose()
    }
    this.root.clear()
  }
}
