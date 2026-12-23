import { Heightfield } from './heightfield.ts'
import { BUNDLE_FORMAT, BUNDLE_VERSION, type MapManifest } from './types.ts'

type Json = Record<string, unknown>

const SPAWN_KINDS = ['player', 'enemy', 'objective', 'pickup', 'custom']
const COLLIDER_KINDS = ['cover', 'obstacle', 'wall', 'boundary']
const TONE_MAPPINGS = ['aces', 'agx', 'neutral', 'linear', 'none']
const MAX_SIZE = 100_000

/** What is wrong with a manifest's structure. Empty when a loader can use it. */
export function manifestProblems(value: unknown): string[] {
  if (!isObject(value)) return ['the manifest is not a JSON object']
  if (value.format !== BUNDLE_FORMAT) return [`format is ${JSON.stringify(value.format)}, expected "${BUNDLE_FORMAT}": this is not a Map Forge bundle`]
  if (value.version !== BUNDLE_VERSION) {
    return [`version is ${JSON.stringify(value.version)} but this runtime reads version ${BUNDLE_VERSION}: use matching versions of the exporter and runtime`]
  }
  const problems: string[] = []
  const check = (ok: boolean, message: string): boolean => {
    if (!ok) problems.push(message)
    return ok
  }
  const child = (parent: Json, key: string, path: string): Json => {
    const found = parent[key]
    if (check(isObject(found), `${path} is missing`)) return found as Json
    return {}
  }
  const text = (parent: Json, key: string, path: string): void => {
    check(typeof parent[key] === 'string' && parent[key] !== '', `${path}.${key} must be text`)
  }
  const number = (parent: Json, key: string, path: string, min = -MAX_SIZE, max = MAX_SIZE): void => {
    const found = parent[key]
    check(typeof found === 'number' && Number.isFinite(found) && found >= min && found <= max, `${path}.${key} must be a number from ${min} to ${max}`)
  }
  const color = (parent: Json, key: string, path: string): void => {
    check(typeof parent[key] === 'string' && /^#[0-9a-f]{6}$/i.test(parent[key]), `${path}.${key} must be a #rrggbb colour`)
  }
  const rect = (parent: Json, path: string): void => {
    for (const key of ['minX', 'maxX', 'minZ', 'maxZ']) number(parent, key, path)
    check(!((parent.minX as number) >= (parent.maxX as number)) && !((parent.minZ as number) >= (parent.maxZ as number)), `${path} is empty`)
  }
  const list = (key: string, each: (item: Json, path: string) => void): void => {
    const items = value[key]
    if (!check(Array.isArray(items), `${key} must be a list`)) return
    const ids = new Set<unknown>()
    ;(items as unknown[]).forEach((item, i) => {
      const path = `${key}[${i}]`
      if (!check(isObject(item), `${path} is not an object`)) return
      text(item as Json, 'id', path)
      check(!ids.has((item as Json).id), `${path}.id "${String((item as Json).id)}" is used twice`)
      ids.add((item as Json).id)
      const position = (item as Json).position
      check(
        Array.isArray(position) && position.length === 3 && position.every((n) => typeof n === 'number' && Math.abs(n) <= MAX_SIZE),
        `${path}.position must be three numbers`,
      )
      each(item as Json, path)
    })
  }

  text(value, 'id', 'manifest')
  text(value, 'name', 'manifest')

  const bounds = child(value, 'bounds', 'bounds')
  rect(child(bounds, 'world', 'bounds.world'), 'bounds.world')
  const arena = child(bounds, 'arena', 'bounds.arena')
  if (arena.shape === 'circle') {
    number(arena, 'x', 'bounds.arena')
    number(arena, 'z', 'bounds.arena')
    number(arena, 'radius', 'bounds.arena', 0.1)
  } else if (check(arena.shape === 'rect', 'bounds.arena.shape must be "rect" or "circle"')) rect(arena, 'bounds.arena')

  const heightmap = child(value, 'heightmap', 'heightmap')
  const beforeHeightmap = problems.length
  rect(heightmap, 'heightmap')
  for (const key of ['columns', 'rows']) {
    number(heightmap, key, 'heightmap', 2, 8193)
    check(Number.isInteger(heightmap[key]), `heightmap.${key} must be a whole number`)
  }
  number(heightmap, 'minHeight', 'heightmap')
  number(heightmap, 'maxHeight', 'heightmap')
  check(heightmap.encoding === 'uint16-base64', 'heightmap.encoding must be "uint16-base64"')
  text(heightmap, 'data', 'heightmap')
  if (problems.length === beforeHeightmap) {
    try {
      Heightfield.decode(heightmap as unknown as MapManifest['heightmap'])
    } catch (error) {
      problems.push(`heightmap.data cannot be read: ${(error as Error).message}`)
    }
  }

  list('spawns', (spawn, path) => {
    check(SPAWN_KINDS.includes(spawn.kind as string), `${path}.kind must be one of ${SPAWN_KINDS.join(', ')}`)
    number(spawn, 'yaw', path)
    if (spawn.radius !== undefined) number(spawn, 'radius', path, 0)
  })
  list('colliders', (collider, path) => {
    check(COLLIDER_KINDS.includes(collider.kind as string), `${path}.kind must be one of ${COLLIDER_KINDS.join(', ')}`)
    // 10 km: anything bigger is a mistake and would swamp the collision grid
    number(collider, 'height', path, 0, 10_000)
    if (collider.shape === 'cylinder') number(collider, 'radius', path, 0.001, 10_000)
    else if (check(collider.shape === 'box', `${path}.shape must be "cylinder" or "box"`)) {
      number(collider, 'halfX', path, 0.001, 10_000)
      number(collider, 'halfZ', path, 0.001, 10_000)
      number(collider, 'yaw', path)
    }
  })

  const environment = child(value, 'environment', 'environment')
  const sun = child(environment, 'sun', 'environment.sun')
  number(sun, 'elevation', 'environment.sun', -90, 90)
  number(sun, 'azimuth', 'environment.sun')
  number(sun, 'intensity', 'environment.sun', 0)
  color(sun, 'color', 'environment.sun')
  const hemisphere = child(environment, 'hemisphere', 'environment.hemisphere')
  color(hemisphere, 'sky', 'environment.hemisphere')
  color(hemisphere, 'ground', 'environment.hemisphere')
  number(hemisphere, 'intensity', 'environment.hemisphere', 0)
  number(environment, 'environmentIntensity', 'environment', 0)
  number(environment, 'exposure', 'environment', 0)
  check(TONE_MAPPINGS.includes(environment.toneMapping as string), `environment.toneMapping must be one of ${TONE_MAPPINGS.join(', ')}`)
  if (environment.fog !== null) {
    const fog = child(environment, 'fog', 'environment.fog')
    color(fog, 'color', 'environment.fog')
    if (fog.type === 'linear') {
      number(fog, 'near', 'environment.fog', 0)
      number(fog, 'far', 'environment.fog', 0)
    } else if (check(fog.type === 'exp2', 'environment.fog.type must be "linear" or "exp2"')) number(fog, 'density', 'environment.fog', 0)
  }
  const sky = child(environment, 'sky', 'environment.sky')
  for (const key of ['horizon', 'middle', 'zenith', 'glow', 'ground', 'cloudLit', 'cloudShade']) color(sky, key, 'environment.sky')
  number(sky, 'cloudCover', 'environment.sky', 0, 1)
  number(sky, 'haze', 'environment.sky', 0, 1)

  const biome = child(value, 'biome', 'biome')
  text(biome, 'id', 'biome')
  text(biome, 'name', 'biome')

  const assets = child(value, 'assets', 'assets')
  text(assets, 'scene', 'assets')
  // a bundle only ever points at files inside its own folder
  if (typeof assets.scene === 'string') {
    check(!/^[a-z][a-z0-9+.-]*:|^[/\\]|(^|[/\\])\.\.([/\\]|$)/i.test(assets.scene), 'assets.scene must be a path inside the bundle')
  }
  return problems
}

export function assertManifest(value: unknown): asserts value is MapManifest {
  const problems = manifestProblems(value)
  if (problems.length === 0) return
  const shown = problems.slice(0, 8).map((problem) => `\n  - ${problem}`)
  if (problems.length > shown.length) shown.push(`\n  - and ${problems.length - shown.length} more`)
  throw new Error(`Map Forge: this bundle cannot be loaded:${shown.join('')}`)
}

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
