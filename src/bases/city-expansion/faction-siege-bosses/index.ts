// Enemy Siege Champions (EB OV-72): a mini-boss a faction for the last waves of a siege defense. Import from here.
// `createSiegeBoss` joins the rules, the body, the ground and the bar; the rules alone (`bossAttackPatterns.ts`,
// `bossConfig.ts`) need neither Three nor a page.
import * as THREE from 'three'
import { SiegeBossFight, type BossEvent, type BossSetup, type BossTarget } from './bossAttackPatterns.ts'
import { BOSS, SIEGE_BOSSES, type BossDetail } from './bossConfig.ts'
import { BossGroundFx } from './bossGroundFx.ts'
import { BossHealthHud } from './bossHealthHud.ts'
import type { RigView } from './bossRig.ts'
import { SiegeBossModel } from './siegeBossMeshes.ts'

export * from './bossAttackPatterns.ts'
export * from './bossConfig.ts'
export { BossGroundFx } from './bossGroundFx.ts'
export { BossHealthHud } from './bossHealthHud.ts'
export { SiegeBossModel } from './siegeBossMeshes.ts'

export interface SiegeBossOptions extends BossSetup {
  scene: THREE.Object3D
  /** Height of the ground. Left out: flat at 0. */
  ground?: (x: number, z: number) => number
  /** Where the health bar goes (the page's HUD). Left out or null: no bar. */
  hud?: HTMLElement | null
  detail?: BossDetail
}

export class SiegeBoss {
  readonly fight: SiegeBossFight
  readonly model: SiegeBossModel
  readonly fx: BossGroundFx
  readonly hud: BossHealthHud | null
  private readonly ground: (x: number, z: number) => number
  private readonly view: RigView
  private flash = 0
  private heat = 0
  private readonly tmp = new THREE.Vector3()

  constructor(o: SiegeBossOptions) {
    const { scene, ground = () => 0, hud = null, detail = 'high', ...setup } = o
    this.ground = ground
    this.fight = new SiegeBossFight(setup)
    this.model = new SiegeBossModel(setup.faction, detail)
    this.fx = new BossGroundFx(setup.faction, ground, detail)
    this.hud = hud && new BossHealthHud(hud, setup.faction)
    this.view = { state: 'enter', at: 0, attack: null, walked: 0, pace: 0, speed: SIEGE_BOSSES[setup.faction].speed, enraged: false, y: 0, sinceHurt: 99 }
    scene.add(this.model.root, this.fx.root)
    this.draw(0)
    this.fx.update(0)
  }

  get gone(): boolean {
    return this.fight.state === 'gone'
  }

  /** Once a tick. Deal the `hit`s that come back; the list is used again in the next tick. */
  update(dt: number, targets: readonly BossTarget[] = []): readonly BossEvent[] {
    const f = this.fight
    const events = f.step(dt, targets)
    for (const e of events) {
      if (e.type === 'telegraph') this.fx.warn(e.zones, e.windup)
      else if (e.type === 'cancelled') this.fx.cancel()
      else if (e.type === 'impact') this.fx.burst(e.zone, e.first ? 1 : 0.7)
      else if (e.type === 'footfall') {
        const at = this.model.at(e.left ? 'footL' : 'footR', 0, this.tmp)
        this.fx.footfall(at.x, at.z)
      } else if (e.type === 'defeated') this.hud?.defeated(e.reward)
    }
    this.draw(dt)
    this.fx.update(dt)
    this.hud?.update(f, dt)
    return events
  }

  /** A blow on it; returns the damage it took. */
  hurt(damage: number): number {
    const took = this.fight.hurt(damage)
    if (took > 0) this.flash = Math.min(1, this.flash + 0.35 + took / this.fight.maxHp * 12)
    return took
  }

  private draw(dt: number): void {
    const f = this.fight
    const v = this.view
    v.state = f.state
    v.attack = f.attack?.id ?? null
    v.at = f.state === 'windup' ? f.charge
      : f.state === 'recover' ? 1 + f.t / f.attack!.recover
        : f.state === 'enter' ? f.t / BOSS.enter
          : f.state === 'roar' ? f.t / BOSS.enrage.roar
            : f.state === 'broken' ? f.t / BOSS.poise.broken
              : f.state === 'dying' ? f.t / BOSS.dying : f.state === 'gone' ? 1 : 0
    v.walked = f.walked
    v.pace = f.pace
    v.enraged = f.enraged
    v.y = f.y
    // (a small blow every tick would hold it in one long flinch)
    v.sinceHurt = f.sinceHurt
    this.model.pose(dt, f.x, this.ground(f.x, f.z), f.z, f.yaw, v)
    const want = f.alive ? (f.enraged ? 0.3 : 0) + (f.state === 'windup' ? f.charge ** 2 : f.state === 'roar' ? 0.8 : 0) : 0
    this.heat += (want - this.heat) * Math.min(1, dt * 9)
    this.flash = Math.max(0, this.flash - dt * 5)
    this.model.glow.uHeat.value = this.heat
    this.model.glow.uFlash.value = this.flash
    // it lies a while, then crumbles
    if (f.state === 'dying' || f.state === 'gone') this.model.crumble(f.state === 'gone' ? 1 : Math.min(1, Math.max(0, (f.t - BOSS.dying * 0.62) / (BOSS.dying * 0.36))))
  }

  /** Compiles everything it will ever draw, so its entrance does not stall. `target`: what the scene is drawn into when that
   *  is not the page itself (the game: `post.sceneTarget()`); it needs shaders of its own. */
  async warm(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene, target: THREE.WebGLRenderTarget | null = null): Promise<void> {
    const hidden: THREE.Object3D[] = []
    for (const root of [this.model.root, this.fx.root]) root.traverse((o) => {
      if (!o.visible) hidden.push(o)
      o.visible = true
    })
    const was = renderer.getRenderTarget()
    renderer.setRenderTarget(target)
    // (it hands everything to the driver before it returns: only the waiting is left)
    const done = renderer.compileAsync(scene, camera)
    renderer.setRenderTarget(was)
    for (const o of hidden) o.visible = false
    await done
  }

  dispose(): void {
    this.model.dispose()
    this.fx.dispose()
    this.hud?.dispose()
  }
}

export function createSiegeBoss(o: SiegeBossOptions): SiegeBoss {
  return new SiegeBoss(o)
}
