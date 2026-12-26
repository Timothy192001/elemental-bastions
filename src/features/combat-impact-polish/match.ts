// What a match tells of itself. One on one the game knocks the picture and marks the page as a blow lands; in a base siege
// it strikes through `Stage3`, and what is thrown there flies and ends in the siege's own lists. Nothing here changes any of
// it: each method runs as it always did, and then this says what has just happened.
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import { Stage3 } from '../../bases/integration/stage3/index.ts'
import { SiegeTurretVisuals } from '../../bases/siege/turrets-visuals/index.ts'
import { AudioBus, type SoundSpot } from '../../game/audio.ts'
import { COMBO_LAST } from '../../game/combo.ts'
import type { Cue } from '../../game/element-sfx.ts'
import type { ElementId } from '../../game/elements.ts'
import { GameFeel } from '../../game/feel.ts'
import { HitConfirm } from '../../game/hit-confirm.ts'
import { KICK, type HitTier } from '../../game/hit-feel.ts'
import { chargeNow } from '../../game/hold-charge.ts'
import { impacts } from '../../game/impact-visuals.ts'
import { powerBoost } from '../../game/move-power.ts'
import { ReactionWords } from '../../game/reaction-words.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext } from '../types.ts'
import { BURST, CAP, Held, THROWN, newHit, sizeOf, wayOf, type Fight, type Hit, type Moment } from './rules.ts'
import { around } from './wrap.ts'

export interface EarHost {
  /** the fight there is now, or null */
  readonly fight: Fight | null
  /** the player's own faction */
  readonly mine: FactionId
  tell(m: Moment, f: FactionId, at: Hit, size?: number): void
  /** something of ours threw: the game goes on without us */
  fail(e: unknown): void
}

/** The skin is this far in front of the middle of a body, and a blow lands this high (m): on the chest. */
export const SKIN = 0.35
export const CHEST = 1.32
/** the game's mark and the word of a parry stand this high over the ground (hit-confirm.ts, reaction-words.ts) */
const MARK = 1.2
const WORD = 2.4
const hard = (t: HitTier): boolean => t === 'heavy' || t === 'finisher'

/** What the siege's world keeps of a bolt in the air. (Its own business: the test holds it to the names in there.) */
interface Bolt { readonly ax: number; readonly az: number; readonly bx: number; readonly by: number; readonly bz: number; readonly t: number; readonly time: number; readonly f: FactionId }
interface SiegeNow { readonly o: { readonly attacker: FactionId; readonly defender: FactionId; readonly player?: 'attacker' | 'defender' } }

export class MatchEar {
  private readonly ctx: FeatureContext
  private readonly host: EarHost
  private readonly offs: readonly (() => void)[]
  private readonly at = newHit()
  private readonly way = { x: 0, z: 1 }
  /** how long the move was held whose blow lands now */
  readonly held = new Held()
  private tier: HitTier | null = null
  private foe: FactionId | null = null

  constructor(ctx: FeatureContext, host: EarHost) {
    this.ctx = ctx
    this.host = host
    const ear = this
    const say = (what: () => void): void => {
      try {
        what()
      } catch (e) {
        host.fail(e)
      }
    }
    const bursts = impacts()
    this.offs = [
      // every knock of the picture says which way a blow went ...
      around(GameFeel.prototype, 'kick', (own, on) => function (this: GameFeel, right: number, up: number, m: number) {
        own.call(this, right, up, m)
        if (on() && host.fight) wayOf(ear.yaw, right, up, KICK.dip, ear.way)
      }),
      // ... this one how hard the player's was, and the mark on the page where it landed
      around(GameFeel.prototype, 'onHit', (own, on) => function (this: GameFeel, tier: HitTier, right: number, up: number, k?: { shake: number; stop: number }) {
        own.call(this, tier, right, up, k)
        if (on()) ear.tier = tier
      }),
      around(HitConfirm.prototype, 'show', (own, on) => function (this: HitConfirm, kind: Parameters<HitConfirm['show']>[0], x: number, y: number, z: number) {
        own.call(this, kind, x, y, z)
        if (on()) say(() => ear.landed(kind === 'block', x, y, z))
      }),
      around(GameFeel.prototype, 'onPlayerHurt', (own, on) => function (this: GameFeel, tier: HitTier, right: number, up: number) {
        own.call(this, tier, right, up)
        if (on()) say(() => ear.taken(tier))
      }),
      around(ReactionWords.prototype, 'show', (own, on) => function (this: ReactionWords, word: string, colour: number, x: number, y: number, z: number) {
        own.call(this, word, colour, x, y, z)
        if (on() && (word === 'PARRY' || word === 'PERFECT PARRY')) say(() => ear.parried(x, y, z))
      }),
      // (on the game's own one and not on its class: three others listen there, and what stands behind them is never asked)
      bursts ? around(bursts, 'blast', (own, on) => (el, x, y, z, size, flash) => {
        own.call(bursts, el, x, y, z, size, flash)
        // (a small flash is a fist's, and that blow is told already, or that of a move that slams the ground: it has rings)
        if (on() && !(flash! < 1)) say(() => ear.burst(el, x, z, size))
      }) : () => undefined,
      around(AudioBus.prototype, 'element', (own, on) => function (this: AudioBus, cue: Cue, size?: number, at?: SoundSpot, delay?: number) {
        own.call(this, cue, size, at, delay)
        if (on()) say(() => ear.thrown(cue, size ?? 1, at))
      }),
      around(Stage3.prototype, 'strike', (own, on) => function (this: Stage3, t: Parameters<Stage3['strike']>[0], damage: number, knock: number, x: number, z: number, stun = 0) {
        const id = typeof t === 'number' ? t : t.id
        const s = on() ? this.targets().find((q) => q.id === id) : undefined
        // (read now: the blow may be their last, and the list is made anew)
        const [tx, tz, r, thing] = s ? [s.x, s.z, s.r, s.thing] : [0, 0, 0, false]
        const met = own.call(this, t, damage, knock, x, z, stun)
        if (met && s) say(() => ear.struck(tx, tz, r, thing, x, z, stun))
        return met
      }),
      around(SiegeTurretVisuals.prototype, 'impact', (own, on) => function (this: SiegeTurretVisuals, kind: FactionId, x: number, y: number, z: number, blast?: number, nx?: number, ny?: number, nz?: number) {
        own.call(this, kind, x, y, z, blast, nx, ny, nz)
        if (on()) say(() => ear.lands('shot', kind, x, y, z, 0, 0, 1))
      }),
      // (every frame: nothing is made here)
      around(Stage3.prototype, 'draw', (own, on) => function (this: Stage3, dt: number, camera: Parameters<Stage3['draw']>[1], playing: boolean, shadow: Parameters<Stage3['draw']>[3]) {
        if (on() && dt > 0) {
          try {
            ear.bolts(this, dt)
          } catch (e) {
            host.fail(e)
          }
        }
        own.call(this, dt, camera, playing, shadow)
      }),
    ]
  }

  /** The way the camera looks (radians, 0 = +Z). */
  private get yaw(): number {
    const e = this.ctx.camera.matrixWorld.elements
    return Math.atan2(-e[8], -e[10])
  }

  /** Whom the player is up against. Kept until the match is over. */
  private other(): FactionId | null {
    if (this.foe) return this.foe
    if (this.host.fight === 'siege') {
      const o = this.ctx.hook<SiegeNow | null>('siegeMatch')?.o
      return (this.foe = o ? (o.player === 'defender' ? o.attacker : o.defender) : null)
    }
    const { foe } = this.ctx.hook<{ foe?: { id: number } }>('duelInfo')
    const el = foe && this.ctx.hook<{ id: number; f: ElementId }[]>('fighterSpots').find((q) => q.id === foe.id)?.f
    return (this.foe = el ? toFaction(el) : null)
  }

  /** Fills the hit in: on the skin of a body at (x, z), on the side the blow came from. */
  private body(x: number, y: number, z: number, floor: number, skin = SKIN): Hit {
    const { at, way } = this
    at.x = x - way.x * skin
    at.y = y
    at.z = z - way.z * skin
    at.nx = way.x
    at.ny = 0
    at.nz = way.z
    at.floor = floor
    at.far = 0
    return at
  }

  // ---- one on one ----

  private landed(blocked: boolean, x: number, y: number, z: number): void {
    const { host, tier } = this
    this.tier = null
    if (blocked || !tier || host.fight !== 'duel') return
    const charge = hard(tier) ? this.held.now(chargeNow.match) : 0
    host.tell(charge > 0 ? 'charged' : hard(tier) ? 'heavy' : 'blow', host.mine, this.body(x, y + CHEST - MARK, z, surfaceAt(x, z)), sizeOf(tier === 'finisher', charge))
  }

  private taken(tier: HitTier): void {
    const { host } = this
    const p = host.fight && this.ctx.player()
    const by = p && this.other()
    if (!p || !by) return
    const floor = surfaceAt(p.x, p.z)
    host.tell(hard(tier) ? 'crushed' : 'taken', by, this.body(p.x, floor + p.y + CHEST, p.z, floor))
  }

  private parried(x: number, y: number, z: number): void {
    const { host } = this
    const p = host.fight && this.ctx.player()
    if (!p) return
    // (the word stands over whoever turned the blow aside)
    const own = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z) < 0.3
    const f = own ? host.mine : this.other()
    if (f) host.tell('parry', f, this.body(x, y + CHEST - WORD, z, surfaceAt(x, z), SKIN + 0.2))
  }

  private burst(el: ElementId, x: number, z: number, size: number): void {
    const { host } = this
    const s = size * powerBoost().blast
    if (host.fight !== 'duel' || !(s >= BURST.least)) return
    const floor = surfaceAt(x, z)
    this.lands('burst', toFaction(el), x, floor + 0.08, z, 0, 1, 0, Math.min(1.4, 0.65 + 0.35 * s))
  }

  /** `at`: the game leaves it out where the player stands. */
  private thrown(cue: Cue, size: number, at?: SoundSpot): void {
    const { host } = this
    const whose = host.fight && size >= CAP.cast ? THROWN[cue] : undefined
    if (!whose) return
    if (!at) host.tell('cast', whose === 'mine' ? host.mine : whose, this.body(0, 0, 0, 0))
    // (a wall of theirs, a few steps ahead: one on one only, for in a siege turrets and their shots have the same sounds; and
    // one that all factions share does not say whose it is from there)
    else if (whose !== 'mine' && host.fight === 'duel') this.lands('cast', whose, at.x, at.y ?? 0, at.z, 0, 1, 0)
  }

  // ---- a base siege ----

  private struck(x: number, z: number, r: number, thing: boolean, fromX: number, fromZ: number, stun: number): void {
    const { host, way } = this
    if (host.fight !== 'siege') return
    const dx = x - fromX
    const dz = z - fromZ
    const d = Math.sqrt(dx * dx + dz * dz)
    way.x = d > 0.01 ? dx / d : 0
    way.z = d > 0.01 ? dz / d : 1
    const last = this.ctx.hook<{ step: number }>('punchInfo').step >= COMBO_LAST
    const heavy = stun > 0 || last
    const charge = heavy && !last ? this.held.now(chargeNow.match) : 0
    const floor = surfaceAt(x, z)
    // (a wall or a turret is struck on its face, not on its middle)
    host.tell(charge > 0 ? 'charged' : heavy ? 'heavy' : 'blow', host.mine, this.body(x, floor + (thing ? 1.4 : CHEST), z, floor, thing ? Math.min(r, Math.max(0, d - 0.6)) : SKIN), sizeOf(last, charge))
  }

  /** A soldier's bolt, or a tower's inside the walls, ends in this frame. */
  private bolts(stage: Stage3, dt: number): void {
    const list = (stage as unknown as { world?: { flying?: readonly Bolt[] } }).world?.flying
    if (!list || this.host.fight !== 'siege') return
    for (let i = 0; i < list.length; i++) {
      const b = list[i]
      if (b.t + dt < b.time) continue
      const dx = b.bx - b.ax
      const dz = b.bz - b.az
      const d = Math.sqrt(dx * dx + dz * dz)
      this.lands('bolt', b.f, b.bx, b.by, b.bz, d > 0.01 ? dx / d : 0, 0, d > 0.01 ? dz / d : 1)
    }
  }

  /** Something thrown comes down at (x, y, z), going along (nx, ny, nz). */
  private lands(m: Moment, f: FactionId, x: number, y: number, z: number, nx: number, ny: number, nz: number, size = 1): void {
    const { at, host } = this
    const p = this.ctx.player()
    at.x = x
    at.y = y
    at.z = z
    at.nx = nx
    at.ny = ny
    at.nz = nz
    at.floor = surfaceAt(x, z)
    at.far = p ? Math.sqrt((x - p.x) * (x - p.x) + (z - p.z) * (z - p.z)) : 99
    host.tell(m, f, at, size)
  }

  // ---- the clock ----

  step(dt: number): void {
    this.held.step(dt, chargeNow.match)
  }

  /** Another match, or none. */
  clear(): void {
    this.foe = this.tier = null
    this.held.clear()
  }

  dispose(): void {
    for (const off of this.offs) off()
  }
}
