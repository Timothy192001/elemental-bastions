// Elemental Combo Chains. In a match the game's own five-blow chains stay as they are and their last blow gets the element's
// finisher to look at. In the raid, where the hero had no fists at all, the chain is theirs: strike, strike, finisher.
import * as THREE from 'three'
import type { FactionId } from '../../../bases/core/index.ts'
import type { BaseHero } from '../../../bases/hero/index.ts'
import { ComboBody, ComboChain, ElementalFinishers, FINISHERS, finisherHits, strikeHits, type ChainStrike } from '../../../bases/city-expansion/elemental-combo-chains/index.ts'
import type { Adapter, Fighter, Stage, Tier } from '../types.ts'

/** A foe this near is turned to as a strike begins (m). */
const AIM = 4.5
/** How far a strike throws, at the chain's own measure (m/s). */
const KNOCK = 5

interface Cast { faction: FactionId; x: number; z: number; yaw: number; was: number; age: number; damage: number; knock: number; met: Set<number> }

const LIMBS = ['foot_l', 'foot_r', 'hand_l', 'hand_r'] as const

export class ComboAdapter implements Adapter {
  readonly id = 'combo-chains'
  readonly finishers: ElementalFinishers
  readonly chain: ComboChain
  private readonly stage: Stage
  private readonly casts: Cast[] = []
  private readonly hand = new THREE.Vector3()
  private body: { of: BaseHero; show: ComboBody } | null = null
  private worth = 1

  constructor(stage: Stage) {
    this.stage = stage
    const { arena, links } = stage
    this.finishers = new ElementalFinishers(stage.root, { ground: (x, z) => arena.ground(x, z), tier: stage.tier })
    this.chain = new ComboChain(arena.faction)
    if (!stage.hero) return
    links.striking = () => this.chain.striking
    stage.hero.before.add(this.pose)
  }

  update(dt: number): void {
    this.finishers.update(dt)
    if (this.stage.hero) this.raid(dt)
    else this.match()
  }

  private match(): void {
    const { arena } = this.stage
    for (const s of arena.signals) {
      if (s.type !== 'finisher') continue
      const f = s.who === arena.me?.id ? arena.me : arena.foes.find((o) => o.id === s.who)
      if (f) this.finishers.cast(f.faction, f.x, f.z, f.yaw, arena.limb(f.id, 3, this.hand) ? this.hand : null, 0)
    }
  }

  // ---- the raid ----

  private raid(dt: number): void {
    const { arena, links } = this.stage
    const seat = this.stage.hero!
    const { me } = arena
    const able = seat.afield && !links.surging?.()
    this.stage.offer('strike', able)
    if (!able || !me) this.chain.interrupt()
    else {
      if (this.stage.pressed('strike') && !links.guarding?.()) this.chain.press()
      for (const e of this.chain.step(dt, links.flip?.() ?? null)) {
        if (e.kind === 'flip-cancel') links.letGoOfFlip?.()
        else if (e.kind === 'strike') {
          this.worth = links.counter?.() ?? 1
          const near = nearest(arena.foes, me, AIM)
          if (near) seat.face(Math.atan2(near.x - me.x, near.z - me.z))
          links.ribbon?.(me.id, me.faction, 'finisher', e.strike.limb)
        } else if (e.kind === 'hit') this.lands(e.strike, e.finisher, e.index, e.late, me)
        else if (e.kind === 'end') links.ribbonEnd?.(me.id)
      }
    }
    for (let i = this.casts.length - 1; i >= 0; i--) {
      const c = this.casts[i]
      this.sweep(c)
      c.was = c.age
      c.age += dt
      if (c.was > FINISHERS[c.faction].run) this.casts.splice(i, 1)
    }
  }

  private lands(s: ChainStrike, finisher: boolean, index: number, late: number, me: Fighter): void {
    const { arena, links } = this.stage
    if (finisher) {
      const at = arena.limb(me.id, LIMBS.indexOf(s.limb), this.hand) ? this.hand : null
      this.finishers.cast(this.chain.faction, me.x, me.z, me.yaw, at, late)
      this.casts.push({ faction: this.chain.faction, x: me.x, z: me.z, yaw: me.yaw, was: -1, age: late, damage: s.damage * this.worth, knock: s.knock, met: new Set() })
      links.impact?.('finisher', { x: at?.x ?? me.x, y: at?.y ?? me.y + 1, z: at?.z ?? me.z, faction: me.faction, mine: true })
      arena.sound('crack', 1, me)
      return
    }
    let met = 0
    for (const f of arena.foes) {
      const dx = f.x - me.x
      const dz = f.z - me.z
      if (!strikeHits(s, me.yaw, dx, dz, f.r)) continue
      met++
      this.push(f, dx, dz, s.damage * this.worth, s.knock)
      links.impact?.('strike', { x: f.x, y: f.y + 1.2, z: f.z, faction: me.faction, mine: true })
    }
    arena.sound(met ? 'thump' : 'blade', met ? 0.8 : 0.5, me)
    if (met) links.deed?.('blow', index + 1, met)
  }

  /** A finisher's blow runs out over the ground: whoever its front passes in this tick. */
  private sweep(c: Cast): void {
    const { arena, links } = this.stage
    let met = 0
    for (const f of arena.foes) {
      const dx = f.x - c.x
      const dz = f.z - c.z
      // (whoever is thrown ahead of the front is passed by it again)
      if (c.met.has(f.id) || !finisherHits(c.faction, c.yaw, dx, dz, c.was, c.age, f.r)) continue
      c.met.add(f.id)
      met++
      this.push(f, dx, dz, c.damage, c.knock)
    }
    if (met) links.deed?.('finisher', 3, met)
  }

  private push(f: Fighter, dx: number, dz: number, damage: number, knock: number): void {
    const d = Math.hypot(dx, dz) || 1
    this.stage.arena.hurt(f.id, { damage, pushX: (dx / d) * KNOCK * knock, pushZ: (dz / d) * KNOCK * knock, stun: 0.25 })
  }

  /** Before the body is posed: the strike's clip, and the step it takes. */
  private readonly pose = (hero: BaseHero): void => {
    if (this.body?.of !== hero) {
      this.body?.show.release()
      this.body = { of: hero, show: new ComboBody(hero.captain, hero.state) }
    }
    const { show } = this.body
    show.update(this.chain)
    const { left, ahead } = show.step
    if (!left && !ahead) return
    const yaw = hero.root.rotation.y
    this.stage.hero!.shift(Math.sin(yaw) * ahead + Math.cos(yaw) * left, Math.cos(yaw) * ahead - Math.sin(yaw) * left)
  }

  setTier(tier: Tier): void {
    this.finishers.setTier(tier)
  }

  dispose(): void {
    this.stage.hero?.before.delete(this.pose)
    this.body?.show.release()
    this.body = null
    this.casts.length = 0
    delete this.stage.links.striking
    this.finishers.dispose()
  }
}

export function nearest(foes: readonly Fighter[], me: { x: number; z: number }, within: number): Fighter | null {
  let best: Fighter | null = null
  for (const f of foes) {
    const d = Math.hypot(f.x - me.x, f.z - me.z) - f.r
    if (d < within) [best, within] = [f, d]
  }
  return best
}
