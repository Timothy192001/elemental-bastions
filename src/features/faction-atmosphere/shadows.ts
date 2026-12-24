// The drawer's Shadows switch, live. Off, no shadow map is drawn and every shadow has no strength: numbers only, so the
// switch costs no shader (building a city's anew is a freeze). A quality that draws no shadows keeps it that way.
import * as THREE from 'three'

type Maps = Pick<THREE.WebGLRenderer, 'shadowMap'>

/** The city's own renderer, whose shadow map nobody else switches. */
export class CityShadows {
  /** What the city's quality asks for. */
  readonly offered: boolean
  private readonly renderer: Maps
  private off = false
  /** The city was compiled with no shadows in it. */
  private bare = false
  private strength: number | null = null

  constructor(renderer: Maps) {
    this.renderer = renderer
    this.offered = renderer.shadowMap.enabled
  }

  /** `scene`: null while the city is not compiled yet. One that opens with shadows off is compiled without them, which is
   *  the cheapest to draw; the first switch to on then has to make those shaders. */
  set(on: boolean, scene: THREE.Scene | null): void {
    if (!this.offered || on === !this.off) return
    this.off = !on
    const { shadowMap } = this.renderer
    if (!on && !scene) {
      this.bare = true
      shadowMap.enabled = false
      return
    }
    // (left enabled: that is part of every shader's key, and nothing is drawn into a map that does not update)
    shadowMap.enabled = true
    shadowMap.autoUpdate = on
    shadowMap.needsUpdate = on
    if (!on || !scene) return
    scene.traverse((o) => {
      if (o instanceof THREE.DirectionalLight && o.castShadow) o.shadow.needsUpdate = true
      if (!this.bare) return
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(m)) for (const one of m) one.needsUpdate = true
      else if (m) m.needsUpdate = true
    })
    this.bare = false
  }

  /** Round a draw: the city sets its shadow's strength itself, every frame. */
  before(sun: THREE.DirectionalLight): void {
    this.after(sun)
    if (!this.off) return
    this.strength = sun.shadow.intensity
    sun.shadow.intensity = 0
  }

  after(sun: THREE.DirectionalLight): void {
    if (this.strength === null) return
    sun.shadow.intensity = this.strength
    this.strength = null
  }
}

/** The match field. Its renderer's shadow map belongs to the quality governor (`perf.ts`), which goes on as before: only
 *  the lights are told not to draw theirs. */
export class FieldShadows {
  private readonly was = new Map<THREE.DirectionalLight, { intensity: number; auto: boolean }>()
  private readonly scene: THREE.Scene
  private readonly renderer: Maps

  constructor(scene: THREE.Scene, renderer: Maps) {
    this.scene = scene
    this.renderer = renderer
  }

  set(on: boolean): void {
    if (on) {
      if (!this.was.size) return
      for (const [light, { intensity, auto }] of this.was) {
        light.shadow.intensity = intensity
        light.shadow.autoUpdate = auto
        light.shadow.needsUpdate = true
      }
      this.was.clear()
      this.renderer.shadowMap.needsUpdate = true
      return
    }
    for (const o of this.scene.children) {
      // (also one that casts none now: on Low the governor takes that from the sun, and a better quality gives it back)
      if (!(o instanceof THREE.DirectionalLight) || this.was.has(o)) continue
      this.was.set(o, { intensity: o.shadow.intensity, auto: o.shadow.autoUpdate })
      o.shadow.intensity = 0
      o.shadow.autoUpdate = false
      o.shadow.needsUpdate = false
    }
  }
}
