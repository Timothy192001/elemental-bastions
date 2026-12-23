// Turns a Map Forge bundle into the shapes Elemental Bastions uses for its maps: a MapDef, a SkyLook, circle colliders
// and one group to draw. The types below are the parts of the game's own types that are filled in here, so this file
// needs nothing from the game. README.md shows the few lines the game needs.
import * as THREE from 'three'
import { collidersToCircles, type Circle } from '../colliders.ts'
import { loadMapForgeBundle, type LoadOptions, type MapForgeMap } from '../loader.ts'
import type { EnvironmentPreset, HexColor, MapManifest } from '../types.ts'

type Rgb = [number, number, number]
type City = 'earth' | 'fire' | 'air' | 'water'
type PerCity<T> = Record<City, T>
type TimeOfDay = 'gold' | 'noon' | 'dawn' | 'dusk' | 'night'

/** The game's `SkyLook` (sky.ts). */
export interface BastionsSky {
  name: string
  sunElevation: number
  sunAzimuth: number
  sunColor: number
  sunIntensity: number
  hemiSky: number
  hemiGround: number
  hemiIntensity: number
  envIntensity: number
  fogColor: number
  fogNear: number
  fogFar: number
  fogClose: boolean
  exposure: number
  horizon: Rgb
  mid: Rgb
  zenith: Rgb
  glow: Rgb
  cloudLit: Rgb
  cloudShade: Rgb
  cloudCover: number
  haze: number
}

/** What the game reads from an exported map besides its MapDef. */
export interface BastionsForge {
  heightAt(x: number, z: number): number
  colliders: Circle[]
  sky: BastionsSky
  /** The map's meshes, already at world height. */
  group: THREE.Group
}

/** The game's `MapDef` (map-defs.ts) for an arena, plus `forge`. */
export interface BastionsMap {
  id: string
  name: string
  blurb: string
  worldHalf: number
  fieldLimit: number
  bases: PerCity<{ x: number; z: number }>
  terrain: {
    hills: { amp: number; wave: number }[]
    seed: { x: number; z: number }
    plateauHeight: number
    plateauRadius: number
    plateauRamp: number
    rimHeight: number
    rimInset: number
    rimWidth: number
  }
  ridges: never[]
  hazards: never[]
  lagoon: null
  centrePost: string
  arena: { half: number; gate: number }
  plants: { trees: number }
  ground: { dry: number }
  modes: 'stand'[]
  look: {
    land: PerCity<{ ground: Rgb; groundAlt: Rgb }>
    bomb: number
    triplanar: boolean
    fields: PerCity<{ kind: 'green' | 'gold'; share: number }[]>
    fieldSize: number
    oldMeadow: boolean
    /** The built-in time nearest to the map's light: it picks the birdsong and the colour grade. */
    time: TimeOfDay
  }
  forge: BastionsForge
}

export interface BastionsBundle {
  map: BastionsMap
  /** The loaded bundle, for spawns, normals and exact box colliders. */
  bundle: MapForgeMap
}

/** Load a bundle for Elemental Bastions. Nothing is added to a scene: the game adds `map.forge.group` when it builds the map. */
export async function loadBastionsMap(url: string, options: Pick<LoadOptions, 'gltfLoader' | 'signal'> = {}): Promise<BastionsBundle> {
  const group = new THREE.Group()
  const bundle = await loadMapForgeBundle(url, { ...options, scene: new THREE.Scene(), parent: group, environment: false })
  return { bundle, map: toBastionsMap(bundle, group) }
}

export function toBastionsMap(bundle: MapForgeMap, group: THREE.Group): BastionsMap {
  const { manifest } = bundle
  const { fieldLimit, worldHalf, shortest } = fieldSize(manifest)
  // The game needs 20 m of field outside its arena square: the horde comes in from there, on all four sides.
  const half = shortest - 20
  const camp = half + 10
  group.name = `MapForge:${manifest.id}`
  // buildWorld lifts what it finds onto the ground; this already stands on it
  group.userData.onTerrain = true
  bundle.terrain?.traverse((object) => {
    const material = (object as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined
    // the ground never gets the game's see-through hole
    for (const each of material ? [material].flat() : []) each.userData.solid = true
  })
  const perCity = <T>(value: T): PerCity<T> => ({ earth: value, fire: value, air: value, water: value })
  return {
    id: manifest.id,
    name: manifest.name,
    blurb: manifest.description ?? `${manifest.biome.name}, made in Map Forge.`,
    worldHalf,
    fieldLimit,
    bases: { earth: { x: 0, z: -camp }, fire: { x: camp, z: 0 }, air: { x: -camp, z: 0 }, water: { x: 0, z: camp } },
    // never seen or stood on: heights come from `forge.heightAt`
    terrain: { hills: [], seed: { x: 0, z: 0 }, plateauHeight: 0, plateauRadius: 0, plateauRamp: 1, rimHeight: 0, rimInset: 4, rimWidth: 20 },
    ridges: [],
    hazards: [],
    lagoon: null,
    centrePost: manifest.name,
    arena: { half, gate: Math.max(6, Math.min(14, half)) },
    plants: { trees: 0 },
    ground: { dry: 1 },
    modes: ['stand'],
    look: {
      land: perCity({ ground: [92, 112, 58] as Rgb, groundAlt: [124, 108, 74] as Rgb }),
      bomb: 0,
      triplanar: false,
      fields: perCity([{ kind: 'green' as const, share: 0.5 }, { kind: 'gold' as const, share: 0.5 }]),
      fieldSize: 46,
      oldMeadow: true,
      time: nearestTime(manifest.environment),
    },
    forge: {
      heightAt: (x, z) => bundle.getHeight(x, z),
      colliders: [...collidersToCircles(manifest.colliders), ...arenaEdge(manifest)],
      sky: toBastionsSky(manifest.environment),
      group,
    },
  }
}

export function toBastionsSky(environment: EnvironmentPreset): BastionsSky {
  const { sun, hemisphere, sky, fog } = environment
  // The game only has linear fog. exp2 fog hides 1 - exp(-(density * d)^2): start at 5% and end at 95% hidden.
  const [fogNear, fogFar] = !fog ? [5000, 10000] : fog.type === 'linear' ? [fog.near, fog.far] : [0.226 / fog.density, 1.731 / fog.density]
  return {
    name: environment.name,
    sunElevation: sun.elevation,
    sunAzimuth: sun.azimuth,
    sunColor: toNumber(sun.color),
    sunIntensity: sun.intensity,
    hemiSky: toNumber(hemisphere.sky),
    hemiGround: toNumber(hemisphere.ground),
    hemiIntensity: hemisphere.intensity,
    envIntensity: environment.environmentIntensity,
    fogColor: toNumber(fog?.color ?? sky.horizon),
    fogNear,
    fogFar,
    fogClose: fogNear < 40,
    exposure: environment.exposure,
    horizon: toRgb(sky.horizon),
    mid: toRgb(sky.middle),
    zenith: toRgb(sky.zenith),
    glow: toRgb(sky.glow),
    cloudLit: toRgb(sky.cloudLit),
    cloudShade: toRgb(sky.cloudShade),
    cloudCover: sky.cloudCover,
    haze: sky.haze,
  }
}

export function nearestTime({ sun, sky }: EnvironmentPreset): TimeOfDay {
  const [r, g, b] = toRgb(sky.zenith)
  if ((r + g + b) / 3 < 0.12) return 'night'
  if (sun.elevation > 32) return 'noon'
  if (sun.elevation > 14) return 'gold'
  return sun.azimuth % 360 < 180 ? 'dawn' : 'dusk'
}

/** The game's field is a square round the origin. `shortest` is the arena's own half size on its narrow side. */
export function fieldSize({ name, bounds: { arena, world } }: MapManifest): { fieldLimit: number; worldHalf: number; shortest: number } {
  const [x, z, halfX, halfZ] =
    arena.shape === 'circle'
      ? [arena.x, arena.z, arena.radius, arena.radius]
      : [(arena.minX + arena.maxX) / 2, (arena.minZ + arena.maxZ) / 2, (arena.maxX - arena.minX) / 2, (arena.maxZ - arena.minZ) / 2]
  if (Math.hypot(x, z) > 1) throw new Error(`Map Forge: Elemental Bastions needs the arena centred on (0, 0), but "${name}" is centred on (${x}, ${z})`)
  const fieldLimit = Math.max(halfX, halfZ)
  const shortest = Math.min(halfX, halfZ)
  if (shortest < 30) throw new Error(`Map Forge: Elemental Bastions needs an arena at least 60 m across, but "${name}" is ${shortest * 2} m`)
  // and it wants more than 10 m of ground past the field; past the heightmap's edge the ground runs on level
  return { fieldLimit, shortest, worldHalf: Math.max(fieldLimit + 11, Math.max(-world.minX, world.maxX, -world.minZ, world.maxZ)) }
}

/** Circles that close the part of the square field outside a round or oblong arena. */
export function arenaEdge({ bounds: { arena } }: MapManifest): Circle[] {
  const edge: Circle[] = []
  const r = 4
  const step = r
  if (arena.shape === 'circle') {
    const count = Math.ceil((Math.PI * 2 * (arena.radius + r)) / step)
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2
      edge.push({ x: arena.x + Math.sin(angle) * (arena.radius + r), z: arena.z + Math.cos(angle) * (arena.radius + r), r })
    }
    return edge
  }
  const halfX = (arena.maxX - arena.minX) / 2
  const halfZ = (arena.maxZ - arena.minZ) / 2
  const limit = Math.max(halfX, halfZ)
  const steps = Math.ceil((limit * 2) / step)
  if (halfX === halfZ) return edge
  for (let i = 0; i <= steps; i++) {
    const along = -limit + (limit * 2 * i) / steps
    for (const side of [-1, 1]) {
      edge.push(halfX < halfZ ? { x: side * (halfX + r), z: along, r } : { x: along, z: side * (halfZ + r), r })
    }
  }
  return edge
}

function toNumber(color: HexColor): number {
  return parseInt(color.slice(1), 16)
}

function toRgb(color: HexColor): Rgb {
  const value = toNumber(color)
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255]
}
