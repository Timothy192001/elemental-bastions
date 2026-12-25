// Arena floor reactions: where two sides' elements clash in an arena fight (1v1, 2v2, 3v3) the floor round it answers in
// both of them for two or three seconds: ember vents, water ripples, cracked slabs, gusts. To look at only: it hurts, slows
// and stops nobody, and there is nothing of it on the page. See README.md.
import { LOAD_SHED } from '../../game/frame-budget.ts'
import { GroundDecals } from '../../game/ground-decals.ts'
import { getSettings } from '../../game/settings.ts'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { ArenaFloor, type Ground } from './floor.ts'
import { ClashEar, tierFrom, type Tier } from './rules.ts'
import { ArenaWatch, arenaOn, hearGame, type Land } from './watch.ts'

/** Seconds between two looks at the quality tier. */
const LOOK = 2

const GROUND: Ground = { heightAt: (x, z) => surfaceAt(x, z), clearAt: (x, z) => GroundDecals.clearAt(x, z) }

let live = false
let floor: ArenaFloor | null = null
let watch: ArenaWatch | null = null
let unhear: (() => void) | null = null
let wait = 0
/** the fight's own clock, which does not begin again when the floor's does */
let time = 0
const ear = new ClashEar()

const land: Land = (side, faction, x, z, power) => {
  const met = floor && ear.hear(time, side, faction, x, z, power)
  if (met) floor!.clash(met, LOAD_SHED.share)
}

function end(): void {
  floor?.dispose()
  floor = watch = null
  ear.clear()
}

const tierOf = (ctx: FeatureContext): Tier => tierFrom(ctx.hook<{ tier: string }>('perfInfo').tier)

function begin(ctx: FeatureContext): void {
  watch = ArenaWatch.find(ctx, land)
  if (!watch) return
  unhear ??= hearGame((el, x, y, z, size, fist) => watch?.burst(el, x, y, z, size, fist))
  floor = new ArenaFloor(ctx.scene, GROUND, tierOf(ctx), getSettings().reduceMotion)
  floor.warm(ctx.renderer, ctx.camera, ctx.scene)
  wait = LOOK
  time = 0
}

const plugin: FeaturePlugin & { readonly floor: ArenaFloor | null } = {
  id: 'duel-arena-hazards',
  label: 'Arena floor reactions',

  mount() {
    live = true
    return () => {
      live = false
      end()
      unhear?.()
      unhear = null
    }
  },

  update(ctx, dt) {
    if (!live) return
    if (!arenaOn(ctx)) return end()
    if (!watch) begin(ctx)
    if (!watch || !floor || ctx.paused) return
    time += dt
    if (!watch.update(dt)) return end()
    if ((wait -= dt) <= 0) {
      wait = LOOK
      floor.tier = tierOf(ctx)
    }
    floor.step(dt)
  },

  onModeChange: end,

  /** The floor of the fight that is on, for checks. */
  get floor() {
    return floor
  },
}

export default plugin
