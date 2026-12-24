// The three looks and the shots in the air behind one door. It hurts nobody: `update` hands back what came down.
import type * as THREE from 'three'
import type { Plumes } from '../../../game/plume-visuals.ts'
import type { FactionId } from '../../core/index.ts'
import type { WallShotSpec } from './ammo.ts'
import { CannonRecoilVfx } from './cannonRecoilVfx.ts'
import type { LookTier } from './looks.ts'
import type { Arc, World } from './plungingArcSolver.ts'
import { RampartAimReticle } from './rampartAimReticle.ts'
import { SplashBurstVfx } from './splashBurstVfx.ts'

export interface Landing {
  /** What `launch` gave. */
  id: number
  spec: WallShotSpec
  /** `point`, `normal`, `dive`, `hit`: hurt who stands within `spec.radius` of `point`. */
  arc: Arc
}

interface Flying extends Landing {
  t: number
  due: number
}

export interface WallFireOptions {
  tier?: LookTier
  /** The soft cards to use; left out, the running game's own pool. */
  soft?: () => Plumes | null
}

export class WallFire {
  readonly reticle: RampartAimReticle
  readonly splash: SplashBurstVfx
  readonly recoil: CannonRecoilVfx
  private readonly world: World
  private readonly flying: Flying[] = []
  private readonly landed: Landing[] = []
  private next = 1

  constructor(scene: THREE.Scene, faction: FactionId, world: World, opts: WallFireOptions = {}) {
    this.world = world
    this.reticle = new RampartAimReticle(scene, faction, world)
    this.splash = new SplashBurstVfx(scene, opts.soft)
    this.recoil = new CannonRecoilVfx(scene, opts.soft)
    if (opts.tier) this.setTier(opts.tier)
  }

  setTier(t: LookTier): void {
    this.splash.setTier(t)
    this.recoil.setTier(t)
  }

  /** Lets a shot go along an arc: it lands on `arc.point` after `arc.time`. `cannon`: whose barrel kicks. */
  launch(spec: WallShotSpec, arc: Arc, cannon?: { id: string; floor: number; kick?: number }): number {
    const id = this.next++
    // (its own copy: the caller goes on aiming with that arc)
    this.flying.push({ id, spec, arc: { ...arc, from: { ...arc.from }, v: { ...arc.v }, point: { ...arc.point }, normal: { ...arc.normal } }, t: 0, due: 0 })
    this.splash.shell(spec, arc)
    if (cannon) this.recoil.fire(cannon.id, spec.faction, arc.from, arc.v, cannon.floor, cannon.kick)
    return id
  }

  get inAir(): number {
    return this.flying.length
  }

  /** Each tick. Returns the shots that came down in it (the same array every time). */
  update(dt: number): readonly Landing[] {
    this.landed.length = 0
    this.splash.update(dt)
    this.recoil.update(dt)
    this.reticle.update(dt)
    for (let i = 0; i < this.flying.length; ) {
      const f = this.flying[i]
      const was = f.t
      f.t = Math.min(f.arc.time, f.t + dt)
      f.due = this.splash.tail(f.spec, f.arc, was, f.t, f.due)
      if (f.t < f.arc.time) {
        i++
        continue
      }
      this.flying.splice(i, 1)
      if (f.arc.hit === 'none') continue
      this.splash.burst(f.spec, f.arc, this.world.ground)
      this.landed.push({ id: f.id, spec: f.spec, arc: f.arc })
    }
    return this.landed
  }

  clear(): void {
    this.flying.length = this.landed.length = 0
    this.reticle.hide()
    this.splash.clear()
    this.recoil.clear()
  }

  dispose(): void {
    this.clear()
    this.reticle.dispose()
    this.splash.dispose()
    this.recoil.dispose()
  }
}
