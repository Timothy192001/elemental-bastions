// The Shadows switch on the base one walks in. Off, its lights draw no shadow map and their shadows have no strength:
// numbers only, so no shader is made anew. Lights that cast none (the Low city) are left alone. A match's own lights are
// told by `faction-atmosphere`, which listens to the same switch.
//
// The base's night lighting writes the sun's shadow anew every frame (`night-lighting-plus/shadowQuality.ts`), so a value
// set once would not last. While the switch is off these three answer "none" and only remember what they are told; on
// again, they are what they were last told.
import type * as THREE from 'three'

const HELD = { intensity: 0, autoUpdate: false, needsUpdate: false } as const
type Held = Pick<THREE.LightShadow, keyof typeof HELD>

/** Returns what lets go. */
export function holdShadow(shadow: Held): () => void {
  const told: Held = { intensity: shadow.intensity, autoUpdate: shadow.autoUpdate, needsUpdate: shadow.needsUpdate }
  const keys = Object.keys(HELD) as (keyof Held)[]
  for (const k of keys) {
    Object.defineProperty(shadow, k, { configurable: true, enumerable: true, get: () => HELD[k], set: (v: never) => void (told[k] = v) })
  }
  return () => {
    for (const k of keys) Object.defineProperty(shadow, k, { configurable: true, enumerable: true, writable: true, value: told[k] })
    // (the map is as old as the switch)
    shadow.needsUpdate = true
  }
}

export class CityShadows {
  private held: (() => void)[] = []
  private scene: THREE.Object3D | null = null
  private on: boolean

  constructor(on = true) {
    this.on = on
  }

  /** Another city, just built; null once it is gone. */
  show(scene: THREE.Object3D | null): void {
    this.letGo()
    this.scene = scene
    if (!this.on) this.hold()
  }

  set(on: boolean): void {
    if (on === this.on) return
    this.on = on
    if (on) this.letGo()
    else this.hold()
  }

  private hold(): void {
    this.scene?.traverse((o) => {
      if ((o as THREE.Light).isLight && o.castShadow) this.held.push(holdShadow((o as THREE.DirectionalLight).shadow))
    })
  }

  private letGo(): void {
    for (const off of this.held) off()
    this.held = []
  }
}
