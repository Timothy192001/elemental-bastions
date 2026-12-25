// The boots of the walkable city's hero, just after they were posed: each time one comes down there is a sound of what it
// came down on and a breath of dust; a landing from the walls has more of both.
import * as THREE from 'three'
import type { BaseHero } from '../../bases/hero/index.ts'
import type { Tier } from '../../game/foot-kick.ts'
import { CityDust } from './dust.ts'
import { CityGround, type CityView } from './ground.ts'
import { Boot, Fall, WEIGHT, puffOf, stepAt, type CitySurface, type Step } from './rules.ts'
import type { WeightSound } from './sound.ts'

/** What is needed of a `BaseHero`. */
export type Walker = Pick<BaseHero, 'root' | 'state'> & {
  look: Pick<BaseHero['look'], 'faction'>
  captain: { animator: Pick<BaseHero['captain']['animator'], 'touching'> & { motion?: { body: { rest: { ankle: number; ball: number } } } | null } }
}

/** The scene a hero of the city stands in; null for one anywhere else (the Wardrobe, a portrait). */
export function cityScene(root: THREE.Object3D): THREE.Scene | null {
  const top = root.parent as THREE.Scene | null
  return top?.isScene && top.children.some((o) => o.name === 'outpost') ? top : null
}

function viewOf(scene: THREE.Scene): CityView {
  for (const o of scene.children) if (o.visible && (o.name === 'city' || o.name === 'defend')) return o.name
  return 'outpost'
}

const heel = new THREE.Vector3()
const toe = new THREE.Vector3()

export class CityBoots {
  readonly ground: CityGround
  readonly dust: CityDust
  /** for checks */
  readonly made = { steps: { dirt: 0, stone: 0, wood: 0 } as Record<CitySurface, number>, landings: 0, releases: 0 }
  private readonly hero: Walker
  private readonly scene: THREE.Scene
  private readonly sound: Pick<WeightSound, 'step' | 'land' | 'release'>
  private readonly boots = [new Boot(), new Boot()] as const
  private readonly fall = new Fall()
  private readonly said: Step = { pace: 'walk', hard: 0, loud: 0 }
  private quiet = 0

  constructor(hero: Walker, scene: THREE.Scene, tier: Tier, sound: CityBoots['sound']) {
    this.hero = hero
    this.scene = scene
    this.sound = sound
    this.ground = new CityGround(hero.look.faction)
    this.dust = new CityDust(scene, hero.look.faction, tier)
  }

  /** `dt` seconds on. Returns how hard they landed in this tick (0..1). */
  update(dt: number): number {
    const { root, state, captain } = this.hero
    // (a frame's drawing works these out, but only after us)
    root.updateWorldMatrix(true, false)
    const e = root.matrixWorld.elements
    const x = e[12]
    const y = e[13]
    const z = e[14]
    this.quiet -= dt
    const hard = this.fall.step(y, state.grounded)
    if (hard > 0) {
      const on = this.under(x, z, y)
      this.made.landings++
      this.sound.land(on, hard)
      this.dust.kick('land', on, hard, x, y, z)
      this.quiet = WEIGHT.landed
    }
    const rest = captain.animator.motion?.body.rest
    if (state.alive && state.grounded && rest) this.tread(dt, y, rest, Math.sin(root.rotation.y), Math.cos(root.rotation.y))
    else for (const b of this.boots) b.reset()
    this.dust.update(dt)
    return hard
  }

  private tread(dt: number, base: number, rest: { ankle: number; ball: number }, dx: number, dz: number): void {
    const { state, captain } = this.hero
    const { boots } = captain.animator.touching()
    for (let i = 0; i < Math.min(2, boots.length); i++) {
      boots[i].foot.updateWorldMatrix(true, false)
      boots[i].ball.updateWorldMatrix(false, false)
      heel.setFromMatrixPosition(boots[i].foot.matrixWorld)
      toe.setFromMatrixPosition(boots[i].ball.matrixWorld)
      const under = state.groundAt ? state.groundAt(heel.x, heel.z) : base
      const ahead = state.groundAt ? state.groundAt(toe.x, toe.z) : base
      if (!this.boots[i].step(dt, heel.y - under - rest.ankle, toe.y - ahead - rest.ball) || this.quiet > 0) continue
      const on = this.ground.at(viewOf(this.scene), heel.x, heel.z, under)
      const s = stepAt(state.speed, on, this.said)
      if (!s) continue
      this.made.steps[on]++
      this.sound.step(on, s)
      const puff = puffOf(s.pace, on)
      if (puff) this.dust.kick(puff, on, s.hard, heel.x, under, heel.z, -dx, -dz)
    }
  }

  /** A charged throw goes off from here. */
  release(level: number): void {
    const e = this.hero.root.matrixWorld.elements
    this.made.releases++
    this.sound.release(level)
    this.dust.kick('land', this.under(e[12], e[14], e[13]), 0.3 + 0.7 * level, e[12], e[13], e[14])
  }

  private under(x: number, z: number, y: number): CitySurface {
    const { groundAt } = this.hero.state
    return this.ground.at(viewOf(this.scene), x, z, groundAt ? groundAt(x, z) : y)
  }

  dispose(): void {
    this.dust.dispose()
  }
}
