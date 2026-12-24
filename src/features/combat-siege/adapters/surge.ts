// Elemental Surge: a gauge that fills with what the player does, and the element's ultimate for a full one. Never where
// Combat Depth plays its own Surge (`Arena.ownSurge`). In a match only the power is shown, never a pose: the body, its
// footing and its movement stay the game's. In the raid the hero comes down off the battlements with it.
import {
  ElementalSurge, FactionUltimatesVfx, SurgeBody, createSurgeGauge, planDescent, type SurgeGauge, type SurgeSource,
} from '../../../bases/city-expansion/elemental-ultimate-surge/index.ts'
import type * as THREE from 'three'
import type { BaseHero } from '../../../bases/hero/index.ts'
import { getSettings } from '../../../game/settings.ts'
import { DefenseArena } from '../arena-defense.ts'
import { onPhone } from '../host.ts'
import type { Adapter, Stage, Tier } from '../types.ts'
import { ACT_KEYS } from '../controls.ts'

/** Blows further apart than this (s) are not in a row. */
const ROW = 1.5
const SOUND = { flame: 'boom', tide: 'wave', stone: 'quake', gale: 'thump' } as const

export class SurgeAdapter implements Adapter {
  readonly id = 'surge-ultimates'
  readonly surge: ElementalSurge
  readonly vfx: FactionUltimatesVfx
  private readonly stage: Stage
  private readonly gauge: SurgeGauge | null
  private body: { of: BaseHero; show: SurgeBody } | null = null
  private row = 0
  private sinceBlow = 9
  private dived = false

  constructor(stage: Stage) {
    this.stage = stage
    const { arena, links, hero } = stage
    this.surge = new ElementalSurge(arena.faction)
    // (it only ever adds and takes away: a group will do)
    this.vfx = new FactionUltimatesVfx(stage.root as unknown as THREE.Scene, { ground: (x, z) => arena.ground(x, z), tier: stage.tier, fx: arena.pools?.fx, smoke: arena.pools?.smoke })
    this.gauge = arena.hud
      ? createSurgeGauge({ faction: arena.faction, parent: arena.hud, onUnleash: () => this.unleash(), keyHint: ACT_KEYS.surge.label, reduceMotion: getSettings().reduceMotion })
      : null
    this.gauge?.setVisible(true)
    if (hero && this.gauge && onPhone()) {
      // (its own place on a phone is in the middle, over the hero: here it stands beside the fists' buttons)
      const { style } = this.gauge.root
      style.setProperty('--ebus-left', 'auto')
      style.setProperty('--ebus-right', 'calc(env(safe-area-inset-right, 0px) + 164px)')
      style.setProperty('--ebus-shift', '0')
    }
    links.deed = (source, combo, foes) => this.did(source, combo, foes)
    if (!hero) return
    links.surging = () => this.surge.busy
    hero.before.add(this.pose)
  }

  private did(source: SurgeSource, combo?: number, foes?: number): void {
    this.surge.did(source, { combo, foes })
  }

  unleash(): boolean {
    const { arena, hero } = this.stage
    const { me } = arena
    if (!me || arena.held() || hero?.manning) return false
    if (!hero || !(arena instanceof DefenseArena)) return this.surge.unleash(me)
    const { space } = arena.defense.walls
    const top = (x: number, z: number): number => space.floorAt(x, z, space.plan.height + 1)
    const free = (x: number, z: number): boolean => z > arena.gateFace + 1.5 && z < 92 && Math.abs(x) < 50 && top(x, z) < 0.3 && !space.solidAt(x, 0.6, z)
    const world = { top, free }
    // (up on the wall it is spent on a leap or not at all: nothing down there would feel it)
    if (space.isUp(me.y) && !planDescent(me, me.yaw, world)) {
      if (this.surge.meter.ready) this.stage.say('Face the gate road to leap down on them.')
      return false
    }
    const went = this.surge.unleash(me, world)
    if (went && this.surge.descent) this.stage.say('Raise the portcullis when you want to come back in.')
    return went
  }

  update(dt: number): void {
    const { arena, links, hero } = this.stage
    const { me } = arena
    this.sinceBlow += dt
    this.listen()
    if (!me) {
      if (this.surge.busy) this.surge.reset()
      this.dived = false
    } else {
      if (this.stage.pressed('surge')) this.unleash()
      const { serial } = this.surge
      for (const e of this.surge.step(dt, arena.foes, me)) {
        if (e.kind === 'blast') {
          this.vfx.blast(e.blast, e.late)
          arena.sound(SOUND[e.blast.faction], 1.3, me)
          // (in a match the game's own shake has the camera)
          links.impact?.(hero ? 'slam' : 'finisher', { x: e.blast.x, y: e.blast.y + 0.4, z: e.blast.z, faction: e.blast.faction, mine: true })
        } else if (e.kind === 'hit') arena.hurt(e.id, { damage: e.damage, pushX: e.pushX, pushZ: e.pushZ, lift: hero ? e.lift : 0, stun: e.stun })
        else if (e.kind === 'draw' && dt > 0) arena.draw(e.id, e.dx / dt, e.dz / dt)
      }
      const dive = this.surge.diving()
      if (dive) {
        hero?.put(dive.at.x, dive.at.y, dive.at.z, dive.vy)
        this.dived = true
      } else if (this.dived) {
        this.dived = false
        hero?.put(me.x, hero.floor(me.x, me.z), me.z, 0)
      }
      if (this.surge.gathered > 0 && serial === this.surge.serial) this.vfx.gather(this.surge.faction, me.x, me.y, me.z, me.yaw, this.surge.gathered, dt)
    }
    this.vfx.update(dt)
    this.gauge?.setVisible(!!me && !hero?.manning)
    this.gauge?.update({ share: this.surge.meter.share, busy: this.surge.busy })
  }

  /** What happened in a match; the raid's fists and guard tell of themselves. */
  private listen(): void {
    const { arena, hero } = this.stage
    const mine = arena.me?.id
    let struck = false
    let last = false
    for (const s of arena.signals) {
      if (s.type === 'felled') this.did('blow', 1, s.count)
      else if (s.type === 'struck' && !s.mine) {
        this.surge.meter.engage()
        if (!hero) this.row = 0
      } else if (hero) continue
      else if (s.type === 'struck') struck = true
      else if (s.type === 'finisher') last ||= s.who === mine
      else if (s.type === 'parry' && s.who === mine) this.did(s.perfect ? 'perfectParry' : 'parry')
      else if (s.type === 'flip' && s.who === mine) this.did('flip')
      else if (s.type === 'stagger' && s.who === mine) this.surge.interrupt()
    }
    if (!struck) return
    this.row = this.sinceBlow < ROW ? this.row + 1 : 1
    this.sinceBlow = 0
    this.did(last ? 'finisher' : 'blow', this.row)
  }

  private readonly pose = (hero: BaseHero): void => {
    if (this.body?.of !== hero) {
      this.body?.show.release()
      this.body = { of: hero, show: new SurgeBody(hero.captain, hero.state) }
    }
    this.body.show.update(this.surge)
  }

  setTier(tier: Tier): void {
    this.vfx.setTier(tier)
  }

  dispose(): void {
    const { hero, links } = this.stage
    hero?.before.delete(this.pose)
    this.body?.show.release()
    this.body = null
    delete links.deed
    delete links.surging
    this.surge.reset()
    this.gauge?.destroy()
    this.vfx.dispose()
  }
}
