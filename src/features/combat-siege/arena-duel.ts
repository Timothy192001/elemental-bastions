// A one-on-one match of the running game. It is only read: what the fighters did is worked out from the counters the game
// keeps for its own animator, and the one thing sent back is `hurtFighter`, the way every blow in the game goes.
import * as THREE from 'three'
import type { Cue } from '../../game/element-sfx.ts'
import { COMBOS, COMBO_LAST } from '../../game/combo.ts'
import { heightAt } from '../../game/terrain.ts'
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import { hasOwnSurge, isDuel, isTier, type GameFighter, type GameLike } from './host.ts'
import type { Arena, Blow, Fighter, HeroAttack, Signal, Tier } from './types.ts'

/** A shove this strong (m/s) floors a fighter (`REACT.down`); ours never does, so nobody loses their feet to it. */
const SHOVE = 12

interface Seen extends Fighter {
  hits: number
  staggers: number
  parries: number
  /** the finisher of the chain under way has been told of */
  told: boolean
  flipping: boolean
}

export class DuelArena implements Arena {
  readonly kind = 'duel'
  readonly scene: THREE.Scene
  readonly hud: HTMLElement | null
  readonly faction: FactionId
  readonly ownSurge: boolean
  readonly signals: Signal[] = []
  readonly shields: ((a: HeroAttack) => number)[] = []
  readonly foes: Fighter[] = []
  readonly pools: Arena['pools']
  me: Seen | null = null
  private readonly game: GameLike
  private readonly mode: string
  private readonly player: GameFighter
  private readonly seen = new Map<number, Seen>()

  private constructor(game: GameLike, player: GameFighter) {
    this.game = game
    this.mode = game.mode.id
    this.player = player
    this.scene = game.scene
    this.hud = game.hud ?? null
    this.pools = game.fx && game.smokeFx ? { fx: game.fx, smoke: game.smokeFx } : null
    this.faction = toFaction(player.bendEl ?? player.faction)
    this.ownSurge = hasOwnSurge(this.mode)
    this.read()
    this.signals.length = 0
  }

  /** The match under way, or null when it is not one against one (or there is none). */
  static find(game: GameLike | null): DuelArena | null {
    if (!game || !isDuel(game.mode.id) || (game.phase !== 'play' && game.phase !== 'intro')) return null
    const player = game.fighters.find((f) => f.role === 'player')
    return player ? new DuelArena(game, player) : null
  }

  valid(): boolean {
    const g = this.game
    return g.mode.id === this.mode && g.scene === this.scene && (g.phase === 'play' || g.phase === 'intro') && g.fighters.includes(this.player)
  }

  held(): boolean {
    const g = this.game
    return g.phase !== 'play' || !!g.paused || !!g.overlayOpen?.()
  }

  tier(): Tier {
    const t = this.game.readTier?.() ?? this.game.perf?.tier
    return isTier(t) ? t : 'medium'
  }

  read(dt = 0): void {
    this.game.look?.(dt)
    this.signals.length = 0
    this.foes.length = 0
    for (const f of this.game.fighters) {
      let s = this.seen.get(f.id)
      if (!s) {
        s = { id: f.id, faction: toFaction(f.bendEl ?? f.faction), x: 0, y: 0, z: 0, yaw: 0, r: 0.5, alive: true, hits: f.hitsN, staggers: f.staggersN, parries: f.parries, told: true, flipping: f.mv.flipT >= 0 }
        this.seen.set(f.id, s)
      }
      s.faction = toFaction(f.bendEl ?? f.faction)
      s.x = f.x
      s.z = f.z
      s.y = heightAt(f.x, f.z) + f.mv.y
      s.yaw = f.yaw
      s.r = f.radius
      s.alive = f.alive
      if (f === this.player) this.me = s
      else this.foes.push(s)
      this.tell(f, s)
    }
  }

  private tell(f: GameFighter, s: Seen): void {
    const out = this.signals
    // (the counters begin again with a round)
    if (f.hitsN > s.hits) out.push({ type: 'struck', who: f.id, mine: f !== this.player })
    if (f.staggersN > s.staggers) out.push({ type: 'stagger', who: f.id })
    // (Trial 2 knows one kind of parry, and it is the tight one)
    if (f.parries > s.parries) out.push({ type: 'parry', who: f.id, perfect: this.mode === 'trial2' || !!f.grd?.perfect })
    s.hits = f.hitsN
    s.staggers = f.staggersN
    s.parries = f.parries

    const mine = f.role === 'player'
    const step = mine ? f.combo.step : f.swing >= 0 ? f.swingStep : -1
    const t = mine ? f.combo.t : f.swing
    if (step !== COMBO_LAST) s.told = false
    else if (!s.told && t >= COMBOS[f.bendEl][COMBO_LAST].hitAt) {
      s.told = true
      out.push({ type: 'finisher', who: f.id })
    }

    const flipping = f.mv.flipT >= 0
    if (flipping && !s.flipping) out.push({ type: 'flip', who: f.id, dir: f.mv.flipDir })
    if (!flipping && s.flipping && f.mv.grounded) out.push({ type: 'flip-landed', who: f.id })
    // (one that ends in the air has still to come down)
    s.flipping = flipping || (s.flipping && !f.mv.grounded)
  }

  ground(x: number, z: number): number {
    return heightAt(x, z)
  }

  private fighter(id: number): GameFighter | undefined {
    return this.game.fighters.find((f) => f.id === id && f.alive)
  }

  hurt(id: number, b: Blow): void {
    const v = this.fighter(id)
    if (!v) return
    const x = b.pushX ?? 0
    const z = b.pushZ ?? 0
    const push = Math.hypot(x, z)
    const from = push > 0 ? { x: v.x - x / push, z: v.z - z / push } : null
    this.game.hurtFighter(v, this.player, { damage: b.damage * OWN_BLOW, burn: 0, burnDps: 0, slow: 0, knock: Math.min(SHOVE, push) }, from, true)
  }

  draw(id: number, vx: number, vz: number): void {
    const v = this.fighter(id)
    if (!v) return
    if (this.game.pull) return this.game.pull(vx, vz)
    v.kx = vx
    v.kz = vz
  }

  limb(id: number, i: number, out: THREE.Vector3): boolean {
    return this.game.fighters.find((f) => f.id === id)?.figure?.anim?.animator?.limbEnd(i, out) ?? false
  }

  sound(cue: Cue, size: number): void {
    this.game.audio?.element?.(cue, size)
  }

  dispose(): void {
    this.shields.length = 0
    this.seen.clear()
    this.game.drop?.()
  }
}

/** A plain blow in Trial 2 (`FIGHT.punch.damage`), of its 220 health: an ultimate takes a sixth of a round. */
const OWN_BLOW = 7
