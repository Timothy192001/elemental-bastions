// A champion as it is seen: the siege bosses' armoured body and marked ground in its own size, and the aura. Loaded with the
// first siege, built and compiled before the walk-up is over, shown only when it comes.
import * as THREE from 'three'
import { SIEGE_BOSSES, SiegeBoss, type BossEvent, type BossSetup, type BossTarget } from '../../bases/city-expansion/faction-siege-bosses/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { getSettings } from '../../game/settings.ts'
import { surfaceAt } from '../../game/terrain.ts'
import { Aura } from './aura.ts'
import type { Actor } from './encounter.ts'
import { CHAMPIONS, ChampionFight, radiusOf } from './rules.ts'

export class ChampionBody extends SiegeBoss implements Actor {
  override fight: ChampionFight
  readonly aura: Aura
  private share = 0

  constructor(scene: THREE.Object3D, faction: FactionId) {
    const setup: BossSetup = { faction, x: 0, z: 0 }
    super({ ...setup, scene, ground: surfaceAt, hud: null, detail: getSettings().quality === 'high' ? 'medium' : 'low' })
    this.fight = new ChampionFight(setup)
    const { scale } = CHAMPIONS[faction]
    this.model.root.scale.setScalar(scale)
    this.aura = new Aura(faction, SIEGE_BOSSES[faction].height * scale, radiusOf(faction))
    scene.add(this.aura.root)
    this.show(false)
  }

  /** It steps into the siege. */
  begin(setup: BossSetup): this {
    this.fight = new ChampionFight(setup)
    this.model.crumble(0)
    this.share = 0
    this.show(true)
    return this
  }

  private show(on: boolean): void {
    this.model.root.visible = this.fx.root.visible = this.aura.root.visible = on
  }

  override update(dt: number, targets: readonly BossTarget[] = []): readonly BossEvent[] {
    const events = super.update(dt, targets)
    const f = this.fight
    this.share += ((f.alive ? 1 : 0) - this.share) * Math.min(1, dt * 2.5)
    this.aura.update(dt, f.x, surfaceAt(f.x, f.z), f.z, this.share, f.charge, getSettings().reduceMotion)
    if (this.gone) this.show(false)
    return events
  }

  /** Compiled as the match draws it: into a picture, not onto the page. */
  async ready(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene): Promise<void> {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
    const was = this.aura.root.visible
    this.aura.root.visible = true
    const done = this.warm(renderer, camera, scene, target)
    this.aura.root.visible = was
    await done.finally(() => target.dispose())
  }

  override dispose(): void {
    super.dispose()
    this.aura.dispose()
  }
}
