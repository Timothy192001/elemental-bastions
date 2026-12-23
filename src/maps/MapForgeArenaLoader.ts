// Loads arenas in the Map Forge format and makes them playable: `new MapForgeArenaLoader().arena(source)` gives the
// game a `MapDef` at once (name, size, light) whose `forge.load()` fetches and works out the rest: the ground, its
// scanned materials, the assets with their colliders, water, clouds and embers, or a baked bundle's own GLB. Nothing
// is kept once another map is played.
import * as THREE from 'three'
import type { MapDef } from '../game/map-defs.ts'
import type { ConcreteTier } from '../game/perf.ts'
import { addSeeThrough } from '../game/see-through.ts'
import { arenaMapDef, arenaSky } from './arena-def.ts'
import { ASSET_CATALOG } from './forge/assets/catalog.ts'
import { AssetLibrary } from './forge/assets/generators/library.ts'
import { LODS } from './forge/assets/generators/types.ts'
import type { MaterialId, MaterialScans } from './forge/assets/materials/library.ts'
import { ScatterField } from './forge/assets/render/ScatterField.ts'
import type { QualitySettings } from './forge/assets/render/budget.ts'
import { arenaEdge, fieldSize } from './forge/runtime/adapters/elemental-bastions.ts'
import { collidersToCircles } from './forge/runtime/colliders.ts'
import { Heightfield } from './forge/runtime/heightfield.ts'
import { mountMapForgeBundle, type MapForgeMap } from './forge/runtime/loader.ts'
import type { MapManifest } from './forge/runtime/types.ts'
import { assertArena, isProcedural, SCANS, type ArenaCard, type ArenaManifest, type ProceduralArena, type ScanId } from './format.ts'
import { layoutArena, type ArenaLayout, type Circle } from './layout.ts'
import { bakeRecipe } from './recipe.ts'
import { buildClouds, buildEmbers, emberSpots, type Air } from './render/air.ts'
import { loadScan, materialMaps, tintTo, type Scan } from './render/scans.ts'
import { bakeMasks, groundMaterial, terrainGeometries, type GroundMasks } from './render/terrain.ts'
import { buildWater, MIRROR_EYE, type Water } from './render/water.ts'
import { arenaStarts, NO_STARTS, type ArenaStarts } from './spawns.ts'
import type { ArenaLooks, ForgeArena } from './types.ts'

export interface ArenaSource {
  /** The first lines of the manifest. */
  card: ArenaCard
  /** Where the manifest is, or the manifest itself. */
  manifest: string | ArenaManifest
  /** The URL of a file the manifest names (default: beside the manifest). */
  asset?(name: string): string
}

/** What a device draws of an arena's assets per quality tier. Only distances change with the tier, never a program. */
export const ARENA_BUDGET: Record<ConcreteTier, Pick<QualitySettings, 'distanceScale' | 'maxTriangles' | 'shadowRadius'>> = {
  low: { distanceScale: 0.55, maxTriangles: 90_000, shadowRadius: 14 },
  medium: { distanceScale: 0.8, maxTriangles: 220_000, shadowRadius: 26 },
  high: { distanceScale: 1.15, maxTriangles: 420_000, shadowRadius: 44 },
}
/** What is fixed for the match: a phone's draw calls, textures and undergrowth. */
export const ARENA_DEVICE = {
  touch: { maxDrawCalls: 60, shadowLod: 0, textureSize: 256, detailDensity: 0.45, scan: 512, prop: 512 },
  desktop: { maxDrawCalls: 140, shadowLod: 1, textureSize: 512, detailDensity: 0.9, scan: 1024, prop: 1024 },
} as const

const isTouch = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
/** Let the page draw between two long pieces of work. */
const breath = (): Promise<void> => new Promise((done) => setTimeout(done, 0))

/** Texture repeats per UV unit of each asset material, so a scan covers its own real size. */
const UV_METRES: Partial<Record<MaterialId, number>> = { basalt: 1.5, obsidian: 1.1, cliff: 5, rock: 2.2, masonry: 1.5 }

export class MapForgeArenaLoader {
  /** The map for the match setup: plays once its `forge.load()` has resolved. Throws when the card is not usable. */
  arena(source: ArenaSource): MapDef {
    return arenaMapDef(source.card, new LoadedArena(source))
  }

  /** Straight from a folder's URL (a manifest beside its `scene.glb`), loaded and ready. */
  async load(url: string): Promise<MapDef> {
    const manifest = await fetchManifest(url)
    const base = new URL(url, document.baseURI)
    const def = this.arena({ card: manifest, manifest, asset: (name) => new URL(name, base).href })
    await def.forge?.load()
    return def
  }
}

async function fetchManifest(url: string): Promise<ArenaManifest> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Map Forge arena: could not load ${url} (HTTP ${res.status})`)
  const manifest: unknown = await res.json()
  assertArena(manifest)
  return manifest
}

/** Everything an arena keeps while it is played. */
interface Parts {
  manifest: ArenaManifest
  field: Heightfield
  circles: Circle[]
  starts: ArenaStarts
  /** Half the arena (m). */
  reach: number
  procedural: ProceduralArena | null
  layout: ArenaLayout | null
  masks: GroundMasks | null
  scans: Scan[]
  library: AssetLibrary | null
  bundle: { map: MapForgeMap; group: THREE.Group } | null
}

class LoadedArena implements ForgeArena {
  readonly sky
  private readonly source: ArenaSource
  private parts: Parts | null = null
  private loading: Promise<void> | null = null

  constructor(source: ArenaSource) {
    this.source = source
    this.sky = arenaSky(source.card)
  }

  get ready(): boolean {
    return !!this.parts
  }

  get ridges(): boolean {
    return this.parts?.procedural?.ridges === true
  }

  get colliders(): readonly Circle[] {
    return this.parts?.circles ?? []
  }

  get starts(): ArenaStarts {
    return this.parts?.starts ?? NO_STARTS
  }

  load(): Promise<void> {
    if (this.parts) return Promise.resolve()
    this.loading ??= this.work().finally(() => {
      this.loading = null
    })
    return this.loading
  }

  heightAt(x: number, z: number): number {
    return this.parts ? this.parts.field.heightAt(x, z) : 0
  }

  wetAt(x: number, z: number): boolean {
    const p = this.parts
    const level = p?.procedural?.water?.level
    return !!p && level !== undefined && level - p.field.heightAt(x, z) > 0.05
  }

  surfaceAt(x: number, z: number): ReturnType<ForgeArena['surfaceAt']> {
    if (this.wetAt(x, z)) return 'water'
    const p = this.parts
    if (!p?.procedural || !p.masks) return 'dirt'
    return UNDERFOOT[p.procedural.ground[this.topLayer(p, p.masks, x, z)].material]
  }

  colorAt(x: number, z: number): number {
    const p = this.parts
    if (!p?.procedural || !p.masks) return 0x8a7a5e
    const i = this.topLayer(p, p.masks, x, z)
    const [r, g, b] = p.scans[i].mean
    const tint = tintTo(p.scans[i].mean, p.procedural.ground[i].color)
    return new THREE.Color(r * tint[0], g * tint[1], b * tint[2]).getHex()
  }

  private topLayer(p: Parts, masks: GroundMasks, x: number, z: number): number {
    const { fine, half, weights } = masks
    const layers = p.procedural?.ground.length ?? 1
    if (Math.max(Math.abs(x), Math.abs(z)) < half) {
      const n = Math.round(Math.sqrt(fine.length / 4))
      const o = Math.floor(((z + half) / (2 * half)) * n) * n + Math.floor(((x + half) / (2 * half)) * n)
      if (p.procedural?.paving && fine[o * 4] > 127) return layers - 1
    }
    const { field } = p
    const i = Math.max(0, Math.min(field.columns - 1, Math.round((x - field.minX) / field.cellX)))
    const j = Math.max(0, Math.min(field.rows - 1, Math.round((z - field.minZ) / field.cellZ)))
    const o = (j * field.columns + i) * 4
    let best = 0
    for (let k = 1; k < layers; k++) if (weights[o + k] > weights[o + best]) best = k
    return best
  }

  private async work(): Promise<void> {
    const { source } = this
    const manifest = typeof source.manifest === 'string' ? await fetchManifest(source.manifest) : source.manifest
    if (typeof source.manifest !== 'string') assertArena(manifest)
    const asset = source.asset ?? ((name: string) => new URL(name, new URL(String(source.manifest), document.baseURI)).href)
    const device = isTouch() ? ARENA_DEVICE.touch : ARENA_DEVICE.desktop
    const procedural = manifest.procedural ?? null
    // the pictures come down while the ground is worked out
    const wanted = new Map<ScanId, Promise<Scan>>()
    const scan = (id: ScanId): Promise<Scan> => {
      let s = wanted.get(id)
      if (!s) {
        s = loadScan(id, device.scan)
        s.catch(() => {}) // reported where it is awaited
        wanted.set(id, s)
      }
      return s
    }
    // a baked bundle brings its own ground and materials
    const ground = !manifest.assets && procedural ? procedural.ground.map((g) => scan(g.material)) : []
    const stones = Object.entries(procedural?.stone ?? {}).map(([id, s]) => [id as MaterialId, s, scan(s.material)] as const)
    const glb = manifest.assets ? fetchBytes(asset(manifest.assets.scene)) : null
    glb?.catch(() => {})
    await breath()

    const recipe = isProcedural(manifest.heightmap) ? manifest.heightmap : null
    const field = isProcedural(manifest.heightmap) ? bakeRecipe(manifest.heightmap) : Heightfield.decode(manifest.heightmap)
    const { fieldLimit: reach } = fieldSize(manifest as MapManifest)
    await breath()
    const seed = recipe?.seed ?? 1
    const layout = procedural
      ? layoutArena(procedural, { heightAt: (x, z) => field.heightAt(x, z), world: field, bounds: manifest.bounds.arena, recipe }, seed, device.detailDensity)
      : null
    const circles = [...collidersToCircles(manifest.colliders), ...arenaEdge(manifest as MapManifest), ...(layout?.circles ?? [])]
    await breath()
    const masks = procedural && !manifest.assets ? bakeMasks(procedural, field, recipe, seed, reach, layout?.circles ?? []) : null
    await breath()

    let library: AssetLibrary | null = null
    if (layout?.instances.length) {
      const scans: MaterialScans = {}
      const maps = new Map<Scan, ReturnType<typeof materialMaps>>()
      for (const [id, s, coming] of stones) {
        const got = await coming
        let m = maps.get(got)
        if (!m) maps.set(got, (m = materialMaps(got)))
        const tile = SCANS[s.material].tile
        scans[id] = { maps: m, repeat: (UV_METRES[id] ?? 1.5) / tile, tint: tintTo(got.mean, s.color), roughness: s.roughness ?? 1, normal: s.normal ?? SCANS[s.material].normal }
      }
      library = new AssetLibrary({ seed: manifest.id, textureSize: device.textureSize, scans })
      for (const id of new Set(layout.instances.map((i) => i.asset))) {
        for (let v = 0; v < ASSET_CATALOG[id].variants; v++) {
          for (const lod of LODS) library.get(id, v, lod)
          await breath()
        }
      }
    }
    let bundle: Parts['bundle'] = null
    if (glb) {
      const group = new THREE.Group()
      const map = await mountMapForgeBundle(manifest as MapManifest, await glb, { scene: new THREE.Scene(), parent: group, environment: false })
      bundle = { map, group }
    }
    this.parts = { manifest, field, circles, starts: arenaStarts(manifest.spawns), reach, procedural, layout, masks, scans: await Promise.all(ground), library, bundle }
  }

  build(scene: THREE.Scene, tier: ConcreteTier): ArenaLooks {
    const p = this.parts
    if (!p) throw new Error(`arena ${this.source.card.id} is not loaded yet`)
    return buildArena(p, scene, tier, isTouch())
  }

  release(): void {
    this.parts?.library?.dispose()
    this.parts?.bundle?.map.dispose()
    this.parts = null
  }
}

const UNDERFOOT: Record<ScanId, ReturnType<ForgeArena['surfaceAt']>> = {
  basalt: 'lavaRock', granite: 'stone', limestone: 'stone', flagstone: 'stone', 'mossy-rock': 'stone', meadow: 'grass', moss: 'grass',
  gravel: 'dirt', soil: 'dirt', sand: 'dirt', mud: 'dirt', snow: 'dirt',
}

async function fetchBytes(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Map Forge arena: could not load ${url} (HTTP ${res.status})`)
  return res.arrayBuffer()
}

function buildArena(p: Parts, scene: THREE.Scene, tier: ConcreteTier, touch: boolean): ArenaLooks {
  const { manifest, field, procedural, layout, masks, library, bundle } = p
  const device = touch ? ARENA_DEVICE.touch : ARENA_DEVICE.desktop
  const group = new THREE.Group()
  group.name = `arena:${manifest.id}`
  group.userData.onTerrain = true // stands at world height itself (world.ts)
  const clocks: { value: number }[] = []
  const endings: (() => void)[] = []
  const heat: ArenaLooks['heat'] = []

  if (bundle) {
    bundle.map.terrain?.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined
      for (const each of m ? [m].flat() : []) each.userData.solid = true
    })
    group.add(bundle.group)
  }
  if (masks && procedural) {
    const ground = groundMaterial(procedural, field, masks, p.scans, touch)
    clocks.push(ground.time)
    for (const g of terrainGeometries(field, p.reach)) {
      const mesh = new THREE.Mesh(g, ground.material)
      mesh.name = 'arena-ground'
      mesh.receiveShadow = true
      mesh.matrixAutoUpdate = false
      group.add(mesh)
      endings.push(() => g.dispose())
    }
    endings.push(() => ground.dispose())
  }

  let props: ScatterField | null = null
  if (layout && library) {
    props = new ScatterField(layout.instances, library, {
      quality: touch ? 'mobile' : 'high', cellSize: 26,
      settings: { ...ARENA_BUDGET[tier], maxDrawCalls: device.maxDrawCalls, shadowLod: device.shadowLod, textureSize: device.textureSize },
    })
    const used = new Set<MaterialId>()
    for (const { asset } of props.plan.assets) for (const lod of LODS) for (const part of library.get(asset, 0, lod).parts) used.add(part.material)
    // tall things open up between the camera and the player, like the rest of the world's (before the first compile)
    for (const id of used) if (id !== 'grass') addSeeThrough(library.materials.get(id))
    group.add(props.group)
    // every mesh exists from here on: nothing is compiled in the middle of a fight
    props.fillAround(new THREE.Vector3(0, field.heightAt(0, 0) + 2, 0))
  }

  let water: Water | null = null
  if (procedural?.water) {
    water = buildWater(procedural.water, field, touch)
    group.add(...water.meshes)
    clocks.push(water.time)
    endings.push(water.dispose)
  }

  const air = (a: Air): void => {
    group.add(...a.objects)
    clocks.push(a.time)
    endings.push(a.dispose)
  }
  const env = manifest.environment
  if (procedural?.clouds) {
    const [el, az] = [env.sun.elevation, env.sun.azimuth].map((d) => (d * Math.PI) / 180)
    const sun = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))
    air(buildClouds(procedural.clouds, sun, { lit: new THREE.Color(env.sky.cloudLit), shade: new THREE.Color(env.sky.cloudShade) }, 7, touch))
  }
  if (procedural?.embers && isProcedural(manifest.heightmap)) {
    const spots = emberSpots(manifest.heightmap, field, p.reach, 2.5)
    if (spots.length) air(buildEmbers(procedural.embers, spots, 9, touch))
    spots.forEach((s, i) => {
      if (i % 4 === 0) heat.push({ ...s, r: 2.2 })
    })
  }

  let picture: THREE.WebGLCubeRenderTarget | null = null
  scene.add(group)
  return {
    group,
    heat,
    update(time, camera) {
      for (const c of clocks) c.value = time
      props?.update(camera, time)
    },
    setTier(next) {
      props?.retune(ARENA_BUDGET[next])
    },
    photograph(renderer, whole, sky) {
      const at = procedural?.water?.mirror
      if (!at || !water || !procedural?.water) return
      picture ??= new THREE.WebGLCubeRenderTarget(touch ? 128 : 256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
      // off the ground's grid lines: a chunk's skirt seen exactly edge on has no numbers to interpolate
      const eye = new THREE.Vector3(at.x + 0.37, procedural.water.level + MIRROR_EYE, at.z + 0.29)
      // only the arena, the sky and the lights (a hidden light would rebuild every material)
      const hidden = [...water.meshes, ...whole.children.filter((o) => o !== group && o !== sky && !(o as THREE.Light).isLight && !hasLight(o))].filter((o) => o.visible)
      for (const o of hidden) o.visible = false
      props?.fillAround(eye)
      const cube = new THREE.CubeCamera(0.2, 2500, picture)
      cube.position.copy(eye)
      cube.update(renderer, whole)
      for (const o of hidden) o.visible = true
      water.mirror(picture.texture)
    },
    info: () => ({
      instances: props?.stats.instances ?? 0,
      visible: props?.stats.visible ?? 0,
      drawCalls: props?.stats.drawCalls ?? 0,
      triangles: props?.stats.triangles ?? 0,
      ground: group.children.filter((c) => c.name === 'arena-ground').length,
      solids: p.circles.length,
    }),
    dispose() {
      group.removeFromParent()
      props?.dispose()
      picture?.dispose()
      for (const end of endings) end()
      endings.length = 0
    },
  }
}

function hasLight(o: THREE.Object3D): boolean {
  let found = false
  o.traverse((c) => {
    if ((c as THREE.Light).isLight) found = true
  })
  return found
}

