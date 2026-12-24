// Guard / Parry Counter-Stance. In a match the game's own Block and parry answer the blow (nothing is answered twice); a
// perfect one gets the element's burst. In the raid the hero had no guard: this one stands between them and the blades.
import { GuardParryController, ParryCounterVfx, type CounterBurst } from '../../../bases/city-expansion/elemental-block-parry/index.ts'
import type { BaseHero } from '../../../bases/hero/index.ts'
import type { Adapter, HeroAttack, Stage, Tier } from '../types.ts'
import { nearest } from './combo.ts'

export class GuardAdapter implements Adapter {
  readonly id = 'counter-guard'
  readonly vfx: ParryCounterVfx
  readonly guard: GuardParryController
  private readonly stage: Stage

  constructor(stage: Stage) {
    this.stage = stage
    const { arena, links } = stage
    this.vfx = new ParryCounterVfx(stage.root, { tier: stage.tier, groundAt: (x, z) => arena.ground(x, z), fx: arena.pools })
    this.guard = new GuardParryController(arena.faction, {
      onStagger: (who, s) => arena.hurt(Number(who), { damage: 0, pushX: s.dirX * s.push, pushZ: s.dirZ * s.push, stun: s.seconds }),
      onCounter: (b) => this.burst(b),
      onDefence: (r) => {
        const me = arena.me
        if (!me || r.kind === 'hit') return
        arena.sound(r.kind === 'blocked' ? 'thump' : 'crack', r.kind === 'perfect' ? 1.1 : 0.7, me)
        if (r.kind !== 'blocked') links.deed?.(r.kind === 'perfect' ? 'perfectParry' : 'parry')
      },
    })
    if (!stage.hero) return
    links.guarding = () => this.guard.guarding
    links.counter = () => this.guard.takeCounter()?.damage ?? 1
    arena.shields.push(this.shield)
    stage.hero.before.add(this.pose)
  }

  update(dt: number): void {
    const { arena, links, hero } = this.stage
    if (hero) {
      const { me } = arena
      const able = hero.afield && !links.striking?.() && !links.flipping?.() && !links.surging?.()
      this.stage.offer('guard', hero.afield)
      if (me) {
        const held = able && this.stage.holding('guard')
        this.guard.step(dt, { held, x: me.x, y: me.y, z: me.z, yaw: me.yaw })
        if (!able) this.guard.drop()
        const foe = held ? nearest(arena.foes, me, 6) : null
        if (foe) hero.face(Math.atan2(foe.x - me.x, foe.z - me.z))
      }
    } else {
      for (const s of arena.signals) {
        if (s.type !== 'parry' || !s.perfect) continue
        const f = s.who === arena.me?.id ? arena.me : arena.foes.find((o) => o.id === s.who)
        if (f) this.burst({ element: f.faction, x: f.x, y: f.y, z: f.z, yaw: f.yaw })
      }
    }
    this.vfx.update(dt, this.stage.camera ?? undefined)
  }

  private burst(b: CounterBurst): void {
    if (!this.stage.lean) this.vfx.burst(b)
    this.stage.links.impact?.('strike', { x: b.x + Math.sin(b.yaw) * 0.6, y: b.y + 1.3, z: b.z + Math.cos(b.yaw) * 0.6, faction: b.element, mine: true })
  }

  private readonly shield = (a: HeroAttack): number =>
    this.guard.receive({ kind: 'melee', attacker: a.attacker, fromX: a.fromX, fromZ: a.fromZ, damage: a.damage, unblockable: a.unblockable }).damage

  /** (the game's own guard clip, by the one word the animator knows it by) */
  private readonly pose = (hero: BaseHero): void => {
    hero.state.blocking = this.guard.guarding
  }

  setTier(tier: Tier): void {
    this.vfx.setTier(tier)
  }

  dispose(): void {
    const { arena, hero, links } = this.stage
    if (hero) {
      hero.before.delete(this.pose)
      if (hero.body) hero.body.state.blocking = false
      const i = arena.shields.indexOf(this.shield)
      if (i >= 0) arena.shields.splice(i, 1)
      delete links.guarding
      delete links.counter
    }
    this.guard.drop()
    this.vfx.dispose()
  }
}
