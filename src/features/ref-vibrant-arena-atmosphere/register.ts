// A clear, bright day over the base and the one-on-one arenas: pale blue sky, round clouds, rolling green hills, clean turf;
// and where a heavy skill meets the ground, a glowing ring and a burst of stones and sparks. Nothing on the page. README.md.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { LOAD_SHED } from '../../game/frame-budget.ts'
import { GroundDecals } from '../../game/ground-decals.ts'
import { getSettings } from '../../game/settings.ts'
import { around } from '../combat-impact-polish/wrap.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { CityDay, overCitySkies } from './city-day.ts'
import { FieldDay } from './field-day.ts'
import { ImpactGround } from './ground.ts'
import { ImpactField, type Floor } from './impacts.ts'
import { QUIET, tierOf } from './rules.ts'
import { RaidEar, hearMatches, type Tell } from './sources.ts'

/** What is up now, for checks. */
interface Now { readonly field: FieldDay | null; readonly match: ImpactField | null; readonly raid: ImpactField | null; readonly cities: number }

const cities: CityDay[] = []
/** False: it is not among them any more. */
function drop(day: CityDay): boolean {
  const i = cities.indexOf(day)
  if (i >= 0) cities.splice(i, 1)
  return i >= 0
}
let field: FieldDay | null = null
let match: ImpactField | null = null
let raid: ImpactField | null = null
let ear: RaidEar | null = null
let key = ''

const ground = new ImpactGround()
const arena: Floor = { heightAt: ground.sample, clearAt: (x, z) => GroundDecals.clearAt(x, z) }
const inMatch: Tell = (f, x, z, size) => {
  if (key && match) match.add(f, x, z, size, arena, LOAD_SHED.share, getSettings().reduceMotion)
}
const inRaid: Tell = (f, x, z, size) => {
  if (raid && ear) raid.add(f, x, z, size, ear.floor, LOAD_SHED.share, getSettings().reduceMotion)
}

function endRaid(): void {
  raid?.dispose()
  raid = ear = null
}

function cityFrame(ctx: FeatureContext, dt: number): void {
  for (let i = 0; i < cities.length; i++) cities[i].frame()
  if (ctx.mode !== 'city') return endRaid()
  const now = ctx.hook<CityDefense | null>('cityRaid')
  const live = now?.group.parent ? now : null
  if (ear?.raid !== live) endRaid()
  if (!live) return
  if (!ear || !raid) {
    ear = new RaidEar(live)
    // (beside the raid, not in it: what it frees by itself is not ours)
    raid = new ImpactField(live.group.parent!)
    raid.begin(tierOf(ctx.hook<{ quality: string } | null>('cityInfo')?.quality))
  }
  ear.update(inRaid)
  raid.step(dt)
}

function matchFrame(ctx: FeatureContext, dt: number): void {
  // (three words compared, so that nothing is asked for or made in a frame like the last one)
  const { mode, phase } = ctx
  const fresh = QUIET.has(mode) ? '' : mode
  if (fresh !== key || phase !== lastPhase || ctx.element !== lastElement) {
    const begins = fresh !== '' && (fresh !== key || phase === 'intro')
    key = fresh
    lastPhase = phase
    lastElement = ctx.element
    if (fresh) field?.enter(ctx)
    else field?.leave(ctx)
    if (begins) match?.begin(tierOf(ctx.hook<{ tier: string } | null>('perfInfo')?.tier))
    else if (!fresh) match?.clear()
  }
  if (!key) return
  field?.frame(ctx, dt)
  if (!ctx.paused) match?.step(dt)
}
let lastPhase = ''
let lastElement = ''

function mount(ctx: FeatureContext): () => void {
  field = new FieldDay(ctx)
  match = new ImpactField(ctx.scene)
  key = lastPhase = lastElement = ''
  const undo = [
    hearMatches(inMatch, ground.sample),
    overCitySkies(),
    // the base: while it is built, behind its own loading page, so its shaders are compiled with all the others
    around(CityWorld.prototype, 'build', (own, on) => async function (this: CityWorld, rest) {
      const whole = await own.call(this, rest)
      if (!whole || !on()) return whole
      const day = new CityDay(this)
      cities.push(day)
      // a base empties its scene when it is closed: this goes with it, whoever closes it
      day.turf.mesh.addEventListener('removed', () => {
        if (drop(day)) day.dispose()
      })
      return whole
    }),
  ]
  return () => {
    for (const off of undo.reverse()) off()
    while (cities.length) cities.pop()!.dispose()
    endRaid()
    field?.dispose(ctx)
    match?.dispose()
    field = match = null
    key = ''
  }
}

const plugin: FeaturePlugin & { readonly now: Now } = {
  id: 'ref-vibrant-arena-atmosphere',
  label: 'Vibrant arena atmosphere',
  mount,
  update(ctx, dt) {
    if (!field) return
    matchFrame(ctx, dt)
    if (cities.length || raid) cityFrame(ctx, dt)
  },
  /** What is up now, for checks. */
  get now() {
    return { field, match, raid, cities: cities.length }
  },
}

export default plugin
