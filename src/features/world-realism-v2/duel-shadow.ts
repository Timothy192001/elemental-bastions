// Real sun shadows in Practice and the duels, on every quality. A phone that falls to Low has its shadow map drawn empty and
// a round dark spot put under each fighter (`src/game/perf.ts`, `blob-shadows.ts`): right for an army, wrong for two people
// seen close. Here the sun the field already has goes on casting: no light is added, and nothing that is part of a shader
// (the number of lights, whether they cast) changes during a fight.
//
// The governor stays the owner. What it does is looked at right before each draw and answered then:
//   Auto, fallen to Low   the shaders still have shadows, only the sun's box is a sliver: the box is opened again
//   Low, picked by hand   the shaders have none: switched on as the mode is entered, behind the loading screen
//   Medium                the same shadows, drawn sharper
import * as THREE from 'three'
import { GROUND_DETAIL } from '../../game/nature.ts'
import { lookFor } from '../../game/map-look.ts'
import { currentMap } from '../../game/maps.ts'
import { Loan } from './light.ts'
import { DUEL_DEPTH, DUEL_SHADOW } from './looks.ts'

/** Two fighters and what they raise: here a shadow is worth its cost on any phone. */
export const DUELS: ReadonlySet<string> = new Set(['duel', 'trial', 'trial2'])

/** The box the governor leaves when it wants none drawn is a millimetre deep. */
const SLIVER = 0.01
/** The game's own numbers for a sun that casts (`game.ts` `init`, `SHADOW_BIAS`), for one met already shut. */
const FAR = 260
const BIAS = 0.03

type Renderer = Pick<THREE.WebGLRenderer, 'shadowMap'>

export class DuelShadows {
  /** what the governor had taken away: '' nothing, 'empty' the sun's box, 'off' the shadows themselves */
  held: '' | 'empty' | 'off' = ''
  private readonly loan = new Loan()
  private readonly scene: THREE.Scene
  private readonly renderer: Renderer
  private readonly best: () => boolean
  private sun: THREE.DirectionalLight | null = null
  private stamps: THREE.Material | null = null
  private far = FAR
  private n = 0
  /** the map's side as the governor set it, while ours is another */
  private size = 0

  /** `best`: the governor is on its highest quality, whose map is as sharp as ours. */
  constructor(scene: THREE.Scene, renderer: Renderer, best: () => boolean) {
    this.scene = scene
    this.renderer = renderer
    this.best = best
  }

  /** As the mode is entered. True where the shaders have to be made anew: Low picked by hand has none with shadows. */
  enter(): boolean {
    this.leave()
    for (const o of this.scene.children) {
      if (!this.sun && o instanceof THREE.DirectionalLight) this.sun = o
      const m = (o as THREE.Mesh).material
      if (m instanceof THREE.Material && m.customProgramCacheKey() === 'eb-blob') this.stamps = m
    }
    this.hold()
    return this.held === 'off'
  }

  /** The governor's answer to a slow phone, turned back. Costs nothing while there is nothing to turn back. */
  private hold(): void {
    const { sun, renderer: { shadowMap } } = this
    if (!sun) return
    const cam = sun.shadow.camera
    if (this.held && shadowMap.autoUpdate) this.held = '' // (a better quality again: it draws them itself)
    if (cam.far - cam.near < SLIVER) {
      cam.far = this.far
      cam.updateProjectionMatrix()
      sun.shadow.bias = -BIAS / (cam.far - cam.near)
      this.held = 'empty'
      this.n = 0
    } else this.far = cam.far
    if (!sun.castShadow || !shadowMap.enabled) {
      sun.castShadow = shadowMap.enabled = true
      shadowMap.autoUpdate = false
      this.held = 'off'
      this.n = 0
    }
    this.resize(this.held ? DUEL_SHADOW.size.low : DUEL_SHADOW.size.other)
  }

  private resize(size: number): void {
    const now = this.sun!.shadow.mapSize.x
    if (!this.size) {
      if (now >= size) return
      this.size = now
    }
    if (now !== size) this.cut(size)
  }

  private cut(size: number): void {
    const { shadow } = this.sun!
    shadow.map?.dispose()
    shadow.map = null
    shadow.mapSize.set(size, size)
    this.renderer.shadowMap.needsUpdate = true
  }

  /** Right before the field is drawn. */
  wear(): void {
    this.bare()
    const { sun, stamps, loan, renderer: { shadowMap } } = this
    if (!sun) return
    this.hold()
    const low = this.held !== ''
    // the ground's own relief: on Low its tiles are laid bare, one like the next
    loan.number(GROUND_DETAIL.aoK, 'value', DUEL_DEPTH.ground)
    if (low) {
      const look = lookFor(currentMap().id)
      loan.number(GROUND_DETAIL.bomb, 'value', look.bomb)
      loan.number(GROUND_DETAIL.cloud, 'value', look.cloudShadow ?? 0)
    }
    if (!(sun.shadow.intensity > 0)) return // (the settings drawer's Shadows switch is off: the spots stay)
    if (low && this.n++ % DUEL_SHADOW.every === 0) shadowMap.needsUpdate = true
    if (stamps) loan.number(stamps, 'opacity', stamps.opacity * (low ? DUEL_SHADOW.stamp.low : DUEL_SHADOW.stamp.other))
  }

  bare(): void { this.loan.back() }

  /** Everything as the governor left it. */
  leave(): void {
    this.bare()
    const { sun, renderer: { shadowMap } } = this
    if (sun) {
      if (this.held && shadowMap.autoUpdate) this.held = ''
      if (this.held === 'empty') {
        const cam = sun.shadow.camera
        this.far = cam.far
        cam.far = cam.near + SLIVER / 10
        cam.updateProjectionMatrix()
      } else if (this.held === 'off') sun.castShadow = shadowMap.enabled = false
      if (this.size && !this.best()) this.cut(this.size)
      shadowMap.needsUpdate = true
    }
    this.held = ''
    this.size = 0
    this.sun = null
    this.stamps = null
  }
}
