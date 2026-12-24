// Copying a city and changing a few things in the copy. Pure.
import type {
  BlueprintOverrides,
  CityBlueprint,
  DistrictBlueprint,
  DistrictTweak,
  FactionSlot,
  PlotBlueprint,
  RoadBlueprint,
} from './types.ts'
import { FACTION_IDS } from '../../core/index.ts'

/** A deep copy without the keys left `undefined`, so `{ faction: undefined }` changes nothing. */
function copy<T>(value: T): T {
  if (Array.isArray(value)) return value.map(copy) as T
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, copy(v)]),
  ) as T
}

/** Changes things by id. An id nothing has is a typo, and says so instead of being dropped. */
function tweakById<T extends { id: string }, W>(
  what: string,
  list: readonly T[],
  tweaks: Record<string, W | null> | undefined,
  apply: (item: T, tweak: W) => T,
): T[] {
  for (const id of Object.keys(tweaks ?? {})) {
    if (!list.some((i) => i.id === id)) {
      throw new Error(`No ${what} "${id}" to change; there are: ${list.map((i) => i.id).join(', ')}`)
    }
  }
  const out: T[] = []
  for (const item of list) {
    const tweak = tweaks && Object.hasOwn(tweaks, item.id) ? tweaks[item.id] : undefined
    if (tweak === null) continue
    out.push(tweak === undefined ? item : apply(item, tweak))
  }
  return out
}

function tweakDistrict(d: DistrictBlueprint, tweak: DistrictTweak): DistrictBlueprint {
  const { plots, addPlots, ...rest } = tweak
  return {
    ...d,
    ...rest,
    id: d.id,
    plots: [
      ...tweakById<PlotBlueprint, Partial<Omit<PlotBlueprint, 'id'>>>(`plot in ${d.id}`, d.plots, plots, (p, t) => ({
        ...p,
        ...t,
        id: p.id,
      })),
      ...(addPlots ?? []),
    ],
  }
}

export function tweakDistricts(
  list: readonly DistrictBlueprint[],
  tweaks: Record<string, DistrictTweak | null> | undefined,
): DistrictBlueprint[] {
  return tweakById('district', list, tweaks, tweakDistrict)
}

/**
 * A new city from an old one: everything is copied, then what `overrides` names is changed. The base is left as it
 * was and shares nothing with the copy. `validateBlueprint` says whether the result still fits together.
 */
export function duplicateBlueprintWithOverrides(base: CityBlueprint, overrides: BlueprintOverrides = {}): CityBlueprint {
  const b = copy(base)
  const o = copy(overrides)
  const slots: CityBlueprint['factionOverrides'] = { ...b.factionOverrides }
  for (const f of FACTION_IDS) {
    const slot = o.factionOverrides?.[f]
    if (slot) slots[f] = mergeSlot(slots[f], slot)
  }
  return {
    schema: 1,
    id: o.id ?? `${b.id}-copy`,
    name: o.name ?? b.name,
    faction: o.faction ?? b.faction,
    seed: o.seed ?? b.seed,
    density: o.density ?? b.density,
    origin: { ...b.origin, ...o.origin },
    ground: { ...b.ground, ...o.ground },
    districts: [...tweakDistricts(b.districts, o.districts), ...(o.addDistricts ?? [])],
    roads: [
      ...tweakById<RoadBlueprint, Partial<Omit<RoadBlueprint, 'id'>>>('road', b.roads, o.roads, (r, t) => ({
        ...r,
        ...t,
        id: r.id,
      })),
      ...(o.addRoads ?? []),
    ],
    factionOverrides: slots,
  }
}

function mergeSlot(a: FactionSlot = {}, b: FactionSlot): FactionSlot {
  return {
    theme: { ...a.theme, ...b.theme, palette: { ...a.theme?.palette, ...b.theme?.palette } },
    propSwap: { ...a.propSwap, ...b.propSwap },
    districts: { ...a.districts, ...b.districts },
  }
}
