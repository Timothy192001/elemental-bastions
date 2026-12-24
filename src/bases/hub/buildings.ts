// The base's buildings as the hub sees them (pure): which place opens which screen, what the four screens share
// (the purse, the camps, the forged pieces), and how time away trains soldiers. The screens are opened by hub.ts.
import type { FactionId, Resources } from '../core/index.ts'
import type { Bench, ForgedItems } from '../blacksmith/index.ts'
import type { BaseLayout, ZoneId } from '../layout/index.ts'
import { SOLDIER_IDS, newTrainingGround, roomUsed, tickTraining, troopCount, type TrainingGround } from '../training/index.ts'
import { zonePoint, type BaseZoneId, type InteractionPoint } from '../walker/index.ts'
import type { GateStatus } from '../war-gate/index.ts'

/** The buildings with a screen, by the walker's own ids. The marketplace has none yet. */
export type BuildingId = Exclude<BaseZoneId, 'marketplace'>

export const BUILDING_IDS: readonly BuildingId[] = ['army', 'blacksmith', 'arena', 'war-gate']

/** The layout calls two of them by the name of their zone. */
const ZONE_BUILDING: Readonly<Partial<Record<ZoneId, BuildingId>>> = {
  'training-ground': 'army',
  workshop: 'blacksmith',
  arena: 'arena',
  'war-gate': 'war-gate',
}

/** The building behind a walker prompt or a layout zone; null for a place with no screen. */
export function buildingOf(place: string): BuildingId | null {
  if ((BUILDING_IDS as readonly string[]).includes(place)) return place as BuildingId
  return Object.hasOwn(ZONE_BUILDING, place) ? (ZONE_BUILDING[place as ZoneId] ?? null) : null
}

/** A layout's places that open a screen, as the walker's prompts. */
export function buildingPoints(layout: Pick<BaseLayout, 'interactions'>): InteractionPoint[] {
  return layout.interactions.flatMap((p) => {
    const id = buildingOf(p.zone)
    return id ? [zonePoint(id, p.x, p.z)] : []
  })
}

/** What the screens share. Plain JSON. */
export interface HubState {
  resources: Resources
  /** The Workshop's level: the highest tier it can make. */
  workshop: number
  items: ForgedItems
  /** A camp for each faction played so far. */
  camps: Readonly<Partial<Record<FactionId, TrainingGround>>>
  /** When the camps were last brought up to date (ms). */
  at: number
}

export function newHubState(resources: Readonly<Resources>, now: number): HubState {
  return { resources: { ...resources }, workshop: 1, items: {}, camps: {}, at: now }
}

export const campOf = (s: HubState, faction: FactionId): TrainingGround => s.camps[faction] ?? newTrainingGround(faction)

/** The state as it is at `now`: every camp has trained since `at`. A clock set back trains nobody. */
export function settle(s: HubState, now: number): HubState {
  const camps: Partial<Record<FactionId, TrainingGround>> = {}
  for (const g of Object.values(s.camps)) camps[g.faction] = tickTraining(g, (now - s.at) / 1000).ground
  return { ...s, camps, at: now }
}

export function benchOf(s: HubState, faction: FactionId): Bench {
  return { faction, level: s.workshop, resources: s.resources, items: s.items }
}

/** What the War Gate shows from what a base has today: its soldiers and whole walls. Trophies, turrets and the search
 *  for a rival belong to later steps, so there are none; a full camp is a full squad. */
export function gateStatusOf(s: HubState, faction: FactionId): GateStatus {
  const camp = campOf(s, faction)
  const squadReady = SOLDIER_IDS.reduce((n, id) => n + troopCount(camp, id), 0)
  return {
    attack: {
      squadReady,
      squadSize: squadReady + Math.max(0, camp.cap - roomUsed(camp)),
      trophiesWin: 0,
      trophiesLose: 0,
      waitSeconds: null,
      aiAfterSeconds: 0,
    },
    defense: { walls: 1, turretsReady: 0, turretsTotal: 0 },
  }
}
