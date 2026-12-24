// Martial-Arts Flips & Cloth. In a match bodies, flips and robes are the game's (`flip-arc.ts`, `cloth-bones.ts`): nothing
// here touches a bone there, which is what keeps Trial 2 upright and on its feet; its flips get dust where they land. In
// the raid the hero flips off a stand, and their robe hangs in the wind over the battlements.
import { FACTION_COLORS } from '../../../bases/core/index.ts'
import type { BaseHero } from '../../../bases/hero/index.ts'
import { KarateFlip, LandingDust, type FlipKind } from '../../../bases/city-expansion/karate-flip-biomechanics/index.ts'
import { RobeMotion, WindRampartField } from '../../../bases/city-expansion/robe-secondary-physics/index.ts'
import { getSettings } from '../../../game/settings.ts'
import type { Adapter, Stage, Tier } from '../types.ts'
import { nearest } from './combo.ts'

/** As far as a flip carries (m): the ground there has to be the ground here. */
const CARRY = 1.7
/** The dust of a match's flips against a flip off a stand: the game kicks some up itself. */
const SOFT = 0.45
const WAY = { backflip: { dir: 'back', x: 0, z: -1 }, 'side-left': { dir: 'left', x: 1, z: 0 }, 'side-right': { dir: 'right', x: -1, z: 0 } } as const

export class FlipsAdapter implements Adapter {
  readonly id = 'flips-and-cloth'
  readonly dust: LandingDust
  readonly wind: WindRampartField | null
  private readonly stage: Stage
  private body: { of: BaseHero; flip: KarateFlip | null; robe: RobeMotion | null } | null = null
  private turn = 0

  constructor(stage: Stage) {
    this.stage = stage
    const { arena, links, hero } = stage
    this.dust = new LandingDust({ quality: stage.tier, color: 0xb8a488 })
    stage.root.add(this.dust.object)
    this.wind = hero ? new WindRampartField({ weather: arena.faction, strength: 0.4, reduceMotion: getSettings().reduceMotion }) : null
    if (!hero) return
    links.flipping = () => this.flipping
    links.flip = () => {
      const f = this.body?.flip
      return f?.kind && !f.landed ? { dir: WAY[f.kind].dir, turned: f.sample.spin } : null
    }
    links.letGoOfFlip = () => this.body?.flip?.cancel()
    hero.before.add(this.meet)
    hero.after.add(this.pose)
  }

  /** In the air or getting up: the walker waits. */
  private get flipping(): boolean {
    const f = this.body?.flip
    return !!f?.active && !f.landed
  }

  update(dt: number): void {
    const { arena, links, hero } = this.stage
    if (hero) {
      const able = !!arena.me && !!this.body?.flip && !hero.manning && !links.surging?.()
      this.stage.offer('flip', able)
      if (able && this.stage.pressed('flip') && !links.striking?.()) this.start()
    } else {
      for (const s of arena.signals) {
        if (s.type !== 'flip-landed') continue
        const f = s.who === arena.me?.id ? arena.me : arena.foes.find((o) => o.id === s.who)
        if (f && !this.stage.lean) this.dust.burst({ x: f.x, y: f.y, z: f.z, dirX: Math.sin(f.yaw), dirZ: Math.cos(f.yaw), strength: SOFT })
      }
    }
    this.wind?.update(dt)
    this.dust.update(dt)
  }

  /** Back away from a foe ahead; otherwise one side and then the other, and the way there is ground for. */
  private start(): boolean {
    const { arena, hero, links } = this.stage
    const me = arena.me!
    const { flip } = this.body!
    const foe = nearest(arena.foes, me, 5)
    const side: FlipKind = this.turn++ % 2 ? 'side-right' : 'side-left'
    const other: FlipKind = side === 'side-left' ? 'side-right' : 'side-left'
    const order: FlipKind[] = foe ? ['backflip', side, other] : [side, other, 'backflip']
    for (const kind of order) {
      const w = WAY[kind]
      const dx = Math.cos(me.yaw) * w.x + Math.sin(me.yaw) * w.z
      const dz = -Math.sin(me.yaw) * w.x + Math.cos(me.yaw) * w.z
      // (it comes down at the height it left from)
      if ([0.6, 1.2, CARRY].some((d) => Math.abs(hero!.floor(me.x + dx * d, me.z + dz * d) - me.y) > 0.08)) continue
      if (!flip!.start(kind)) return false
      links.ribbon?.(me.id, me.faction, kind === 'backflip' ? 'backflip' : 'sideflip')
      links.deed?.('flip')
      return true
    }
    return false
  }

  private readonly meet = (hero: BaseHero): void => {
    if (this.body?.of !== hero) {
      this.leave()
      const color = FACTION_COLORS[this.stage.arena.faction].main
      this.body = {
        of: hero,
        flip: KarateFlip.find(hero.root, {
          carry: (dx, dz) => this.stage.hero!.shift(dx, dz),
          onFootPlant: (p) => {
            if (!this.stage.lean) this.dust.burst({ ...p, color: p.strength > 0.9 ? color : undefined })
            this.stage.arena.sound('thump', 0.35 * p.strength, p)
          },
          onEnd: () => this.stage.links.ribbonEnd?.(this.stage.arena.me?.id ?? 0),
        }),
        robe: RobeMotion.forHero(hero, this.wind!),
      }
    }
    // down again, and wanted elsewhere
    const { flip } = this.body
    if (flip?.active && flip.landed && (hero.state.speed > 0.6 || this.stage.links.striking?.())) flip.letGo()
    if (this.body.robe) this.body.robe.enabled = !this.stage.lean
  }

  /** Over the body as its own clips left it. */
  private readonly pose = (_: BaseHero, dt: number): void => {
    this.body?.flip?.update(dt)
    this.body?.robe?.update(dt, this.stage.tier === 'low' ? 2 : 0)
  }

  private leave(): void {
    if (!this.body) return
    this.body.flip?.cancel()
    // (the body gets its two lighter layers of cloth back)
    if (this.body.robe) this.body.robe.enabled = false
    this.body = null
  }

  setTier(tier: Tier): void {
    this.dust.quality = tier
  }

  dispose(): void {
    const { hero, links } = this.stage
    this.leave()
    if (hero) {
      hero.before.delete(this.meet)
      hero.after.delete(this.pose)
      delete links.flipping
      delete links.flip
      delete links.letGoOfFlip
    }
    this.dust.object.removeFromParent()
    this.dust.dispose()
  }
}
