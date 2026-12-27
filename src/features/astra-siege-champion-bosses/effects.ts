import * as THREE from 'three'
import { SIEGE_BOSSES, type SiegeBossModel } from '../../bases/city-expansion/faction-siege-bosses/index.ts'
import type { RigView } from '../../bases/city-expansion/faction-siege-bosses/bossRig.ts'
import type { AudioBus } from '../../game/audio.ts'
import { armor } from './armor.ts'

const ARRIVE = { stone: 'quake', flame: 'boom', gale: 'thump', tide: 'wave' } as const
const FALL = { stone: 'grind', flame: 'sizzle', gale: 'rustle', tide: 'shatter' } as const
const COUNT = 32
const TAU = 2 * Math.PI

// The same facets form a contracting crown during wind-up, a shock front on
// landing, then a spray of broken enamel as the champion drops to its knees.
export class Regalia {
  readonly suit: ReturnType<typeof armor>
  readonly shards: THREE.InstancedMesh<THREE.OctahedronGeometry, THREE.MeshBasicMaterial>
  private readonly model: SiegeBossModel
  private readonly audio: Pick<AudioBus, 'element'> | null
  private readonly light: THREE.Color
  private readonly base: THREE.Color
  private readonly matrix = new THREE.Matrix4()
  private landed = false
  private fallen = false
  private elapsed = 2
  private scale = 0

  constructor(model: SiegeBossModel, audio: Pick<AudioBus, 'element'> | null) {
    this.model = model
    this.audio = audio
    this.suit = armor(model)
    this.light = (this.suit.crest.material as THREE.MeshBasicMaterial).color
    this.base = this.light.clone()
    const tint = new THREE.MeshBasicMaterial({ color: SIEGE_BOSSES[model.faction].glow })
    this.shards = new THREE.InstancedMesh(new THREE.OctahedronGeometry(), tint, COUNT)
    this.shards.name = 'champion-shards'
    this.shards.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.shards.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3, 0), 8)
    this.shards.visible = false
    model.root.add(this.shards)
  }

  update(dt: number, view: RigView, still: boolean): void {
    const { root, faction } = this.model
    // The host sets a fresh uniform scale for each rank. Keep fore/aft
    // reach and ground travel intact, with room for the standard's nameplate.
    if (root.scale.z !== this.scale || root.scale.x === root.scale.z) {
      this.scale = root.scale.z
      root.scale.x = this.scale * 1.12
      root.scale.y = this.scale * (root.getObjectByName('champion-standard') ? 1.02 : 1.06)
    }
    const state = view.state
    const dying = state === 'dying'
    const winding = state === 'windup'
    if (state === 'enter' && this.fallen) {
      this.landed = this.fallen = false
      this.elapsed = 2
    }
    if (!this.landed && state === 'enter' && view.y <= 0) {
      this.landed = true
      this.elapsed = 0
      this.audio?.element(ARRIVE[faction], 0.95)
    }
    if (!this.fallen && dying) {
      this.fallen = true
      this.elapsed = 0
      this.audio?.element(FALL[faction], 1.25)
    }

    const visible = state !== 'gone' && (!dying || view.at < 0.98)
    this.suit.crest.visible = this.suit.plate.visible = visible
    // Multiply the rig's existing heat shader. A strong onset even at zero
    // charge, then a brighter final quarter. Interruptions clear it immediately.
    const t = view.at
    const flash = Math.max(0, 1 - this.elapsed * 1.8)
    const gain = winding ? 1.75 + t * t * 1.65 + Math.max(0, t - 0.75) * 4 : 1 + flash * (still ? 0.6 : 2)
    this.light.copy(this.base).multiplyScalar(gain)
    const u = this.elapsed / (dying ? 1.55 : 1.12)
    this.elapsed += dt
    this.shards.visible = visible && !still && (winding || u < 1)
    if (!this.shards.visible) return
    if (winding) this.focus(t)
    else this.burst(u, dying)
    this.shards.instanceMatrix.needsUpdate = true
  }

  // Local X follows the rim, local Y leans out from vertical.
  private set(i: number, angle: number, radius: number, y: number, lean: number, width: number, length: number): void {
    const c = Math.cos(angle), s = Math.sin(angle), a = Math.cos(lean), b = Math.sin(lean)
    this.matrix.set(
      c * width, s * b * length, s * a * width, s * radius,
      0, a * length, -b * width, y,
      -s * width, c * b * length, c * a * width, c * radius,
      0, 0, 0, 1,
    )
    this.shards.setMatrixAt(i, this.matrix)
  }

  private focus(t: number): void {
    const height = SIEGE_BOSSES[this.model.faction].height
    const radius = 3.4 - 2.35 * t
    this.shards.count = 12
    for (let i = 0; i < 12; i++) {
      this.set(i, i * TAU / 12 + t, radius, height + 0.65 - t * 0.45, 1.15, 0.072 + t * 0.044, i % 3 ? 0.21 : 0.38)
    }
  }

  private burst(t: number, dying: boolean): void {
    const fade = 1 - t
    const spread = 1 - fade * fade
    this.shards.count = COUNT
    for (let i = 0; i < COUNT; i++) {
      const a = i * TAU / COUNT
      const k = (i * 13 % 31) / 31
      if (!dying && !(i % 2)) {
        this.set(i, a, 1.1 + 4.5 * spread, 0.13, Math.PI / 2, 0.14 * fade, 0.85 * fade)
      } else {
        const y = (dying ? 3.7 : 0.24) * fade + (8 + 10 * k) * t * fade
        this.set(i, a + t * 0.45, 1 + (2 + 3 * k) * spread, y, 0.3 + t * (2 + k * 6), 0.14 * fade, (0.28 + k * 0.42) * fade)
      }
    }
  }

  dispose(): void {
    this.light.copy(this.base)
    const scale = this.model.root.scale
    if (this.scale && scale.x === this.scale * 1.12) scale.setScalar(this.scale)
    for (const mesh of [this.suit.plate, this.suit.crest, this.shards]) {
      mesh.removeFromParent()
      mesh.geometry.dispose()
    }
    this.shards.dispose()
    this.shards.material.dispose()
  }
}
