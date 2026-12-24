// A fixed handful of warm point lights that go to the lanterns and torches worth lighting from here. It works beside the
// city atmosphere's own pool: a lamp that already has one of its lights is left alone. The number of lights never
// changes after it is made (three.js would compile every material again), and a light only moves while it is out.
import * as THREE from 'three'
import { FIRE, FIRE_LIGHT, newSlots, reachLevel, stepSlots, type AtmosphereLook, type LightSlot } from '../../city-details/lighting-atmosphere/index.ts'
import { rankLamps, waver, type Lamp, type Waver } from './lamps.ts'

export const POOL = {
  /** Against the atmosphere's own fires: these are second in line and must not flatten the dark between lamps. */
  power: 0.95,
  /** The colour is pulled toward `warm` by this, and toward `ember` as the flame burns low. */
  warmth: 0.38,
  warm: new THREE.Color(1, 0.74, 0.44),
  ember: new THREE.Color(1, 0.4, 0.14),
  /** How far in front of a wall torch its light hangs. */
  out: 0.45,
} as const

export class LanternLightPool {
  readonly group = new THREE.Group()
  private readonly lights: THREE.PointLight[]
  private slots: LightSlot[]
  private lamps: readonly Lamp[] = []
  private wanted: number[] = []
  private deal = 0
  private readonly w: Waver = { level: 1, x: 0, z: 0, low: 0 }

  constructor(count: number) {
    this.group.name = 'night-lantern-lights'
    this.lights = Array.from({ length: count }, (_, i) => {
      const l = new THREE.PointLight(0xffffff, 0, 12, 2)
      l.name = `night-lantern-light-${i}`
      this.group.add(l)
      return l
    })
    this.slots = newSlots(count)
  }

  setLamps(lamps: readonly Lamp[]): void {
    this.lamps = lamps
    this.slots = newSlots(this.lights.length)
    this.wanted = []
    this.deal = 0
    for (const l of this.lights) l.intensity = 0
  }

  /** `served` gets, for every lamp, how much of a real light it has here (0..1). */
  update(
    dt: number, time: number, look: Readonly<AtmosphereLook>, night: number, calm: number,
    eye: THREE.Vector3, ahead: THREE.Vector3 | null, taken: readonly THREE.Vector3[], served: Float32Array,
  ): void {
    this.deal -= dt
    if (this.deal <= 0) {
      this.deal = FIRE.every
      const held = new Set(this.slots.map((s) => s.at))
      this.wanted = night > 0.01 ? rankLamps(this.lamps, eye, ahead, this.lights.length, held, taken) : []
    }
    stepSlots(this.slots, this.wanted, dt)
    this.slots.forEach((s, i) => {
      const light = this.lights[i]
      const f = this.lamps[s.at]
      if (!f) {
        light.intensity = 0
        return
      }
      const kind = FIRE_LIGHT[f.kind]
      const lamp = f.kind === 'lantern'
      const w = waver(time, f.phase, f.kind, calm, this.w)
      const out = lamp ? 0 : POOL.out
      light.position.set(f.x + Math.sin(f.yaw) * out + w.x, f.y + 0.25 + (w.level - 1) * 0.2, f.z + Math.cos(f.yaw) * out + w.z)
      light.color.setRGB(...(lamp ? look.lampColor : look.fireColor)).lerp(POOL.warm, POOL.warmth).lerp(POOL.ember, w.low * 0.3)
      light.distance = kind.distance * f.scale
      const near = reachLevel(Math.hypot(f.x - eye.x, f.y - eye.y, f.z - eye.z))
      const level = s.level * near * night
      light.intensity = kind.intensity * POOL.power * (lamp ? look.lamps : look.fire) * w.level * level
      served[s.at] = Math.max(served[s.at], level)
    })
  }

  get count(): number {
    return this.lights.length
  }

  get lit(): number {
    return this.lights.filter((l) => l.intensity > 0).length
  }

  dispose(): void {
    for (const l of this.lights) l.dispose()
    this.group.clear()
    this.group.removeFromParent()
  }
}
