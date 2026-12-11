// Map switching (MASTER_PLAN 8.7). The maps themselves are plain data in map-defs.ts; `useMap(id)` points
// the pure rules at one of them: map size, city spots and layouts, roads (elements.ts), ground, ridges,
// pools and the moat (terrain.ts), Conquest posts (conquest.ts), the waterfall's sound (ambience.ts) and
// the ash round the Fire city (weather.ts). Pure: no three.js. The game then rebuilds the drawn world
// (game.ts `loadMap`). Every module keeps its arrays and objects; only their contents change.
import { ROAD } from './outposts.ts'
import { applyMapAmbience } from './ambience.ts'
import { applyMapPosts } from './conquest.ts'
import { BASE_POS, LAYOUTS, applyMapLayout, layoutOf, type ElementId } from './elements.ts'
import { BASTIONS, MAP_DEFS, type MapDef } from './map-defs.ts'
import { FIELD_COLORS, type MapLook } from './map-look.ts'
import { SKIES } from './sky.ts'
import { applyMapRuins } from './ruins.ts'
import { applyMapTerrain } from './terrain.ts'
import { featuresOf, fortressFeatures } from './fortress.ts'
import { applyMapAsh } from './weather.ts'

export { normalizeMap } from './map-defs.ts'

export type { MapDef } from './map-defs.ts'

/** The first map; the game starts on it. */
export const DEFAULT_MAP = BASTIONS.id

let current: MapDef = BASTIONS

/** The maps the match setup offers, in order. */
export function mapList(): readonly MapDef[] {
  return MAP_DEFS
}

/** A map by id, or the first map for an unknown id (an old saved setup, a removed map). */
export function getMap(id: unknown): MapDef {
  return MAP_DEFS.find((m) => m.id === id) ?? BASTIONS
}

/** The map being played. */
export function currentMap(): MapDef {
  return current
}

/** Add a map at run time (the test hook, and maps built from data later). Replaces one with the same id. */
export function registerMap(def: MapDef): void {
  const problem = mapProblem(def)
  if (problem) throw new Error(`map ${def.id}: ${problem}`)
  const i = MAP_DEFS.findIndex((m) => m.id === def.id)
  if (i >= 0) MAP_DEFS[i] = def
  else MAP_DEFS.push(def)
}

/**
 * Switch every rule to a map. Returns true if the map changed (the game then rebuilds the world).
 * The order matters: the layout first (city spots), then the ground and the rest that read it.
 */
export function useMap(id: string): boolean {
  const def = getMap(id)
  if (def === current) return false
  current = def
  applyMapLayout(def)
  applyMapTerrain(def)
  applyMapPosts(def.centrePost, def.postShare)
  applyMapRuins(def)
  applyMapAmbience()
  applyMapAsh()
  return true
}

/** What is wrong with a map's numbers, or null. The checks a new map has to pass (also in maps.test.ts). */
/** Look plan Step 83: what is wrong with a map's `look` block, or null. */
export function lookProblem(look: MapLook): string | null {
  const ids = ['earth', 'fire', 'air', 'water'] as const
  const rgb = (c: unknown) => Array.isArray(c) && c.length === 3 && c.every((v) => typeof v === 'number' && v >= 0 && v <= 255)
  for (const id of ids) {
    const l = look.land?.[id]
    if (!l || !rgb(l.ground) || !rgb(l.groundAlt)) return `${id} land needs ground and groundAlt colours (0-255)`
    const f = look.fields?.[id]
    if (!f || f.length === 0) return `${id} needs grass fields`
    const sum = f.reduce((a, x) => a + x.share, 0)
    if (Math.abs(sum - 1) > 0.01 || f.some((x) => !(x.kind in FIELD_COLORS) || x.share <= 0)) return `${id} fields must be known kinds whose shares add up to 1`
  }
  if (!(look.bomb >= 0 && look.bomb <= 1)) return 'bomb must be 0..1'
  if (!(look.fieldSize > 4)) return 'fieldSize must be more than 4 m'
  if (look.time !== undefined && !(look.time in SKIES)) return `unknown time of day ${look.time}`
  if (look.landmarks && look.landmarks.some((n) => typeof n !== 'string' || !n.trim())) return 'landmarks are names'
  return null
}

export function mapProblem(def: MapDef): string | null {
  if (!def.id || !def.name) return 'needs an id and a name'
  if (def.fieldLimit >= def.worldHalf - 10) return 'the field must end at least 10 m inside the ground'
  const ids = ['earth', 'fire', 'air', 'water'] as const
  if (def.look) {
    const bad = lookProblem(def.look)
    if (bad) return `look: ${bad}`
  }
  if (def.fortress) {
    // a fortress (10.1) has no cities: its lines span the field from edge to edge (fortress.ts FORT.edge); with
    // the Long Road (10.16) the valley's walls close it and the field is the road map's
    if (def.fortress.road) {
      if (def.worldHalf !== ROAD.worldHalf || def.fieldLimit !== ROAD.fieldLimit) return `the Long Road needs a ${ROAD.worldHalf} m ground and a ${ROAD.fieldLimit} m field`
    } else if (def.fieldLimit !== 236) return 'a fortress map needs a field limit of 236 m (the lines are built to that edge)'
    if (def.arena) return 'a map is an arena or a fortress, not both'
    if (def.lagoon) return 'a fortress map has no lagoon (its moat is part of the fortress)'
    for (const id of ids) {
      const b = def.bases[id]
      if (!b) return `no spot for the ${id} core`
      if (Math.abs(b.x) > def.fieldLimit || Math.abs(b.z) > def.fieldLimit) return `the ${id} core is off the field`
    }
    return null
  }
  if (def.battlefield) {
    // an open battlefield (Chaos Siege) has no cities: camps at each end, the hill between them
    if (def.arena || def.fortress) return 'a battlefield is not an arena or a fortress'
    if (!def.sides) return 'a battlefield has two sides'
    const h = def.battlefield.hill
    if (h.r <= 0 || h.h <= 0 || Math.hypot(h.x, h.z) + h.r > def.fieldLimit) return 'the hill must be on the field'
    for (const id of ids) {
      const b = def.bases[id]
      if (!b) return `no spot for the ${id} camp`
      if (Math.abs(b.x) > def.fieldLimit - 20 || Math.abs(b.z) > def.fieldLimit - 20) return `the ${id} camp needs 20 m of field behind it`
      if (Math.hypot(b.x - h.x, b.z - h.z) < h.r + 40) return `the ${id} camp is on the hill`
    }
    if (def.lagoon) return 'a battlefield has no moat'
    return null
  }
  if (def.arena) {
    // an arena has no cities: the square of walls must fit the field, with room outside it for the camps
    const a = def.arena
    if (a.half + 20 > def.fieldLimit) return 'the arena walls need 20 m of field outside them'
    if (a.gate < 6 || a.gate > a.half) return 'the arena entrances must be 6 m wide or more'
    for (const id of ids) {
      const b = def.bases[id]
      if (!b) return `no spot for the ${id} camp`
      if (Math.max(Math.abs(b.x), Math.abs(b.z)) < a.half + 8) return `the ${id} camp is inside the arena`
      if (Math.abs(b.x) > def.fieldLimit || Math.abs(b.z) > def.fieldLimit) return `the ${id} camp is off the field`
    }
    if (def.lagoon) return 'an arena has no moat'
    return null
  }
  const wall = 44 + 4 // city wall radius plus its footing (base-plan.ts CITY.wallR)
  for (const id of ids) {
    const b = def.bases[id]
    if (!b) return `no spot for the ${id} city`
    if (Math.abs(b.x) + wall > def.fieldLimit || Math.abs(b.z) + wall > def.fieldLimit) return `the ${id} city sticks out of the field`
    if (Math.hypot(b.x, b.z) < 20) return `the ${id} city faces nowhere (it stands in the centre)`
    for (const other of ids) {
      if (other === id) continue
      const o = def.bases[other]
      if (o && Math.hypot(b.x - o.x, b.z - o.z) < wall * 2 + 10) return `the ${id} and ${other} cities overlap`
    }
  }
  if (def.terrain.plateauRadius < wall + 4) return 'the city plateaus are too small for the walls'
  if (def.lagoon && (def.lagoon.dry < wall - 2 || def.lagoon.r <= def.lagoon.dry)) return 'the moat must lie outside the Water city wall'
  for (const h of def.hazards) {
    for (const id of ids) {
      const b = def.bases[id]
      if (Math.hypot(h.x - b.x, h.z - b.z) < wall + h.r + 2) return `a ${h.kind} pool is inside the ${id} city`
    }
  }
  return null
}

/**
 * A fortress (Fortress Siege, 10.6): the garrison's core, `owner`'s, becomes the Hollow Throne before the keep;
 * the war band (`side`, the player's bastion and its ally) starts at the camp facing north up the valley. Resets
 * the layout first. Returns the camp and the Throne, or null (nothing changed) on a map without a fortress.
 */
export function fortressHeart(side: readonly ElementId[], owner: ElementId): { camp: { x: number; z: number }; throne: { x: number; z: number } } | null {
  if (!current.fortress) return null
  applyMapLayout(current)
  const fs = fortressFeatures(current.fortress)
  const camp = featuresOf(fs, 'spawn').find((s) => s.id === 'camp')!
  const throne = featuresOf(fs, 'throne')[0]
  BASE_POS[owner].x = throne.x
  BASE_POS[owner].z = throne.z
  Object.assign(LAYOUTS[owner], layoutOf(owner), { yaw: Math.PI, spawn: { x: throne.x, z: throne.z - 8 } })
  side.forEach((id, k) => {
    Object.assign(LAYOUTS[id], layoutOf(id), { yaw: 0, spawn: { x: camp.x + (k === 0 ? 0 : 6), z: camp.z } })
  })
  return { camp: { x: camp.x, z: camp.z }, throne: { x: throne.x, z: throne.z } }
}

/**
 * An arena (the Ruined Plain in Last Stand): the player's city core, the Heartstone, stands in the middle
 * of the arena for this match; the other cores wait outside the entrances. Resets the layout first, so a
 * new match with another element moves the right core. False (and nothing changed) on a map with cities.
 */
export function arenaHeart(player: ElementId): boolean {
  if (!current.arena) return false
  applyMapLayout(current)
  BASE_POS[player].x = 0
  BASE_POS[player].z = 0
  // the player starts just south of the Heartstone, looking north at it and the great city beyond
  Object.assign(LAYOUTS[player], layoutOf(player), { yaw: 0, spawn: { x: 0, z: -9 } })
  return true
}
