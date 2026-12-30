// Lays the missing light on one scene's sky light for the length of a draw and takes it off right after, so that whoever sets
// the lights finds them as they were. Numbers and colours only: no light, no shader, nothing made per frame.
import * as THREE from 'three'
import { SHADE, bright, dayShare, missing } from './rules.ts'

type Hook = THREE.Scene['onBeforeRender']

export class OpenShade {
  /** somebody defends a siege on the screen now */
  on = false
  /** for checks: light added from above and from below in the last draw */
  above = 0
  below = 0
  private readonly sky = new THREE.Color()
  private readonly ground = new THREE.Color()
  private held = false
  private live = true
  private readonly letGo: () => void
  private readonly sun: THREE.DirectionalLight
  private readonly hemi: THREE.HemisphereLight

  /** Null for a scene without a sun and a sky light. */
  static over(scene: THREE.Scene): OpenShade | null {
    const sun = scene.children.find((o): o is THREE.DirectionalLight => o instanceof THREE.DirectionalLight)
    const hemi = scene.children.find((o): o is THREE.HemisphereLight => o instanceof THREE.HemisphereLight)
    return sun && hemi ? new OpenShade(scene, sun, hemi) : null
  }

  private constructor(scene: THREE.Scene, sun: THREE.DirectionalLight, hemi: THREE.HemisphereLight) {
    this.sun = sun
    this.hemi = hemi
    const had = Object.hasOwn(scene, 'onBeforeRender') ? scene.onBeforeRender : null
    const hadAfter = Object.hasOwn(scene, 'onAfterRender') ? scene.onAfterRender : null
    const before: Hook = (r, s, c, g, m, group) => {
      this.restore() // (a draw that broke off)
      // The sun as the match has it: some of the features that lean the light take a strong moon for a sun.
      const { color, intensity } = this.sun
      const day = this.live && this.on ? dayShare(bright(color.r, color.g, color.b) * intensity) : 0
      ;(had ?? THREE.Scene.prototype.onBeforeRender).call(scene, r, s, c, g, m, group)
      this.lay(day)
    }
    const after: Hook = (r, s, c, g, m, group) => {
      this.restore()
      ;(hadAfter ?? THREE.Scene.prototype.onAfterRender).call(scene, r, s, c, g, m, group)
    }
    scene.onBeforeRender = before
    scene.onAfterRender = after
    this.letGo = () => {
      const own = scene as Partial<Pick<THREE.Scene, 'onBeforeRender' | 'onAfterRender'>>
      if (scene.onBeforeRender === before) {
        if (had) scene.onBeforeRender = had
        else delete own.onBeforeRender
      }
      if (scene.onAfterRender === after) {
        if (hadAfter) scene.onAfterRender = hadAfter
        else delete own.onAfterRender
      }
    }
  }

  private lay(day: number): void {
    this.above = this.below = 0
    const { color, groundColor, intensity } = this.hemi
    if (!(day > 0) || !(intensity > 0)) return
    const up = bright(color.r, color.g, color.b)
    const down = bright(groundColor.r, groundColor.g, groundColor.b)
    this.above = missing(day, up * intensity, SHADE.sky)
    this.below = missing(day, down * intensity, SHADE.ground)
    if (!this.above && !this.below) return
    this.held = true
    this.sky.copy(color)
    this.ground.copy(groundColor)
    add(color, this.above / intensity, up)
    add(groundColor, this.below / intensity, down)
  }

  private restore(): void {
    if (!this.held) return
    this.held = false
    this.hemi.color.copy(this.sky)
    this.hemi.groundColor.copy(this.ground)
  }

  dispose(): void {
    this.live = false
    this.restore()
    this.letGo()
  }
}

/** Adds `more` brightness to a colour that is `had` bright, in its own hue made paler. */
function add(c: THREE.Color, more: number, had: number): void {
  if (!more) return
  const own = (more * (1 - SHADE.pale)) / had
  const white = more * SHADE.pale
  c.setRGB(c.r + c.r * own + white, c.g + c.g * own + white, c.b + c.b * own + white, THREE.LinearSRGBColorSpace)
}
