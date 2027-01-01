// The moon over a base siege, told to the other light features as what it is. `night-lighting-polish` hands the moon to the
// match as a colour that is `SPLIT` times as dark and a strength that is as many times greater (7.5, where a noon sun has 4.7),
// for the sun shafts and the dust take the colour alone. Whoever asks the strength "is it day?" is told "brighter than noon".
import * as THREE from 'three'
import { NIGHT, SPLIT, linear } from '../night-lighting-polish/rules.ts'

type Hook = THREE.Scene['onBeforeRender']

/** The colour the moon is handed over in: nothing else on the field has it. */
const MOON = linear(NIGHT.moon).map((v) => v * SPLIT)
const NEAR = 1e-4
export function isMoon(c: Readonly<THREE.Color>): boolean {
  return Math.abs(c.r - MOON[0]) < NEAR && Math.abs(c.g - MOON[1]) < NEAR && Math.abs(c.b - MOON[2]) < NEAR
}

/**
 * Stands round the hooks that the features before it have on a scene's draw. While they look, the moon has its real colour and
 * its real strength (1.5 at its height); then the same light goes to the shaders in the two parts it came in. By day it does
 * nothing at all.
 */
export class Moonlight {
  /** for checks: off, the draw is as it was without this */
  on = true
  /** draws in which the moon was up */
  draws = 0
  private readonly sun: THREE.DirectionalLight
  private readonly was = new THREE.Color()
  private power = 0
  private held = false
  private live = true
  private readonly letGo: () => void

  /** Null for a scene without a sun. */
  static over(scene: THREE.Scene): Moonlight | null {
    const sun = scene.children.find((o): o is THREE.DirectionalLight => o instanceof THREE.DirectionalLight)
    return sun ? new Moonlight(scene, sun) : null
  }

  private constructor(scene: THREE.Scene, sun: THREE.DirectionalLight) {
    this.sun = sun
    const had = Object.hasOwn(scene, 'onBeforeRender') ? scene.onBeforeRender : null
    const hadAfter = Object.hasOwn(scene, 'onAfterRender') ? scene.onAfterRender : null
    // (what the prototype has is asked for at each draw: other features listen there and let go at any time)
    const before: Hook = (r, s, c, g, m, group) => {
      this.whole()
      ;(had ?? THREE.Scene.prototype.onBeforeRender).call(scene, r, s, c, g, m, group)
      this.split()
    }
    const after: Hook = (r, s, c, g, m, group) => {
      ;(hadAfter ?? THREE.Scene.prototype.onAfterRender).call(scene, r, s, c, g, m, group)
      this.back()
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

  private whole(): void {
    const { sun } = this
    this.back() // (a draw that broke off)
    if (!this.live || !this.on || !isMoon(sun.color)) return
    this.held = true
    this.draws++
    this.was.copy(sun.color)
    this.power = sun.intensity
    sun.color.multiplyScalar(1 / SPLIT)
    sun.intensity *= SPLIT
  }

  /** What the others have made of it goes on, in two parts again. */
  private split(): void {
    if (!this.held) return
    this.sun.color.multiplyScalar(SPLIT)
    this.sun.intensity /= SPLIT
  }

  /** To the last digit as it was found: the night knows its own numbers by that. */
  private back(): void {
    if (!this.held) return
    this.held = false
    this.sun.color.copy(this.was)
    this.sun.intensity = this.power
  }

  dispose(): void {
    this.live = false
    this.back()
    this.letGo()
  }
}
