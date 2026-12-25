// Reads the arena fight that is on, whatever its size: where an element lands is told from the health each fighter loses
// (everybody is known by their number and their side by their element, so 1v1, 2v2 and 3v3 are read alike) and from the
// game's one place for element bursts, so that a move that misses counts too. Nothing of the fight is changed.
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import type { ElementId } from '../../game/elements.ts'
import { impacts, type ImpactVisuals } from '../../game/impact-visuals.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext } from '../types.ts'
import { CLASH, blowPower, burstPower, type Side } from './rules.ts'

const MODES: ReadonlySet<string> = new Set(['duel', 'trial', 'trial2'])
const PHASES: ReadonlySet<string> = new Set(['intro', 'play', 'ending'])
/** Is there an arena fight? (cheap: asked every frame) */
export const arenaOn = (ctx: FeatureContext): boolean => MODES.has(ctx.mode) && PHASES.has(ctx.phase)

/** Told of an element that lands. */
export type Land = (side: Side, faction: FactionId, x: number, z: number, power: number) => void
type Burst = (el: ElementId, x: number, y: number, z: number, size: number, fist: boolean) => void

/** Hears every element burst until the returned call; the game's own is called first and unchanged. Put on once for the whole
 *  visit: put on and off with each match, listeners laid over one another would not all come off again. */
export function hearBursts(on: ImpactVisuals | null, tell: Burst): () => void {
  if (!on) return () => undefined
  const had = Object.prototype.hasOwnProperty.call(on, 'blast')
  const own = on.blast
  let deaf = false
  const mine: ImpactVisuals['blast'] = (el, x, y, z, size, flash = 1) => {
    own.call(on, el, x, y, z, size, flash)
    if (!deaf) tell(el, x, y, z, size, flash < 1)
  }
  on.blast = mine
  return () => {
    deaf = true
    if (on.blast !== mine) return
    if (had) on.blast = own
    else delete (on as Partial<ImpactVisuals>).blast
  }
}

export const hearGame = (tell: Burst): (() => void) => hearBursts(impacts(), tell)

interface Spot { id: number; f: ElementId; x: number; z: number }
interface Body { hp: number; most: number }

/** Seconds between two looks at everybody's health. */
const EVERY = 0.1

export class ArenaWatch {
  private readonly ctx: FeatureContext
  private readonly land: Land
  private readonly me: number
  private readonly element: ElementId
  private readonly mine: FactionId
  private theirs: FactionId | null = null
  private readonly all = new Map<number, Body>()
  private wait = 0

  private constructor(ctx: FeatureContext, land: Land, me: number) {
    this.ctx = ctx
    this.land = land
    this.me = me
    this.element = ctx.element
    this.mine = toFaction(ctx.element)
  }

  /** The fight that is on, or null while it is still being set up. */
  static find(ctx: FeatureContext, land: Land): ArenaWatch | null {
    const { active, player } = ctx.hook<{ active: boolean; player?: { id: number } }>('duelInfo')
    return active && player ? new ArenaWatch(ctx, land, player.id) : null
  }

  /** A burst of the game's. (The foes' element is theirs; any other is the player's side's.) */
  burst(el: ElementId, x: number, y: number, z: number, size: number, fist: boolean): void {
    if (y - surfaceAt(x, z) > CLASH.high) return
    const f = toFaction(el)
    this.land(f === this.theirs ? 1 : 0, f, x, z, burstPower(size, fist))
  }

  /** False: this fight is over, or another one has begun. */
  update(dt: number): boolean {
    if ((this.wait -= dt) > 0) return true
    this.wait = EVERY
    const { ctx } = this
    const { active, player } = ctx.hook<{ active: boolean; player?: { id: number; x: number; z: number; hp: number } }>('duelInfo')
    if (!active || player?.id !== this.me || ctx.element !== this.element) return false
    const spots = ctx.hook<Spot[]>('fighterSpots')
    for (const s of spots) if (s.f !== this.element) this.theirs = toFaction(s.f)
    this.look(this.me, 0, player.x, player.z, player.hp)
    for (const s of spots) {
      const u = ctx.hook<{ hp: number } | null>('unit', s.id)
      if (u) this.look(s.id, s.f === this.element ? 0 : 1, s.x, s.z, u.hp)
    }
    return true
  }

  /** One fighter's health now: what is gone was taken by the other side's element. */
  private look(id: number, side: Side, x: number, z: number, hp: number): void {
    const b = this.all.get(id)
    if (!b) return void this.all.set(id, { hp, most: hp })
    const lost = b.hp - hp
    b.hp = hp
    b.most = Math.max(b.most, hp)
    const by = side === 0 ? this.theirs : this.mine
    if (lost > 0 && by) this.land(side === 0 ? 1 : 0, by, x, z, blowPower(lost / Math.max(1, b.most)))
  }
}
