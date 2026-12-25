// A one-on-one match (Duel, Trial, Trial 2): a mark where an element bursts near the ground, and at the feet of whoever
// loses health to a blow. The match is only looked at: `duelInfo` tells of the two, and the game's one place for element
// bursts (`impact-visuals.ts`) is listened to while the match lasts.
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import type { ElementId } from '../../game/elements.ts'
import { GroundDecals } from '../../game/ground-decals.ts'
import { impacts, type ImpactVisuals } from '../../game/impact-visuals.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext } from '../types.ts'
import type { DecalField, Floor } from './field.ts'
import { LEAST, blowRadius, burstRadius } from './rules.ts'

interface Side { id: number; x: number; z: number; hp: number; alive: boolean; maxHp?: number }
export interface DuelInfo { active: boolean; player?: Side; foe?: Side }

const MODES: ReadonlySet<string> = new Set(['duel', 'trial', 'trial2'])
/** Is there a match for us? (cheap: asked every frame) */
export const duelOn = (ctx: FeatureContext): boolean => MODES.has(ctx.mode) && (ctx.phase === 'intro' || ctx.phase === 'play' || ctx.phase === 'ending')

/** Seconds between two looks at the match. */
const EVERY = 0.1
/** A burst higher than this over the ground leaves no mark there (m). */
const HIGH = 2.4

export const FIELD: Floor = { heightAt: surfaceAt, clearAt: (x, z) => GroundDecals.clearAt(x, z) }

/** Hears every element burst until `off`; the game's own is called first and unchanged. */
export function hearBursts(on: ImpactVisuals | null, tell: (el: ElementId, x: number, y: number, z: number, size: number, fist: boolean) => void): () => void {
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
    // (somebody may have listened over us: then this one only passes on)
    if (on.blast !== mine) return
    if (had) on.blast = own
    else delete (on as Partial<ImpactVisuals>).blast
  }
}

export class DuelReader {
  private readonly ctx: FeatureContext
  private readonly field: DecalField
  private readonly foeId: number
  private readonly meId: number
  private readonly element: ElementId
  private readonly theirs: FactionId
  private readonly off: () => void
  private mine: number
  private foes: number
  private wait = 0

  constructor(ctx: FeatureContext, field: DecalField, me: Side, foe: Side) {
    this.ctx = ctx
    this.field = field
    this.meId = me.id
    this.foeId = foe.id
    this.mine = me.hp
    this.foes = foe.hp
    this.element = ctx.element
    this.theirs = toFaction(ctx.hook<{ id: number; f: ElementId }[]>('fighterSpots').find((s) => s.id === foe.id)?.f ?? ctx.element)
    this.off = hearBursts(impacts(), (el, x, y, z, size, fist) => {
      if (size >= 0.3 && y - surfaceAt(x, z) < HIGH) field.add(toFaction(el), x, z, burstRadius(size, fist), FIELD)
    })
  }

  /** False: this match is over, or another one has begun. */
  update(dt: number): boolean {
    if ((this.wait -= dt) > 0) return true
    this.wait = EVERY
    const { ctx } = this
    const { active, player, foe } = ctx.hook<DuelInfo>('duelInfo')
    if (!active || player?.id !== this.meId || foe?.id !== this.foeId || ctx.element !== this.element) return false
    this.blow(this.mine - player.hp, ctx.player()?.maxHp ?? 100, player, this.theirs)
    this.blow(this.foes - foe.hp, foe.maxHp ?? 100, foe, toFaction(this.element))
    this.mine = player.hp
    this.foes = foe.hp
    return true
  }

  private blow(lost: number, most: number, on: Side, by: FactionId): void {
    const share = lost / Math.max(1, most)
    if (share >= LEAST) this.field.add(by, on.x, on.z, blowRadius(share), FIELD)
  }

  dispose(): void {
    this.off()
  }
}
