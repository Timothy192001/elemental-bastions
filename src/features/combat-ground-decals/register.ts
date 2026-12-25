// Combat ground decals: every hard blow leaves its faction's mark on the ground for ten to fourteen seconds: Flame a burnt
// ring with coals that cool, Tide shattered ice, Stone a crater and split earth, Gale dust swept into a ring. One-on-one
// matches and City Defense. One pooled mesh, one draw call, nothing on the page. See README.md.
import type { FactionId } from '../../bases/core/index.ts'
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { DuelReader, duelOn, type DuelInfo } from './duel.ts'
import { DecalField } from './field.ts'
import { Painter } from './paint.ts'
import { RaidReader } from './raid.ts'
import type { Tier } from './rules.ts'

/** Rows of the picture painted a frame until it is done: about a millisecond on a computer. */
const ROWS = 4

let painter: Painter | null = null
let field: DecalField | null = null
let duel: DuelReader | null = null
let raid: RaidReader | null = null

function end(): void {
  duel?.dispose()
  field?.dispose()
  duel = raid = field = null
}

const tierOf = (t: string): Tier => (t === 'low' || t === 'medium' ? t : 'high')

function lay(parent: ConstructorParameters<typeof DecalField>[0], tier: string): DecalField {
  painter!.finish()
  return (field = new DecalField(parent, painter!.data, painter!.edge, tierOf(tier), getSettings().reduceMotion))
}

/** The raid that is being fought, or null. */
function raidOf(ctx: FeatureContext): CityDefense | null {
  const r = ctx.mode === 'city' ? ctx.hook<CityDefense | null>('cityRaid') : null
  return r?.group.parent ? r : null
}

function inCity(ctx: FeatureContext, dt: number): void {
  const now = raidOf(ctx)
  if (raid?.raid !== now) end()
  if (!now) return
  if (!raid) {
    const { faction, quality } = ctx.hook<{ faction: FactionId; quality: string }>('cityInfo')
    // (beside the raid, not in it: what it frees by itself is not ours)
    raid = new RaidReader(now, faction, lay(now.group.parent!, quality))
  }
  raid.update()
  field!.step(dt)
}

function inMatch(ctx: FeatureContext, dt: number): void {
  if (!duelOn(ctx)) return end()
  if (ctx.paused) return
  if (!duel) {
    const { active, player, foe } = ctx.hook<DuelInfo>('duelInfo')
    if (!active || !player || !foe) return
    const f = lay(ctx.scene, ctx.hook<{ tier: string }>('perfInfo').tier)
    f.warm(ctx.renderer, ctx.camera, ctx.scene)
    duel = new DuelReader(ctx, f, player, foe)
  }
  if (!duel.update(dt)) return end()
  field!.step(dt)
}

const plugin: FeaturePlugin & { readonly field: DecalField | null } = {
  id: 'combat-ground-decals',
  label: 'Combat ground decals',

  mount() {
    end()
    painter = new Painter()
    return () => {
      end()
      painter = null
    }
  },

  update(ctx, dt) {
    if (!painter) return
    if (!painter.done) painter.rows(ROWS)
    if (ctx.mode === 'city') inCity(ctx, dt)
    else inMatch(ctx, dt)
  },

  onModeChange() {
    end()
  },

  /** What lies on the ground now, for checks. */
  get field() {
    return field
  },
}

export default plugin
